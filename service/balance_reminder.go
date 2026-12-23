package service

import (
	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
)

// lowBalanceThreshold is the reminder amount in quota: the user's own, or the
// site's when they set none. 0 turns the reminder off.
func lowBalanceThreshold(setting dto.UserSetting) int {
	if setting.QuotaWarningThreshold != 0 {
		return common.QuotaFromFloat(setting.QuotaWarningThreshold)
	}
	return common.QuotaRemindThreshold
}

// remindLowBalance tells a paying user that remaining is under their reminder
// amount, once until the balance is back at it.
func remindLowBalance(relayInfo *relaycommon.RelayInfo, remaining int) error {
	threshold := lowBalanceThreshold(relayInfo.UserSetting)
	if threshold <= 0 || remaining >= threshold {
		return nil
	}
	claimed, err := model.ClaimBalanceReminder(relayInfo.UserId)
	if err != nil || !claimed {
		return err
	}
	title, content, values := quotaNotifyContent(relayInfo.UserSetting, i18n.MsgNotifyQuotaLowTitle, max(remaining, 0))
	err = NotifyUser(relayInfo.UserId, relayInfo.UserEmail, relayInfo.UserSetting, dto.NewNotify(dto.NotifyTypeQuotaExceed, title, content, values))
	if err == nil {
		return nil
	}
	// Nothing was sent, so the next charge tries again.
	if clearErr := model.ClearBalanceReminder(relayInfo.UserId); clearErr != nil {
		common.SysError(common.LogText("failed to update the low balance reminder of user %d: %s", relayInfo.UserId, clearErr.Error()))
	}
	return err
}

// RenewBalanceReminder lets a user be reminded again when their balance is at
// their reminder amount or above. Call it after the balance was raised or the
// amount changed; a failure is logged and never affects the caller.
func RenewBalanceReminder(userId int) {
	user, err := model.GetUserById(userId, false)
	if err == nil && user.Quota >= lowBalanceThreshold(user.GetSetting()) {
		err = model.ClearBalanceReminder(userId)
	}
	if err != nil {
		common.SysError(common.LogText("failed to update the low balance reminder of user %d: %s", userId, err.Error()))
	}
}
