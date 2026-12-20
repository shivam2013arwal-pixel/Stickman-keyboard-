import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.stickmankeyboardfighter.app",
  appName: "Stickman Keyboard Fighter",
  // Static export produced by `npm run build:android` (see next.config.ts).
  webDir: "out",
  server: {
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
