package model

import (
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync/atomic"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
)

// ModelWithdrawnOptionsOption stores, per model, the option values that are
// no longer sold although the serving plugin still declares them: usage field
// → values, such as resolution → 1080p after the supplier dropped that tier.
// A withdrawn value leaves the model's public usage schema and examples, and
// a request that resolves to it is refused before it is charged.
const ModelWithdrawnOptionsOption = "ModelWithdrawnOptions"

var modelWithdrawnOptions atomic.Pointer[map[string]map[string][]string]

// LoadModelWithdrawnOptions replaces the withdrawn options in use.
func LoadModelWithdrawnOptions(raw string) error {
	options := map[string]map[string][]string{}
	if strings.TrimSpace(raw) != "" {
		if err := common.UnmarshalJsonStr(raw, &options); err != nil {
			return err
		}
	}
	modelWithdrawnOptions.Store(&options)
	return nil
}

// GetModelWithdrawnOptions returns every model's withdrawn options. The
// result must not be modified.
func GetModelWithdrawnOptions() map[string]map[string][]string {
	if options := modelWithdrawnOptions.Load(); options != nil {
		return *options
	}
	return nil
}

// WithdrawnOptionError reports the first usage fact of a request that is a
// withdrawn option of the model, naming the values still sold when the schema
// tells them.
func WithdrawnOptionError(modelName string, facts map[string]any, schema map[string]jsplugin.UsageFieldSchema) error {
	withdrawn := GetModelWithdrawnOptions()[modelName]
	for _, field := range slices.Sorted(maps.Keys(withdrawn)) {
		value, ok := facts[field].(string)
		if !ok || !slices.Contains(withdrawn[field], value) {
			continue
		}
		offered := slices.DeleteFunc(slices.Clone(schema[field].Enum), func(option string) bool {
			return slices.Contains(withdrawn[field], option)
		})
		if len(offered) == 0 {
			return fmt.Errorf("%s %s is not offered for model %s", field, value, modelName)
		}
		return fmt.Errorf("%s %s is not offered for model %s; set %s to one of: %s", field, value, modelName, field, strings.Join(offered, ", "))
	}
	return nil
}

// withoutWithdrawnOptions drops a model's withdrawn values from a cloned
// usage schema and the examples that use them.
func withoutWithdrawnOptions(modelName string, schema map[string]jsplugin.UsageFieldSchema, examples []jsplugin.UsageExample) (map[string]jsplugin.UsageFieldSchema, []jsplugin.UsageExample) {
	withdrawn := GetModelWithdrawnOptions()[modelName]
	if len(withdrawn) == 0 {
		return schema, examples
	}
	for field, values := range withdrawn {
		declared, ok := schema[field]
		if !ok {
			continue
		}
		declared.Enum = slices.DeleteFunc(declared.Enum, func(option string) bool { return slices.Contains(values, option) })
		for _, value := range values {
			delete(declared.EnumLabels, value)
		}
		schema[field] = declared
	}
	examples = slices.DeleteFunc(examples, func(example jsplugin.UsageExample) bool {
		for field, values := range withdrawn {
			if value, ok := example.Facts[field].(string); ok && slices.Contains(values, value) {
				return true
			}
		}
		return false
	})
	return schema, examples
}
