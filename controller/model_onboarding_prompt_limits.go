package controller

import (
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
)

// promptLimitRaisedNotifiedOption keeps, per model, the higher limit its
// suppliers state that was announced, so each raise is announced once.
const promptLimitRaisedNotifiedOption = "OnboardingPromptLimitRaisedNotified"

// minUpstreamPromptLimit is the lowest stated limit taken seriously. A smaller
// one reads as a broken catalog, which must not refuse every prompt.
const minUpstreamPromptLimit = 100

// stampUpstreamPromptLimit records a catalog's prompt limit on the supplier
// rows of the given models.
func stampUpstreamPromptLimit(models map[string]map[string]any, names []string, limit float64) {
	if limit < minUpstreamPromptLimit {
		return
	}
	for _, name := range names {
		models[name][upstreamPromptLimitField] = limit
	}
}

// upstreamPromptLimits compares the limits suppliers state with the built-in
// ones. A model takes the lowest limit of its serving lines: below the
// built-in one it is tightened, whatever the other lines say. It is raised
// only when every serving line states a limit above the built-in one, since a
// line that states none may still refuse. tightened is keyed by lower-case
// name, raised by model name.
func upstreamPromptLimits(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot) (tightened, raised map[string]int) {
	lowest := make(map[string]int)
	unstated := make(map[string]bool)
	for _, row := range rows {
		latest := snapshots[strconv.Itoa(row.ID)].Latest
		for _, name := range row.models {
			name = strings.TrimSpace(name)
			stated, _ := latest[name][upstreamPromptLimitField].(float64)
			if stated < minUpstreamPromptLimit {
				unstated[name] = true
				continue
			}
			limit := int(min(stated, 1_000_000))
			if known, ok := lowest[name]; !ok || limit < known {
				lowest[name] = limit
			}
		}
	}
	tightened, raised = map[string]int{}, map[string]int{}
	for name, limit := range lowest {
		builtIn := operation_setting.BuiltInTaskPromptMaxLength(name)
		switch {
		case limit < builtIn:
			tightened[strings.ToLower(name)] = limit
		case limit > builtIn && !unstated[name]:
			raised[name] = limit
		}
	}
	return tightened, raised
}

// syncUpstreamPromptLimits applies the lower limits suppliers state and puts
// what changed into the run digest. A higher limit is only announced: the
// task plugin holds prompts to a limit of its own that has to move with it.
func syncUpstreamPromptLimits(rows []upstreamPriceChannel, snapshots map[string]upstreamPriceSnapshot) {
	tightened, raised := upstreamPromptLimits(rows, snapshots)
	previous := operation_setting.GetTaskPromptLimitSetting().Tightened
	if !maps.Equal(tightened, previous) {
		if err := writeOnboardingOption(operation_setting.TaskPromptTightenedOption, tightened); err != nil {
			common.SysError(common.LogText("failed to save the suppliers' prompt limits: %s", err.Error()))
			return
		}
		names := slices.Sorted(maps.Keys(tightened))
		for name := range previous {
			if _, still := tightened[name]; !still {
				names = append(names, name)
			}
		}
		for _, name := range names {
			if tightened[name] == previous[name] {
				continue
			}
			before := operation_setting.BuiltInTaskPromptMaxLength(name)
			if previous[name] > 0 {
				before = previous[name]
			}
			service.AddFeishuDigestNote(i18n.Translate(balanceAlertLanguage, i18n.MsgPromptLimitChanged, map[string]any{
				"Model": name, "Before": before, "After": operation_setting.TaskPromptMaxLength(name),
			}))
		}
	}

	notified := readOnboardingOption[map[string]int](promptLimitRaisedNotifiedOption)
	if maps.Equal(raised, notified) {
		return
	}
	if err := writeOnboardingOption(promptLimitRaisedNotifiedOption, raised); err != nil {
		common.SysError(common.LogText("failed to save the announced prompt limit raises: %s", err.Error()))
		return
	}
	for _, name := range slices.Sorted(maps.Keys(raised)) {
		if notified[name] == raised[name] {
			continue
		}
		service.AddFeishuDigestNote(i18n.Translate(balanceAlertLanguage, i18n.MsgPromptLimitRaised, map[string]any{
			"Model": name, "Current": operation_setting.BuiltInTaskPromptMaxLength(name), "Stated": raised[name],
		}))
	}
}

// supplierRefusedPromptLength reports a failure where the supplier, not the
// gateway or the task plugin, found the prompt too long: our limit for the
// model is above the supplier's.
func supplierRefusedPromptLength(raw string) bool {
	return !strings.Contains(raw, "characters, at most") && !strings.Contains(raw, "prompt must be at most")
}
