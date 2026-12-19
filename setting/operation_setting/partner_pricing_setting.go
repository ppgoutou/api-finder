package operation_setting

import (
	"errors"
	"fmt"
	"math"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// MaxPartnerMargin bounds a gross margin: at 90% a price is ten times its
// supply price, so anything higher is a typing mistake.
const MaxPartnerMargin = 0.9

// PartnerPricingOptionKey is the option the margin-priced groups are saved in.
const PartnerPricingOptionKey = "partner_pricing_setting.groups"

// PartnerPricing prices a large customer's group by the supply price of each
// model, instead of the site's prices. Each model's price is set once, at the
// margin, and then kept: a lower supply price is not passed on. The margin
// stays as the floor the customer's price must earn over what the model
// costs; a price under it is raised to it.
type PartnerPricing struct {
	// Margin is the share of the customer's price kept as profit, from 0 to
	// MaxPartnerMargin: a model is first priced at its supply price /
	// (1 - Margin), and its price never earns less than Margin afterwards.
	Margin float64 `json:"margin"`
	// ChannelGroup is the group whose channels the customer's keys use when
	// the key names no group, such as default: the customer shares the
	// site's supplier lines instead of needing channels of their own.
	ChannelGroup string `json:"channel_group"`
	// Models gives some models their own margin. Only a price not set yet
	// reads it; a model priced at it drops out of the map.
	Models map[string]float64 `json:"models,omitempty"`
	// Prices are the prices the customer pays, set once for each model.
	Prices map[string]PartnerPrice `json:"prices,omitempty"`
	// StandardModels are left out of margin pricing: the customer pays the
	// standard price of the group whose channels serve them.
	StandardModels []string `json:"standard_models,omitempty"`
	// StandardByDefault charges the standard price for every model without
	// a price or a margin of its own, models added later included: only the
	// models given one are priced for the partner.
	StandardByDefault bool `json:"standard_by_default,omitempty"`
	// Floors gives some models their own minimum margin, in place of
	// Margin: the floor their price must keep over their cost.
	Floors map[string]float64 `json:"floors,omitempty"`
}

// PartnerPrice is one model's price for a partner, in the shape of a model's
// markup: the price set at the margin (a usage expression or a fixed price
// per request), and the amounts the admin changed tiers or the fixed price by
// since. Amounts are in USD per unit, before any group ratio.
type PartnerPrice struct {
	BaseExpr   string                      `json:"base_expr,omitempty"`
	BasePrice  float64                     `json:"base_price,omitempty"`
	Tiers      map[string]PartnerTierPrice `json:"tiers,omitempty"`
	PerRequest float64                     `json:"per_request,omitempty"`
}

// PartnerTierPrice is what the admin changed one tier's unit price by: USD
// per unit of Field, or per second of a token-priced tier, which
// TokensPerSecond converts.
type PartnerTierPrice struct {
	Field           string  `json:"field"`
	PerSecond       float64 `json:"per_second"`
	TokensPerSecond float64 `json:"tokens_per_second,omitempty"`
}

// PartnerPricingSetting holds the margin-priced partner groups by name.
// Groups not listed keep their usual group-ratio pricing and channels.
type PartnerPricingSetting struct {
	Groups map[string]PartnerPricing `json:"groups"`
}

var partnerPricingSetting = PartnerPricingSetting{Groups: map[string]PartnerPricing{}}

func init() {
	config.GlobalConfig.Register("partner_pricing_setting", &partnerPricingSetting)
}

func GetPartnerPricingSetting() *PartnerPricingSetting {
	return &partnerPricingSetting
}

// GetPartnerPricing returns the margin pricing of a user group, if it has one.
func GetPartnerPricing(group string) (PartnerPricing, bool) {
	if group == "" {
		return PartnerPricing{}, false
	}
	pricing, ok := partnerPricingSetting.Groups[group]
	return pricing, ok
}

// PartnerChannelGroup is the group whose channels serve requests made in
// group: for a margin-priced partner group the group it shares the site's
// supplier lines with, since the partner group has no channels of its own;
// any other group is its own.
func PartnerChannelGroup(group string) string {
	if pricing, ok := GetPartnerPricing(group); ok {
		return pricing.ChannelGroup
	}
	return group
}

// PricesModel tells whether a model is priced at a margin for this group,
// rather than left at the standard price. With StandardByDefault only the
// models given a price or a margin of their own are.
func (pricing PartnerPricing) PricesModel(modelName string) bool {
	for _, standard := range pricing.StandardModels {
		if standard == modelName {
			return false
		}
	}
	if !pricing.StandardByDefault {
		return true
	}
	if _, priced := pricing.Prices[modelName]; priced {
		return true
	}
	_, ownMargin := pricing.Models[modelName]
	return ownMargin
}

// ModelMargin is the gross margin a model is first priced at for this group:
// its own margin, else its own floor, else the group's margin.
func (pricing PartnerPricing) ModelMargin(modelName string) float64 {
	if margin, ok := pricing.Models[modelName]; ok {
		return margin
	}
	return pricing.ModelFloor(modelName)
}

// ModelFloor is the minimum margin a model's price must keep for this group:
// its own floor, else the group's margin.
func (pricing PartnerPricing) ModelFloor(modelName string) float64 {
	if floor, ok := pricing.Floors[modelName]; ok {
		return floor
	}
	return pricing.Margin
}

// ValidatePartnerPricing checks margin-priced groups before they are saved.
// groupExists tells whether a group has a group ratio; pairedGroups are the
// groups in VIP pairs, which a top-up would move users out of.
func ValidatePartnerPricing(groups map[string]PartnerPricing, groupExists func(string) bool, pairedGroups []string) error {
	for name, pricing := range groups {
		if strings.TrimSpace(name) == "" || name != strings.TrimSpace(name) {
			return errors.New("group name is required")
		}
		if err := validateMargin(pricing.Margin); err != nil {
			return fmt.Errorf("group %s: %w", name, err)
		}
		for modelName, margin := range pricing.Models {
			if err := validateMargin(margin); err != nil {
				return fmt.Errorf("group %s, model %s: %w", name, modelName, err)
			}
		}
		for modelName, floor := range pricing.Floors {
			if err := validateMargin(floor); err != nil {
				return fmt.Errorf("group %s, model %s minimum margin: %w", name, modelName, err)
			}
		}
		for modelName, price := range pricing.Prices {
			if strings.TrimSpace(modelName) == "" {
				return fmt.Errorf("group %s: a priced model has no name", name)
			}
			if (price.BaseExpr == "") == (price.BasePrice == 0) {
				return fmt.Errorf("group %s, model %s: a price needs either an expression or a fixed price", name, modelName)
			}
			if math.IsNaN(price.BasePrice) || math.IsInf(price.BasePrice, 0) || price.BasePrice < 0 {
				return fmt.Errorf("group %s, model %s: the price must be above 0", name, modelName)
			}
		}
		for _, modelName := range pricing.StandardModels {
			if strings.TrimSpace(modelName) == "" {
				return fmt.Errorf("group %s: a standard-price model has no name", name)
			}
		}
		if pricing.ChannelGroup == "" || pricing.ChannelGroup == name || !groupExists(pricing.ChannelGroup) {
			return fmt.Errorf("group %s: choose another existing group whose channels it uses", name)
		}
		for _, paired := range pairedGroups {
			if paired == name {
				return fmt.Errorf("group %s is in a VIP group pair", name)
			}
		}
	}
	return nil
}

func validateMargin(margin float64) error {
	if math.IsNaN(margin) || margin < 0 || margin > MaxPartnerMargin {
		return fmt.Errorf("margin must be from 0%% to %.0f%%", MaxPartnerMargin*100)
	}
	return nil
}
