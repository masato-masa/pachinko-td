// 本番の AdMob「アプリ ID」を iOS / Android のネイティブ設定へ差し込む（クラウドビルドの中で使う）。
//   ADMOB_IOS_APP_ID=ca-app-pub-xxxx~yyyy node scripts/set-admob-ids.mjs
// 未設定なら何もしない（= Google のテスト用 ID のまま）。本番 ID は git に入れず、
// Codemagic の環境変数（Secrets）から渡す。
import { readFileSync, writeFileSync } from 'node:fs';

const ios = process.env.ADMOB_IOS_APP_ID;
const android = process.env.ADMOB_ANDROID_APP_ID;
const re = /^ca-app-pub-\d{16}~\d{10}$/;

if (ios) {
  if (!re.test(ios)) throw new Error('ADMOB_IOS_APP_ID の形式が違います（ca-app-pub-数字~数字）');
  const p = 'ios/App/App/Info.plist';
  const s = readFileSync(p, 'utf8');
  const next = s.replace(/(<key>GADApplicationIdentifier<\/key>\s*<string>)[^<]*(<\/string>)/, `$1${ios}$2`);
  if (next === s && !s.includes(ios)) throw new Error('Info.plist に GADApplicationIdentifier が見つかりません');
  writeFileSync(p, next);
  console.log('iOS の AdMob アプリ ID を差し替えました');
} else console.log('ADMOB_IOS_APP_ID なし → iOS はテスト用 ID のまま');

if (android) {
  if (!re.test(android)) throw new Error('ADMOB_ANDROID_APP_ID の形式が違います');
  const p = 'android/app/src/main/res/values/strings.xml';
  const s = readFileSync(p, 'utf8');
  writeFileSync(p, s.replace(/(<string name="admob_app_id">)[^<]*(<\/string>)/, `$1${android}$2`));
  console.log('Android の AdMob アプリ ID を差し替えました');
}
