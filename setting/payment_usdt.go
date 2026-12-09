package setting

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/shopspring/decimal"
)

// USDT top-up settings for the TRC-20 payment gateway. The Nile testnet and
// mainnet are separate gateway deployments with their own credentials, so
// USDTEnvironment and USDTContractAddress are checked against every answer:
// a testnet transfer must never buy real quota.
var (
	USDTEnabled = false
	// USDTPaused keeps USDT visible in the wallet but refuses new orders. Open
	// orders still settle.
	USDTPaused          = false
	USDTGatewayAddress  = ""
	USDTClientId        = ""
	USDTApiSecret       = ""
	USDTWebhookSecret   = ""
	USDTEnvironment     = ""
	USDTContractAddress = ""
	// USDTReconcileCursor is the gateway's position in the receipt feed.
	USDTReconcileCursor = ""
	// USDTBonusTiers is the USDT top-up bonus, written as
	// "min_usdt:percent" pairs such as "100:5,500:8". Empty means no bonus.
	USDTBonusTiers = ""
	// USDTBonusEndsAt is the Unix time from which new orders get no bonus;
	// 0 means the bonus has no end.
	USDTBonusEndsAt int64 = 0
)

// IsUSDTConfigured reports whether every setting the gateway needs is filled.
func IsUSDTConfigured() bool {
	return USDTEnabled &&
		strings.TrimSpace(USDTGatewayAddress) != "" &&
		strings.TrimSpace(USDTClientId) != "" &&
		strings.TrimSpace(USDTApiSecret) != "" &&
		strings.TrimSpace(USDTWebhookSecret) != "" &&
		strings.TrimSpace(USDTEnvironment) != "" &&
		strings.TrimSpace(USDTContractAddress) != ""
}

const (
	usdtBonusMaxTiers   = 10
	usdtBonusMaxPercent = 50
)

// USDTBonusTier gives Percent extra credit to an order that received at least
// MinUSDT.
type USDTBonusTier struct {
	MinUSDT decimal.Decimal `json:"min_usdt"`
	Percent decimal.Decimal `json:"percent"`
}

// ParseUSDTBonusTiers reads "min_usdt:percent" pairs separated by commas into
// tiers sorted by threshold. A larger threshold must give a larger percent.
func ParseUSDTBonusTiers(raw string) ([]USDTBonusTier, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, nil
	}
	var tiers []USDTBonusTier
	for pair := range strings.SplitSeq(raw, ",") {
		minText, percentText, ok := strings.Cut(strings.TrimSpace(pair), ":")
		if !ok {
			return nil, fmt.Errorf("usdt bonus tier %q is not min:percent", pair)
		}
		minUSDT, err := decimal.NewFromString(strings.TrimSpace(minText))
		if err != nil || !minUSDT.IsPositive() {
			return nil, fmt.Errorf("usdt bonus tier %q has an invalid threshold", pair)
		}
		percent, err := decimal.NewFromString(strings.TrimSpace(percentText))
		if err != nil || !percent.IsPositive() || percent.GreaterThan(decimal.NewFromInt(usdtBonusMaxPercent)) {
			return nil, fmt.Errorf("usdt bonus tier %q has an invalid percent", pair)
		}
		tiers = append(tiers, USDTBonusTier{MinUSDT: minUSDT, Percent: percent})
	}
	if len(tiers) > usdtBonusMaxTiers {
		return nil, fmt.Errorf("usdt bonus has more than %d tiers", usdtBonusMaxTiers)
	}
	slices.SortFunc(tiers, func(a, b USDTBonusTier) int { return a.MinUSDT.Cmp(b.MinUSDT) })
	for i := 1; i < len(tiers); i++ {
		if !tiers[i].MinUSDT.GreaterThan(tiers[i-1].MinUSDT) || !tiers[i].Percent.GreaterThan(tiers[i-1].Percent) {
			return nil, errors.New("usdt bonus tiers must rise in both threshold and percent")
		}
	}
	return tiers, nil
}

// ActiveUSDTBonusTiers returns the bonus a new order made at now would get.
func ActiveUSDTBonusTiers(now int64) []USDTBonusTier {
	if USDTBonusEndsAt > 0 && now >= USDTBonusEndsAt {
		return nil
	}
	tiers, err := ParseUSDTBonusTiers(USDTBonusTiers)
	if err != nil {
		return nil
	}
	return tiers
}

// USDTBonusPercent is the percent of the highest tier received reaches, or zero.
func USDTBonusPercent(tiers []USDTBonusTier, received decimal.Decimal) decimal.Decimal {
	percent := decimal.Zero
	for _, tier := range tiers {
		if received.GreaterThanOrEqual(tier.MinUSDT) {
			percent = tier.Percent
		}
	}
	return percent
}

// FormatUSDTBonusTiers writes tiers in the form ParseUSDTBonusTiers reads.
func FormatUSDTBonusTiers(tiers []USDTBonusTier) string {
	pairs := make([]string, 0, len(tiers))
	for _, tier := range tiers {
		pairs = append(pairs, tier.MinUSDT.String()+":"+tier.Percent.String())
	}
	return strings.Join(pairs, ",")
}
