package controller

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestSupplierBrandName(t *testing.T) {
	for name, want := range map[string]string{
		"YM-有米":             "有米",
		"AM-AiMasker":       "AiMasker",
		"WYB-MiniMax":       "MiniMax",
		"SolvelaDigital_妖火": "SolvelaDigital_妖火",
		"有米":                "有米",
		"YM-":               "YM-",
	} {
		assert.Equal(t, want, supplierBrandName(name), name)
	}
}
