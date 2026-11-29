import path from 'node:path';

// Public URLs are independent of the archived presentation template filenames.
const publicPages = {
  'sub01_01': '/about/overview',
  'sub01_02': '/about/philosophy',
  'sub01_03': '/about/ceo',
  'sub01_04': '/about/history',
  'sub01_05': '/about/identity',
  'sub02_01': '/research/brain-cooling',
  'sub02_02': '/research/angiogenesis',
  'sub03_01': '/products',
  'sub03_02': '/products/category',
  'sub04_01': '/community/notices',
  'sub04_02': '/community/newsletters',
  'sub04_03': '/contact/inquiry',
  'sub04_04': '/contact/location',
  'sub05_01': '/careers/talent',
  'sub05_02': '/careers/benefits',
  'sub05_03': '/careers/process',
  'sub05_04': '/careers/openings',
};

const pairs = [['/index.php', '/'], ['/en/index.php', '/en']];
for (const prefix of ['', '/en']) {
  for (const [filename, url] of Object.entries(publicPages)) {
    pairs.push([`${prefix}/sub/${filename}.php`, prefix + url]);
  }
  pairs.push([`${prefix}/sub/pop_privacy.html`, prefix + '/policies/privacy']);
  pairs.push([`${prefix}/sub/pop_email.html`, prefix + '/policies/email']);
}

pairs.push(
  ['/backoffice/index.php', '/admin'],
  ['/backoffice/auth/admin_login.php', '/admin/login'],
  ['/backoffice/auth/logout.php', '/admin/logout'],
);

const adminPages = {
  admin: {
    admin: '/admin/users', admin_info: '/admin/users/edit',
    admin_guest_block_ip: '/admin/security/blocked-ips',
    admin_ip: '/admin/security/allowed-ips', admin_set: '/admin/settings',
    info: '/admin/profile', menu_set: '/admin/settings/menus',
  },
  board: {
    admin_board: '/admin/boards/bulk-settings', board: '/admin/boards',
    board_info: '/admin/boards/settings', board_view: '/admin/boards/posts',
    comment_list: '/admin/boards/comments',
  },
  category: {category: '/admin/categories', category_info: '/admin/categories/edit'},
  online: {online_info: '/admin/inquiries/view', online_list: '/admin/inquiries'},
  popup: {popup_add: '/admin/popups/new', popup_info: '/admin/popups/edit', popup_list: '/admin/popups'},
  product: {
    product: '/admin/products', product_add: '/admin/products/new',
    product_info: '/admin/products/edit', rel_product: '/admin/products/related',
    spec: '/admin/specifications', spec_info: '/admin/specifications/edit',
    user_info: '/admin/products/requests/view', user_list: '/admin/products/requests',
  },
};
for (const dimension of ['browser', 'daily', 'domain', 'hourly', 'ip', 'keyword', 'log', 'monthly', 'os', 'page', 'referer', 'searchengin']) {
  (adminPages.log ||= {})[`log_${dimension}_view`] = '/admin/analytics/' + dimension;
}
for (const [section, pages] of Object.entries(adminPages)) {
  for (const [filename, url] of Object.entries(pages)) {
    pairs.push([`/backoffice/module/${section}/${filename}.php`, url]);
  }
}

const endpoints = [
  ['/module/board/kcaptcha_session.php', '/api/captcha/session'],
  ['/module/board/kcaptcha_image.php', '/api/captcha/image'],
  ['/module/online/online_evn.php', '/api/inquiries'],
  ['/module/board/board_evn.php', '/api/boards/actions'],
  ['/module/category/ajax_get_cat.php', '/api/categories/options'],
  ['/module/board/download.php', '/api/boards/files/download'],
  ['/module/board/imgview.php', '/api/boards/files/preview'],
  ['/module/popup/popup.php', '/popups/view'],
];
for (const section of ['admin', 'board', 'category', 'online', 'product', 'popup']) {
  endpoints.push([`/backoffice/module/${section}/${section}_evn.php`, `/api/admin/${section}/actions`]);
}
endpoints.push(['/backoffice/module/product/spec_evn.php', '/api/admin/product/spec-actions']);
pairs.push(...endpoints);

export const cleanByLegacy = new Map(pairs);
export const legacyByClean = new Map(pairs.map(([legacy, clean]) => [clean, legacy]));
const aliases = [
  ['/backoffice/', '/admin'], ['/backoffice', '/admin'], ['/en/', '/en'],
  ['/en/module/board/board_evn.php', '/api/boards/actions'],
];
for (const [section, url] of Object.entries({admin:'/admin/users',board:'/admin/boards',category:'/admin/categories',online:'/admin/inquiries',popup:'/admin/popups',product:'/admin/products',log:'/admin/analytics/daily'})) {
  aliases.push([`/backoffice/module/${section}/index.php`, url]);
  aliases.push([`/backoffice/module/${section}/`, url]);
}
for (const [legacy, clean] of aliases) cleanByLegacy.set(legacy, clean);

export function toLegacyPath(url) {
  return legacyByClean.get(url) || url;
}

export function toCleanUrl(value, base = '/index.php') {
  if (typeof value !== 'string' || !value || /^(?:javascript:|mailto:|tel:|data:|#)/i.test(value)) return value;
  let origin = '';
  let url = value;
  if (/^(?:https?:)?\/\//i.test(url)) {
    const absolute = url.match(/^((?:https?:)?\/\/([^/]+))([\s\S]*)$/i);
    if (!absolute || !/^(?:www\.)?astronhealthcare\.co\.kr(?::\d+)?$/i.test(absolute[2])) return value;
    origin = absolute[1];
    url = absolute[3] || '/';
  }
  const split = url.search(/[?#]/);
  const pathname = split < 0 ? url : url.slice(0, split);
  const suffix = split < 0 ? '' : url.slice(split);
  if (!pathname) return value;
  const resolved = pathname.startsWith('/') ? pathname : path.posix.resolve(path.posix.dirname(base), pathname);
  const clean = cleanByLegacy.get(resolved);
  return clean === undefined ? value : origin + clean + suffix;
}

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const absoluteReplacements = [...cleanByLegacy].filter(([old]) => /\.(?:php|html)$/.test(old)).sort((a,b) => b[0].length-a[0].length).map(([old, clean]) => ({
  regex: new RegExp(`(^|[\\s"'=(,:;])${escapeRegex(old)}(?=[?#&\\s"'<>)]|$)`, 'g'),
  encoded: encodeURIComponent(old), clean, encodedClean: encodeURIComponent(clean),
}));

export function rewriteMarkup(markup, legacyPage) {
  // Static relative paths also need their old base directory after moving a page.
  let result = markup.replace(/\b(href|src|poster|action|data-src)=(["'])([^"']*)\2/gi, (match, attribute, quote, url) => {
    if (!url || /^(?:#|\?)/.test(url)) return match;
    if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(url)) return `${attribute}=${quote}${toCleanUrl(url, legacyPage)}${quote}`;
    const split = url.search(/[?#]/);
    const pathname = split < 0 ? url : url.slice(0, split);
    const suffix = split < 0 ? '' : url.slice(split);
    const resolved = path.posix.resolve(path.posix.dirname(legacyPage), pathname) + suffix;
    return `${attribute}=${quote}${toCleanUrl(resolved, legacyPage)}${quote}`;
  });
  result = result.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (match, quote, url) => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/|#)/i.test(url)) return match;
    return `url(${quote}${path.posix.resolve(path.posix.dirname(legacyPage), url)}${quote})`;
  });
  // Resolve quoted relative actions/links against the original page before using a new URL.
  result = result.replace(/(["'])([^"'<>\r\n]*?\.(?:php|html)(?:[?#][^"'<>\r\n]*)?)\1/g, (match, quote, url) => {
    if (!/^(?:\/|\.\.?\/|[\w.-]+(?:\/[\w.-]+)*\.(?:php|html)(?:[?#]|$)|https?:\/\/)/.test(url)) return match;
    return quote + toCleanUrl(url, legacyPage) + quote;
  });
  for (const replacement of absoluteReplacements) {
    result = result.replace(replacement.regex, (_, prefix) => prefix + replacement.clean);
    result = result.split(replacement.encoded).join(replacement.encodedClean);
  }
  return result;
}

export function rewriteCaptchaScript(script) {
  return script.replaceAll('"/module/board"', '"/api/captcha"')
    .replaceAll('/kcaptcha_session.php', '/session')
    .replaceAll('/kcaptcha_image.php', '/image');
}

export function cleanUrlMiddleware(req, res, next) {
  const pathname = req.path;
  const suffix = req.url.slice(pathname.length);
  const originalRedirect = res.redirect.bind(res);
  res.redirect = (status, location) => typeof status === 'number'
    ? originalRedirect(status, toCleanUrl(location, req.path))
    : originalRedirect(toCleanUrl(status, req.path));
  const canonical = cleanByLegacy.get(pathname);
  if (canonical !== undefined && canonical !== pathname) return res.redirect(308, canonical + suffix);
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (trimmed !== pathname && legacyByClean.has(trimmed)) return res.redirect(308, trimmed + suffix);
  const legacy = toLegacyPath(pathname);
  if (legacy !== pathname) req.url = legacy + suffix;
  next();
}
