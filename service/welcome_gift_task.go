package service

import (
	"context"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"

	"github.com/bytedance/gopkg/util/gopool"
)

const (
	welcomeGiftTickInterval = 1 * time.Minute
	welcomeGiftBatchSize    = 200
)

var welcomeGiftTaskOnce sync.Once

// StartWelcomeGiftTask ends the VIP days of welcome gifts once they are up,
// and takes back test credit that has expired. It runs on the master node
// only.
func StartWelcomeGiftTask() {
	welcomeGiftTaskOnce.Do(func() {
		if !common.IsMasterNode {
			return
		}
		gopool.Go(func() {
			ticker := time.NewTicker(welcomeGiftTickInterval)
			defer ticker.Stop()
			for range ticker.C {
				for {
					n, err := model.EndDueWelcomeGiftVip(welcomeGiftBatchSize)
					if err != nil {
						logger.LogWarn(context.Background(), common.LogText("welcome gift VIP end task failed: %v", err))
						break
					}
					if n < welcomeGiftBatchSize {
						break
					}
				}
				for {
					n, err := model.ExpireDueTestCredits(welcomeGiftBatchSize)
					if err != nil {
						logger.LogWarn(context.Background(), common.LogText("test credit expiry task failed: %v", err))
						break
					}
					if n < welcomeGiftBatchSize {
						break
					}
				}
			}
		})
	})
}
