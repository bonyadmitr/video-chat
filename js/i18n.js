// Tiny i18n. Strings live in MESSAGES keyed by language code. Add a new
// language by adding a new top-level key here — no other files need to know.
const MESSAGES = {
  en: {
    // Landing
    "landing.title": "webVideoChat",
    "landing.tagline": "Free 1-on-1 video chat. Tap the button, share the link, talk.",
    "landing.start": "Start a new call",
    "landing.or": "or",
    "landing.named": "Open a link or make a room with a name",
    "landing.namePlaceholder": "A link or a name",
    "landing.join": "Open",
    "landing.recent": "Recent rooms",

    // Join overlay
    "join.title": "Ready to join?",
    "join.body": "We'll ask for camera and microphone permission, then connect you.",
    "join.button": "Join call",

    // The key of the room, after "#k=" in the link
    "room.makeLink": "Make a new link",
    "room.oldTitle": "This link no longer works",
    "room.oldLink": "Links have become safer, and old ones do not connect any more. One of you makes a new link and sends it to the other. Not both: each would wait in a room of their own.\n\nIf you have been sent a new, long link, open it once more.",
    "room.newTitle": "The new link is ready",
    "room.newLink": "Send it to the other person, then join. Only this link connects, the old one does not.",
    "room.otherLink": "You already have a room with this name, but this is another link. If it was not the other person who sent it, do not join: somebody else may be waiting there.",
    "alarm.limitTitle": "Start the call again",
    "alarm.limit": "The other person has come back to this call too many times, and it can no longer be checked. End the call and join again.",
    "code.title": "Code",
    "code.none": "none",
    "code.missing": "No code: the other person has an old version of the page, or somebody has disturbed the check.",
    "code.hint": "Read these three words to each other aloud. The same: nobody is listening in between. Different: end the call. In another language they are the same in meaning.",
    "code.newDevice": "A first call with this device. Read the three words at the bottom to each other aloud: they must be the same.",
    "alarm.strangerTitle": "Somebody else has opened your link",
    "alarm.stranger": "They were not let in: they do not see or hear you, your conversation goes on.\n\nWas it one of you, on another phone or in the app? Then all is well.\n\nIf not, finish talking, and make a new link for the next call.",
    "alarm.letInTitle": "Let them in?",
    "alarm.letIn": "The other person is gone, and the link has been opened on another device or in another app. Most likely it is the same person.\n\nLet them in and see who it is. Then read the three words at the bottom of the screen to each other.",
    "alarm.admit": "Let in",
    "alarm.keepOut": "Do not let in",
    "alarm.middleTitle": "Somebody may be listening",
    "alarm.middle": "The check of this call did not add up: there may be somebody between you two who sees and hears everything.\n\nEnd the call, make a new link and send it another way.",
    "alarm.end": "End the call",
    "alarm.stay": "Go on with the call",
    "room.cutTitle": "The link is damaged",
    "room.cutLink": "Probably only a part of it was copied. Ask to send it again.",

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
    "status.waiting": "Waiting for the other person. They can join only by your link.",
    "status.shareLink": "Share link",
    "status.linkCopied": "Link copied",
    "status.reconnecting": "Reconnecting…",
    "status.peerGone": "The other person is gone. Waiting for them to come back…",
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

    // The spare way: two links through a messenger. On the screen it is never "a
    // link", that word is for the link to the room; here "invitation" and "reply".
    "link.start": "Does not connect? Try the spare way",
    "link.title": "The spare way",
    "link.preparing": "Preparing the invitation…",
    "link.inviteText": "1. Send the invitation in any messenger.\n2. The other person opens it and sends you a reply.\n3. Open the reply or paste it below.\nDo not close this page.",
    "link.sendInvite": "Send the invitation",
    "link.replyText": "Send this reply to the person who invited you. The call starts when they open it. Do not close this page.",
    "link.sendReply": "Send the reply",
    "link.pasteReply": "Or paste the reply here",
    "link.connecting": "Connecting…",
    "link.failed": "Did not connect. Start again: press Cancel and send a new invitation. Reply within a minute or two if you can.",
    "link.badReply": "This reply does not fit. Ask for a new one, or start again.",
    "link.badInvite": "The invitation is damaged: probably only a part of it was copied. Ask to send it again.",
    "link.oldBrowser": "This phone is too old for the spare way: iOS 16.4 or newer is needed.",
    "link.replyPassedTitle": "Reply received",
    "link.replyPassed": "Go back to the tab with the call, it connects there. This tab can be closed.\n\nIf the call is in the app on the home screen, copy the reply from the messenger and paste it there instead.",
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
    "stats.video": "Video and sound",
    "stats.way.stun": "direct, STUN helped",
    "stats.way.own": "direct, STUN not needed",
    "stats.way.unclear": "most likely direct, the browser does not say more",
    "stats.way.turn": "over TURN",
    "stats.way.theirTurn": "over the other side's TURN",
    "stats.chat": "Chat",
    "stats.chat.open": "open, goes the way of the video",
    "stats.chat.closed": "not open",
    "stats.meeting": "Signaling",
    "stats.meeting.server": "our server",
    "stats.meeting.relay": "public servers",
    "stats.meeting.none": "none now",
    "stats.ourServer.full": "says the room is full",
    "stats.meeting.link": "over the call itself (two links)",
    "stats.ourServer": "Our server",
    "stats.ourServer.both": "both are there",
    "stats.ourServer.alone": "connected, the other person is not there",
    "stats.ourServer.lost": "no connection",
    "stats.ourServer.off": "switched off in Settings",
    "stats.inUse": "IN USE NOW",
    "stats.spare": "SPARE WAYS",
    "stats.answered": "ANSWERED WHILE CONNECTING",
    "stats.last": "Last message came by",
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
    "landing.forget": "Forget the rooms and the log",
    "landing.forgetSure": "The list of rooms and the log will be erased from this device. You will get into those rooms only by a link: check that it is still in the messenger.",
    "landing.forgotten": "Erased",

    // Modals
    "modal.https.title": "HTTPS required",
    "modal.https.body": "Safari refuses to access the camera over plain HTTP. Open the secure URL from the server log (it starts with https://) instead.",
    "modal.perm.title": "Allow camera & microphone",
    "modal.perm.iphone": "On iPhone: Settings → Safari → Camera/Microphone → Allow for this site.",
    "modal.perm.desktop": "On desktop: click the camera icon in the address bar and allow.",
    "modal.perm.retry": "Try again",
    "modal.full.title": "Room is full",
    "modal.full.body": "There are two people in this call already. If one of them is you, on another device or in another browser, close the call there and try again.",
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
    "landing.named": "Открыть ссылку или создать комнату с именем",
    "landing.namePlaceholder": "Ссылка или имя",
    "landing.join": "Открыть",
    "landing.recent": "Недавние комнаты",

    "join.title": "Готов подключиться?",
    "join.body": "Мы попросим доступ к камере и микрофону, потом установим соединение.",
    "join.button": "Подключиться",

    "room.makeLink": "Создать новую ссылку",
    "room.oldTitle": "Эта ссылка больше не работает",
    "room.oldLink": "Ссылки стали надёжнее, и старые больше не соединяют. Пусть один из вас создаст новую ссылку и отправит другому. Только один: иначе каждый будет ждать в своей комнате.\n\nЕсли тебе прислали новую, длинную ссылку, открой её ещё раз.",
    "room.newTitle": "Новая ссылка готова",
    "room.newLink": "Отправь её собеседнику и подключайся. Соединит только она, старая не подойдёт.",
    "room.otherLink": "Комната с таким именем у тебя уже есть, но ссылка другая. Если прислал её не твой собеседник, не подключайся: там может ждать чужой.",
    "alarm.limitTitle": "Начните звонок заново",
    "alarm.limit": "Собеседник возвращался в этот звонок слишком много раз, и проверить его больше нельзя. Завершите звонок и войдите снова.",
    "code.title": "Код",
    "code.none": "нет",
    "code.missing": "Кода нет: у собеседника старая версия страницы, или проверке кто-то помешал.",
    "code.hint": "Прочитайте эти три слова друг другу вслух. Одинаковые: никто не подслушивает. Разные: завершите звонок. На другом языке слова те же по смыслу.",
    "code.newDevice": "С этого устройства звонят впервые. Прочитайте друг другу вслух три слова внизу экрана: они должны совпасть.",
    "alarm.strangerTitle": "Вашу ссылку открыл кто-то ещё",
    "alarm.stranger": "В звонок его не пустили: он вас не видит и не слышит, разговор продолжается.\n\nЭто один из вас, с другого телефона или из приложения? Тогда всё в порядке.\n\nЕсли нет, договорите, а для следующего звонка создайте новую ссылку.",
    "alarm.letInTitle": "Впустить в звонок?",
    "alarm.letIn": "Собеседник пропал, и тут же ссылку открыли на другом устройстве или в другом приложении. Скорее всего, это он и есть.\n\nВпусти и посмотри, кто это. Потом сверьте вслух три слова внизу экрана.",
    "alarm.admit": "Впустить",
    "alarm.keepOut": "Не впускать",
    "alarm.middleTitle": "Вас могут слушать",
    "alarm.middle": "Проверка этого звонка не сошлась: возможно, между вами кто-то есть, и он всё видит и слышит.\n\nЗаверши звонок, создай новую ссылку и отправь её другим способом.",
    "alarm.end": "Завершить звонок",
    "alarm.stay": "Продолжить звонок",
    "room.cutTitle": "Ссылка повреждена",
    "room.cutLink": "Скорее всего, скопировалась только часть. Попроси прислать её ещё раз.",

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

    "status.waiting": "Ждём собеседника. Войти можно только по твоей ссылке.",
    "status.shareLink": "Отправить ссылку",
    "status.linkCopied": "Ссылка скопирована",
    "status.reconnecting": "Переподключаемся…",
    "status.peerGone": "Собеседник пропал. Ждём, когда вернётся…",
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

    "link.start": "Не соединяется? Запасной способ",
    "link.title": "Запасной способ",
    "link.preparing": "Готовим приглашение…",
    "link.inviteText": "1. Отправь приглашение в любом мессенджере.\n2. Собеседник откроет его и пришлёт тебе ответ.\n3. Открой ответ или вставь его ниже.\nЭту страницу не закрывай.",
    "link.sendInvite": "Отправить приглашение",
    "link.replyText": "Отправь этот ответ тому, кто тебя пригласил. Звонок начнётся, когда он его откроет. Эту страницу не закрывай.",
    "link.sendReply": "Отправить ответ",
    "link.pasteReply": "Или вставь ответ сюда",
    "link.connecting": "Соединяем…",
    "link.failed": "Соединиться не получилось. Начни сначала: нажми Отмена и отправь новое приглашение. По возможности отвечайте друг другу за минуту-две.",
    "link.badReply": "Этот ответ не подходит. Попроси новый или начни сначала.",
    "link.badInvite": "Приглашение повреждено: скорее всего, скопировалась только часть. Попроси прислать его ещё раз.",
    "link.oldBrowser": "Этот телефон слишком старый для запасного способа: нужна iOS 16.4 или новее.",
    "link.replyPassedTitle": "Ответ получен",
    "link.replyPassed": "Вернись на вкладку со звонком, соединение пойдёт там. Эту вкладку можно закрыть.\n\nЕсли звонок открыт в приложении с экрана телефона, скопируй ответ из мессенджера и вставь его там.",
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
    "stats.video": "Видео и звук",
    "stats.way.stun": "напрямую, помог STUN",
    "stats.way.own": "напрямую, STUN не понадобился",
    "stats.way.unclear": "похоже, напрямую, точнее браузер не говорит",
    "stats.way.turn": "через TURN",
    "stats.way.theirTurn": "через TURN собеседника",
    "stats.chat": "Чат",
    "stats.chat.open": "открыт, идёт там же, где видео",
    "stats.chat.closed": "не открыт",
    "stats.meeting": "Служебная связь",
    "stats.meeting.server": "наш сервер",
    "stats.meeting.relay": "публичные серверы",
    "stats.meeting.none": "сейчас нет",
    "stats.ourServer.full": "говорит, что комната занята",
    "stats.meeting.link": "по самому звонку (две ссылки)",
    "stats.ourServer": "Наш сервер",
    "stats.ourServer.both": "оба на связи",
    "stats.ourServer.alone": "на связи, собеседника там нет",
    "stats.ourServer.lost": "нет связи",
    "stats.ourServer.off": "выключен в настройках",
    "stats.inUse": "СЕЙЧАС ИСПОЛЬЗУЕТСЯ",
    "stats.spare": "ЗАПАСНЫЕ ПУТИ",
    "stats.answered": "ОТВЕТИЛИ ПРИ СОЕДИНЕНИИ",
    "stats.last": "Последнее сообщение принёс",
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
    "landing.forget": "Забыть комнаты и журнал",
    "landing.forgetSure": "Список комнат и журнал сотрутся с этого устройства. В эти комнаты можно будет войти только по ссылке: проверь, что она осталась в мессенджере.",
    "landing.forgotten": "Стёрто",

    "modal.https.title": "Нужен HTTPS",
    "modal.https.body": "Safari не даёт доступ к камере через обычный HTTP. Открой защищённый URL (начинается с https://) из логов сервера.",
    "modal.perm.title": "Разреши камеру и микрофон",
    "modal.perm.iphone": "На iPhone: Настройки → Safari → Камера/Микрофон → Разрешить для этого сайта.",
    "modal.perm.desktop": "На компьютере: нажми значок камеры в адресной строке и разреши.",
    "modal.perm.retry": "Попробовать снова",
    "modal.full.title": "Комната заполнена",
    "modal.full.body": "В этом звонке уже двое. Если один из них ты, на другом устройстве или в другом браузере, закрой звонок там и попробуй снова.",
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

export function t(key, lang = currentLang) {
  return MESSAGES[lang]?.[key] ?? MESSAGES.en[key] ?? key;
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
