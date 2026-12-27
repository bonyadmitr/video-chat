// Tiny i18n. Strings live in MESSAGES keyed by language code. Add a new
// language by adding a new top-level key here — no other files need to know.
const MESSAGES = {
  en: {
    // Landing
    "landing.title": "webVideoChat",
    "landing.tagline": "Free 1-on-1 video chat. Tap the button, share the link, talk.",
    "landing.start": "Start a new call",
    "landing.or": "or",
    "landing.named": "Join a room by name",
    "landing.namePlaceholder": "Room name or a link",
    "landing.join": "Join",
    "landing.recent": "Recent rooms",

    // Join overlay
    "join.title": "Ready to join?",
    "join.body": "We'll ask for camera and microphone permission, then connect you.",
    "join.button": "Join call",

    // Controls
    "ctl.mute": "Mute",
    "ctl.unmute": "Unmute",
    "ctl.camera": "Camera",
    "ctl.cameraOff": "Camera off",
    "ctl.flipCamera": "Flip",
    "ctl.share": "Share",
    "ctl.shareStop": "Stop share",
    "ctl.chat": "Chat",
    "ctl.settings": "Settings",
    "ctl.fit": "Fit",
    "ctl.fill": "Fill",
    "ctl.fullscreen": "Fullscreen",
    "ctl.fullscreenExit": "Exit full",
    "ctl.hangup": "Hang up",

    // Chat
    "chat.placeholder": "Message",

    // Banners / status
    "status.waiting": "Waiting for the other person…",
    "status.shareLink": "Share link",
    "status.linkCopied": "Link copied",
    "status.reconnecting": "Reconnecting…",
    "status.tapToResume": "Camera paused — tap to resume",
    "status.resume": "Resume",
    "status.pwaSafariHint": "For Picture-in-Picture & background video, open this page in Safari.",
    "status.connectionFailed": "Connection failed. Try again.",
    "status.replaced": "This call was opened in another tab.",
    "status.noMedia": "No camera or microphone found.",
    "status.mediaError": "Couldn't access media: ",
    "status.cameraSwitchFailed": "Camera switch failed: ",
    "status.micSwitchFailed": "Mic switch failed: ",
    "status.shareFailed": "Screen share failed: ",

    // Call by link
    "link.start": "Does not connect? Call by link",
    "link.title": "Call by link",
    "link.preparing": "Preparing the link…",
    "link.inviteText": "1. Send the invitation in any messenger.\n2. The other person opens it and sends you a reply link.\n3. Open the reply or paste it below.\nDo not close this page.",
    "link.sendInvite": "Send the invitation",
    "link.replyText": "Send this reply to the person who invited you. The call starts when they open it. Do not close this page.",
    "link.sendReply": "Send the reply",
    "link.pasteReply": "Or paste the reply here",
    "link.connecting": "Connecting…",
    "link.failed": "Did not connect. Start again: press Cancel and send a new invitation. Reply within a minute or two if you can.",
    "link.badReply": "This reply does not fit. Ask for a new one, or start again.",
    "link.badInvite": "The link is damaged: probably only a part of it was copied. Ask to send it again.",
    "link.oldBrowser": "This phone is too old for calls by link: iOS 16.4 or newer is needed.",
    "link.replyPassedTitle": "Reply received",
    "link.replyPassed": "Go back to the tab with the call, it connects there. This tab can be closed.\n\nIf the call is in the app on the home screen, copy the link you have received and paste it there instead.",
    "link.cancel": "Cancel",

    "settings.path": "Connection",
    "settings.path.auto": "Automatic",
    "settings.path.relay": "Without our server (check)",
    "settings.path.hint": "Applies to the next call.",

    // Settings
    "settings.title": "Settings",
    "settings.camera": "Camera",
    "settings.mic": "Microphone",
    "settings.close": "Close",
    "settings.quality": "Video quality",
    "settings.quality.auto": "HD Auto (720p)",
    "settings.quality.fullhd": "Full HD (1080p)",
    "settings.quality.medium": "Medium (480p)",
    "settings.quality.low": "Low (240p)",
    "settings.quality.hint": "HD Auto adapts up to 720p. Full HD uses more traffic. Lower = less traffic.",
    "settings.stats": "Show connection stats",
    "settings.flipMainOnly": "Flip only main back camera",
    "settings.room": "Room",
    "settings.downloadLogs": "Download logs",
    "settings.clearLogs": "Clear logs",
    "status.logsCleared": "Logs cleared",
    "install.ios": "Put it on the home screen: Share, View More, Add to Home Screen. Then open it from there once: it is saved on that first start and will open even when the address of the site is blocked.",
    "install.saved": "saved on this device",
    "install.other": "Install it: it will open even when the address of the site is blocked.",
    "install.button": "Install",
    "install.hide": "Hide",
    "landing.diagnostics": "Diagnostics",

    // Modals
    "modal.https.title": "HTTPS required",
    "modal.https.body": "Safari refuses to access the camera over plain HTTP. Open the secure URL from the server log (it starts with https://) instead.",
    "modal.perm.title": "Allow camera & microphone",
    "modal.perm.iphone": "On iPhone: Settings → Safari → Camera/Microphone → Allow for this site.",
    "modal.perm.desktop": "On desktop: click the camera icon in the address bar and allow.",
    "modal.perm.retry": "Try again",
    "modal.full.title": "Room is full",
    "modal.full.body": "This call is between two other people.",
    "modal.full.start": "Start a new call",
    "modal.full.dismiss": "Stay on this call",
    "modal.ended.title": "Call ended",
    "modal.ended.bodyPeerLeft": "The other person left the call.",
    "modal.ended.bodyHangup": "You ended the call.",
    "modal.ended.rejoin": "Rejoin",
    "modal.ended.home": "Back to home",
  },
  ru: {
    "landing.title": "webVideoChat",
    "landing.tagline": "Бесплатный видеочат 1-на-1. Нажми кнопку, поделись ссылкой, общайся.",
    "landing.start": "Начать звонок",
    "landing.or": "или",
    "landing.named": "Зайти в комнату по имени",
    "landing.namePlaceholder": "Имя комнаты или ссылка",
    "landing.join": "Войти",
    "landing.recent": "Недавние комнаты",

    "join.title": "Готов подключиться?",
    "join.body": "Мы попросим доступ к камере и микрофону, потом установим соединение.",
    "join.button": "Подключиться",

    "ctl.mute": "Без звука",
    "ctl.unmute": "Включить звук",
    "ctl.camera": "Камера",
    "ctl.cameraOff": "Камера выкл.",
    "ctl.flipCamera": "Сменить",
    "ctl.share": "Экран",
    "ctl.shareStop": "Остановить",
    "ctl.chat": "Чат",
    "ctl.settings": "Настройки",
    "ctl.fit": "По размеру",
    "ctl.fill": "Растянуть",
    "ctl.fullscreen": "Во весь экран",
    "ctl.fullscreenExit": "Выйти",
    "ctl.hangup": "Завершить",

    "chat.placeholder": "Сообщение",

    "status.waiting": "Ждём другого участника…",
    "status.shareLink": "Отправить ссылку",
    "status.linkCopied": "Ссылка скопирована",
    "status.reconnecting": "Переподключаемся…",
    "status.tapToResume": "Камера на паузе — нажмите, чтобы возобновить",
    "status.resume": "Возобновить",
    "status.pwaSafariHint": "Для «картинка-в-картинке» и фонового видео откройте страницу в Safari.",
    "status.connectionFailed": "Соединение не установлено. Попробуй снова.",
    "status.replaced": "Звонок открыт в другой вкладке.",
    "status.noMedia": "Камера или микрофон не найдены.",
    "status.mediaError": "Не удалось получить доступ к медиа: ",
    "status.cameraSwitchFailed": "Не удалось переключить камеру: ",
    "status.micSwitchFailed": "Не удалось переключить микрофон: ",
    "status.shareFailed": "Не удалось поделиться экраном: ",

    "link.start": "Не соединяется? Позвонить по ссылке",
    "link.title": "Звонок по ссылке",
    "link.preparing": "Готовим ссылку…",
    "link.inviteText": "1. Отправь приглашение в любом мессенджере.\n2. Собеседник откроет его и пришлёт тебе ответную ссылку.\n3. Открой её или вставь ниже.\nЭту страницу не закрывай.",
    "link.sendInvite": "Отправить приглашение",
    "link.replyText": "Отправь этот ответ тому, кто тебя пригласил. Звонок начнётся, когда он его откроет. Эту страницу не закрывай.",
    "link.sendReply": "Отправить ответ",
    "link.pasteReply": "Или вставь ответ сюда",
    "link.connecting": "Соединяем…",
    "link.failed": "Соединиться не получилось. Начни сначала: нажми Отмена и отправь новое приглашение. По возможности отвечайте друг другу за минуту-две.",
    "link.badReply": "Этот ответ не подходит. Попроси новый или начни сначала.",
    "link.badInvite": "Ссылка повреждена: скорее всего, скопировалась только часть. Попроси прислать её ещё раз.",
    "link.oldBrowser": "Этот телефон слишком старый для звонка по ссылке: нужна iOS 16.4 или новее.",
    "link.replyPassedTitle": "Ответ получен",
    "link.replyPassed": "Вернись на вкладку со звонком, соединение пойдёт там. Эту вкладку можно закрыть.\n\nЕсли звонок открыт в приложении с экрана телефона, скопируй полученную ссылку и вставь её там.",
    "link.cancel": "Отмена",

    "settings.path": "Связь",
    "settings.path.auto": "Автоматически",
    "settings.path.relay": "Без нашего сервера (проверка)",
    "settings.path.hint": "Действует со следующего звонка.",

    "settings.title": "Настройки",
    "settings.camera": "Камера",
    "settings.mic": "Микрофон",
    "settings.close": "Закрыть",
    "settings.quality": "Качество видео",
    "settings.quality.auto": "HD Авто (720p)",
    "settings.quality.fullhd": "Full HD (1080p)",
    "settings.quality.medium": "Среднее (480p)",
    "settings.quality.low": "Низкое (240p)",
    "settings.quality.hint": "HD Авто подстраивается до 720p. Full HD расходует больше трафика. Ниже — меньше трафика.",
    "settings.stats": "Показывать статистику соединения",
    "settings.flipMainOnly": "Только основная задняя камера",
    "settings.room": "Комната",
    "settings.downloadLogs": "Скачать логи",
    "settings.clearLogs": "Очистить логи",
    "status.logsCleared": "Логи очищены",
    "install.ios": "Добавь на экран телефона: Поделиться, Ещё, На экран Домой. Потом один раз открой оттуда: при первом запуске всё сохранится, и дальше будет открываться, даже если адрес сайта закрыт.",
    "install.saved": "сохранено на устройстве",
    "install.other": "Установи: тогда откроется, даже если адрес сайта закрыт.",
    "install.button": "Установить",
    "install.hide": "Скрыть",
    "landing.diagnostics": "Диагностика",

    "modal.https.title": "Нужен HTTPS",
    "modal.https.body": "Safari не даёт доступ к камере через обычный HTTP. Открой защищённый URL (начинается с https://) из логов сервера.",
    "modal.perm.title": "Разреши камеру и микрофон",
    "modal.perm.iphone": "На iPhone: Настройки → Safari → Камера/Микрофон → Разрешить для этого сайта.",
    "modal.perm.desktop": "На компьютере: нажми значок камеры в адресной строке и разреши.",
    "modal.perm.retry": "Попробовать снова",
    "modal.full.title": "Комната заполнена",
    "modal.full.body": "В этом звонке уже двое.",
    "modal.full.start": "Начать новый звонок",
    "modal.full.dismiss": "Остаться в звонке",
    "modal.ended.title": "Звонок завершён",
    "modal.ended.bodyPeerLeft": "Собеседник вышел из звонка.",
    "modal.ended.bodyHangup": "Ты завершил звонок.",
    "modal.ended.rejoin": "Войти снова",
    "modal.ended.home": "На главную",
  },
};

const SUPPORTED = Object.keys(MESSAGES);
const STORAGE_KEY = "webvideochat.lang";

function detectLang() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && SUPPORTED.includes(stored)) return stored;
  const nav = (navigator.language || "en").toLowerCase();
  for (const code of SUPPORTED) {
    if (nav === code || nav.startsWith(code + "-")) return code;
  }
  return "en";
}

let currentLang = detectLang();

export function getLang() { return currentLang; }
export function supportedLangs() { return SUPPORTED; }

export function setLang(lang) {
  if (!SUPPORTED.includes(lang)) return;
  currentLang = lang;
  localStorage.setItem(STORAGE_KEY, lang);
  applyDom();
  window.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
}

export function t(key) {
  return MESSAGES[currentLang]?.[key] ?? MESSAGES.en[key] ?? key;
}

// Apply translations to elements with data-i18n / data-i18n-attr.
// data-i18n="key"            → element.textContent = t(key)
// data-i18n-attr="attr:key"  → element.setAttribute(attr, t(key))
//                              (multiple attr:key pairs comma-separated)
export function applyDom(root = document) {
  for (const el of root.querySelectorAll("[data-i18n]")) {
    el.textContent = t(el.getAttribute("data-i18n"));
  }
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    const spec = el.getAttribute("data-i18n-attr");
    for (const part of spec.split(",")) {
      const [attr, key] = part.trim().split(":");
      if (attr && key) el.setAttribute(attr, t(key));
    }
  }
  document.documentElement.lang = currentLang;
}
