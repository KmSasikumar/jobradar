import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.jobradar.tracker',
  appName: 'JobRadar',
  webDir: 'www',
  server: {
    // Live JobRadar deployment. The app always shows the current deployed
    // version; no web code is bundled as the primary content.
    url: 'https://jobradar-cm2h.onrender.com',
    cleartext: false,
  },
};

export default config;
