package controller

import (
	"errors"
	"fmt"
	"maps"
	"math"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

// onboardingCostRiseNotifiedOption keeps, per supplier line whose cost rose
// and is not handled yet, the supplier row the Feishu notice was sent for, so
// each rise is announced once.
const onboardingCostRiseNotifiedOption = "OnboardingUpstreamCostRiseNotified"

// onboardingGoneNotifiedOption keeps the serving supplier lines whose model
// the supplier's list dropped and that were announced, so each is announced
// once; a line handled or listed again leaves it.
const onboardingGoneNotifiedOption = "OnboardingUpstreamGoneNotified"

// onboardingCardLinesPausedOption keeps the lines of video card models this
// check paused because the supplier's list dropped the model, keyed like the
// notified lines. Such a line is handled, and is opened again by the check
// once the supplier lists the model.
const onboardingCardLinesPausedOption = "OnboardingCardLinesPaused"

// What the check did by itself for a gone line of a video card model.
const (
	goneLinePaused       = "paused"
	goneModelUnavailable = "unavailable"
)

func goneLineKey(channelID int, modelName string) string {
	return strconv.Itoa(channelID) + "\x00" + modelName
}

// upstreamGoneLine is a serving supplier line whose model the supplier's
// latest list no longer has. Nothing is changed for it: the admin syncs or
// takes it down on the prices page.
type upstreamGoneLine struct {
	ModelName   string `json:"model_name"`
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	// OtherLines counts the model's other serving lines still listed.
	OtherLines int `json:"other_lines"`
	// Auto is what the check did by itself, for a video card model only.
	Auto string `json:"auto,omitempty"`
}

// upstreamCostRise is a serving supplier line that costs more than when it
// was last handled, while its price kept its shape. Nothing is changed for
// it: the admin reviews it on the prices page.
type upstreamCostRise struct {
	ModelName   string `json:"model_name"`
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	// MaxRise is the largest rise of one unit price, 0.1 for 10%.
	MaxRise float64 `json:"max_rise"`
}

// upstreamCostMove compares a line's handled cost with its latest one. It
// reports ok only when the two differ in their amounts alone: the same fixed
// price, or expressions of the same shape. down and up say whether any unit
// price fell or rose; maxRise is the largest relative rise.
func upstreamCostMove(baseline, latest model.PricingValues) (down, up bool, maxRise float64, ok bool) {
	if len(baseline) == 0 || len(latest) == 0 || !slices.Equal(slices.Sorted(maps.Keys(baseline)), slices.Sorted(maps.Keys(latest))) {
		return false, false, 0, false
	}
	for key, value := range baseline {
		if key != "billing_setting.billing_expr" && key != "ModelPrice" && !reflect.DeepEqual(value, latest[key]) {
			return false, false, 0, false
		}
	}
	compare := func(before, after decimal.Decimal) {
		switch after.Cmp(before) {
		case -1:
			down = true
		case 1:
			up = true
			if before.IsPositive() {
				maxRise = max(maxRise, after.Sub(before).Div(before).InexactFloat64())
			}
		}
	}
	beforeExpr, _ := baseline["billing_setting.billing_expr"].(string)
	afterExpr, _ := latest["billing_setting.billing_expr"].(string)
	if beforeExpr == "" && afterExpr == "" {
		before, after := supplierFixedPrice(baseline), supplierFixedPrice(latest)
		if before == 0 || after == 0 {
			return false, false, 0, false
		}
		compare(decimal.NewFromFloat(before), decimal.NewFromFloat(after))
		return down, up, maxRise, true
	}
	beforeShape, err := billingexpr.PriceShape(beforeExpr)
	if err != nil {
		return false, false, 0, false
	}
	if afterShape, err := billingexpr.PriceShape(afterExpr); err != nil || afterShape != beforeShape {
		return false, false, 0, false
	}
	beforePrices, err := billingexpr.TierTermPrices(beforeExpr)
	if err != nil {
		return false, false, 0, false
	}
	afterPrices, err := billingexpr.TierTermPrices(afterExpr)
	if err != nil || len(afterPrices) != len(beforePrices) {
		return false, false, 0, false
	}
	for tier, prices := range beforePrices {
		if len(afterPrices[tier]) != len(prices) {
			return false, false, 0, false
		}
		for key, before := range prices {
			after, listed := afterPrices[tier][key]
			if !listed {
				return false, false, 0, false
			}
			compare(before, after)
		}
	}
	return down, up, maxRise, true
}

// upstreamCostRises lists the serving lines whose cost rose and is not
// handled yet, in model then channel order.
func upstreamCostRises(lines map[string][]upstreamModelLine) []upstreamCostRise {
	rises := make([]upstreamCostRise, 0)
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		for _, line := range lines[name] {
			if !line.Serving {
				continue
			}
			_, up, maxRise, ok := upstreamCostMove(line.Baseline, line.Latest)
			if ok && up {
				rises = append(rises, upstreamCostRise{ModelName: name, ChannelID: line.ChannelID, ChannelName: line.ChannelName, MaxRise: maxRise})
			}
		}
	}
	return rises
}

// upstreamGoneLines lists the serving lines whose model the supplier's latest
// list dropped and that wait for review, in model then channel order. A
// channel whose latest list is empty is left out: that reads as a broken
// list rather than every model taken down.
func upstreamGoneLines(lines map[string][]upstreamModelLine, snapshots map[string]upstreamPriceSnapshot) []upstreamGoneLine {
	gone := make([]upstreamGoneLine, 0)
	autoPaused := readOnboardingOption[map[string]string](onboardingCardLinesPausedOption)
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		listed := 0
		for _, line := range lines[name] {
			if line.Serving && !line.Gone {
				listed++
			}
		}
		for _, line := range lines[name] {
			if !line.Serving || !line.Gone || len(snapshots[strconv.Itoa(line.ChannelID)].Latest) == 0 {
				continue
			}
			if autoPaused[goneLineKey(line.ChannelID, name)] != "" {
				continue
			}
			gone = append(gone, upstreamGoneLine{ModelName: name, ChannelID: line.ChannelID, ChannelName: line.ChannelName, OtherLines: listed})
		}
	}
	return gone
}

// setModelLineOff pauses or opens one line of a model's route.
func setModelLineOff(name string, channelID int, off bool) error {
	route := model.GetModelRoutes()[name]
	at := slices.IndexFunc(route.Lines, func(line model.ModelRouteLine) bool { return line.ChannelID == channelID })
	switch {
	case at >= 0:
		route.Lines = slices.Clone(route.Lines)
		route.Lines[at].Off, route.Lines[at].ResumeWhenHealthy = off, false
	case off:
		route.Lines = append(slices.Clone(route.Lines), model.ModelRouteLine{ChannelID: channelID, Off: true})
	default:
		return nil
	}
	return saveModelRoute(name, route)
}

// handleGoneCardLines acts by itself on the gone lines of video card models,
// which come and go too often to wait for review. While another listed line
// serves the model, the gone line is paused, and opened again once the
// supplier lists the model. A model that lost its only line is marked
// temporarily unavailable, which the check lifts the same way. It returns
// gone with what was done on each line; other models are left for review.
func handleGoneCardLines(gone []upstreamGoneLine, lines map[string][]upstreamModelLine) []upstreamGoneLine {
	paused := readOnboardingOption[map[string]string](onboardingCardLinesPausedOption)
	if paused == nil {
		paused = map[string]string{}
	}
	before := maps.Clone(paused)
	for key := range before {
		id, name, _ := strings.Cut(key, "\x00")
		channelID, _ := strconv.Atoi(id)
		at := slices.IndexFunc(lines[name], func(line upstreamModelLine) bool { return line.ChannelID == channelID && line.Serving })
		if at >= 0 && lines[name][at].Gone {
			continue
		}
		if at >= 0 {
			if err := setModelLineOff(name, channelID, false); err != nil {
				common.SysError(common.LogText("model %s: failed to open the line on channel %d again: %s", name, channelID, err.Error()))
				continue
			}
			common.SysLog(common.LogText("model %s: the supplier lists it again, the line on channel %d is open", name, channelID))
		}
		delete(paused, key)
	}
	pool := operation_setting.GetVideoCardSetting().Pool
	for i := range gone {
		line := &gone[i]
		if _, pooled := pool[line.ModelName]; !pooled {
			continue
		}
		if line.OtherLines > 0 {
			if err := setModelLineOff(line.ModelName, line.ChannelID, true); err != nil {
				common.SysError(common.LogText("model %s: failed to pause the line on channel %d: %s", line.ModelName, line.ChannelID, err.Error()))
				continue
			}
			paused[goneLineKey(line.ChannelID, line.ModelName)] = "1"
			line.Auto = goneLinePaused
			continue
		}
		var listed int64
		err := model.DB.Model(&model.Model{}).Where("model_name = ? AND status = ?", line.ModelName, model.ModelStatusEnabled).Count(&listed).Error
		if err == nil && listed > 0 {
			err = model.SetModelOutOfStock(line.ModelName, upstreamUnavailableReason)
		}
		if err != nil {
			common.SysError(common.LogText("model %s: failed to mark it unavailable after its only line was dropped: %s", line.ModelName, err.Error()))
			continue
		}
		if listed > 0 {
			service.ClearModelBreaker(line.ModelName)
			line.Auto = goneModelUnavailable
		}
	}
	if !maps.Equal(before, paused) {
		if err := writeOnboardingOption(onboardingCardLinesPausedOption, paused); err != nil {
			common.SysError(common.LogText("failed to save the paused lines of video card models: %s", err.Error()))
		}
	}
	return gone
}

// lowerUpstreamCosts handles every serving line whose cost only fell, so
// customers keep paying what they paid. On the line the model's price is
// built on, the markup grows by what the cost fell; another line only costs
// less, which its margin shows. Either way the line's latest row becomes the
// handled one. Models in skip, priced by this check, are left alone. It
// returns the lowered lines as "model (channel)".
func lowerUpstreamCosts(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot, skip []string) []string {
	lines := upstreamModelLines(rows, snapshots, nil)
	prices := upstreamModelPrices(rows, snapshots)
	lowered := make([]string, 0)
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		if slices.Contains(skip, name) {
			continue
		}
		for _, line := range lines[name] {
			if !line.Serving {
				continue
			}
			down, up, _, ok := upstreamCostMove(line.Baseline, line.Latest)
			if !ok || !down || up {
				continue
			}
			if basis := prices[name]; basis.ChannelID == line.ChannelID && !basis.pending {
				if err := keepSalePrice(name, line); err != nil {
					common.SysLog(common.LogText("model %s: supplier cost fell on channel %d but the sale price could not be kept: %s", name, line.ChannelID, err.Error()))
					continue
				}
			}
			key := strconv.Itoa(line.ChannelID)
			snapshot := snapshots[key]
			snapshot.Baseline[name] = snapshot.Latest[name]
			snapshots[key] = snapshot
			lowered = append(lowered, fmt.Sprintf("%s (%s)", name, line.ChannelName))
		}
	}
	if len(lowered) > 0 {
		common.SysLog(common.LogText("supplier costs fell, sale prices kept: %s", strings.Join(lowered, ", ")))
	}
	return lowered
}

// followCardModelCosts handles the cost rises of the models sold for video
// cards alone. Nobody pays their wallet price, so there is nothing to decide:
// on the line the price is built on, it is composed again from the latest
// supplier price and the saved markup; another line only costs more. Either
// way the line's latest row becomes the handled one. A price that cannot be
// composed waits for review like any other. Models in skip, priced by this
// check, are left alone. It returns the rises it handled, for the notice that
// tells what the cards keep at the new cost.
func followCardModelCosts(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot, skip []string) []upstreamCostRise {
	cards := operation_setting.GetVideoCardSetting()
	lines := upstreamModelLines(rows, snapshots, nil)
	prices := upstreamModelPrices(rows, snapshots)
	followed := make([]upstreamCostRise, 0)
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		if !cards.SoldForCardsAlone(name) || slices.Contains(skip, name) {
			continue
		}
		for _, line := range lines[name] {
			if !line.Serving {
				continue
			}
			_, up, maxRise, ok := upstreamCostMove(line.Baseline, line.Latest)
			if !ok || !up {
				continue
			}
			if basis := prices[name]; basis.ChannelID == line.ChannelID && !basis.pending {
				local, err := model.GetModelPricingSnapshot([]string{name})
				var pricing model.PricingValues
				var markup *onboardingMarkup
				if err == nil {
					pricing, markup, err = markedUpPricing(name, line.Latest, nil)
				}
				if err == nil {
					err = applyUpstreamModelPrice(name, local.Entries[0], pricing)
				}
				if err == nil && markup != nil {
					markup.ChannelID = line.ChannelID
					err = saveOnboardingMarkup(name, markup)
				}
				if err != nil {
					common.SysLog(common.LogText("card model %s: supplier cost rose on channel %d but its price could not follow: %s", name, line.ChannelID, err.Error()))
					continue
				}
			}
			key := strconv.Itoa(line.ChannelID)
			snapshot := snapshots[key]
			snapshot.Baseline[name] = snapshot.Latest[name]
			snapshots[key] = snapshot
			followed = append(followed, upstreamCostRise{ModelName: name, ChannelID: line.ChannelID, ChannelName: line.ChannelName, MaxRise: maxRise})
		}
	}
	if len(followed) > 0 {
		names := make([]string, 0, len(followed))
		for _, rise := range followed {
			names = append(names, fmt.Sprintf("%s (%s)", rise.ModelName, rise.ChannelName))
		}
		common.SysLog(common.LogText("supplier costs rose on card models, prices followed: %s", strings.Join(names, ", ")))
	}
	return followed
}

// keepSalePrice moves a model's price onto the latest supplier price of the
// line it is built on, with the markup raised so every unit price customers
// pay stays the same. It refuses a price that is not the line's handled
// supplier price plus the saved markup, such as one edited by hand.
func keepSalePrice(name string, line upstreamModelLine) error {
	local, err := model.GetModelPricingSnapshot([]string{name})
	if err != nil {
		return err
	}
	entry := local.Entries[0]
	charged := chargedModelPricing(entry.Configured)
	markup, marked := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)[name]
	// A price set by hand as multiples of the supplier's base holds no cost
	// to rewrite: customers keep paying it as it is.
	if _, byRatio := supplierBaseRatio(charged, line.Baseline, line.Latest); byRatio && !marked {
		return nil
	}
	factor := markupPriceFactor()
	var replace onboardingMarkup
	if latestPrice := supplierFixedPrice(line.Latest); latestPrice > 0 {
		chargedPrice := supplierFixedPrice(charged)
		basePrice := supplierFixedPrice(line.Baseline)
		builtOn := sameAmount(chargedPrice, basePrice)
		if marked {
			composed, err := model.ComposeMarkupPrice(markup, factor)
			builtOn = err == nil && sameAmount(markup.BasePrice, basePrice) && sameAmount(composed, chargedPrice)
		}
		if chargedPrice == 0 || !builtOn {
			return errors.New("the charged price is not built on the handled supplier price")
		}
		replace.PerRequest = decimal.NewFromFloat(chargedPrice).Sub(decimal.NewFromFloat(latestPrice)).Mul(factor).Round(10).InexactFloat64()
	} else {
		chargedExpr, _ := charged["billing_setting.billing_expr"].(string)
		baseExpr, _ := line.Baseline["billing_setting.billing_expr"].(string)
		latestExpr, _ := line.Latest["billing_setting.billing_expr"].(string)
		builtOn := chargedExpr == baseExpr
		if marked {
			composed, err := model.ComposeMarkupExpr(markup, factor)
			builtOn = err == nil && markup.BaseExpr == baseExpr && composed == chargedExpr
		}
		if chargedExpr == "" || !builtOn {
			return errors.New("the charged price is not built on the handled supplier price")
		}
		basePrices, err := billingexpr.TierTermPrices(baseExpr)
		if err != nil {
			return err
		}
		latestPrices, err := billingexpr.TierTermPrices(latestExpr)
		if err != nil {
			return err
		}
		var schema map[string]jsplugin.UsageFieldSchema
		if plugin, ok := jsplugin.DefaultRegistry.Generation().GetByModel(name); ok {
			schema, _ = plugin.Meta.UsageForModel(name)
		}
		replace.Tiers = make(map[string]tierMarkup)
		for tier, unitPrices := range latestPrices {
			// A tier markup raises every field it names by one amount, so
			// what fell must be one amount on the fields of one markup.
			fieldFell := make(map[string]decimal.Decimal)
			for key, latestPrice := range unitPrices {
				for field := range strings.SplitSeq(key, "+") {
					fieldFell[field] = basePrices[tier][key].Sub(latestPrice)
				}
			}
			amount, hasSaved := markup.Tiers[tier]
			if !hasSaved {
				moved := make([]string, 0, len(fieldFell))
				for field, value := range fieldFell {
					if !value.IsZero() {
						moved = append(moved, field)
					}
				}
				if len(moved) == 0 {
					continue
				}
				slices.Sort(moved)
				amount.Field = strings.Join(moved, "+")
				if schema[strings.Split(amount.Field, "+")[0]].Unit == "token" {
					return fmt.Errorf("tier %q is priced in tokens and has no markup telling its tokens per second", tier)
				}
			}
			fields := strings.Split(amount.Field, "+")
			fell, listed := fieldFell[fields[0]]
			for _, field := range fields {
				if value, ok := fieldFell[field]; !ok || !value.Equal(fell) {
					listed = false
				}
			}
			for field, value := range fieldFell {
				if !value.IsZero() && !slices.Contains(fields, field) {
					listed = false
				}
			}
			if !listed {
				return fmt.Errorf("tier %q fell by amounts one markup cannot hold", tier)
			}
			// A markup is in dollars per second, which a token tier turns
			// into a per-token price through its tokens per second.
			raise := fell.Mul(factor)
			if amount.TokensPerSecond > 0 {
				raise = raise.Mul(decimal.NewFromFloat(amount.TokensPerSecond))
			}
			amount.PerSecond = decimal.NewFromFloat(amount.PerSecond).Add(raise).Round(10).InexactFloat64()
			if amount.PerSecond != 0 {
				replace.Tiers[tier] = amount
			}
		}
	}
	pricing, next, err := markedUpPricing(name, line.Latest, &replace)
	if err != nil {
		return err
	}
	if !sameSalePrice(charged, pricing) {
		return errors.New("the new markup would change the sale price")
	}
	if err := applyUpstreamModelPrice(name, entry, pricing); err != nil {
		return err
	}
	next.ChannelID = line.ChannelID
	return saveOnboardingMarkup(name, next)
}

// sameAmount compares two prices up to the rounding a recomposed markup
// leaves behind.
func sameAmount(a, b float64) bool {
	return math.Abs(a-b) <= 1e-9+1e-7*math.Abs(b)
}

// sameSalePrice reports whether two charged prices charge the same: equal
// fixed prices, or expressions of the same shape with equal unit prices.
func sameSalePrice(current, next model.PricingValues) bool {
	currentExpr, _ := current["billing_setting.billing_expr"].(string)
	nextExpr, _ := next["billing_setting.billing_expr"].(string)
	if currentExpr == "" || nextExpr == "" {
		return currentExpr == nextExpr && sameAmount(supplierFixedPrice(next), supplierFixedPrice(current))
	}
	currentShape, err := billingexpr.PriceShape(currentExpr)
	if err != nil {
		return false
	}
	if nextShape, err := billingexpr.PriceShape(nextExpr); err != nil || nextShape != currentShape {
		return false
	}
	currentPrices, err := billingexpr.TierTermPrices(currentExpr)
	if err != nil {
		return false
	}
	nextPrices, err := billingexpr.TierTermPrices(nextExpr)
	if err != nil || len(nextPrices) != len(currentPrices) {
		return false
	}
	for tier, prices := range currentPrices {
		if len(nextPrices[tier]) != len(prices) {
			return false
		}
		for key, price := range prices {
			nextPrice, listed := nextPrices[tier][key]
			if !listed || !sameAmount(nextPrice.InexactFloat64(), price.InexactFloat64()) {
				return false
			}
		}
	}
	return true
}

// notifyUpstreamCostRises sends one Feishu message, through the balance
// alert bot, for the rises not announced yet, and forgets rises that were
// handled. Without a bot nothing is recorded, so the rises are announced
// once one is set.
func notifyUpstreamCostRises(rises []upstreamCostRise, snapshots map[string]upstreamPriceSnapshot) {
	bot := system_setting.GetBalanceAlertSettings()
	if strings.TrimSpace(bot.FeishuWebhookURL) == "" {
		return
	}
	notified := readOnboardingOption[map[string]string](onboardingCostRiseNotifiedOption)
	current := make(map[string]string, len(rises))
	cardCosts := &diagnosisInput{Costs: model.GetModelRouteCosts(), Exprs: model.GetModelRouteCostExprs()}
	var text strings.Builder
	fresh := 0
	for _, rise := range rises {
		key := strconv.Itoa(rise.ChannelID) + "\x00" + rise.ModelName
		row, err := common.Marshal(snapshots[strconv.Itoa(rise.ChannelID)].Latest[rise.ModelName])
		if err != nil {
			continue
		}
		current[key] = string(row)
		if notified[key] == string(row) {
			continue
		}
		fresh++
		line, params := i18n.MsgUpstreamCostRiseLine, map[string]any{
			"Model":   rise.ModelName,
			"Channel": rise.ChannelName,
			"Percent": strconv.FormatFloat(math.Round(rise.MaxRise*1000)/10, 'f', -1, 64),
		}
		// A model sold for video cards alone has no price to raise: the
		// notice gives what its cards keep at the new cost.
		if margins := cardCosts.cardMargins(rise.ModelName, rise.ChannelID); len(margins) > 0 && operation_setting.GetVideoCardSetting().SoldForCardsAlone(rise.ModelName) {
			line = i18n.MsgUpstreamCostRiseLineCards
			params["Margin"] = strconv.FormatFloat(math.Round(margins[len(margins)-1].Margin*1000)/10, 'f', -1, 64)
			params["Floor"] = strconv.FormatFloat(math.Round(model.VideoCardMinMargin(rise.ModelName)*1000)/10, 'f', -1, 64)
		}
		text.WriteString("\n")
		text.WriteString(i18n.Translate(balanceAlertLanguage, line, params))
	}
	if maps.Equal(current, notified) {
		return
	}
	if err := writeOnboardingOption(onboardingCostRiseNotifiedOption, current); err != nil {
		common.SysError(common.LogText("failed to save the notified supplier cost rises: %s", err.Error()))
		return
	}
	if fresh == 0 {
		return
	}
	message := i18n.Translate(balanceAlertLanguage, i18n.MsgUpstreamCostRise, map[string]any{
		"System": common.SystemName,
		"Count":  fresh,
		"Lines":  strings.TrimPrefix(text.String(), "\n"),
	})
	gopool.Go(func() {
		if err := service.SendFeishuText(bot.FeishuWebhookURL, bot.FeishuSignSecret, message); err != nil {
			common.SysLog(common.LogText("failed to send the supplier cost rise notice: %s", err.Error()))
		}
	})
}

// upstreamGoneNotice builds the Feishu message for the gone lines missing
// from notified, and the lines to record as notified next. The message is
// empty when every line was announced before. urgent is set when a gone line
// was a model's only line, so its customers' requests fail: that message is
// sent at once, the others go into the run digest.
func upstreamGoneNotice(gone []upstreamGoneLine, notified map[string]string) (message string, urgent bool, current map[string]string) {
	current = make(map[string]string, len(gone))
	var text strings.Builder
	fresh := 0
	for _, line := range gone {
		key := goneLineKey(line.ChannelID, line.ModelName)
		current[key] = "1"
		if notified[key] != "" {
			continue
		}
		fresh++
		lineKey := i18n.MsgUpstreamGoneOnlyLine
		switch {
		case line.Auto == goneLinePaused:
			lineKey = i18n.MsgUpstreamGoneCardPaused
		case line.Auto == goneModelUnavailable:
			lineKey, urgent = i18n.MsgUpstreamGoneCardUnavailable, true
		case line.OtherLines > 0:
			lineKey = i18n.MsgUpstreamGoneBackupLine
		default:
			urgent = true
		}
		text.WriteString("\n")
		text.WriteString(i18n.Translate(balanceAlertLanguage, lineKey, map[string]any{
			"Model":   line.ModelName,
			"Channel": line.ChannelName,
			"Count":   line.OtherLines,
		}))
	}
	if fresh == 0 {
		return "", false, current
	}
	key := i18n.MsgUpstreamGoneDigest
	if urgent {
		key = i18n.MsgUpstreamGone
	}
	return i18n.Translate(balanceAlertLanguage, key, map[string]any{
		"System": common.SystemName,
		"Count":  fresh,
		"Lines":  strings.TrimPrefix(text.String(), "\n"),
	}), urgent, current
}

// notifyUpstreamGoneLines sends one Feishu message, through the balance
// alert bot, for the gone lines not announced yet, and forgets lines that
// were handled or are listed again. Without a bot nothing is recorded, so
// the lines are announced once one is set.
func notifyUpstreamGoneLines(gone []upstreamGoneLine) {
	bot := system_setting.GetBalanceAlertSettings()
	if strings.TrimSpace(bot.FeishuWebhookURL) == "" {
		return
	}
	notified := readOnboardingOption[map[string]string](onboardingGoneNotifiedOption)
	message, urgent, current := upstreamGoneNotice(gone, notified)
	if maps.Equal(current, notified) {
		return
	}
	if err := writeOnboardingOption(onboardingGoneNotifiedOption, current); err != nil {
		common.SysError(common.LogText("failed to save the notified supplier lines gone from the price list: %s", err.Error()))
		return
	}
	if message == "" {
		return
	}
	if !urgent {
		service.AddFeishuDigestNote(message)
		return
	}
	service.NotifyFeishu("supplier gone line notice", message)
}

// GetUpstreamCostRises lists the supplier lines whose cost rose and the
// serving lines the supplier's list dropped, both waiting for review. models
// names every model with a line to review, those and the ones whose supplier
// price changed some other way; the admin sidebar shows how many they are.
func GetUpstreamCostRises(c *gin.Context) {
	channels, err := upstreamPriceChannels()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	snapshots := readOnboardingOption[map[string]upstreamPriceSnapshot](onboardingPriceSnapshotOption)
	rows := upstreamPriceChannelRows(channels)
	// Read as the price report reads them: lines set up since the last check
	// start from their latest price.
	changes := make([]upstreamPriceChange, 0)
	for _, row := range rows {
		key := strconv.Itoa(row.ID)
		snapshot := snapshots[key]
		if snapshot.LatestTime != 0 {
			snapshot.adoptServedLines(row.models)
			snapshots[key] = snapshot
		}
		changes = append(changes, snapshotChanges(row, snapshot)...)
	}
	lines := upstreamModelLines(rows, snapshots, changes)
	rises := upstreamCostRises(lines)
	gone := upstreamGoneLines(lines, snapshots)
	models := make([]string, 0, len(rises)+len(gone))
	// Any other change of a serving line waits for review as well; the check
	// prices the models sold for video cards alone by itself.
	cards := operation_setting.GetVideoCardSetting()
	for _, name := range slices.Sorted(maps.Keys(lines)) {
		changed := slices.ContainsFunc(lines[name], func(line upstreamModelLine) bool { return line.Serving && line.Changed && !line.Gone })
		if changed && !cards.SoldForCardsAlone(name) {
			models = append(models, name)
		}
	}
	for _, rise := range rises {
		if !slices.Contains(models, rise.ModelName) {
			models = append(models, rise.ModelName)
		}
	}
	for _, line := range gone {
		if !slices.Contains(models, line.ModelName) {
			models = append(models, line.ModelName)
		}
	}
	common.ApiSuccess(c, gin.H{"rises": rises, "gone": gone, "models": models})
}
