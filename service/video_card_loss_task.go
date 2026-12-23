package service

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
)

const videoCardLossTickInterval = time.Hour

var videoCardLossTaskOnce sync.Once

// StartVideoCardLossTask checks every hour whether the cards a pool model takes
// still cover its supply price, and tells the Feishu bot when they stop doing
// so. It runs on the master node only.
func StartVideoCardLossTask() {
	videoCardLossTaskOnce.Do(func() {
		if !common.IsMasterNode {
			return
		}
		gopool.Go(func() {
			ticker := time.NewTicker(videoCardLossTickInterval)
			defer ticker.Stop()
			for range ticker.C {
				if err := checkVideoCardLosses(NotifyFeishu); err != nil {
					logger.LogWarn(context.Background(), common.LogText("video card margin check failed: %v", err))
				}
			}
		})
	})
}

// videoCardLoss is a pool model's resolution that earns less than the model's
// minimum margin even on its cheapest line.
type videoCardLoss struct {
	key  string
	line string
}

// videoCardLosses lists them, in a fixed order.
func videoCardLosses() []videoCardLoss {
	value, ok := model.VideoCardValue()
	if !ok {
		return nil
	}
	setting := operation_setting.GetVideoCardSetting()
	losses := []videoCardLoss{}
	for _, name := range slices.Sorted(maps.Keys(setting.Pool)) {
		resolutions := slices.Sorted(maps.Keys(setting.Pool[name].ResolutionCards))
		if len(resolutions) == 0 {
			resolutions = []string{""}
		}
		for _, resolution := range resolutions {
			cards, offered := setting.CardsFor(name, resolution)
			if !offered {
				continue
			}
			low, _, known := model.VideoCardSupplyCosts(name, resolution)
			if !known {
				continue
			}
			margin := 1 - low*common.QuotaPerUnit/(value*float64(cards))
			if margin >= model.VideoCardMinMargin(name) {
				continue
			}
			label := strings.TrimSpace(name + " " + resolution)
			losses = append(losses, videoCardLoss{key: label, line: fmt.Sprintf("%s × %d: %.1f%%", label, cards, margin*100)})
		}
	}
	return losses
}

// checkVideoCardLosses reports each loss once, until it is gone and comes back.
// Nothing is sent while the pool is in internal testing.
func checkVideoCardLosses(notify func(what string, text string)) error {
	setting := operation_setting.GetVideoCardSetting()
	if !setting.OpenToEveryone() {
		return nil
	}
	keys, fresh := []string{}, []string{}
	for _, loss := range videoCardLosses() {
		keys = append(keys, loss.key)
		if !slices.Contains(setting.LossAlerted, loss.key) {
			fresh = append(fresh, loss.line)
		}
	}
	if slices.Equal(keys, setting.LossAlerted) {
		return nil
	}
	encoded, err := common.Marshal(keys)
	if err != nil {
		return err
	}
	stopped := setting.StopAtLoss
	if err := model.UpdateOption("video_card_setting.loss_alerted", string(encoded)); err != nil {
		return err
	}
	if len(fresh) == 0 {
		return nil
	}
	message := i18n.MsgVideoCardLossAlert
	if stopped {
		message = i18n.MsgVideoCardLossStopped
	}
	notify("video card margin alert", i18n.Translate(modelBreakerNoticeLanguage, message, map[string]any{
		"System": common.SystemName,
		"Lines":  strings.Join(fresh, "\n"),
	}))
	return nil
}
