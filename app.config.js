const appJson = require('./app.json');

module.exports = ({ config }) => {
  const base = appJson.expo;
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || '34298cec-6ac4-4021-a78a-f318114a3d80';
  return {
    ...config,
    ...base,
    plugins: [...(base.plugins || []), 'expo-notifications'],
    extra: {
      ...(base.extra || {}),
      supabase: {
        url: 'https://apygxnskaxkkmnjrqxxd.supabase.co',
        publishableKey: 'sb_publishable_7QD6JhpfAOP8w_PZjCr8Lw_yvFe5A26',
      },
      eas: { ...(base.extra?.eas || {}), projectId },
    },
  };
};
