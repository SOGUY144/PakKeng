import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor wraps the built website (dist/) as an Android app so it can use Bluetooth LE natively
 * (the https website cannot reach the board's ws://, and iPhone has no Web Bluetooth).
 * Build steps for Palm: docs/APP_BUILD.md · BLE protocol: docs/BLE_PROTOCOL.md
 *
 * Loaded by the Capacitor CLI through Node's own TypeScript stripping (TypeScript 7 has no transpile API),
 * so only type-only imports and plain values here.
 */
const config: CapacitorConfig = {
  appId: "app.pakkeng.trainer",
  appName: "ปากเก่ง",
  webDir: "dist",
  android: {
    // The app only loads its own bundled files; no http:// content inside the https WebView.
    allowMixedContent: false,
  },
};

export default config;
