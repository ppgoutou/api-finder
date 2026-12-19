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

// markupDigits is the precision of a rewritten price literal.
const markupDigits = 12

var oneMillion = decimal.NewFromInt(1_000_000)

// UnitPriceAdd raises, or with a negative delta lowers, the unit price of one
// usage field in one tier. Field may join several fields with "+", such as
// "seconds+input_video_seconds", when they share one unit price: each of them
// is raised by the delta.
type UnitPriceAdd struct {
	Field string
	// Delta is added to the term's effective coefficient: dollars per unit,
	// or dollars per 1M units when PerMillion is set.
	Delta      decimal.Decimal
	PerMillion bool
}

// AddTierUnitPrices returns the expression with each named tier's usage term
// raised by its delta. A term is u(field) multiplied and divided by numeric
// literals, such as u("seconds") * 0.5, u("tokens") * 28 / 1000000 or
// u("seconds") * 20000 * 12 / 7 / 1000000. Only its outermost multiplier
// literal is rewritten, so divisors, conditions, other tiers and request rules
// stay as written. A term may also be a sum of u() calls sharing one price,
// such as (u("seconds") + u("input_video_seconds")) * 0.126; raising it raises
// every field in the sum. Every named tier must exist once and hold exactly one
// term for each of its fields.
func AddTierUnitPrices(exprStr string, adds map[string]UnitPriceAdd) (string, error) {
	_, body := ParseExprVersion(exprStr)
	tree, err := parser.Parse(body)
	if err != nil {
		return "", fmt.Errorf("parse billing expression: %w", err)
	}
	found := make(map[string]bool, len(adds))
	var prices []priceLiteral
	var walkErr error
	ast.Find(tree.Node, func(node ast.Node) bool {
		name, args := calledFunction(node)
		if name != "tier" || len(args) != 2 || walkErr != nil {
			return false
		}
		label, ok := args[0].(*ast.StringNode)
		if !ok {
			return false
		}
		add, ok := adds[label.Value]
		if !ok {
			return false
		}
		if found[label.Value] {
			walkErr = fmt.Errorf("tier %q appears more than once", label.Value)
			return true
		}
		found[label.Value] = true
		literals, err := raisedUnitPrices(args[1], add)
		if err != nil {
			walkErr = fmt.Errorf("tier %q: %w", label.Value, err)
			return true
		}
		prices = append(prices, literals...)
		return false
	})
	if walkErr != nil {
		return "", walkErr
	}
	for name := range adds {
		if !found[name] {
			return "", fmt.Errorf("tier %q not found", name)
		}
	}
	slices.SortFunc(prices, func(a, b priceLiteral) int { return b.from - a.from })
	// Node locations count runes, and tier names may be non-ASCII.
	source := []rune(body)
	for _, price := range prices {
		source = slices.Replace(source, price.from, price.to, []rune(price.value.String())...)
	}
	return exprStr[:len(exprStr)-len(body)] + string(source), nil
}

// usageTerm is u(field), or a sum of u() calls, times and divided by numeric
// literals.
type usageTerm struct {
	fields      []string
	coefficient decimal.Decimal
	// multipliers are the literals multiplying u(field), innermost first.
	multipliers []priceLiteral
}

// raisedUnitPrices finds the single term of each field of add in a tier body
// and returns the outermost multiplier literal of every distinct term, raised
// so the term's coefficient grows by the delta. A sum term holding several of
// the fields is raised once.
func raisedUnitPrices(body ast.Node, add UnitPriceAdd) ([]priceLiteral, error) {
	var literals []priceLiteral
	for field := range strings.SplitSeq(add.Field, "+") {
		var matches []usageTerm
		collectUsageTerms(body, field, &matches)
		if len(matches) != 1 {
			return nil, fmt.Errorf("expected one term of u(%q) times a price, found %d", field, len(matches))
		}
		term := matches[0]
		if len(term.multipliers) == 0 || term.coefficient.IsZero() {
			return nil, fmt.Errorf("the term of u(%q) has no price to raise", field)
		}
		literal := term.multipliers[len(term.multipliers)-1]
		if slices.ContainsFunc(literals, func(seen priceLiteral) bool { return seen.from == literal.from }) {
			continue
		}
		raised, err := raisedUnitPrice(term, literal, add)
		if err != nil {
			return nil, err
		}
		literals = append(literals, raised)
	}
	return literals, nil
}

// raisedUnitPrice returns the term's outermost multiplier literal raised so
// the term's coefficient grows by the delta.
func raisedUnitPrice(term usageTerm, literal priceLiteral, add UnitPriceAdd) (priceLiteral, error) {
	delta := add.Delta
	if add.PerMillion {
		delta = delta.Div(oneMillion)
	}
	// The literal is coefficient / rest, so raising the coefficient by delta
	// raises the literal by delta / rest = delta * literal / coefficient.
	raised := literal.value.Add(delta.Mul(literal.value).DivRound(term.coefficient, markupDigits))
	if !raised.IsPositive() {
		return priceLiteral{}, errors.New("unit price would not be above 0")
	}
	literal.value = raised
	return literal, nil
}

// collectUsageTerms appends every maximal term of field under node, or every
// term when field is empty.
func collectUsageTerms(node ast.Node, field string, terms *[]usageTerm) {
	if term, ok := readUsageTerm(node); ok {
		if field == "" || slices.Contains(term.fields, field) {
			*terms = append(*terms, term)
		}
		return
	}
	switch typed := node.(type) {
	case *ast.BinaryNode:
		collectUsageTerms(typed.Left, field, terms)
		collectUsageTerms(typed.Right, field, terms)
	case *ast.UnaryNode:
		collectUsageTerms(typed.Node, field, terms)
	case *ast.ConditionalNode:
		collectUsageTerms(typed.Cond, field, terms)
		collectUsageTerms(typed.Exp1, field, terms)
		collectUsageTerms(typed.Exp2, field, terms)
	case *ast.CallNode:
		for _, arg := range typed.Arguments {
			collectUsageTerms(arg, field, terms)
		}
	case *ast.BuiltinNode:
		for _, arg := range typed.Arguments {
			collectUsageTerms(arg, field, terms)
		}
	}
}

// readUsageTerm reads node as one u() call combined with literals by * and /,
// where every divisor is a literal.
func readUsageTerm(node ast.Node) (usageTerm, bool) {
	part, ok := readTermPart(node)
	if !ok || len(part.fields) == 0 {
		return usageTerm{}, false
	}
	return part, true
}

// readTermPart reads a literal, a u() call, a sum of bare u() calls, or a
// product or quotient of them. A part without a u() call has no fields.
func readTermPart(node ast.Node) (usageTerm, bool) {
	if value, ok := numericLiteral(node); ok {
		location := node.Location()
		return usageTerm{coefficient: value, multipliers: []priceLiteral{{from: location.From, to: location.To, value: value}}}, true
	}
	if name, args := calledFunction(node); name == "u" && len(args) == 1 {
		key, ok := args[0].(*ast.StringNode)
		if !ok {
			return usageTerm{}, false
		}
		return usageTerm{fields: []string{key.Value}, coefficient: decimal.NewFromInt(1)}, true
	}
	binary, ok := node.(*ast.BinaryNode)
	if !ok {
		return usageTerm{}, false
	}
	left, ok := readTermPart(binary.Left)
	if !ok {
		return usageTerm{}, false
	}
	switch binary.Operator {
	case "+":
		// Only bare u() calls add up to one term: they then share the price
		// the sum is multiplied by.
		right, ok := readTermPart(binary.Right)
		if !ok || !bareUsage(left) || !bareUsage(right) {
			return usageTerm{}, false
		}
		return usageTerm{fields: slices.Concat(left.fields, right.fields), coefficient: decimal.NewFromInt(1)}, true
	case "*":
		right, ok := readTermPart(binary.Right)
		if !ok || (len(left.fields) > 0 && len(right.fields) > 0) {
			return usageTerm{}, false
		}
		return usageTerm{
			fields:      slices.Concat(left.fields, right.fields),
			coefficient: left.coefficient.Mul(right.coefficient),
			multipliers: slices.Concat(left.multipliers, right.multipliers),
		}, true
	case "/":
		divisor, ok := numericLiteral(binary.Right)
		if !ok || divisor.IsZero() {
			return usageTerm{}, false
		}
		left.coefficient = left.coefficient.DivRound(divisor, 24)
		return left, true
	}
	return usageTerm{}, false
}

// bareUsage reports whether a term part is u() calls with no price of their
// own.
func bareUsage(part usageTerm) bool {
	return len(part.fields) > 0 && len(part.multipliers) == 0 && part.coefficient.Equal(decimal.NewFromInt(1))
}

// TierUnitPrices returns, for each tier of the expression, the unit price of
// every usage field priced by exactly one term there: the term's coefficient,
// in dollars per unit. A field priced by more than one term of a tier, or a
// tier named twice, is left out, since no single price can be told for it.
func TierUnitPrices(exprStr string) (map[string]map[string]decimal.Decimal, error) {
	_, body := ParseExprVersion(exprStr)
	tree, err := parser.Parse(body)
	if err != nil {
		return nil, fmt.Errorf("parse billing expression: %w", err)
	}
	prices := map[string]map[string]decimal.Decimal{}
	repeated := map[string]bool{}
	ast.Find(tree.Node, func(node ast.Node) bool {
		name, args := calledFunction(node)
		if name != "tier" || len(args) != 2 {
			return false
		}
		label, ok := args[0].(*ast.StringNode)
		if !ok {
			return false
		}
		if _, seen := prices[label.Value]; seen {
			repeated[label.Value] = true
			return false
		}
		var terms []usageTerm
		collectAllUsageTerms(args[1], &terms)
		counts := map[string]int{}
		fields := map[string]decimal.Decimal{}
		for _, term := range terms {
			for _, field := range term.fields {
				counts[field]++
				fields[field] = term.coefficient
			}
		}
		for field, count := range counts {
			if count != 1 || len(terms) == 0 {
				delete(fields, field)
			}
		}
		prices[label.Value] = fields
		return false
	})
	for label := range repeated {
		delete(prices, label)
	}
	return prices, nil
}

// collectAllUsageTerms appends every maximal usage term under node.
func collectAllUsageTerms(node ast.Node, terms *[]usageTerm) {
	if term, ok := readUsageTerm(node); ok {
		*terms = append(*terms, term)
		return
	}
	switch typed := node.(type) {
	case *ast.BinaryNode:
		collectAllUsageTerms(typed.Left, terms)
		collectAllUsageTerms(typed.Right, terms)
	case *ast.UnaryNode:
		collectAllUsageTerms(typed.Node, terms)
	case *ast.ConditionalNode:
		collectAllUsageTerms(typed.Cond, terms)
		collectAllUsageTerms(typed.Exp1, terms)
		collectAllUsageTerms(typed.Exp2, terms)
	case *ast.CallNode:
		for _, arg := range typed.Arguments {
			collectAllUsageTerms(arg, terms)
		}
	case *ast.BuiltinNode:
		for _, arg := range typed.Arguments {
			collectAllUsageTerms(arg, terms)
		}
	}
}
