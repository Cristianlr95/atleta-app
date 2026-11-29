import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cristianlr.atleta',
  appName: 'Atleta',
  webDir: 'www',
  plugins: {
    SystemBars: { style: 'DARK' },
  }
};

export default config;
