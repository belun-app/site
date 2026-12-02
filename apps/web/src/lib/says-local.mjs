/**
 * Does a text of a page already say that the data stays on the device? Only real
 * statements count: "runs in your browser" or "opens your camera in the browser" says
 * where the work happens, not that nothing is sent.
 *
 * Plain .mjs, because the layout (layouts/ToolPage.astro) and the build check
 * (apps/web/scripts/check-template.mjs) must use the same rule.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function saysLocal(text) {
  return EN.test(text) || RU.test(text);
}

const EN = new RegExp(
  [
    "\\b(?:never|not|without being) (?:\\w+ )?(?:sent|uploaded|transmitted|leaves?|leaving|travels?)\\b",
    "n't (?:\\w+ )?(?:sent|uploaded|leave)\\b",
    "\\bno(?:thing| \\w+)(?: \\w+){0,3} (?:is|are) (?:ever )?(?:sent|uploaded)\\b",
    "\\bnothing (?:\\w+ ){0,3}(?:sent|uploaded|leaves)\\b",
    "\\bnone of it leaves\\b",
    "\\bwithout (?:sending|uploading)\\b",
    "\\bwithout the (?:text|file) ever (?:leaving|touching a server)\\b",
    "\\bno (?:upload|server)\\b",
    "\\bstays? (?:on|in) your (?:own )?(?:device|computer|phone|browser|machine)\\b",
    "\\bstays? private\\b",
  ].join("|"),
  "i",
);

const RU =
  /не отправля|без отправки|ни отправки|никуда не|не переда[её]|не покида|не уходит|не загружа[а-яё]+(?: на сервер| никуда| —)|ничего не (?:загружа|уходит)|без сервера|без обращений к серверу|без загрузки на сервер|оста(?:ё|ю)тся (?:на вашем устройстве|в браузере|конфиденциальн)/i;
