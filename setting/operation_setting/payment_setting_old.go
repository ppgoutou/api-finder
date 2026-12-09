/**
此文件为旧版支付设置文件，如需增加新的参数、变量等，请在 payment_setting.go 中添加
This file is the old version of the payment settings file. If you need to add new parameters, variables, etc., please add them in payment_setting.go
*/

package operation_setting

import (
	"github.com/QuantumNous/new-api/common"

	"github.com/shopspring/decimal"
)

var PayAddress = ""
var CustomCallbackAddress = ""
var EpayId = ""
var EpayKey = ""
var Price = 7.3

// MinTopUp is the smallest top-up in USD, shared by every payment method.
var MinTopUp = 1

var USDExchangeRate = 7.3

// JPYExchangeRate is the yen per dollar at which a USD site shows amounts to
// Japanese interfaces. It only changes what is displayed; 0 shows dollars.
var JPYExchangeRate = 160.0

var PayMethods = []map[string]string{
	{
		"name": "支付宝",
		"icon": "SiAlipay",
		"type": "alipay",
	},
	{
		"name": "微信",
		"icon": "SiWechat",
		"type": "wxpay",
	},
	{
		"name":      "自定义1",
		"icon":      "LuCreditCard",
		"type":      "custom1",
		"min_topup": "50",
	},
}

func UpdatePayMethodsByJsonString(jsonString string) error {
	PayMethods = make([]map[string]string, 0)
	return common.Unmarshal([]byte(jsonString), &PayMethods)
}

// GetMinTopUpAmount converts MinTopUp to the smallest wallet amount in the site's
// display unit. Wallet amounts are whole, so it rounds up.
func GetMinTopUpAmount() int64 {
	minUSD := decimal.NewFromInt(int64(MinTopUp))
	switch GetQuotaDisplayType() {
	case QuotaDisplayTypeTokens:
		return minUSD.Mul(decimal.NewFromFloat(common.QuotaPerUnit)).IntPart()
	case QuotaDisplayTypeCNY:
		if USDExchangeRate > 0 {
			return minUSD.Mul(decimal.NewFromFloat(USDExchangeRate)).Ceil().IntPart()
		}
	}
	return minUSD.IntPart()
}

func PayMethods2JsonString() string {
	jsonBytes, err := common.Marshal(PayMethods)
	if err != nil {
		return "[]"
	}
	return string(jsonBytes)
}

func ContainsPayMethod(method string) bool {
	for _, payMethod := range PayMethods {
		if payMethod["type"] == method {
			return true
		}
	}
	return false
}
