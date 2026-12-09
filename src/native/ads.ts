// 広告（AdMob）。アプリ版（Capacitor）でだけ動く。ブラウザ版は no-op。
// 方針（ユーザー決定 2026-12-09）: リワードがメイン／数ステージごとのインタースティシャル／タイトル画面の下にバナー。
// 戦闘中は広告を出さない。同意（UMP）→ ATT → 初期化の順。広告の失敗でゲームを止めない。
// 本番の広告 ID は環境変数（VITE_ADMOB_BANNER_IOS / _INTERSTITIAL_IOS / _REWARDED_IOS）。無いときは Google のテスト ID。
// ブラウザでの動作確認用に ?ads=sim を付けると、リワードを「見たこと」にできる。
import { isNativeApp, nativePlatform } from './platform';

const TEST = {
  banner: 'ca-app-pub-3940256099942544/2934735716',
  inter: 'ca-app-pub-3940256099942544/4411468910',
  reward: 'ca-app-pub-3940256099942544/1712485313',
};
const env = import.meta.env as Record<string, string | undefined>;
const ios = nativePlatform === 'ios';
const BANNER = (ios && env.VITE_ADMOB_BANNER_IOS) || TEST.banner;
const INTER = (ios && env.VITE_ADMOB_INTERSTITIAL_IOS) || TEST.inter;
const REWARD = (ios && env.VITE_ADMOB_REWARDED_IOS) || TEST.reward;
const isTest = (id: string) => id.startsWith('ca-app-pub-3940256099942544/');

export const BANNER_H = 50;
export const simAds = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ads') === 'sim';
/** リワードのボタンを出してよいか（アプリか、確認用の sim のとき）。 */
export const rewardedAvailable = isNativeApp || simAds;

let admob: typeof import('@capacitor-community/admob') | null = null;
let starting: Promise<void> | null = null;
let ready = false;
let interLoaded = false;
let rewardLoaded = false;
let bannerOn = false;

async function loadInter(): Promise<void> {
  if (!admob || !ready) return;
  try {
    await admob.AdMob.prepareInterstitial({ adId: INTER, isTesting: isTest(INTER) });
    interLoaded = true;
  } catch {
    interLoaded = false;
  }
}
async function loadReward(): Promise<void> {
  if (!admob || !ready) return;
  try {
    await admob.AdMob.prepareRewardVideoAd({ adId: REWARD, isTesting: isTest(REWARD) });
    rewardLoaded = true;
  } catch {
    rewardLoaded = false;
  }
}

export function startAds(): Promise<void> {
  if (!isNativeApp) return Promise.resolve();
  starting ??= (async () => {
    try {
      admob = await import('@capacitor-community/admob');
      const { AdMob, AdmobConsentStatus } = admob;
      let info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm();
      if (ios) {
        const { status } = await AdMob.trackingAuthorizationStatus();
        if (status === 'notDetermined') await AdMob.requestTrackingAuthorization();
      }
      if (!info.canRequestAds) return;
      await AdMob.initialize();
      ready = true;
      void loadInter();
      void loadReward();
    } catch {
      /* 広告の失敗でゲームを止めない */
    }
  })();
  return starting;
}

/** タイトル画面の下のバナー。画面を離れたら hide。 */
export async function showBanner(): Promise<void> {
  if (!isNativeApp) return;
  await startAds();
  if (!admob || !ready || bannerOn) return;
  try {
    const { AdMob, BannerAdSize, BannerAdPosition } = admob;
    await AdMob.showBanner({ adId: BANNER, isTesting: isTest(BANNER), adSize: BannerAdSize.BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 0 });
    bannerOn = true;
  } catch {
    /* 無視 */
  }
}
export async function hideBanner(): Promise<void> {
  if (!isNativeApp || !admob || !bannerOn) return;
  try {
    await admob.AdMob.removeBanner();
  } catch {
    /* 無視 */
  }
  bannerOn = false;
}

const FIRST_AD_CLEAR = 4; // 通算 4 クリア目から
const EVERY = 3; // 3 クリアごと
let sinceAd = 0;
/** 結果画面から先へ進むとき（勝ったあと）。出すべきなら出す。 */
export function maybeInterstitial(totalClears: number): void {
  if (!isNativeApp) return;
  sinceAd++;
  if (totalClears < FIRST_AD_CLEAR || sinceAd < EVERY) return;
  if (!admob || !ready || !interLoaded) {
    void loadInter();
    return;
  }
  sinceAd = 0;
  interLoaded = false;
  admob.AdMob.showInterstitial()
    .catch(() => undefined)
    .finally(() => void loadInter());
}

/** リワード広告。最後まで見たら true。読み込めない・失敗は false。 */
export async function showRewarded(): Promise<boolean> {
  if (simAds && !isNativeApp) return true;
  if (!isNativeApp) return false;
  await startAds();
  if (!admob || !ready) return false;
  if (!rewardLoaded) await loadReward();
  if (!rewardLoaded) return false;
  try {
    rewardLoaded = false;
    const { AdMob, RewardAdPluginEvents } = admob;
    let rewarded = false;
    const h = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
      rewarded = true;
    });
    await AdMob.showRewardVideoAd();
    await h.remove();
    void loadReward();
    return rewarded;
  } catch {
    void loadReward();
    return false;
  }
}
