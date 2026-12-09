import { isNativeApp } from '../native/platform';

/** UMP の「広告とプライバシーの設定」。アプリだけ。Web 版では何もしない。 */
export async function openPrivacy(): Promise<void> {
  if (!isNativeApp) return;
  try {
    const m = await import('@capacitor-community/admob');
    await m.AdMob.showPrivacyOptionsForm();
  } catch {
    /* 同意の対象外の地域など。無視 */
  }
}
