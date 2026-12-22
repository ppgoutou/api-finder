package controller

import (
	"cmp"
	"context"
	"errors"
	"math"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	modelDiagnosisInterval = 10 * time.Minute
	// modelDiagnosisLastCheckOption keeps when the last check succeeded and
	// what the last failed one ran into.
	modelDiagnosisLastCheckOption = "ModelDiagnosisLastCheck"
	maxDiagnosisIgnoreHours       = 30 * 24
)

type modelDiagnosisCheck struct {
	At int64 `json:"at"`
	// Failed is set while the latest check did not finish.
	Failed bool   `json:"failed"`
	Error  string `json:"error,omitempty"`
}

// modelDiagnosisMutex keeps the checks of this node apart: a page asking for
// one waits for the scheduled one.
var modelDiagnosisMutex sync.Mutex

// runModelDiagnosis checks every model once and stores what needs attention.
// It changes no price, line or model.
func runModelDiagnosis(now time.Time) (found int, err error) {
	modelDiagnosisMutex.Lock()
	defer modelDiagnosisMutex.Unlock()
	last := readOnboardingOption[modelDiagnosisCheck](modelDiagnosisLastCheckOption)
	defer func() {
		if err != nil {
			last.Failed, last.Error = true, err.Error()
		} else {
			last = modelDiagnosisCheck{At: now.Unix()}
		}
		if saveErr := writeOnboardingOption(modelDiagnosisLastCheckOption, last); saveErr != nil && err == nil {
			err = saveErr
		}
	}()
	input, err := readDiagnosisInput(now)
	if err != nil {
		return 0, err
	}
	findings, err := input.diagnose()
	if err != nil {
		return 0, err
	}
	issues := make([]model.ModelIssue, 0, len(findings))
	for _, finding := range findings {
		evidence, err := common.Marshal(finding.evidence)
		if err != nil {
			return 0, err
		}
		finding.issue.Evidence = string(evidence)
		issues = append(issues, finding.issue)
	}
	return len(issues), model.SaveModelIssues(issues, now.Unix(), input.active)
}

// modelDiagnosisHandler checks the models every few minutes.
type modelDiagnosisHandler struct{}

func (modelDiagnosisHandler) Type() string { return model.SystemTaskTypeModelDiagnosis }

func (modelDiagnosisHandler) Enabled() bool { return true }

func (modelDiagnosisHandler) Interval() time.Duration { return modelDiagnosisInterval }

func (modelDiagnosisHandler) NewPayload() any { return nil }

func (modelDiagnosisHandler) Run(_ context.Context, task *model.SystemTask, runnerID string) {
	found, err := runModelDiagnosis(time.Now())
	if err != nil {
		common.SysError(common.LogText("model diagnosis failed: %s", err.Error()))
		finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusFailed, nil, err)
		return
	}
	finishSystemTaskHandler(task, runnerID, model.SystemTaskStatusSucceeded, map[string]any{"issues": found}, nil)
}

type modelIssueView struct {
	model.ModelIssue
	Evidence diagnosisEvidence `json:"evidence"`
}

func respondModelDiagnosis(c *gin.Context) {
	stored, err := model.GetModelIssues()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	issues := make([]modelIssueView, 0, len(stored))
	for _, issue := range stored {
		view := modelIssueView{ModelIssue: issue}
		if err := common.UnmarshalJsonStr(issue.Evidence, &view.Evidence); err != nil {
			common.ApiError(c, err)
			return
		}
		issues = append(issues, view)
	}
	slices.SortStableFunc(issues, func(a, b modelIssueView) int {
		return cmp.Or(
			cmp.Compare(model.ModelIssueSeverityRank(b.Severity), model.ModelIssueSeverityRank(a.Severity)),
			cmp.Compare(b.Evidence.Successes+b.Evidence.Failures, a.Evidence.Successes+a.Evidence.Failures),
			strings.Compare(a.ModelName, b.ModelName), cmp.Compare(a.Id, b.Id))
	})
	common.ApiSuccess(c, gin.H{
		"issues":              issues,
		"check":               readOnboardingOption[modelDiagnosisCheck](modelDiagnosisLastCheckOption),
		"rules":               system_setting.GetModelDiagnosisSettings(),
		"default_rules":       system_setting.DefaultModelDiagnosisSettings(),
		"margin_floor":        system_setting.GetModelRouteSettings().MinMargin(),
		"check_every_minutes": int(modelDiagnosisInterval.Minutes()),
	})
}

// GetModelDiagnosis lists the open and ignored issues of the last check.
func GetModelDiagnosis(c *gin.Context) {
	respondModelDiagnosis(c)
}

// CheckModelDiagnosis checks now. A failed check still answers with the last
// good result, marked as failed.
func CheckModelDiagnosis(c *gin.Context) {
	if _, err := runModelDiagnosis(time.Now()); err != nil {
		common.SysError(common.LogText("model diagnosis failed: %s", err.Error()))
	}
	respondModelDiagnosis(c)
}

// IgnoreModelDiagnosis hides an issue for some hours, or with 0 hours until
// its data changes, or shows it again.
func IgnoreModelDiagnosis(c *gin.Context) {
	var request struct {
		ID      int  `json:"id"`
		Hours   int  `json:"hours"`
		Restore bool `json:"restore"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil || request.ID <= 0 || request.Hours < 0 || request.Hours > maxDiagnosisIgnoreHours {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	issue, err := model.GetModelIssue(request.ID)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiErrorStatus(c, http.StatusNotFound, common.NewMessage("This issue is already closed"))
		return
	}
	if err == nil && request.Restore {
		err = model.ReopenModelIssue(issue.Id)
	} else if err == nil {
		until := int64(0)
		if request.Hours > 0 {
			until = time.Now().Unix() + int64(request.Hours)*3600
		}
		err = model.IgnoreModelIssue(issue, until)
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "model.diagnosis.ignore", map[string]any{"model": issue.ModelName, "topic": issue.Topic, "channel_id": issue.ChannelId, "hours": request.Hours, "restore": request.Restore})
	respondModelDiagnosis(c)
}

func saveDiagnosisOption(key string, value string) error {
	return model.UpdateOption("model_diagnosis_setting."+key, value)
}

// UpdateModelDiagnosisRules saves the rules and judges again by them.
func UpdateModelDiagnosisRules(c *gin.Context) {
	request := system_setting.DefaultModelDiagnosisSettings()
	err := common.DecodeJson(c.Request.Body, &request)
	// The floors of single models are set one by one.
	request.MarginFloors = nil
	if err != nil || !request.Valid() {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid diagnosis rules"))
		return
	}
	for key, value := range map[string]int{
		"success_percent": request.SuccessPercent, "min_failures": request.MinFailures,
		"recent_requests": request.RecentRequests, "recovered_run": request.RecoveredRun,
		"margin_below_points": request.MarginBelowPoints, "margin_near_points": request.MarginNearPoints,
		"customer_errors": request.CustomerErrors,
	} {
		if err := saveDiagnosisOption(key, strconv.Itoa(value)); err != nil {
			common.ApiError(c, err)
			return
		}
	}
	recordManageAudit(c, "model.diagnosis.rules", map[string]any{"rules": request})
	CheckModelDiagnosis(c)
}

// SetModelDiagnosisFloor sets or, without a percent, clears the margin floor
// of one model. The router enforces the floor of a routed model; for others
// it only decides what the diagnosis reports.
func SetModelDiagnosisFloor(c *gin.Context) {
	var request struct {
		ModelName string `json:"model_name"`
		Percent   *int   `json:"percent"`
	}
	err := common.DecodeJson(c.Request.Body, &request)
	name := strings.TrimSpace(request.ModelName)
	if err != nil || name == "" || (request.Percent != nil && (*request.Percent < 0 || *request.Percent > system_setting.MaxModelRouteMinMarginPercent)) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid request parameter format"))
		return
	}
	if _, routed := model.ModelRouteMinMargin(name); routed {
		route := model.GetModelRoutes()[name]
		route.MinMarginPercent = request.Percent
		err = saveModelRoute(name, route)
	} else {
		floors := map[string]int{}
		for model, percent := range system_setting.GetModelDiagnosisSettings().MarginFloors {
			floors[model] = percent
		}
		delete(floors, name)
		if request.Percent != nil {
			floors[name] = *request.Percent
		}
		var encoded []byte
		if encoded, err = common.Marshal(floors); err == nil {
			err = saveDiagnosisOption("margin_floors", string(encoded))
		}
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	recordManageAudit(c, "model.diagnosis.floor", map[string]any{"model": name, "percent": request.Percent})
	CheckModelDiagnosis(c)
}

// PreviewModelDiagnosisReprice works out the markup that lifts a model to
// its margin floor, from today's prices and costs. It saves nothing.
func PreviewModelDiagnosisReprice(c *gin.Context) {
	name := strings.TrimSpace(c.Query("model_name"))
	input := &diagnosisInput{Rules: system_setting.GetModelDiagnosisSettings(), Routes: model.GetModelRoutes()}
	if err := input.readSupply(); err != nil {
		common.ApiError(c, err)
		return
	}
	proposal, err := input.repriceToFloor(name)
	if err != nil {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("This price cannot be raised here. Change it on the Prices tab."))
		return
	}
	for i := range proposal.Rows {
		row := &proposal.Rows[i]
		row.MarginBefore, row.MarginAfter = math.Round(row.MarginBefore*1e6)/1e6, math.Round(row.MarginAfter*1e6)/1e6
	}
	common.ApiSuccess(c, proposal)
}
