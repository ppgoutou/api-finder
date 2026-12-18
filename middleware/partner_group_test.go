package middleware

import (
	"testing"

	"github.com/QuantumNous/new-api/setting/config"
	"github.com/stretchr/testify/require"
)

func TestDefaultUsingGroupSendsMarginPricedPartnersToSharedLines(t *testing.T) {
	saved := map[string]string{}
	require.NoError(t, config.GlobalConfig.SaveToDB(func(key, value string) error {
		saved[key] = value
		return nil
	}))
	t.Cleanup(func() { require.NoError(t, config.GlobalConfig.LoadFromDB(saved)) })
	require.NoError(t, config.GlobalConfig.LoadFromDB(map[string]string{
		"partner_pricing_setting.groups": `{"bigco":{"margin":0.28,"channel_group":"default"}}`,
	}))

	require.Equal(t, "default", defaultUsingGroup("bigco"))
	require.Equal(t, "solveladigital", defaultUsingGroup("solveladigital"))
	require.Equal(t, "vip", defaultUsingGroup("vip"))
}
