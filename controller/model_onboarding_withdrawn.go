package controller

import (
	"fmt"
	"maps"
	"net/http"
	"regexp"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"

	"github.com/gin-gonic/gin"
)

var (
	exprTierLabelPattern = regexp.MustCompile(`\btier\(\s*"([^"]*)"`)
	exprComparedPattern  = regexp.MustCompile(`[=!]=\s*"([^"]*)"`)
)

// pricedOptionValues collects the option values a supplier expression names:
// the parts of its tier labels and the strings it compares usage with.
func pricedOptionValues(expression string) map[string]bool {
	values := make(map[string]bool)
	for _, match := range exprTierLabelPattern.FindAllStringSubmatch(expression, -1) {
		for part := range strings.SplitSeq(match[1], "·") {
			values[strings.TrimSpace(part)] = true
		}
	}
	for _, match := range exprComparedPattern.FindAllStringSubmatch(expression, -1) {
		values[match[1]] = true
	}
	return values
}

// withdrawnOptionsAfter works out which option values stop being sold when a
// model's supplier price moves from one expression to another. A value is
// withdrawn when the old price named it (or it was withdrawn already), the
// new price does not, and the new price still names another value of the
// same field. A new price with a single tier withdraws every value its label
// leaves out. A field the new price does not name at all is sold whole again.
func withdrawnOptionsAfter(schema map[string]jsplugin.UsageFieldSchema, withdrawn map[string][]string, previousExpr, latestExpr string) map[string][]string {
	before, after := pricedOptionValues(previousExpr), pricedOptionValues(latestExpr)
	// One price for every request, labelled with an option: the supplier
	// lists that option alone, so the field's other values are not sold.
	labels := make(map[string]bool)
	for _, match := range exprTierLabelPattern.FindAllStringSubmatch(latestExpr, -1) {
		labels[match[1]] = true
	}
	singlePrice := len(labels) == 1
	left := make(map[string][]string)
	for field, declared := range schema {
		if !slices.ContainsFunc(declared.Enum, func(value string) bool { return after[value] }) {
			continue
		}
		for _, value := range declared.Enum {
			if !after[value] && (singlePrice || before[value] || slices.Contains(withdrawn[field], value)) {
				left[field] = append(left[field], value)
			}
		}
	}
	return left
}

const withdrawnDescriptionPrompt = `You edit the description of a model sold on an AI API site. The description has one section per language, each starting with a marker line like <!-- lang:zh -->.
Some options of the model are no longer offered. Rewrite every language section so that it no longer presents those options as available, and so that any stated default uses an option that is still offered.
Change nothing else: keep every marker, the order of sections, the remaining facts and the wording style. Never add prices. Answer with the full description only.`

// SuggestWithdrawnDescription returns a model's description and, when the
// description LLM is set up, a version rewritten for the options that are no
// longer sold. Nothing is saved.
func SuggestWithdrawnDescription(c *gin.Context) {
	var request struct {
		ModelName string `json:"model_name"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	var meta model.Model
	// A model without catalog details has no description to fix.
	_ = model.DB.Select("description").Where("model_name = ?", name).First(&meta).Error
	withdrawn := model.GetModelWithdrawnOptions()[name]
	result := gin.H{"description": meta.Description, "suggestion": "", "withdrawn": withdrawn}
	llm := readOnboardingOption[onboardingDescriptionLLM](onboardingDescriptionLLMOption)
	if strings.TrimSpace(meta.Description) == "" || len(withdrawn) == 0 || !llm.configured() {
		common.ApiSuccess(c, result)
		return
	}
	snapshot, err := model.GetModelPricingSnapshot([]string{name})
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var options strings.Builder
	for _, field := range slices.Sorted(maps.Keys(withdrawn)) {
		offered := slices.DeleteFunc(slices.Clone(snapshot.Entries[0].UsageSchema[field].Enum), func(value string) bool {
			return slices.Contains(withdrawn[field], value)
		})
		fmt.Fprintf(&options, "%s: no longer offered: %s; still offered: %s\n", field, strings.Join(withdrawn[field], ", "), strings.Join(offered, ", "))
	}
	suggestion, err := descriptionLLMChat(c.Request.Context(), llm, withdrawnDescriptionPrompt, options.String()+"\nDescription:\n"+meta.Description)
	// A rewrite that lost a language section is worse than none.
	if err == nil && (!hasEveryDraftLocale(meta.Description) || hasEveryDraftLocale(suggestion)) {
		result["suggestion"] = stripDescriptionPrices(suggestion)
	}
	common.ApiSuccess(c, result)
}

// SaveWithdrawnDescription stores the description the admin confirmed after
// options of the model were withdrawn.
func SaveWithdrawnDescription(c *gin.Context) {
	var request struct {
		ModelName   string `json:"model_name"`
		Description string `json:"description"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || strings.TrimSpace(request.ModelName) == "" || strings.TrimSpace(request.Description) == "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	name := strings.TrimSpace(request.ModelName)
	updated := model.DB.Model(&model.Model{}).Where("model_name = ?", name).Updates(map[string]any{
		"description": request.Description, "updated_time": common.GetTimestamp(),
	})
	if updated.Error != nil {
		common.ApiError(c, updated.Error)
		return
	}
	if updated.RowsAffected == 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This model has no catalog details yet"))
		return
	}
	model.RefreshPricing()
	recordManageAudit(c, "model.description.update", map[string]any{"model": name, "source": "withdrawn_options"})
	common.ApiSuccess(c, nil)
}
