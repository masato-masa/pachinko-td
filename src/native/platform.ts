import { Capacitor } from '@capacitor/core';

/** iPhone アプリ（Capacitor の WebView）の中か。ブラウザ版では false。 */
export const isNativeApp: boolean = Capacitor.isNativePlatform();
export const nativePlatform: string = Capacitor.getPlatform();
