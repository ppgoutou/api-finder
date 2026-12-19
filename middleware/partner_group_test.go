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

	// A partner group's own channels serve the models they carry.
	require.Equal(t, "bigco", partnerUsingGroup("bigco", "default", []string{"default", "bigco"}))
	require.Equal(t, "default", partnerUsingGroup("bigco", "default", []string{"default"}))
	require.Equal(t, "vip", partnerUsingGroup("bigco", "vip", []string{"vip", "bigco"}), "a key naming another group keeps it")
	require.Equal(t, "default", partnerUsingGroup("solveladigital", "default", []string{"default", "solveladigital"}), "only margin-priced groups")
}
