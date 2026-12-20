package service

import (
	"context"
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
)

const partnerPriceTickInterval = time.Hour

var (
	partnerPriceTaskOnce sync.Once
	// partnerPriceSync keeps two runs, the task's and an admin save's, from
	// writing the option over each other.
	partnerPriceSync sync.Mutex
)

// StartPartnerPriceTask sets the prices of partner models not priced yet and
// raises partner prices that fell under their margin floor, every hour.
// It runs on the master node only.
func StartPartnerPriceTask() {
	partnerPriceTaskOnce.Do(func() {
		if !common.IsMasterNode {
			return
		}
		gopool.Go(func() {
			ticker := time.NewTicker(partnerPriceTickInterval)
			defer ticker.Stop()
			for {
				if err := SyncPartnerPrices(); err != nil {
					logger.LogWarn(context.Background(), common.LogText("partner price task failed: %v", err))
				}
				<-ticker.C
			}
		})
	})
}

// SyncPartnerPrices updates every margin-priced partner group's prices:
//   - a model on sale to the partner with no price yet is priced once, at its
//     supply price over one minus the model's margin; a model's own margin
//     is dropped once it has been priced at it;
//   - a price that earns less than the group's margin over the dearest of the
//     model's costs is raised to that floor, and the Feishu bot is told.
//
// A lower supply price changes nothing: the partner keeps its price.
func SyncPartnerPrices() error {
	partnerPriceSync.Lock()
	defer partnerPriceSync.Unlock()
	return syncPartnerPricesLocked()
}

// LockPartnerPricing holds off the price task while an admin saves partner
// pricing; call the returned function to let it go, after which the saved
// pricing is brought up to date as the task would.
func LockPartnerPricing() (unlock func()) {
	partnerPriceSync.Lock()
	return func() {
		if err := syncPartnerPricesLocked(); err != nil {
			common.SysError(common.LogText("partner prices not updated after a save: %s", err.Error()))
		}
		partnerPriceSync.Unlock()
	}
}

func syncPartnerPricesLocked() error {
	stored := operation_setting.GetPartnerPricingSetting().Groups
	if len(stored) == 0 {
		return nil
	}
	groups, notices, changed := updatedPartnerGroups(stored, model.GetPricing())
	if !changed {
		return nil
	}
	encoded, err := common.Marshal(groups)
	if err != nil {
		return err
	}
	if err := model.UpdateOption(operation_setting.PartnerPricingOptionKey, string(encoded)); err != nil {
		return err
	}
	for _, notice := range notices {
		common.SysLog(notice)
		// An automatic change nobody has to act on: it goes into the run digest.
		AddFeishuDigestNote(notice)
	}
	return nil
}

// updatedPartnerGroups is the partner groups with the models on sale to each
// priced and the prices under the floor raised, the notices for the raises,
// and whether anything changed. The stored groups are not modified.
func updatedPartnerGroups(stored map[string]operation_setting.PartnerPricing, pricingList []model.Pricing) (map[string]operation_setting.PartnerPricing, []string, bool) {
	groups := make(map[string]operation_setting.PartnerPricing, len(stored))
	changed := false
	var notices []string
	for _, groupName := range slices.Sorted(maps.Keys(stored)) {
		partner := stored[groupName]
		prices := maps.Clone(partner.Prices)
		if prices == nil {
			prices = map[string]operation_setting.PartnerPrice{}
		}
		ownMargins := maps.Clone(partner.Models)
		for _, item := range pricingList {
			name := item.ModelName
			if !partner.PricesModel(name) {
				continue
			}
			if !slices.Contains(item.EnableGroup, partner.ChannelGroup) && !slices.Contains(item.EnableGroup, "all") {
				continue
			}
			supply, hasSupply := model.GetCurrentSupplyPrice(name)
			price, set := prices[name]
			if !set {
				if !hasSupply {
					continue
				}
				priced, err := model.PricePartnerAtMargin(supply, partner.ModelMargin(name))
				if err != nil {
					common.SysError(common.LogText("partner price of %s for group %s not set: %s", name, groupName, err.Error()))
					continue
				}
				price = priced
				prices[name] = price
				changed = true
			}
			if _, own := ownMargins[name]; own {
				delete(ownMargins, name)
				changed = true
			}
			raised, raises, err := model.RaisePartnerPriceToFloor(price, partnerModelCosts(name, supply, hasSupply), partner.ModelFloor(name))
			if err != nil {
				common.SysError(common.LogText("partner price of %s for group %s not checked against its floor: %s", name, groupName, err.Error()))
				continue
			}
			if len(raises) == 0 {
				continue
			}
			prices[name] = raised
			changed = true
			notices = append(notices, partnerRaiseNotice(groupName, name, partner.ModelFloor(name), raises))
		}
		partner.Prices = prices
		if len(prices) == 0 {
			partner.Prices = nil
		}
		partner.Models = ownMargins
		if len(ownMargins) == 0 {
			partner.Models = nil
		}
		groups[groupName] = partner
	}
	return groups, notices, changed
}

// partnerModelCosts are what a model costs on each of its supply lines that
// can serve: the supply price its site price is built on, the usage price of
// each routed line, and for a fixed price the routed lines' costs per request.
func partnerModelCosts(modelName string, supply model.OnboardingMarkup, hasSupply bool) []model.OnboardingMarkup {
	var costs []model.OnboardingMarkup
	if hasSupply {
		costs = append(costs, model.OnboardingMarkup{BaseExpr: supply.BaseExpr, BasePrice: supply.BasePrice})
	}
	off := map[int]bool{}
	for _, line := range model.GetModelRoutes()[modelName].Lines {
		off[line.ChannelID] = line.Off
	}
	exprs := model.GetModelRouteCostExprs()[modelName]
	for _, channelID := range slices.Sorted(maps.Keys(exprs)) {
		if !off[channelID] {
			costs = append(costs, model.OnboardingMarkup{BaseExpr: exprs[channelID]})
		}
	}
	if hasSupply && supply.Fixed() {
		lineCosts := model.GetModelRouteCosts()[modelName]
		for _, channelID := range slices.Sorted(maps.Keys(lineCosts)) {
			if !off[channelID] && lineCosts[channelID] > 0 {
				costs = append(costs, model.OnboardingMarkup{BasePrice: lineCosts[channelID]})
			}
		}
	}
	return costs
}

// partnerRaiseNotice tells the admin which of a partner's prices went up to
// the floor, in the site's display currency.
func partnerRaiseNotice(group string, modelName string, floor float64, raises []model.PartnerPriceRaise) string {
	symbol := operation_setting.GetCurrencySymbol()
	rate := operation_setting.GetUsdToCurrencyRate(operation_setting.USDExchangeRate)
	lines := make([]string, 0, len(raises))
	for _, raise := range raises {
		scale, unit := rate, ""
		switch raise.Field {
		case "":
			unit = "/次"
		case "seconds", "input_video_seconds":
			unit = "/秒"
		case "image_count":
			unit = "/张"
		case "videos":
			unit = "/条"
		default:
			if strings.Contains(raise.Field, "token") {
				scale, unit = rate*1_000_000, "/百万 tokens"
			}
		}
		name := strings.TrimSpace(strings.Join([]string{raise.Tier, raise.Field}, " "))
		if name == "" {
			name = "price"
		}
		lines = append(lines, fmt.Sprintf("%s: %s%.4f → %s%.4f%s", name, symbol, raise.From*scale, symbol, raise.To*scale, unit))
	}
	return i18n.Translate(modelBreakerNoticeLanguage, i18n.MsgPartnerPriceRaised, map[string]any{
		"System":  common.SystemName,
		"Group":   group,
		"Model":   modelName,
		"Floor":   int(math.Round(floor * 100)),
		"Changes": strings.Join(lines, "；"),
	})
}
