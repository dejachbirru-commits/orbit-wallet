import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.orbit.wallet',
  appName: 'ORBIT Wallet',
  webDir: 'dist',
  android: {
    allowMixedContent: false
  }
};

export default config;
