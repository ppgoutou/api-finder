package controller

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	taskdto "github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	pluginruntime "github.com/QuantumNous/new-api/pkg/jsplugin"
	relaycommon "github.com/QuantumNous/new-api/relay/common"

	"github.com/gin-gonic/gin"
)

// TaskIdempotencyHeader lets a client resend a task submission without
// ordering twice: the same key and body within taskIdempotencyTTL answer with
// the task the first request created.
const TaskIdempotencyHeader = "Idempotency-Key"

const (
	taskIdempotencyTTL        = 24 * time.Hour
	taskIdempotencyMaxKeyLen  = 255
	taskIdempotencyRetryAfter = "5"
)

// taskIdempotencyRecord is what one key claimed: the public task ID fixed
// before the submission started and a hash of the request body.
type taskIdempotencyRecord struct {
	TaskID    string `json:"task_id"`
	BodyHash  string `json:"body_hash"`
	CreatedAt int64  `json:"created_at"`
}

type taskIdempotencyStore interface {
	// claim saves record under key unless the key is taken, and returns the
	// record that holds the key.
	claim(key string, record taskIdempotencyRecord) (taskIdempotencyRecord, bool, error)
	// replace overwrites a stale claim.
	replace(key string, record taskIdempotencyRecord) error
	release(key string)
}

type memoryTaskIdempotencyStore struct {
	mu      sync.Mutex
	records map[string]taskIdempotencyRecord
}

func (s *memoryTaskIdempotencyStore) claim(key string, record taskIdempotencyRecord) (taskIdempotencyRecord, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	expiredBefore := time.Now().Add(-taskIdempotencyTTL).Unix()
	for k, r := range s.records {
		if r.CreatedAt < expiredBefore {
			delete(s.records, k)
		}
	}
	if existing, ok := s.records[key]; ok {
		return existing, false, nil
	}
	s.records[key] = record
	return record, true, nil
}

func (s *memoryTaskIdempotencyStore) replace(key string, record taskIdempotencyRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.records[key] = record
	return nil
}

func (s *memoryTaskIdempotencyStore) release(key string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.records, key)
}

type redisTaskIdempotencyStore struct{}

func (redisTaskIdempotencyStore) claim(key string, record taskIdempotencyRecord) (taskIdempotencyRecord, bool, error) {
	data, err := common.Marshal(record)
	if err != nil {
		return record, false, err
	}
	ok, err := common.RDB.SetNX(context.Background(), key, string(data), taskIdempotencyTTL).Result()
	if err != nil {
		return record, false, err
	}
	if ok {
		return record, true, nil
	}
	stored, err := common.RDB.Get(context.Background(), key).Result()
	if err != nil {
		return record, false, err
	}
	var existing taskIdempotencyRecord
	if err := common.UnmarshalJsonStr(stored, &existing); err != nil {
		return record, false, err
	}
	return existing, false, nil
}

func (redisTaskIdempotencyStore) replace(key string, record taskIdempotencyRecord) error {
	data, err := common.Marshal(record)
	if err != nil {
		return err
	}
	return common.RDB.Set(context.Background(), key, string(data), taskIdempotencyTTL).Err()
}

func (redisTaskIdempotencyStore) release(key string) {
	_ = common.RDB.Del(context.Background(), key).Err()
}

var memoryTaskIdempotency = &memoryTaskIdempotencyStore{records: map[string]taskIdempotencyRecord{}}

func currentTaskIdempotencyStore() taskIdempotencyStore {
	if common.RedisEnabled && common.RDB != nil {
		return redisTaskIdempotencyStore{}
	}
	return memoryTaskIdempotency
}

// taskIdempotencyClaim is a key this request holds. finish keeps it when the
// submission left a task row and frees it otherwise, so a request that failed
// before anything was ordered can be sent again with the same key.
type taskIdempotencyClaim struct {
	store  taskIdempotencyStore
	key    string
	userID int
	taskID string
}

func (claim *taskIdempotencyClaim) finish(failed bool) {
	if claim == nil || !failed {
		return
	}
	if _, exists, err := model.GetByTaskId(claim.userID, claim.taskID); err == nil && exists {
		return
	}
	claim.store.release(claim.key)
}

// taskIdempotencyStaleAfter is when a claim without a task row is given up:
// its submission cannot still be running.
func taskIdempotencyStaleAfter() time.Duration {
	seconds := constant.TaskSubmitTimeoutSeconds
	if seconds <= 0 {
		seconds = 600
	}
	return time.Duration(seconds)*time.Second + time.Minute
}

func hashTaskRequestBody(c *gin.Context) (string, error) {
	storage, err := common.GetBodyStorage(c)
	if err != nil {
		return "", err
	}
	hash := sha256.New()
	if _, err := io.Copy(hash, storage); err != nil {
		return "", err
	}
	if _, err := storage.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

// beginTaskIdempotency claims the request's Idempotency-Key. handled reports
// that the request was already answered: with the task an earlier request
// created, or with an error.
func beginTaskIdempotency(c *gin.Context, relayInfo *relaycommon.RelayInfo) (claim *taskIdempotencyClaim, handled bool) {
	rawKey := strings.TrimSpace(c.GetHeader(TaskIdempotencyHeader))
	if rawKey == "" || relayInfo.TaskRelayInfo == nil {
		return nil, false
	}
	// A plugin route renders its own receipt from the finished submission,
	// which a replay cannot rebuild.
	if _, nativeRoute := c.Get(pluginruntime.ContextKeyPinnedRoute); nativeRoute {
		return nil, false
	}
	if len(rawKey) > taskIdempotencyMaxKeyLen {
		respondTaskError(c, &taskdto.TaskError{Code: "invalid_idempotency_key", Message: "Idempotency-Key must be at most 255 characters", StatusCode: http.StatusBadRequest, LocalError: true})
		return nil, true
	}
	bodyHash, err := hashTaskRequestBody(c)
	if err != nil {
		respondTaskSubmissionError(c, &taskdto.TaskError{Code: "read_request_body_failed", Message: err.Error(), StatusCode: http.StatusBadRequest, LocalError: true})
		return nil, true
	}
	keyHash := sha256.Sum256([]byte(rawKey))
	key := "task_idempotency:" + strconv.Itoa(relayInfo.UserId) + ":" + hex.EncodeToString(keyHash[:])
	if relayInfo.PublicTaskID == "" {
		relayInfo.PublicTaskID = model.GenerateTaskID()
	}
	record := taskIdempotencyRecord{TaskID: relayInfo.PublicTaskID, BodyHash: bodyHash, CreatedAt: time.Now().Unix()}
	store := currentTaskIdempotencyStore()
	existing, claimed, err := store.claim(key, record)
	if err != nil {
		// The key cannot be checked; sending the request is better than
		// refusing it.
		common.SysError(common.LogText("task idempotency claim error: %s", err.Error()))
		return nil, false
	}
	if claimed {
		return &taskIdempotencyClaim{store: store, key: key, userID: relayInfo.UserId, taskID: record.TaskID}, false
	}
	if existing.BodyHash != bodyHash {
		respondTaskError(c, &taskdto.TaskError{Code: "idempotency_key_reused", Message: "this Idempotency-Key was already used with a different request body", StatusCode: http.StatusUnprocessableEntity, LocalError: true})
		return nil, true
	}
	task, exists, err := model.GetByTaskId(relayInfo.UserId, existing.TaskID)
	if err == nil && exists {
		c.Header("Idempotent-Replayed", "true")
		writeTaskReceipt(c, task)
		return nil, true
	}
	if time.Since(time.Unix(existing.CreatedAt, 0)) > taskIdempotencyStaleAfter() {
		// The earlier request ended without a task row and without freeing
		// the key (the process stopped); this request takes it over.
		if err := store.replace(key, record); err == nil {
			return &taskIdempotencyClaim{store: store, key: key, userID: relayInfo.UserId, taskID: record.TaskID}, false
		}
	}
	c.Header("Retry-After", taskIdempotencyRetryAfter)
	respondTaskError(c, &taskdto.TaskError{Code: "idempotency_in_progress", Message: "a request with this Idempotency-Key is still being submitted; retry shortly to get its task", StatusCode: http.StatusConflict, LocalError: true})
	return nil, true
}
