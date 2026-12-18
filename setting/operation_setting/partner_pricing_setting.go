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

// PartnerPricing prices a large customer's group at a gross margin over the
// supply price of each model, instead of the site's prices.
type PartnerPricing struct {
	// Margin is the share of the customer's price kept as profit, from 0 to
	// MaxPartnerMargin: the price is the supply price / (1 - Margin).
	Margin float64 `json:"margin"`
	// ChannelGroup is the group whose channels the customer's keys use when
	// the key names no group, such as default: the customer shares the
	// site's supplier lines instead of needing channels of their own.
	ChannelGroup string `json:"channel_group"`
	// Models gives some models their own margin.
	Models map[string]float64 `json:"models,omitempty"`
	// StandardModels are left out of margin pricing: the customer pays the
	// standard price of the group whose channels serve them.
	StandardModels []string `json:"standard_models,omitempty"`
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
// rather than left at the standard price.
func (pricing PartnerPricing) PricesModel(modelName string) bool {
	for _, standard := range pricing.StandardModels {
		if standard == modelName {
			return false
		}
	}
	return true
}

// ModelMargin is the gross margin a model is priced at for this group.
func (pricing PartnerPricing) ModelMargin(modelName string) float64 {
	if margin, ok := pricing.Models[modelName]; ok {
		return margin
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
