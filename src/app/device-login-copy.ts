import { pickLocale, type SystemLanguage } from "@/app/i18n";

export type DeviceLoginCopy = {
  // /link page
  linkEyebrow: string;
  linkTitle: string;
  linkIntro: string;
  codeLabel: string;
  codePlaceholder: string;
  continue: string;
  invalidCode: string;
  throttled: string;
  confirmTitle: string;
  confirmIntro: string;
  deviceLabel: string;
  unknownDevice: string;
  requestedAt: string;
  approve: string;
  deny: string;
  approvedTitle: string;
  approvedBody: string;
  deniedTitle: string;
  deniedBody: string;
  expiredTitle: string;
  expiredBody: string;
  backToLibrary: string;
  // Settings → Account
  signInTitle: string;
  signInIntro: string;
  showQr: string;
  creatingQr: string;
  qrHint: string;
  qrExpiresIn: (minutes: number, seconds: number) => string;
  qrExpired: string;
  qrNew: string;
  qrUsed: (device: string) => string;
  hideQr: string;
  pairingTitle: string;
  pairingIntro: string;
  openLink: string;
  devicesTitle: string;
  devicesIntro: string;
  thisBrowser: string;
  signedInOn: (date: string) => string;
  signOutDevice: string;
  signingOut: string;
  unnamedDevice: string;
  devicesLoadError: string;
  qrError: string;
};

const en: DeviceLoginCopy = {
  linkEyebrow: "Connect a device",
  linkTitle: "Enter the code on your device.",
  linkIntro: "Your Kindle or other device shows a 6-character code. Enter it here to sign that device in to your account.",
  codeLabel: "Device code",
  codePlaceholder: "ABC-123",
  continue: "Continue",
  invalidCode: "That code isn’t valid or has expired. Check the code on your device and try again.",
  throttled: "Too many incorrect codes. Please wait a few minutes and try again.",
  confirmTitle: "Sign in this device?",
  confirmIntro: "Only approve if you started signing in on this device yourself.",
  deviceLabel: "Device",
  unknownDevice: "Unnamed device",
  requestedAt: "Requested",
  approve: "Approve and sign in",
  deny: "Deny",
  approvedTitle: "Device approved.",
  approvedBody: "Your device will finish signing in within a few seconds. You can close this page.",
  deniedTitle: "Request denied.",
  deniedBody: "The device was not signed in. It will show a new code if you want to try again.",
  expiredTitle: "This code has expired.",
  expiredBody: "Codes are valid for 10 minutes. Your device shows a new code automatically.",
  backToLibrary: "Back to library",
  signInTitle: "Sign in on your phone",
  signInIntro: "Open Curioflow on your phone and choose “Scan to sign in”. The code includes this server’s address, so there is nothing to type.",
  showQr: "Show QR code",
  creatingQr: "Creating…",
  qrHint: "Anyone who scans this code can sign in as you. Works once.",
  qrExpiresIn: (minutes, seconds) => `Expires in ${minutes}:${String(seconds).padStart(2, "0")}`,
  qrExpired: "This QR code has expired.",
  qrNew: "Show a new code",
  qrUsed: (device) => `Signed in on ${device}.`,
  hideQr: "Hide",
  pairingTitle: "Sign in on a Kindle",
  pairingIntro: "Choose “Sign in” in Curioflow on your Kindle, then open this page on your phone or computer and enter the code it shows.",
  openLink: "Enter a device code",
  devicesTitle: "Signed-in devices",
  devicesIntro: "Sign out a device you no longer use or have lost.",
  thisBrowser: "This browser",
  signedInOn: (date) => `Signed in ${date}`,
  signOutDevice: "Sign out",
  signingOut: "Signing out…",
  unnamedDevice: "Unknown device",
  devicesLoadError: "Could not load signed-in devices.",
  qrError: "Could not create a sign-in code. Please try again."
};

const zhHans: DeviceLoginCopy = {
  linkEyebrow: "连接设备",
  linkTitle: "输入设备上显示的代码。",
  linkIntro: "Kindle 或其他设备会显示一个 6 位代码。在这里输入它，即可让该设备登录你的账户。",
  codeLabel: "设备代码",
  codePlaceholder: "ABC-123",
  continue: "继续",
  invalidCode: "代码无效或已过期。请核对设备上的代码后重试。",
  throttled: "错误次数过多，请几分钟后再试。",
  confirmTitle: "允许这台设备登录？",
  confirmIntro: "只有在你亲自在这台设备上发起登录时才批准。",
  deviceLabel: "设备",
  unknownDevice: "未命名设备",
  requestedAt: "请求时间",
  approve: "批准并登录",
  deny: "拒绝",
  approvedTitle: "已批准。",
  approvedBody: "设备将在几秒内完成登录，你可以关闭此页面。",
  deniedTitle: "已拒绝。",
  deniedBody: "设备未登录。如需重试，设备会显示新的代码。",
  expiredTitle: "代码已过期。",
  expiredBody: "代码有效期为 10 分钟，设备会自动显示新的代码。",
  backToLibrary: "返回资料库",
  signInTitle: "在手机上登录",
  signInIntro: "在手机上打开 Curioflow，选择“扫码登录”。二维码中已包含服务器地址，无需输入任何内容。",
  showQr: "显示二维码",
  creatingQr: "正在生成…",
  qrHint: "扫描此二维码的任何人都能以你的身份登录。仅可使用一次。",
  qrExpiresIn: (minutes, seconds) => `${minutes}:${String(seconds).padStart(2, "0")} 后过期`,
  qrExpired: "二维码已过期。",
  qrNew: "显示新的二维码",
  qrUsed: (device) => `已在 ${device} 上登录。`,
  hideQr: "隐藏",
  pairingTitle: "在 Kindle 上登录",
  pairingIntro: "在 Kindle 的 Curioflow 中选择“登录”，然后在手机或电脑上打开此页面，输入 Kindle 显示的代码。",
  openLink: "输入设备代码",
  devicesTitle: "已登录的设备",
  devicesIntro: "退出不再使用或已丢失的设备。",
  thisBrowser: "当前浏览器",
  signedInOn: (date) => `${date} 登录`,
  signOutDevice: "退出登录",
  signingOut: "正在退出…",
  unnamedDevice: "未知设备",
  devicesLoadError: "无法加载已登录的设备。",
  qrError: "无法生成登录二维码，请重试。"
};

const zhHant: DeviceLoginCopy = {
  linkEyebrow: "連接裝置",
  linkTitle: "輸入裝置上顯示的代碼。",
  linkIntro: "Kindle 或其他裝置會顯示一組 6 位代碼。在這裡輸入，即可讓該裝置登入你的帳戶。",
  codeLabel: "裝置代碼",
  codePlaceholder: "ABC-123",
  continue: "繼續",
  invalidCode: "代碼無效或已過期。請核對裝置上的代碼後再試一次。",
  throttled: "錯誤次數過多，請幾分鐘後再試。",
  confirmTitle: "允許這台裝置登入？",
  confirmIntro: "只有在你親自於這台裝置上發起登入時才核准。",
  deviceLabel: "裝置",
  unknownDevice: "未命名裝置",
  requestedAt: "請求時間",
  approve: "核准並登入",
  deny: "拒絕",
  approvedTitle: "已核准。",
  approvedBody: "裝置將在幾秒內完成登入，你可以關閉此頁面。",
  deniedTitle: "已拒絕。",
  deniedBody: "裝置未登入。如需重試，裝置會顯示新的代碼。",
  expiredTitle: "代碼已過期。",
  expiredBody: "代碼有效期為 10 分鐘，裝置會自動顯示新的代碼。",
  backToLibrary: "返回資料庫",
  signInTitle: "在手機上登入",
  signInIntro: "在手機上開啟 Curioflow，選擇「掃碼登入」。QR 碼已包含伺服器位址，無需輸入任何內容。",
  showQr: "顯示 QR 碼",
  creatingQr: "正在產生…",
  qrHint: "任何掃描此 QR 碼的人都能以你的身分登入。僅能使用一次。",
  qrExpiresIn: (minutes, seconds) => `${minutes}:${String(seconds).padStart(2, "0")} 後過期`,
  qrExpired: "QR 碼已過期。",
  qrNew: "顯示新的 QR 碼",
  qrUsed: (device) => `已在 ${device} 上登入。`,
  hideQr: "隱藏",
  pairingTitle: "在 Kindle 上登入",
  pairingIntro: "在 Kindle 的 Curioflow 中選擇「登入」，然後在手機或電腦上開啟此頁面，輸入 Kindle 顯示的代碼。",
  openLink: "輸入裝置代碼",
  devicesTitle: "已登入的裝置",
  devicesIntro: "登出不再使用或已遺失的裝置。",
  thisBrowser: "目前的瀏覽器",
  signedInOn: (date) => `${date} 登入`,
  signOutDevice: "登出",
  signingOut: "正在登出…",
  unnamedDevice: "未知裝置",
  devicesLoadError: "無法載入已登入的裝置。",
  qrError: "無法產生登入 QR 碼，請再試一次。"
};

const ja: DeviceLoginCopy = {
  linkEyebrow: "デバイスを接続",
  linkTitle: "デバイスに表示されたコードを入力してください。",
  linkIntro: "Kindle などのデバイスに 6 文字のコードが表示されます。ここに入力すると、そのデバイスがあなたのアカウントでサインインします。",
  codeLabel: "デバイスコード",
  codePlaceholder: "ABC-123",
  continue: "続ける",
  invalidCode: "コードが無効か、期限切れです。デバイスのコードを確認して、もう一度お試しください。",
  throttled: "誤ったコードが多すぎます。数分後にもう一度お試しください。",
  confirmTitle: "このデバイスをサインインしますか？",
  confirmIntro: "ご自身でこのデバイスからサインインを始めた場合のみ承認してください。",
  deviceLabel: "デバイス",
  unknownDevice: "名前のないデバイス",
  requestedAt: "リクエスト日時",
  approve: "承認してサインイン",
  deny: "拒否",
  approvedTitle: "承認しました。",
  approvedBody: "数秒でデバイスのサインインが完了します。このページは閉じてかまいません。",
  deniedTitle: "拒否しました。",
  deniedBody: "デバイスはサインインしていません。やり直す場合は、デバイスに新しいコードが表示されます。",
  expiredTitle: "コードの有効期限が切れました。",
  expiredBody: "コードの有効期間は 10 分です。デバイスに新しいコードが自動で表示されます。",
  backToLibrary: "ライブラリに戻る",
  signInTitle: "スマートフォンでサインイン",
  signInIntro: "スマートフォンで Curioflow を開き、「スキャンしてサインイン」を選びます。コードにはこのサーバーのアドレスが含まれているため、入力は不要です。",
  showQr: "QR コードを表示",
  creatingQr: "作成中…",
  qrHint: "このコードをスキャンした人は誰でもあなたとしてサインインできます。1 回のみ有効です。",
  qrExpiresIn: (minutes, seconds) => `あと ${minutes}:${String(seconds).padStart(2, "0")} で期限切れ`,
  qrExpired: "QR コードの有効期限が切れました。",
  qrNew: "新しいコードを表示",
  qrUsed: (device) => `${device} でサインインしました。`,
  hideQr: "閉じる",
  pairingTitle: "Kindle でサインイン",
  pairingIntro: "Kindle の Curioflow で「サインイン」を選び、スマートフォンやパソコンでこのページを開いて、表示されたコードを入力します。",
  openLink: "デバイスコードを入力",
  devicesTitle: "サインイン中のデバイス",
  devicesIntro: "使わなくなった、または紛失したデバイスをサインアウトします。",
  thisBrowser: "このブラウザ",
  signedInOn: (date) => `${date} にサインイン`,
  signOutDevice: "サインアウト",
  signingOut: "サインアウト中…",
  unnamedDevice: "不明なデバイス",
  devicesLoadError: "サインイン中のデバイスを読み込めませんでした。",
  qrError: "サインインコードを作成できませんでした。もう一度お試しください。"
};

const ko: DeviceLoginCopy = {
  linkEyebrow: "기기 연결",
  linkTitle: "기기에 표시된 코드를 입력하세요.",
  linkIntro: "Kindle 등 기기에 6자리 코드가 표시됩니다. 여기에 입력하면 해당 기기가 내 계정으로 로그인됩니다.",
  codeLabel: "기기 코드",
  codePlaceholder: "ABC-123",
  continue: "계속",
  invalidCode: "코드가 올바르지 않거나 만료되었습니다. 기기의 코드를 확인한 뒤 다시 시도하세요.",
  throttled: "잘못된 코드를 너무 많이 입력했습니다. 몇 분 후 다시 시도하세요.",
  confirmTitle: "이 기기를 로그인할까요?",
  confirmIntro: "직접 이 기기에서 로그인을 시작한 경우에만 승인하세요.",
  deviceLabel: "기기",
  unknownDevice: "이름 없는 기기",
  requestedAt: "요청 시각",
  approve: "승인하고 로그인",
  deny: "거부",
  approvedTitle: "승인했습니다.",
  approvedBody: "몇 초 안에 기기 로그인이 완료됩니다. 이 페이지를 닫아도 됩니다.",
  deniedTitle: "거부했습니다.",
  deniedBody: "기기가 로그인되지 않았습니다. 다시 시도하면 기기에 새 코드가 표시됩니다.",
  expiredTitle: "코드가 만료되었습니다.",
  expiredBody: "코드는 10분 동안 유효합니다. 기기에 새 코드가 자동으로 표시됩니다.",
  backToLibrary: "라이브러리로 돌아가기",
  signInTitle: "휴대폰에서 로그인",
  signInIntro: "휴대폰에서 Curioflow를 열고 “스캔하여 로그인”을 선택하세요. 코드에 이 서버 주소가 포함되어 있어 입력할 필요가 없습니다.",
  showQr: "QR 코드 표시",
  creatingQr: "생성 중…",
  qrHint: "이 코드를 스캔하는 사람은 누구나 내 계정으로 로그인할 수 있습니다. 한 번만 사용할 수 있습니다.",
  qrExpiresIn: (minutes, seconds) => `${minutes}:${String(seconds).padStart(2, "0")} 후 만료`,
  qrExpired: "QR 코드가 만료되었습니다.",
  qrNew: "새 코드 표시",
  qrUsed: (device) => `${device}에서 로그인했습니다.`,
  hideQr: "숨기기",
  pairingTitle: "Kindle에서 로그인",
  pairingIntro: "Kindle의 Curioflow에서 “로그인”을 선택한 다음, 휴대폰이나 컴퓨터에서 이 페이지를 열고 표시된 코드를 입력하세요.",
  openLink: "기기 코드 입력",
  devicesTitle: "로그인된 기기",
  devicesIntro: "더 이상 사용하지 않거나 분실한 기기를 로그아웃하세요.",
  thisBrowser: "현재 브라우저",
  signedInOn: (date) => `${date} 로그인`,
  signOutDevice: "로그아웃",
  signingOut: "로그아웃 중…",
  unnamedDevice: "알 수 없는 기기",
  devicesLoadError: "로그인된 기기를 불러오지 못했습니다.",
  qrError: "로그인 코드를 만들지 못했습니다. 다시 시도하세요."
};

export function deviceLoginCopy(locale: SystemLanguage): DeviceLoginCopy {
  return pickLocale(locale, { en, "zh-Hans": zhHans, "zh-Hant": zhHant, ja, ko });
}
