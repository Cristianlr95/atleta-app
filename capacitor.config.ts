import { existsSync } from 'node:fs';
import type { CapacitorConfig } from '@capacitor/cli';

// The Android push plugin calls FirebaseMessaging directly. Without native
// Firebase resources, granting Android notification permission can crash the
// process (not a catchable JavaScript rejection). Exclude it from cap sync
// unless the normal Android build has its own Firebase config. QA is isolated.
const qaInstall = process.env.ORG_GRADLE_PROJECT_atletaQaInstall === 'true';
const androidPlugins = [
  '@capacitor/app',
  '@capacitor/haptics',
  '@capacitor/keyboard',
  '@capacitor/local-notifications',
  '@capacitor/status-bar',
  ...(!qaInstall && existsSync('android/app/google-services.json')
    ? ['@capacitor/push-notifications'] : []),
];

const config: CapacitorConfig = {
  appId: 'com.cristianlr.atleta',
  appName: 'Atleta',
  webDir: 'www',
  android: { includePlugins: androidPlugins },
  plugins: {
    SystemBars: { style: 'DARK', insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
  }
};

export default config;
