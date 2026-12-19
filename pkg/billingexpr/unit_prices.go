package billingexpr

import (
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/expr-lang/expr/ast"
	"github.com/expr-lang/expr/parser"
	"github.com/shopspring/decimal"
)

// TierTermPrices reads the unit price of every usage term in each tier: tier
// name → the term's fields joined by "+" → dollars per unit. A term is read as
// AddTierUnitPrices reads it, so its fields name the term a markup raises. It
// returns an error for an expression without tiers, with a usage term outside
// every tier, or with two terms of the same fields in one tier.
func TierTermPrices(exprStr string) (map[string]map[string]decimal.Decimal, error) {
	_, body := ParseExprVersion(exprStr)
	tree, err := parser.Parse(body)
	if err != nil {
		return nil, fmt.Errorf("parse billing expression: %w", err)
	}
	tiers := make(map[string]map[string]decimal.Decimal)
	var walkErr error
	ast.Find(tree.Node, func(node ast.Node) bool {
		name, args := calledFunction(node)
		if name != "tier" || len(args) != 2 || walkErr != nil {
			return false
		}
		label, ok := args[0].(*ast.StringNode)
		if !ok {
			walkErr = errors.New("a tier name is not a string")
			return true
		}
		if _, seen := tiers[label.Value]; seen {
			walkErr = fmt.Errorf("tier %q appears more than once", label.Value)
			return true
		}
		var terms []usageTerm
		collectUsageTerms(args[1], "", &terms)
		prices := make(map[string]decimal.Decimal, len(terms))
		for _, term := range terms {
			// A bare u() call reads a condition, such as the resolution.
			if bareUsage(term) {
				continue
			}
			key := strings.Join(term.fields, "+")
			if _, seen := prices[key]; seen {
				walkErr = fmt.Errorf("tier %q prices %s more than once", label.Value, key)
				return true
			}
			prices[key] = term.coefficient
		}
		tiers[label.Value] = prices
		return false
	})
	if walkErr != nil {
		return nil, walkErr
	}
	if len(tiers) == 0 {
		return nil, errors.New("the expression has no tiers")
	}
	// Every term is in a tier when the tiers hold all the terms there are.
	var all []usageTerm
	collectUsageTerms(tree.Node, "", &all)
	priced := len(slices.DeleteFunc(all, bareUsage))
	inTiers := 0
	for _, prices := range tiers {
		inTiers += len(prices)
	}
	if priced > inTiers {
		return nil, errors.New("the expression prices usage outside its tiers")
	}
	return tiers, nil
}

// PriceShape is the expression with every price literal ScalePrices would
// rewrite replaced by "#". Two expressions with the same shape differ only in
// their prices: conditions, thresholds, divisors and request rules match.
func PriceShape(exprStr string) (string, error) {
	_, body := ParseExprVersion(exprStr)
	tree, err := parser.Parse(body)
	if err != nil {
		return "", fmt.Errorf("parse billing expression: %w", err)
	}
	source := []rune(body)
	scaler := &priceScaler{source: source}
	if err := scaler.scale(tree.Node); err != nil {
		return "", err
	}
	slices.SortFunc(scaler.edits, func(a, b priceEdit) int { return b.from - a.from })
	for _, edit := range scaler.edits {
		source = slices.Replace(source, edit.from, edit.to, '#')
	}
	return exprStr[:len(exprStr)-len(body)] + string(source), nil
}
