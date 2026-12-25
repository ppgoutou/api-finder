package operation_setting

import (
	"cmp"
	"errors"
	"net/url"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/setting/config"
)

// CodeShopItemsKey is the option that lists the products of the code shop.
const CodeShopItemsKey = "code_shop_setting.items"

const (
	maxCodeShopItems    = 50
	maxCodeShopPriceCNY = 1_000_000
)

// CodeShopItem is one redemption code on sale in the external shop. URL opens
// that product, so a customer pays for it without going through the shop's
// home page. Cards is how many video cards the code brings; 0 is a code for
// wallet balance.
type CodeShopItem struct {
	PriceCNY float64 `json:"price_cny"`
	Cards    int     `json:"cards"`
	URL      string  `json:"url"`
}

type CodeShopSetting struct {
	Items []CodeShopItem `json:"items"`
}

var codeShopSetting = CodeShopSetting{Items: []CodeShopItem{}}

func init() {
	config.GlobalConfig.Register("code_shop_setting", &codeShopSetting)
}

// ParseCodeShopItems reads the products an admin entered. The links are shown
// to customers, so only https ones are taken.
func ParseCodeShopItems(raw string) ([]CodeShopItem, error) {
	items := []CodeShopItem{}
	if err := common.UnmarshalJsonStr(raw, &items); err != nil {
		return nil, err
	}
	if len(items) > maxCodeShopItems {
		return nil, errors.New("too many code shop products")
	}
	for i := range items {
		item := &items[i]
		if item.PriceCNY <= 0 || item.PriceCNY > maxCodeShopPriceCNY {
			return nil, errors.New("code shop product without a valid price")
		}
		if item.Cards < 0 || item.Cards > MaxVideoCardPackCards {
			return nil, errors.New("code shop product with an invalid number of cards")
		}
		item.URL = strings.TrimSpace(item.URL)
		link, err := url.Parse(item.URL)
		if err != nil || link.Scheme != "https" || link.Host == "" {
			return nil, errors.New("code shop product without an https link")
		}
	}
	return items, nil
}

// CodeShopItems lists the products that bring video cards, or the ones that
// bring balance, cheapest first.
func CodeShopItems(videoCards bool) []CodeShopItem {
	items := slices.DeleteFunc(slices.Clone(codeShopSetting.Items), func(item CodeShopItem) bool {
		return (item.Cards > 0) != videoCards
	})
	slices.SortStableFunc(items, func(a, b CodeShopItem) int { return cmp.Compare(a.PriceCNY, b.PriceCNY) })
	return items
}
