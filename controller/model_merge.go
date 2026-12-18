package controller

import (
	"errors"
	"net/http"
	"slices"
	"strings"
	"unicode"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/setting/billing_setting"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	modelMergesOption      = "ModelMerges"
	modelMergeSourcesMax   = 20
	modelMergeNameMaxBytes = 128
)

// modelMerge records one merged model name: the supplier models it took
// over and what the merge changed, so a split can put it back.
type modelMerge struct {
	Sources []string `json:"sources"`
	// Channels are the supplier lines the merge added the name to.
	Channels []int `json:"channels"`
	// Hidden are the sources the merge took off the model square.
	Hidden    []string `json:"hidden,omitempty"`
	PriceFrom string   `json:"price_from,omitempty"`
	// CreatedMetadata is set when the merge wrote the name's metadata.
	CreatedMetadata bool  `json:"created_metadata,omitempty"`
	CreatedAt       int64 `json:"created_at"`
}

type modelMergeLine struct {
	ChannelID   int    `json:"channel_id"`
	ChannelName string `json:"channel_name"`
	Enabled     bool   `json:"enabled"`
	// Sources are the selected models this channel serves.
	Sources []string `json:"sources"`
	// Plugins names the supplier plugins that run them on this channel.
	Plugins []string `json:"plugins"`
	// Serves is set when the channel already lists the merged name.
	Serves bool `json:"serves"`
	// Ready is set when the channel can serve the merged name: one of its
	// plugins declares it.
	Ready bool `json:"ready"`
	// Reason says why a line is not ready: "plugin" when its plugin does not
	// declare the name yet, "not_plugin" when no plugin runs the channel.
	Reason string `json:"reason,omitempty"`
}

type modelMergeSource struct {
	ModelName   string `json:"model_name"`
	DisplayName string `json:"display_name,omitempty"`
	HasMetadata bool   `json:"has_metadata"`
	// Priced is set when the model has one price of its own to copy.
	Priced bool `json:"priced"`
	// Misfit names the ready suppliers that price does not work for.
	Misfit []string `json:"misfit"`
}

type modelMergePreview struct {
	Target string `json:"target"`
	// TargetError is "empty", "invalid" or "source" for a name that cannot
	// be used.
	TargetError       string             `json:"target_error,omitempty"`
	TargetPriced      bool               `json:"target_priced"`
	TargetHasMetadata bool               `json:"target_has_metadata"`
	Sources           []modelMergeSource `json:"sources"`
	Lines             []modelMergeLine   `json:"lines"`
	// MissingPlugins names the plugins that must declare the name before
	// their lines can serve it.
	MissingPlugins []string `json:"missing_plugins"`
}

// channelRunsPlugin reports whether the channel sends its requests through
// the plugin.
func channelRunsPlugin(generation *jsplugin.RoutingGeneration, channel *model.Channel, plugin *jsplugin.LoadedPlugin) bool {
	if channel.Type == constant.ChannelTypeTaskPlugin || channel.Type == constant.ChannelTypeNewAPI {
		return channel.GetSetting().BindsTaskPlugin(plugin.Meta.Key)
	}
	typed, ok := generation.GetByChannelType(channel.Type)
	return ok && typed == plugin
}

// channelPluginsForModel lists the plugins that run the model on the channel.
func channelPluginsForModel(generation *jsplugin.RoutingGeneration, channel *model.Channel, name string) []*jsplugin.LoadedPlugin {
	plugins := make([]*jsplugin.LoadedPlugin, 0, 1)
	for _, plugin := range generation.PluginsByModel(name) {
		if channelRunsPlugin(generation, channel, plugin) {
			plugins = append(plugins, plugin)
		}
	}
	return plugins
}

func mergeChannels() ([]*model.Channel, error) {
	var channels []*model.Channel
	err := model.DB.Select("id", "name", "type", "status", "models", "setting").Order("id").Find(&channels).Error
	return channels, err
}

func servedModels(channel *model.Channel) []string {
	names := make([]string, 0)
	for _, name := range channel.GetModels() {
		if name = strings.TrimSpace(name); name != "" {
			names = append(names, name)
		}
	}
	return names
}

// ownPrice returns the charged price the model has for itself, without the
// per-supplier prices and the display-only official price, and whether it is
// a price a merged name can take over.
func ownPrice(configured model.PricingValues) (model.PricingValues, bool) {
	pricing := chargedModelPricing(configured)
	delete(pricing, billing_setting.PluginBillingExprOption)
	if expression, ok := pricing["billing_setting.billing_expr"].(string); ok && strings.TrimSpace(expression) != "" {
		return pricing, true
	}
	_, fixed := pricing["ModelPrice"]
	_, ratio := pricing["ModelRatio"]
	return pricing, fixed || ratio
}

func exactModelMetadata(name string) (*model.Model, error) {
	var rows []model.Model
	err := model.DB.Where("model_name = ? AND name_rule = ?", name, model.NameRuleExact).Limit(1).Find(&rows).Error
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

func cleanMergeNames(target string, sources []string) (string, []string) {
	cleaned := make([]string, 0, len(sources))
	for _, source := range sources {
		if source = strings.TrimSpace(source); source != "" && !slices.Contains(cleaned, source) {
			cleaned = append(cleaned, source)
		}
	}
	return strings.TrimSpace(target), cleaned
}

// buildModelMergePreview works out which supplier lines can serve target in
// place of sources, and which source prices fit them.
func buildModelMergePreview(target string, sources []string) (modelMergePreview, error) {
	preview := modelMergePreview{Target: target, Sources: []modelMergeSource{}, Lines: []modelMergeLine{}, MissingPlugins: []string{}}
	switch {
	case target == "":
		preview.TargetError = "empty"
	case len(target) > modelMergeNameMaxBytes || strings.ContainsFunc(target, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) || r == ',' }):
		preview.TargetError = "invalid"
	case slices.Contains(sources, target):
		preview.TargetError = "source"
	}
	channels, err := mergeChannels()
	if err != nil {
		return preview, err
	}
	generation := jsplugin.DefaultRegistry.Generation()
	readyPlugins := make(map[string]*jsplugin.LoadedPlugin)
	for _, channel := range channels {
		served := servedModels(channel)
		line := modelMergeLine{
			ChannelID: channel.Id, ChannelName: channel.Name, Enabled: channel.Status == common.ChannelStatusEnabled,
			Sources: []string{}, Plugins: []string{}, Serves: slices.Contains(served, target),
		}
		for _, source := range sources {
			if !slices.Contains(served, source) {
				continue
			}
			line.Sources = append(line.Sources, source)
			for _, plugin := range channelPluginsForModel(generation, channel, source) {
				if !slices.Contains(line.Plugins, plugin.Meta.Name) {
					line.Plugins = append(line.Plugins, plugin.Meta.Name)
				}
			}
		}
		if len(line.Sources) == 0 && !line.Serves {
			continue
		}
		targetPlugins := channelPluginsForModel(generation, channel, target)
		switch {
		case len(targetPlugins) > 0:
			line.Ready = true
			for _, plugin := range targetPlugins {
				readyPlugins[plugin.Meta.Key] = plugin
			}
		case line.Serves:
			// A channel without a plugin that already lists the name keeps
			// serving it; the merge leaves it as it is.
			line.Ready = true
		case len(line.Plugins) == 0:
			line.Reason = "not_plugin"
		default:
			line.Reason = "plugin"
			for _, name := range line.Plugins {
				if !slices.Contains(preview.MissingPlugins, name) {
					preview.MissingPlugins = append(preview.MissingPlugins, name)
				}
			}
		}
		preview.Lines = append(preview.Lines, line)
	}

	snapshot, err := model.GetModelPricingSnapshot(append([]string{target}, sources...))
	if err != nil {
		return preview, err
	}
	configured := make(map[string]model.PricingValues, len(snapshot.Entries))
	for _, entry := range snapshot.Entries {
		configured[entry.ModelName] = entry.Configured
	}
	_, preview.TargetPriced = ownPrice(configured[target])
	if preview.TargetError == "" {
		metadata, err := exactModelMetadata(target)
		if err != nil {
			return preview, err
		}
		preview.TargetHasMetadata = metadata != nil
	}
	for _, name := range sources {
		source := modelMergeSource{ModelName: name, Misfit: []string{}}
		metadata, err := exactModelMetadata(name)
		if err != nil {
			return preview, err
		}
		if metadata != nil {
			source.HasMetadata, source.DisplayName = true, metadata.DisplayName
		}
		pricing, priced := ownPrice(configured[name])
		source.Priced = priced
		if expression, ok := pricing["billing_setting.billing_expr"].(string); priced && ok && strings.TrimSpace(expression) != "" {
			for _, plugin := range readyPlugins {
				schema, _ := plugin.Meta.UsageForModel(target)
				if !billing_setting.TaskExprCompatible(expression, schema) {
					source.Misfit = append(source.Misfit, plugin.Meta.Name)
				}
			}
			slices.Sort(source.Misfit)
		}
		preview.Sources = append(preview.Sources, source)
	}
	slices.Sort(preview.MissingPlugins)
	return preview, nil
}

func readModelMerges() map[string]modelMerge {
	merges := readOnboardingOption[map[string]modelMerge](modelMergesOption)
	if merges == nil {
		merges = map[string]modelMerge{}
	}
	return merges
}

// GetModelMerges lists the merged model names with what each took over.
func GetModelMerges(c *gin.Context) {
	common.ApiSuccess(c, readModelMerges())
}

type modelMergeRequest struct {
	Target  string   `json:"target"`
	Sources []string `json:"sources"`
	// PriceFrom is the source whose price the merged name takes; empty keeps
	// the price the name already has.
	PriceFrom string `json:"price_from"`
	// MetadataFrom is the source whose name, icon and description the merged
	// name copies when it has none; empty uses PriceFrom or the first source.
	MetadataFrom string `json:"metadata_from"`
	// HideSources takes the sources off the model square; they stay callable.
	HideSources bool `json:"hide_sources"`
}

func decodeModelMergeRequest(c *gin.Context) (modelMergeRequest, bool) {
	var request modelMergeRequest
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return request, false
	}
	request.Target, request.Sources = cleanMergeNames(request.Target, request.Sources)
	request.PriceFrom, request.MetadataFrom = strings.TrimSpace(request.PriceFrom), strings.TrimSpace(request.MetadataFrom)
	if len(request.Sources) == 0 || len(request.Sources) > modelMergeSourcesMax {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Select the models to merge"))
		return request, false
	}
	return request, true
}

// PreviewModelMerge reports which supplier lines can serve the merged name
// and which prices fit them, without changing anything.
func PreviewModelMerge(c *gin.Context) {
	request, ok := decodeModelMergeRequest(c)
	if !ok {
		return
	}
	preview, err := buildModelMergePreview(request.Target, request.Sources)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, preview)
}

// setChannelModels rewrites one channel's model list and its abilities.
func setChannelModels(id int, change func([]string) []string) error {
	channel, err := model.GetChannelById(id, true)
	if err != nil {
		return err
	}
	channel.Models = strings.Join(change(servedModels(channel)), ",")
	// Update skips empty fields, so a channel left with no model would keep
	// its old list: write the column itself first.
	if err := model.DB.Model(&model.Channel{}).Where("id = ?", id).Update("models", channel.Models).Error; err != nil {
		return err
	}
	return channel.Update()
}

// mergePricingCategory lists target next to source in the pricing category
// source belongs to, with its badges and official price. It reports whether
// the categories changed.
func mergePricingCategory(categories []pricingCategory, target, source string) bool {
	for i := range categories {
		if slices.Contains(categories[i].Models, target) {
			return false
		}
	}
	for i := range categories {
		category := &categories[i]
		at := slices.Index(category.Models, source)
		if at < 0 {
			continue
		}
		category.Models = slices.Insert(category.Models, at, target)
		if badges, ok := category.Badges[source]; ok {
			category.Badges[target] = slices.Clone(badges)
		}
		if table, ok := category.ModelOfficialPrices[source]; ok {
			category.ModelOfficialPrices[target] = table
		}
		return true
	}
	return false
}

func dropPricingCategoryModel(categories []pricingCategory, name string) bool {
	changed := false
	for i := range categories {
		category := &categories[i]
		if at := slices.Index(category.Models, name); at >= 0 {
			category.Models = slices.Delete(category.Models, at, at+1)
			delete(category.Badges, name)
			delete(category.ModelOfficialPrices, name)
			changed = true
		}
	}
	return changed
}

// updatePricingCategories applies change to the saved categories and stores
// them when they are still valid.
func updatePricingCategories(change func([]pricingCategory) bool) error {
	categories := readOnboardingOption[[]pricingCategory](pricingCategoriesOptionKey)
	if !change(categories) {
		return nil
	}
	encoded, err := common.Marshal(categories)
	if err != nil {
		return err
	}
	if err := validatePricingCategories(string(encoded)); err != nil {
		return err
	}
	return model.UpdateOption(pricingCategoriesOptionKey, string(encoded))
}

// MergeModels puts one model name on the supplier lines of the selected
// models: it adds the name to every line whose plugin declares it, gives it
// one price and the metadata of a source, and can take the sources off the
// model square. The sources stay callable under their old names.
func MergeModels(c *gin.Context) {
	request, ok := decodeModelMergeRequest(c)
	if !ok {
		return
	}
	preview, err := buildModelMergePreview(request.Target, request.Sources)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	if preview.TargetError != "" {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This name cannot be used for the merged model"))
		return
	}
	adding := make([]int, 0, len(preview.Lines))
	ready := 0
	for _, line := range preview.Lines {
		if !line.Ready {
			continue
		}
		ready++
		if !line.Serves {
			adding = append(adding, line.ChannelID)
		}
	}
	if ready == 0 {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("No supplier line can serve this name yet"))
		return
	}
	if request.PriceFrom == "" && !preview.TargetPriced {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Choose which price the merged model uses"))
		return
	}
	if request.PriceFrom != "" {
		at := slices.IndexFunc(preview.Sources, func(source modelMergeSource) bool { return source.ModelName == request.PriceFrom })
		if at < 0 || !preview.Sources[at].Priced {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("The chosen model has no single price to copy"))
			return
		}
		if misfit := preview.Sources[at].Misfit; len(misfit) > 0 {
			common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("The chosen price does not fit supplier {{name}}", map[string]any{"name": strings.Join(misfit, ", ")}))
			return
		}
	}
	metadataFrom := request.MetadataFrom
	if metadataFrom == "" {
		metadataFrom = request.PriceFrom
	}
	if metadataFrom == "" || !slices.Contains(request.Sources, metadataFrom) {
		metadataFrom = request.Sources[0]
	}

	merges := readModelMerges()
	record := merges[request.Target]
	record.CreatedAt = common.GetTimestamp()

	// The price goes first: it is the step most likely to be refused, and
	// nothing has changed yet when it is.
	if request.PriceFrom != "" {
		snapshot, err := model.GetModelPricingSnapshot([]string{request.Target, request.PriceFrom})
		if err != nil {
			common.ApiError(c, err)
			return
		}
		version := snapshot.EmptyVersion
		var pricing model.PricingValues
		for _, entry := range snapshot.Entries {
			switch entry.ModelName {
			case request.Target:
				version = entry.Version
			case request.PriceFrom:
				pricing, _ = ownPrice(entry.Configured)
			}
		}
		if err := model.UpdateModelPricing([]model.ModelPricingChange{{ModelName: request.Target, ExpectedVersion: version, Pricing: pricing}}); err != nil {
			common.ApiError(c, err)
			return
		}
		markups := readOnboardingOption[map[string]onboardingMarkup](onboardingMarkupOption)
		if markup, ok := markups[request.PriceFrom]; ok {
			err = saveOnboardingMarkup(request.Target, &markup)
		} else if _, stale := markups[request.Target]; stale {
			err = saveOnboardingMarkup(request.Target, nil)
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if _, has := billing_setting.GetOfficialPriceExpr(request.Target); !has {
			if expression, ok := billing_setting.GetOfficialPriceExpr(request.PriceFrom); ok && strings.TrimSpace(expression) != "" {
				// The official price is display only; one that does not fit
				// the merged name is left for the administrator to set.
				_ = model.UpdateOfficialPriceExpr(request.Target, expression)
			}
		}
		record.PriceFrom = request.PriceFrom
	}

	if !preview.TargetHasMetadata {
		source, err := exactModelMetadata(metadataFrom)
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if source != nil {
			metadata := &model.Model{
				ModelName: request.Target, DisplayName: source.DisplayName, Description: source.Description,
				Icon: source.Icon, Tags: source.Tags, VendorID: source.VendorID, Endpoints: source.Endpoints,
				Status: model.ModelStatusEnabled, SyncOfficial: source.SyncOfficial, NameRule: model.NameRuleExact,
			}
			if err := metadata.Insert(); err != nil {
				common.ApiError(c, err)
				return
			}
			record.CreatedMetadata = true
		}
	}

	for _, id := range adding {
		err := setChannelModels(id, func(served []string) []string {
			if slices.Contains(served, request.Target) {
				return served
			}
			return append(served, request.Target)
		})
		if err != nil {
			common.ApiError(c, err)
			return
		}
		if !slices.Contains(record.Channels, id) {
			record.Channels = append(record.Channels, id)
		}
	}
	for _, source := range request.Sources {
		if !slices.Contains(record.Sources, source) {
			record.Sources = append(record.Sources, source)
		}
	}

	if request.HideSources {
		var listed []string
		err := model.DB.Model(&model.Model{}).
			Where("model_name IN ? AND name_rule = ? AND status = ?", request.Sources, model.NameRuleExact, model.ModelStatusEnabled).
			Pluck("model_name", &listed).Error
		if err == nil && len(listed) > 0 {
			err = model.DB.Model(&model.Model{}).
				Where("model_name IN ? AND name_rule = ?", listed, model.NameRuleExact).
				Update("status", model.ModelStatusDisabled).Error
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
		for _, name := range listed {
			if !slices.Contains(record.Hidden, name) {
				record.Hidden = append(record.Hidden, name)
			}
		}
	}

	// The category is where visitors find the model; a category the merged
	// name does not fit is left for the administrator.
	if err := updatePricingCategories(func(categories []pricingCategory) bool {
		return mergePricingCategory(categories, request.Target, metadataFrom)
	}); err != nil {
		common.SysError(common.LogText("model merge %q: pricing category not updated: %s", request.Target, err.Error()))
	}

	slices.Sort(record.Channels)
	merges[request.Target] = record
	if err := writeOnboardingOption(modelMergesOption, merges); err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	model.RefreshPricing()
	common.ApiSuccess(c, record)
}

// SplitModel undoes a merge: the name leaves the lines the merge added it
// to and the hidden sources are listed again. The name keeps its price, so
// merging it again starts from where it was.
func SplitModel(c *gin.Context) {
	var request struct {
		Target string `json:"target"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	target := strings.TrimSpace(request.Target)
	merges := readModelMerges()
	record, ok := merges[target]
	if !ok {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This model was not merged"))
		return
	}
	for _, id := range record.Channels {
		err := setChannelModels(id, func(served []string) []string {
			return slices.DeleteFunc(served, func(name string) bool { return name == target })
		})
		// A line deleted since the merge has nothing to take the name off.
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			common.ApiError(c, err)
			return
		}
	}
	if len(record.Hidden) > 0 {
		err := model.DB.Model(&model.Model{}).
			Where("model_name IN ? AND name_rule = ? AND status = ?", record.Hidden, model.NameRuleExact, model.ModelStatusDisabled).
			Update("status", model.ModelStatusEnabled).Error
		if err != nil {
			common.ApiError(c, err)
			return
		}
	}
	if record.CreatedMetadata {
		metadata, err := exactModelMetadata(target)
		if err == nil && metadata != nil {
			_, err = model.DeleteModelMetadata([]int{metadata.Id}, false, false)
		}
		if err != nil {
			common.ApiError(c, err)
			return
		}
	}
	if err := updatePricingCategories(func(categories []pricingCategory) bool {
		return dropPricingCategoryModel(categories, target)
	}); err != nil {
		common.SysError(common.LogText("model split %q: pricing category not updated: %s", target, err.Error()))
	}
	routes := model.GetModelRoutes()
	if _, routed := routes[target]; routed {
		delete(routes, target)
		if encoded, err := common.Marshal(routes); err == nil {
			_ = model.UpdateOption(model.ModelRoutesOption, string(encoded))
		}
	}
	delete(merges, target)
	if err := writeOnboardingOption(modelMergesOption, merges); err != nil {
		common.ApiError(c, err)
		return
	}
	model.InitChannelCache()
	model.RefreshPricing()
	common.ApiSuccess(c, record)
}
