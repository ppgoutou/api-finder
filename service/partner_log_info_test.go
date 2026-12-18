package service

import (
	"testing"

	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/types"
	"github.com/stretchr/testify/require"
)

func TestPartnerPricingIsRecordedForAdminsOnly(t *testing.T) {
	other := model.NewLogOther()
	AppendPartnerPricingAdminInfo(types.GroupRatioInfo{GroupRatio: 1 / 0.72, PartnerGroup: "bigco", PartnerMargin: 0.28}, other)

	snapshot := other.Snapshot()
	admin, ok := snapshot["admin_info"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, "bigco", admin["partner_group"])
	require.Equal(t, 0.28, admin["partner_margin"])
	require.NotContains(t, snapshot, "partner_margin", "log owners never see the margin")

	plain := model.NewLogOther()
	AppendPartnerPricingAdminInfo(types.GroupRatioInfo{GroupRatio: 1.3}, plain)
	require.NotContains(t, plain.Snapshot(), "admin_info")
}
