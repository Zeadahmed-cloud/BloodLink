import type { ExpoConfig } from 'expo/config';

const baseConfig = require('./app.json').expo as ExpoConfig;

const config: ExpoConfig = {
  ...baseConfig,
  plugins: [
    ...(baseConfig.plugins ?? []),
    ['expo-location', {
      locationWhenInUsePermission: 'Allow BloodLink to find hospitals near your current location.',
      isAndroidBackgroundLocationEnabled: false,
      isIosBackgroundLocationEnabled: false,
    }],
  ],
};

export default config;
