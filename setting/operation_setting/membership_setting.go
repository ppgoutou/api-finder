package operation_setting

import (
	"maps"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/setting/config"
)

// MembershipSetting moves users from a standard group to its VIP group once
// their paid top-ups reach either threshold. Thresholds are in USD of
// credited quota; a threshold of 0 disables that rule.
type MembershipSetting struct {
	Enabled   bool   `json:"enabled"`
	BaseGroup string `json:"base_group"`
	VipGroup  string `json:"vip_group"`
	// ExtraGroupPairs maps further standard groups to their own VIP groups,
	// such as overseas users to an overseas VIP group.
	ExtraGroupPairs     map[string]string `json:"extra_group_pairs"`
	TotalTopUpUSD       float64           `json:"total_topup_usd"`
	SingleTopUpUSD      float64           `json:"single_topup_usd"`
	DowngradeOnReversal bool              `json:"downgrade_on_reversal"`
	// VipSupportTelegram is the Telegram handle (without @) shown to VIP
	// users for round-the-clock support; empty falls back to the site's
	// regular support account.
	VipSupportTelegram string `json:"vip_support_telegram"`
	// StandardConcurrency and VipConcurrency are the rough numbers of
	// generation tasks each tier can run at once, shown on the VIP pages;
	// 0 hides the row. They describe the request limits, not enforce them.
	StandardConcurrency int `json:"standard_concurrency"`
	VipConcurrency      int `json:"vip_concurrency"`
	// PartnerGroups lists, comma-separated, the groups of large customers who
	// buy at a negotiated price set on their group. Users in them get no
	// promotion: no invitation rebate either way, no top-up bonus or
	// discount, no welcome gift and no check-in reward. These groups must stay
	// out of the VIP pairs so a top-up never moves such a user off that price.
	PartnerGroups string `json:"partner_groups"`
}

var membershipSetting = MembershipSetting{
	Enabled:             true,
	BaseGroup:           "default",
	VipGroup:            "vip",
	TotalTopUpUSD:       1000,
	SingleTopUpUSD:      500,
	DowngradeOnReversal: true,
	StandardConcurrency: 10,
	VipConcurrency:      100,
}

func init() {
	config.GlobalConfig.Register("membership_setting", &membershipSetting)
}

func GetMembershipSetting() *MembershipSetting {
	return &membershipSetting
}

// MembershipGroupPair is a standard group and the VIP group its users move to.
type MembershipGroupPair struct {
	Base string
	Vip  string
}

// GroupPairs lists the standard-to-VIP group pairs: the main pair first, then
// the extra pairs by standard group name. A pair is skipped when a group is
// empty, both groups are the same, or one of its groups already belongs to an
// earlier pair, so every group maps one way only.
func (s *MembershipSetting) GroupPairs() []MembershipGroupPair {
	pairs := []MembershipGroupPair{{Base: s.BaseGroup, Vip: s.VipGroup}}
	bases := make([]string, 0, len(s.ExtraGroupPairs))
	for base := range s.ExtraGroupPairs {
		bases = append(bases, base)
	}
	slices.Sort(bases)
	for _, base := range bases {
		pairs = append(pairs, MembershipGroupPair{Base: base, Vip: s.ExtraGroupPairs[base]})
	}

	used := make(map[string]bool)
	valid := make([]MembershipGroupPair, 0, len(pairs))
	for _, pair := range pairs {
		if pair.Base == "" || pair.Vip == "" || pair.Base == pair.Vip || used[pair.Base] || used[pair.Vip] {
			continue
		}
		used[pair.Base] = true
		used[pair.Vip] = true
		valid = append(valid, pair)
	}
	return valid
}

// PartnerGroupList returns the partner groups, trimmed, without empties.
func (s *MembershipSetting) PartnerGroupList() []string {
	var groups []string
	for group := range strings.SplitSeq(s.PartnerGroups, ",") {
		if group = strings.TrimSpace(group); group != "" && !slices.Contains(groups, group) {
			groups = append(groups, group)
		}
	}
	return groups
}

// AllPartnerGroups lists every group IsPartnerGroup reports: the listed
// partner groups, then the margin-priced ones by name.
func (s *MembershipSetting) AllPartnerGroups() []string {
	groups := s.PartnerGroupList()
	for _, group := range slices.Sorted(maps.Keys(partnerPricingSetting.Groups)) {
		if !slices.Contains(groups, group) {
			groups = append(groups, group)
		}
	}
	return groups
}

// PairedGroups lists every group of the VIP pairs, standard and VIP.
func (s *MembershipSetting) PairedGroups() []string {
	paired := []string{s.BaseGroup, s.VipGroup}
	for base, vip := range s.ExtraGroupPairs {
		paired = append(paired, base, vip)
	}
	return paired
}

// PartnerGroupInPairs returns a partner group that also appears in a VIP
// pair, as a standard or a VIP group, or "" when there is none.
func (s *MembershipSetting) PartnerGroupInPairs() string {
	paired := s.PairedGroups()
	for _, group := range s.AllPartnerGroups() {
		if slices.Contains(paired, group) {
			return group
		}
	}
	return ""
}

// IsPartnerGroup reports whether users in group are large customers kept out
// of every promotion: a listed partner group or a margin-priced one.
func IsPartnerGroup(group string) bool {
	if group == "" {
		return false
	}
	if _, margin := GetPartnerPricing(group); margin {
		return true
	}
	return slices.Contains(membershipSetting.PartnerGroupList(), group)
}
