import type { CapacitorConfig } from '@capacitor/cli';

// アプリ ID・名前は仮。App Store Connect に登録する前なら変えてよい（登録後は Bundle ID を変えられない）。
const config: CapacitorConfig = {
  appId: 'com.masatomasa.pachinkotd',
  appName: 'にゃんだまディフェンス',
  webDir: 'dist-app',
  backgroundColor: '#CFEEFF',
  ios: { contentInset: 'never', allowsLinkPreview: false },
  plugins: { SplashScreen: { launchAutoHide: true, launchShowDuration: 800, backgroundColor: '#CFEEFF' } },
};
export default config;
