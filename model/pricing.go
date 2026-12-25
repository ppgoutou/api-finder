package model

import (
	"maps"
	"reflect"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/setting/billing_setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/QuantumNous/new-api/types"
)

type PricingPluginVariant struct {
	PluginKey            string                               `json:"plugin_key"`
	PluginName           string                               `json:"plugin_name"`
	Icon                 string                               `json:"icon,omitempty"`
	BillingExpr          string                               `json:"billing_expr"`
	BillingMode          string                               `json:"billing_mode"`
	BillingUsageSchema   map[string]jsplugin.UsageFieldSchema `json:"billing_usage_schema"`
	BillingUsageExamples []jsplugin.UsageExample              `json:"billing_usage_examples,omitempty"`
}

type Pricing struct {
	BillingPluginVariants []PricingPluginVariant `json:"billing_plugin_variants,omitempty"`
	ModelName             string                 `json:"model_name"`
	DisplayName           string                 `json:"display_name,omitempty"`
	Description           string                 `json:"description,omitempty"`
	Icon                  string                 `json:"icon,omitempty"`
	Tags                  string                 `json:"tags,omitempty"`
	VendorID              int                    `json:"vendor_id,omitempty"`
	// Unavailable marks a listed model that refuses new requests for now.
	Unavailable       bool   `json:"unavailable,omitempty"`
	UnavailableReason string `json:"unavailable_reason,omitempty"`
	// VideoCard is set on a model the viewer gets for video cards alone; filled
	// per request, never cached.
	VideoCard              *VideoCardOffer         `json:"video_card,omitempty"`
	QuotaType              int                     `json:"quota_type"`
	ModelRatio             float64                 `json:"model_ratio"`
	ModelPrice             float64                 `json:"model_price"`
	OwnerBy                string                  `json:"owner_by"`
	CompletionRatio        float64                 `json:"completion_ratio"`
	CacheRatio             *float64                `json:"cache_ratio,omitempty"`
	CreateCacheRatio       *float64                `json:"create_cache_ratio,omitempty"`
	ImageRatio             *float64                `json:"image_ratio,omitempty"`
	AudioRatio             *float64                `json:"audio_ratio,omitempty"`
	AudioCompletionRatio   *float64                `json:"audio_completion_ratio,omitempty"`
	EnableGroup            []string                `json:"enable_groups"`
	SupportedEndpointTypes []constant.EndpointType `json:"supported_endpoint_types"`
	BillingMode            string                  `json:"billing_mode,omitempty"`
	BillingExpr            string                  `json:"billing_expr,omitempty"`
	OfficialPriceExpr      string                  `json:"official_price_expr,omitempty"`
	// OfficialPrice is the official price table a model inherits from its
	// pricing category; filled per request, never cached.
	OfficialPrice        *OfficialPriceTable                  `json:"official_price,omitempty"`
	BillingUsageSchema   map[string]jsplugin.UsageFieldSchema `json:"billing_usage_schema,omitempty"`
	BillingUsageExamples []jsplugin.UsageExample              `json:"billing_usage_examples,omitempty"`
	// ModelLimits is what the serving plugin says the model can generate.
	ModelLimits *jsplugin.ModelLimits `json:"model_limits,omitempty"`
	// PromptMaxLength is the longest prompt, in Unicode characters, a model
	// served by a task plugin accepts.
	PromptMaxLength int    `json:"prompt_max_length,omitempty"`
	PricingVersion  string `json:"pricing_version,omitempty"`
}

type PricingVendor struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description,omitempty"`
	Icon        string `json:"icon,omitempty"`
}

var (
	pricingMap           []Pricing
	vendorsList          []PricingVendor
	supportedEndpointMap map[string]common.EndpointInfo
	lastGetPricingTime   time.Time
	updatePricingLock    sync.Mutex
	// Task plugin routing generation the cached pricing was built from.
	pricingPluginGeneration uint64

	// 缓存映射：模型名 -> 启用分组 / 计费类型
	modelEnableGroups     = make(map[string][]string)
	modelQuotaTypeMap     = make(map[string]int)
	modelUnavailable      = make(map[string]string)
	modelEnableGroupsLock = sync.RWMutex{}
)

var (
	modelSupportEndpointTypes = make(map[string][]constant.EndpointType)
	modelSupportEndpointsLock = sync.RWMutex{}
)

// pricingCacheStale reports whether the cached pricing is over a minute old,
// empty, or built from an earlier task plugin generation. Task plugins load in
// the background at startup, so pricing built before they finish lacks their
// usage schemas and must be rebuilt as soon as the plugins are published.
func pricingCacheStale() bool {
	return time.Since(lastGetPricingTime) > time.Minute*1 ||
		len(pricingMap) == 0 ||
		jsplugin.DefaultRegistry.Generation().Number != pricingPluginGeneration
}

// OfficialPriceTable is a display-only official price entered the way the
// pricing page shows it: per output second by option, such as resolution, for
// video models, or per 1M tokens for token models. Amounts are USD before any
// group ratio; a video row may also carry the vendor's CNY price, which
// Chinese interfaces show instead. A model shows only the rows of the options
// it supports.
type OfficialPriceTable struct {
	Kind       string                  `json:"kind"`
	Rows       []OfficialPriceVideoRow `json:"rows,omitempty"`
	Input      *float64                `json:"input,omitempty"`
	Output     *float64                `json:"output,omitempty"`
	CacheRead  *float64                `json:"cache_read,omitempty"`
	CacheWrite *float64                `json:"cache_write,omitempty"`
}

// OfficialPriceVideoRow is the official price of one video option, with the
// per-second price of orders that carry a reference video when it differs.
// The CNY amounts are the vendor's own CNY list price, not a conversion.
type OfficialPriceVideoRow struct {
	Option             string   `json:"option"`
	Second             float64  `json:"second"`
	ReferenceSecond    *float64 `json:"reference_second,omitempty"`
	SecondCNY          *float64 `json:"second_cny,omitempty"`
	ReferenceSecondCNY *float64 `json:"reference_second_cny,omitempty"`
}

func GetPricing() []Pricing {
	if pricingCacheStale() {
		updatePricingLock.Lock()
		defer updatePricingLock.Unlock()
		// Double check after acquiring the lock
		if pricingCacheStale() {
			modelSupportEndpointsLock.Lock()
			defer modelSupportEndpointsLock.Unlock()
			updatePricing()
		}
	}
	return pricingMap
}

func InvalidatePricingCache() {
	updatePricingLock.Lock()
	defer updatePricingLock.Unlock()

	pricingMap = nil
	vendorsList = nil
	lastGetPricingTime = time.Time{}
}

// GetVendors 返回当前定价接口使用到的供应商信息
func GetVendors() []PricingVendor {
	if pricingCacheStale() {
		// 保证先刷新一次
		GetPricing()
	}
	return vendorsList
}

func GetModelSupportEndpointTypes(model string) []constant.EndpointType {
	if model == "" {
		return make([]constant.EndpointType, 0)
	}
	modelSupportEndpointsLock.RLock()
	defer modelSupportEndpointsLock.RUnlock()
	if endpoints, ok := modelSupportEndpointTypes[model]; ok {
		return endpoints
	}
	return make([]constant.EndpointType, 0)
}

func getPricingEndpointTypesForAbility(ability AbilityWithChannel, advancedCustomConfigs map[int]*dto.AdvancedCustomConfig) []constant.EndpointType {
	if ability.ChannelType != constant.ChannelTypeAdvancedCustom {
		return common.GetEndpointTypesByChannelType(ability.ChannelType, ability.Model)
	}
	if config := advancedCustomConfigs[ability.ChannelId]; config != nil {
		return config.SupportedEndpointTypesForModel(ability.Model)
	}
	return common.GetEndpointTypesByChannelType(ability.ChannelType, ability.Model)
}

// loadPricingAdvancedCustomConfigs runs inside updatePricing while
// updatePricingLock is held, and nests channelSyncLock.RLock. This defines the
// global lock order updatePricingLock -> channelSyncLock: any code path holding
// channelSyncLock must release it before touching the pricing cache (see
// InitChannelCache / CacheUpdateChannel), otherwise it deadlocks.
// The returned configs are pointers shared with the channel cache; they are
// replaced wholesale on update and never mutated in place, so reading them after
// RUnlock is safe.
func loadPricingAdvancedCustomConfigs(enableAbilities []AbilityWithChannel) map[int]*dto.AdvancedCustomConfig {
	channelIDs := make([]int, 0)
	seen := make(map[int]struct{})
	for _, ability := range enableAbilities {
		if ability.ChannelType != constant.ChannelTypeAdvancedCustom {
			continue
		}
		if _, exists := seen[ability.ChannelId]; exists {
			continue
		}
		seen[ability.ChannelId] = struct{}{}
		channelIDs = append(channelIDs, ability.ChannelId)
	}
	if len(channelIDs) == 0 {
		return nil
	}

	configs := make(map[int]*dto.AdvancedCustomConfig, len(channelIDs))
	if common.MemoryCacheEnabled {
		channelSyncLock.RLock()
		defer channelSyncLock.RUnlock()
		for _, channelID := range channelIDs {
			if config := channel2advancedCustomConfig[channelID]; config != nil {
				configs[channelID] = config
			}
		}
		return configs
	}

	for _, channelID := range channelIDs {
		channel, err := CacheGetChannel(channelID)
		if err != nil {
			common.SysLog(common.LogText("load advanced custom channel settings error: channel_id=%d, error=%v", channelID, err))
			continue
		}
		if channel.Type != constant.ChannelTypeAdvancedCustom {
			continue
		}
		if config := channel.GetOtherSettings().AdvancedCustom; config != nil {
			configs[channelID] = config
		}
	}
	return configs
}

func appendPricingEndpoint(endpoints []string, endpoint string) []string {
	if endpoint == "" || common.StringsContains(endpoints, endpoint) {
		return endpoints
	}
	return append(endpoints, endpoint)
}

func updatePricing() {
	//modelRatios := common.GetModelRatios()
	enableAbilities, err := GetAllEnableAbilityWithChannels()
	if err != nil {
		common.SysLog(common.LogText("GetAllEnableAbilityWithChannels error: %v", err))
		return
	}
	// 预加载模型元数据与供应商一次，避免循环查询
	var allMeta []Model
	_ = DB.Find(&allMeta).Error
	names := make([]string, 0, len(enableAbilities))
	for _, ability := range enableAbilities {
		names = append(names, ability.Model)
	}
	metaMap := resolveModelMetadata(allMeta, names)

	// 预加载供应商
	var vendors []Vendor
	_ = DB.Find(&vendors).Error
	vendorMap := make(map[int]*Vendor)
	for i := range vendors {
		vendorMap[vendors[i].Id] = &vendors[i]
	}

	// 初始化默认供应商映射
	initDefaultVendorMapping(metaMap, vendorMap, enableAbilities)

	// 构建对前端友好的供应商列表
	vendorsList = make([]PricingVendor, 0, len(vendorMap))
	for _, v := range vendorMap {
		vendorsList = append(vendorsList, PricingVendor{
			ID:          v.Id,
			Name:        v.Name,
			Description: v.Description,
			Icon:        v.Icon,
		})
	}

	modelGroupsMap := make(map[string]*types.Set[string])

	for _, ability := range enableAbilities {
		groups, ok := modelGroupsMap[ability.Model]
		if !ok {
			groups = types.NewSet[string]()
			modelGroupsMap[ability.Model] = groups
		}
		groups.Add(ability.Group)
	}

	//这里使用切片而不是Set，因为一个模型可能支持多个端点类型，并且第一个端点是优先使用端点
	modelSupportEndpointsStr := make(map[string][]string)
	advancedCustomConfigs := loadPricingAdvancedCustomConfigs(enableAbilities)

	// 先根据已有能力填充原生端点
	for _, ability := range enableAbilities {
		endpoints := modelSupportEndpointsStr[ability.Model]
		channelTypes := getPricingEndpointTypesForAbility(ability, advancedCustomConfigs)
		for _, channelType := range channelTypes {
			if !common.StringsContains(endpoints, string(channelType)) {
				endpoints = append(endpoints, string(channelType))
			}
		}
		modelSupportEndpointsStr[ability.Model] = endpoints
	}

	// 再补充模型自定义端点：若配置有效则追加到已有推断，不再裁剪渠道真实能力
	for modelName, meta := range metaMap {
		if strings.TrimSpace(meta.Endpoints) == "" {
			continue
		}
		var raw map[string]any
		if err := common.Unmarshal([]byte(meta.Endpoints), &raw); err == nil {
			endpoints := modelSupportEndpointsStr[modelName]
			for k, v := range raw {
				switch v.(type) {
				case string, map[string]any:
					endpoints = appendPricingEndpoint(endpoints, k)
				}
			}
			if len(endpoints) > 0 {
				modelSupportEndpointsStr[modelName] = endpoints
			}
		}
	}

	modelSupportEndpointTypes = make(map[string][]constant.EndpointType)
	for model, endpoints := range modelSupportEndpointsStr {
		supportedEndpoints := make([]constant.EndpointType, 0)
		for _, endpointStr := range endpoints {
			endpointType := constant.EndpointType(endpointStr)
			supportedEndpoints = append(supportedEndpoints, endpointType)
		}
		modelSupportEndpointTypes[model] = supportedEndpoints
	}

	// 构建全局 supportedEndpointMap（默认 + 自定义覆盖）
	supportedEndpointMap = make(map[string]common.EndpointInfo)
	// 1. 默认端点
	for _, endpoints := range modelSupportEndpointTypes {
		for _, et := range endpoints {
			if info, ok := common.GetDefaultEndpointInfo(et); ok {
				if _, exists := supportedEndpointMap[string(et)]; !exists {
					supportedEndpointMap[string(et)] = info
				}
			}
		}
	}
	// 2. 自定义端点（models 表）覆盖默认
	for _, meta := range metaMap {
		if strings.TrimSpace(meta.Endpoints) == "" {
			continue
		}
		var raw map[string]any
		if err := common.Unmarshal([]byte(meta.Endpoints), &raw); err == nil {
			for k, v := range raw {
				switch val := v.(type) {
				case string:
					supportedEndpointMap[k] = common.EndpointInfo{Path: val, Method: "POST"}
				case map[string]any:
					ep := common.EndpointInfo{Method: "POST"}
					if p, ok := val["path"].(string); ok {
						ep.Path = p
					}
					if m, ok := val["method"].(string); ok {
						ep.Method = strings.ToUpper(m)
					}
					supportedEndpointMap[k] = ep
				default:
					// ignore unsupported types
				}
			}
		}
	}

	pricingMap = make([]Pricing, 0)
	pluginGeneration := jsplugin.DefaultRegistry.Generation()
	pricingPluginGeneration = pluginGeneration.Number
	for model, groups := range modelGroupsMap {
		pricing := Pricing{
			ModelName:              model,
			EnableGroup:            groups.Items(),
			SupportedEndpointTypes: modelSupportEndpointTypes[model],
		}

		// 补充模型元数据（描述、标签、供应商、状态）
		if meta, ok := metaMap[model]; ok {
			// 若模型被禁用，则直接跳过，不返回给前端
			if meta.Status == ModelStatusDisabled {
				continue
			}
			if meta.Status == ModelStatusUnavailable {
				pricing.Unavailable = true
				pricing.UnavailableReason = meta.UnavailableReason
			}
			pricing.DisplayName = meta.DisplayName
			pricing.Description = meta.Description
			pricing.Icon = meta.Icon
			pricing.Tags = meta.Tags
			pricing.VendorID = meta.VendorID
		}
		modelPrice, findPrice := ratio_setting.GetModelPrice(model, false)
		if findPrice {
			pricing.ModelPrice = modelPrice
			pricing.QuotaType = 1
		} else {
			modelRatio, _, _ := ratio_setting.GetModelRatio(model)
			pricing.ModelRatio = modelRatio
			pricing.CompletionRatio = ratio_setting.GetCompletionRatio(model)
			pricing.QuotaType = 0
		}
		if cacheRatio, ok := ratio_setting.GetCacheRatio(model); ok {
			pricing.CacheRatio = &cacheRatio
		}
		if createCacheRatio, ok := ratio_setting.GetCreateCacheRatio(model); ok {
			pricing.CreateCacheRatio = &createCacheRatio
		}
		if imageRatio, ok := ratio_setting.GetImageRatio(model); ok {
			pricing.ImageRatio = &imageRatio
		}
		if ratio_setting.ContainsAudioRatio(model) {
			audioRatio := ratio_setting.GetAudioRatio(model)
			pricing.AudioRatio = &audioRatio
		}
		if ratio_setting.ContainsAudioCompletionRatio(model) {
			audioCompletionRatio := ratio_setting.GetAudioCompletionRatio(model)
			pricing.AudioCompletionRatio = &audioCompletionRatio
		}
		if billingMode := billing_setting.GetBillingMode(model); billingMode == "tiered_expr" {
			if expr, ok := billing_setting.GetBillingExpr(model); ok && strings.TrimSpace(expr) != "" {
				pricing.BillingMode = billingMode
				pricing.BillingExpr = expr
			}
		} else if target, resolved := ResolveTaskModelAlias(pluginGeneration, model); resolved && target.Declared != "" {
			if tailMode := billing_setting.GetBillingMode(target.Declared); tailMode == "tiered_expr" {
				if expr, ok := billing_setting.GetBillingExpr(target.Declared); ok && strings.TrimSpace(expr) != "" {
					pricing.BillingMode = tailMode
					pricing.BillingExpr = expr
				}
			}
		}
		if expr, ok := billing_setting.GetOfficialPriceExpr(model); ok && strings.TrimSpace(expr) != "" {
			pricing.OfficialPriceExpr = expr
		}
		usageModel := model
		plugin, ok := pluginGeneration.GetByModel(model)
		if !ok {
			if target, resolved := ResolveTaskModelAlias(pluginGeneration, model); resolved {
				plugin, ok = pluginGeneration.Get(target.PluginKey)
				usageModel = target.Declared
			}
		}
		if ok && plugin != nil {
			pricing.PromptMaxLength = operation_setting.TaskPromptMaxLength(model)
			usageSchema, usageExamples := plugin.Meta.UsageForModel(usageModel)
			pricing.BillingUsageSchema, pricing.BillingUsageExamples = withoutWithdrawnOptions(model,
				jsplugin.CloneUsageSchema(usageSchema), jsplugin.CloneUsageExamples(usageExamples))
			if limits, declared := plugin.Meta.LimitsForModel(usageModel); declared {
				pricing.ModelLimits = &limits
			}
		}
		providers := pluginGeneration.PluginsByModel(model)
		hasProviderOverride := false
		for _, provider := range providers {
			if _, configured := billing_setting.GetPluginBillingExpr(provider.Meta.Key, model); configured {
				hasProviderOverride = true
				break
			}
		}
		if hasProviderOverride || (len(providers) >= 2 && pricing.BillingMode == billing_setting.BillingModeTieredExpr) {
			for _, provider := range providers {
				schema, examples := provider.Meta.UsageForModel(model)
				if schema == nil {
					schema = map[string]jsplugin.UsageFieldSchema{}
				}
				expression, hasExpression := billing_setting.ResolveTaskBillingExpr(provider.Meta.Key, model, "")
				mode := billing_setting.BillingModeRatio
				if hasExpression || billing_setting.GetBillingMode(model) == billing_setting.BillingModeTieredExpr {
					mode = billing_setting.BillingModeTieredExpr
				}
				if mode == billing_setting.BillingModeTieredExpr && !billing_setting.TaskExprCompatible(expression, schema) {
					expression = ""
				}
				pricing.BillingPluginVariants = append(pricing.BillingPluginVariants, PricingPluginVariant{
					PluginKey: provider.Meta.Key, PluginName: provider.Meta.Name, Icon: provider.Meta.Icon,
					BillingExpr: expression, BillingMode: mode,
					BillingUsageSchema: jsplugin.CloneUsageSchema(schema), BillingUsageExamples: jsplugin.CloneUsageExamples(examples),
				})
			}
		}
		if variantsMatchModel(pricing) {
			// Every line charges the model's own price on the same fields, so
			// per-supplier tabs would only show visitors who the suppliers are.
			// The model offers every option any of its lines serves.
			lines := make([]map[string]jsplugin.UsageFieldSchema, 0, len(pricing.BillingPluginVariants))
			for _, variant := range pricing.BillingPluginVariants {
				lines = append(lines, variant.BillingUsageSchema)
			}
			withdrawn := GetModelWithdrawnOptions()[model]
			for key := range billingexpr.UsedUsageKeys(pricing.BillingExpr) {
				offered, declared := pricing.BillingUsageSchema[key]
				if !declared {
					continue
				}
				offered = offerLineOptions(offered, key, lines)
				offered.Enum = slices.DeleteFunc(offered.Enum, func(option string) bool {
					return slices.Contains(withdrawn[key], option)
				})
				for _, option := range withdrawn[key] {
					delete(offered.EnumLabels, option)
				}
				pricing.BillingUsageSchema[key] = offered
			}
			pricing.BillingPluginVariants = nil
		}
		pricingMap = append(pricingMap, pricing)
	}

	// 防止大更新后数据不通用
	if len(pricingMap) > 0 {
		pricingMap[0].PricingVersion = "5a90f2b86c08bd983a9a2e6d66c255f4eaef9c4bc934386d2b6ae84ef0ff1f1f"
	}

	// 刷新缓存映射，供高并发快速查询
	modelEnableGroupsLock.Lock()
	modelEnableGroups = make(map[string][]string)
	modelQuotaTypeMap = make(map[string]int)
	modelUnavailable = make(map[string]string)
	for _, p := range pricingMap {
		modelEnableGroups[p.ModelName] = p.EnableGroup
		modelQuotaTypeMap[p.ModelName] = p.QuotaType
		if p.Unavailable {
			modelUnavailable[p.ModelName] = p.UnavailableReason
		}
	}
	modelEnableGroupsLock.Unlock()

	lastGetPricingTime = time.Now()
}

// GetSupportedEndpointMap 返回全局端点到路径的映射
func GetSupportedEndpointMap() map[string]common.EndpointInfo {
	return supportedEndpointMap
}

// offerLineOptions gives a field of a model several supplier lines serve every
// option any of those lines declares for it. The line with the most options
// sets their order. A field no line gives options keeps its own.
func offerLineOptions(field jsplugin.UsageFieldSchema, key string, lines []map[string]jsplugin.UsageFieldSchema) jsplugin.UsageFieldSchema {
	var options []string
	for _, line := range lines {
		if declared := line[key].Enum; len(declared) > len(options) {
			options = slices.Clone(declared)
		}
	}
	if len(options) == 0 {
		return field
	}
	labels := map[string]jsplugin.LocalizedText{}
	for _, line := range lines {
		for _, option := range line[key].Enum {
			if !slices.Contains(options, option) {
				options = append(options, option)
			}
		}
		maps.Copy(labels, line[key].EnumLabels)
	}
	field.Enum, field.EnumLabels = options, nil
	if len(labels) > 0 {
		field.EnumLabels = labels
	}
	return field
}

// variantsMatchModel reports whether every plugin variant prices the model
// exactly as the model's own price does: same mode, same expression, and the
// same declaration of each usage field that expression reads, whichever of
// its options a line serves. Fields the price never reads do not change what
// a request costs.
func variantsMatchModel(pricing Pricing) bool {
	if len(pricing.BillingPluginVariants) == 0 {
		return false
	}
	used := billingexpr.UsedUsageKeys(pricing.BillingExpr)
	first := pricing.BillingPluginVariants[0]
	for _, variant := range pricing.BillingPluginVariants {
		if variant.BillingMode != pricing.BillingMode || variant.BillingExpr != pricing.BillingExpr {
			return false
		}
		for key := range used {
			declared, ok := variant.BillingUsageSchema[key]
			expected, expectedOK := first.BillingUsageSchema[key]
			// A line may serve only some of the options: which ones a line
			// takes is routing, not a different price.
			declared.Enum, declared.EnumLabels = nil, nil
			expected.Enum, expected.EnumLabels = nil, nil
			if ok != expectedOK || !reflect.DeepEqual(declared, expected) {
				return false
			}
		}
	}
	return true
}

// PerVideoModel is a model on sale at one price per video whatever its length,
// with the resolutions it offers, in the supplier plugin's order.
type PerVideoModel struct {
	Model       string   `json:"model"`
	DisplayName string   `json:"display_name,omitempty"`
	Resolutions []string `json:"resolutions"`
	// Unavailable marks a listed model that refuses new requests for now.
	Unavailable bool `json:"unavailable,omitempty"`
}

// PerVideo reports whether the model is charged by its number of videos alone.
// One whose price also counts anything else, such as seconds, is not.
func (p Pricing) PerVideo() bool {
	if p.BillingMode != billing_setting.BillingModeTieredExpr {
		return false
	}
	used := billingexpr.UsedUsageKeys(p.BillingExpr)
	for key := range used {
		if key != "videos" && len(p.BillingUsageSchema[key].Enum) == 0 {
			return false
		}
	}
	return used["videos"]
}

// PerVideoModels picks the models charged by their number of videos alone.
func PerVideoModels(pricings []Pricing) []PerVideoModel {
	models := []PerVideoModel{}
	for _, pricing := range pricings {
		if !pricing.PerVideo() {
			continue
		}
		resolutions := make([]string, 0, len(pricing.BillingUsageSchema["resolution"].Enum))
		for _, resolution := range pricing.BillingUsageSchema["resolution"].Enum {
			resolutions = append(resolutions, strings.ToLower(resolution))
		}
		models = append(models, PerVideoModel{Model: pricing.ModelName, DisplayName: pricing.DisplayName,
			Resolutions: resolutions, Unavailable: pricing.Unavailable})
	}
	slices.SortFunc(models, func(a, b PerVideoModel) int { return strings.Compare(a.Model, b.Model) })
	return models
}
