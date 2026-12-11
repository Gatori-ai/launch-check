// The check: visit a site the way a visitor's browser asks for it, page by page,
// and write down everything that is broken. Only GET and HEAD requests leave this file.
import { tags, blocks, text, anchors, srcset, stripComments, imageSize, decode } from './html.mjs';

export const VERSION = '0.1.0';
const AGENT = `launch-check/${VERSION} (+https://github.com/Gatori-ai/launch-check)`;
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/;
const FILE_EXT = /\.(pdf|zip|png|jpe?g|gif|webp|avif|svg|ico|mp3|m4a|wav|mp4|mov|webm|docx?|xlsx?|pptx?|csv|txt|epub|dmg|exe|ics|xml|json|css|js|mjs|woff2?|ttf)$/i;
const PLACEHOLDER_HOST = /(^|\.)(example\.(com|org|net)|yourdomain\.com|yoursite\.com|yourwebsite\.com|domain\.com|website\.com)$/i;
const PLACEHOLDER_PICTURE = /(^|\.)(placehold\.co|via\.placeholder\.com|placeholder\.com|placekitten\.com|picsum\.photos|dummyimage\.com|placeimg\.com)$/i;

// Sites that answer a robot with one of these are usually fine for a person.
const BLOCKED = new Set([401, 403, 405, 406, 409, 429, 451, 500, 502, 503, 504, 520, 521, 522, 523, 999]);

const SECRETS = [
  ['a Stripe live secret key', /\b[sr]k_live_[A-Za-z0-9]{16,}/g],
  ['an Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{20,}/g],
  ['an OpenAI API key', /\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{40,}/g],
  ['an AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ['a Slack token', /\bxox[baprs]-[A-Za-z0-9-]{20,}/g],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{16,}/g],
  ['a Telegram bot token', /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g],
  ['a private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g],
  ['a sign-in token sent as "Bearer"', /\bBearer\s+[A-Za-z0-9._-]{24,}/g],
];
const NAMED_SECRET = /\b([A-Za-z0-9_]*(?:secret|private[_-]?key|passw(?:or)?d|access[_-]?token|auth[_-]?token)[A-Za-z0-9_]*)["']?\s*[:=]\s*["'`]([^"'`\s]{12,})["'`]/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g;
const GOOGLE_KEY = /\bAIza[0-9A-Za-z_-]{35}\b/g;

const PLACEHOLDERS = [
  ['lorem ipsum filler text', /lorem ipsum|dolor sit amet/i],
  ['a note left for later', /\b(?:TODO|TBD|FIXME)\b/],
  ['a blank left in brackets', /\[(?:your|insert|add|enter|placeholder|name|link|email|date|price|company|client|headline|title|testimonial|photo|image|tk|x{2,})\b[^\]]{0,60}\]/i],
  ['a template tag that was never filled in', /\{\{[^}]{1,60}\}\}/],
];

const TITLES = {
  unreachable: 'The site did not answer',
  https: 'The site is not on https',
  secret: 'A secret key is visible to anyone',
  'dead-link': 'A link goes to a missing page',
  'dead-anchor': 'A link jumps to a spot that is not on the page',
  'empty-link': 'A link goes nowhere',
  'dead-button': 'A button does nothing',
  'bad-address': 'A link has a broken address',
  'contact-link': 'An email or phone link is malformed',
  'placeholder-link': 'A link still points at a sample address',
  'local-link': 'A link points at the computer the site was built on',
  picture: 'A picture does not load',
  'placeholder-picture': 'A picture is still a stand-in',
  stylesheet: 'A stylesheet does not load',
  script: 'A script does not load',
  file: 'A linked file does not load',
  embed: 'An embedded frame does not load',
  insecure: 'A page loads something over plain http',
  'form-no-destination': 'A form has no destination',
  'form-placeholder': 'A form sends to a sample address',
  'form-unnamed': 'A form field has no name',
  title: 'A page has no title',
  description: 'A page has no description',
  'share-image': 'A page has no share image',
  'share-image-broken': 'The share image does not load',
  viewport: 'A page is not set up for phones',
  placeholder: 'Placeholder text is still on the page',
  'external-dead': 'A link to another site is dead',
  'external-unsure': 'A link to another site could not be confirmed',
  'external-skipped': 'Links to other sites were not visited',
  'share-image-relative': 'The share image uses a short address',
  'share-image-small': 'The share image is small',
  'share-image-format': 'The share image is in a format some apps skip',
  'form-script': 'A form is sent by a script',
  'form-mail': 'A form opens the visitor\'s email app',
  'no-404': 'There is no page for a mistyped address',
  'soft-404': 'A mistyped address answers as if it were a page',
  favicon: 'There is no tab icon',
  alt: 'Pictures have no description',
  noindex: 'Search engines are told to skip a page',
  'script-built': 'A page is built by a script in the browser',
  'page-cap': 'The check stopped at its page limit',
  'public-key': 'A Google key is in the page source',
};
const ORDER = Object.keys(TITLES);

const bare = (host) => host.toLowerCase().replace(/^www\./, '');
const clip = (s, n = 70) => (s.length > n ? `${s.slice(0, n - 3).trim()}...` : s);
const mask = (s) => `${s.slice(0, Math.min(10, Math.ceil(s.length / 3)))}...`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function scanSecrets(source) {
  const out = new Map();
  for (const [name, re] of SECRETS) for (const m of source.matchAll(re)) out.set(m[0], { name, shown: mask(m[0]), level: 'fix' });
  for (const m of source.matchAll(NAMED_SECRET)) if (!out.has(m[2]) && !/^(?:\$\{|process\.|<%|\{\{)/.test(m[2])) out.set(m[2], { name: `a value named ${m[1]}`, shown: mask(m[2]), level: 'fix' });
  for (const m of source.matchAll(JWT)) {
    try {
      const body = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      if (/service|admin|secret/i.test(String(body.role || ''))) out.set(m[0], { name: `a server-only key (role "${body.role}")`, shown: mask(m[0]), level: 'fix' });
    } catch { /* a string that only looks like a token */ }
  }
  for (const m of source.matchAll(GOOGLE_KEY)) out.set(m[0], { name: 'a Google key', shown: mask(m[0]), level: 'note' });
  return [...out.values()];
}

export function scanPlaceholders(words) {
  const out = [];
  for (const [name, re] of PLACEHOLDERS) {
    const m = words.match(re);
    if (m) out.push({ name, shown: /^[[{]/.test(m[0]) ? m[0] : clip(words.slice(m.index).trim(), 64) });
  }
  return out;
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

export async function check(address, options = {}) {
  const o = { maxPages: 50, skipExternal: false, timeout: 15000, fetch: globalThis.fetch, progress: () => {}, ...options };
  const started = new Date();
  const typed = String(address || '').trim();
  let start;
  try { start = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { start = null; }
  if (!typed || !start || !/^https?:$/.test(start.protocol) || !start.hostname) throw new Error(`"${typed}" is not a web address. Give one like https://yoursite.com`);
  start.hash = '';
  const local = LOCAL.test(start.hostname);
  const gap = o.delay ?? (local ? 0 : 120);

  // One request at a time leaves for each host, spaced by the gap.
  const lanes = new Map();
  function turn(host) {
    const mine = lanes.get(host) || Promise.resolve();
    lanes.set(host, mine.then(() => new Promise((r) => setTimeout(r, gap))));
    return mine;
  }
  let requests = 0;
  async function request(method, url, want = 'none') {
    if (method !== 'GET' && method !== 'HEAD') throw new Error('Launch Check sends GET and HEAD requests only.');
    await turn(new URL(url).host);
    requests++;
    try {
      const res = await o.fetch(url, { method, redirect: 'follow', headers: { 'user-agent': AGENT, accept: want === 'page' ? 'text/html,*/*;q=0.8' : '*/*' }, signal: AbortSignal.timeout(o.timeout) });
      const out = { status: res.status, type: (res.headers.get('content-type') || '').toLowerCase(), url: res.url || url };
      if (want === 'text' || (want === 'page' && /html/.test(out.type))) out.text = (await res.text()).slice(0, 3_000_000);
      else if (want === 'bytes') out.bytes = Buffer.from(await res.arrayBuffer());
      else if (res.body) await res.body.cancel().catch(() => {});
      return out;
    } catch (e) {
      const code = e?.cause?.code || e?.name || 'error';
      return { status: 0, type: '', url, error: code === 'TimeoutError' ? 'no answer in time' : code === 'ENOTFOUND' ? 'no site at that address' : code === 'ECONNREFUSED' ? 'connection refused' : String(code) };
    }
  }
  const probes = new Map();
  function probe(url) {
    if (!probes.has(url)) probes.set(url, (async () => {
      const head = await request('HEAD', url);
      return head.status >= 200 && head.status < 400 ? head : request('GET', url);
    })());
    return probes.get(url);
  }
  const failed = (r) => r.status === 0 || r.status >= 400;
  const why = (r) => (r.status ? `answers ${r.status}${r.status === 404 ? ' (missing)' : ''}` : `did not answer (${r.error})`);

  const sameSite = (u) => bare(u.hostname) === bare(start.hostname) && (u.port || '') === (start.port || '');
  const keyOf = (u) => { const c = new URL(u); c.hash = ''; return c.href; };
  const pathOf = (u) => { const c = new URL(u); return decodeURI(c.pathname + c.search); };
  const show = (u) => (sameSite(new URL(u)) ? pathOf(u) : u);

  const found = new Map();
  function add(level, kind, page, what, fix, key = what) {
    const k = `${kind}|${key}`;
    const f = found.get(k);
    if (f) { if (!f.pages.includes(page)) f.pages.push(page); return; }
    found.set(k, { level, kind, title: TITLES[kind], page, pages: [page], what, fix });
  }

  const pages = new Map();      // address -> page record (several addresses can share one)
  const visited = [];           // each page once, in the order visited
  const refs = [];              // links between pages of this site
  const assets = new Map();     // address -> { kind, pages, label }
  const externals = new Map();  // address -> { pages, label }
  const shares = new Map();     // share image address -> pages
  const forms = [];
  const siteScripts = new Map(); // address -> text
  const overCap = [];
  const queue = [start.href];
  const queued = new Set(queue);
  const want = (kind, url, page, label) => { const a = assets.get(url) || { kind, pages: [], label }; if (!a.pages.includes(page)) a.pages.push(page); assets.set(url, a); };

  function read(res, html) {
    const page = pathOf(res.url);
    const whole = stripComments(html);
    const scripts = blocks(whole, 'script');
    // Tags are read with script and style bodies emptied, so markup a script builds as text is left alone.
    const clean = whole.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(<\/\2\s*>)/gi, '$1$3');
    const baseTag = tags(clean, 'base')[0]?.attrs.href;
    let base = new URL(res.url);
    if (baseTag) { try { base = new URL(baseTag, res.url); } catch { /* keep the page address */ } }
    const resolve = (href) => { try { return new URL(href, base); } catch { return null; } };
    const secure = base.protocol === 'https:';
    const ids = anchors(clean);
    const title = text(blocks(clean, 'title')[0]?.inner || '');
    const metas = tags(clean, 'meta').map((m) => m.attrs);
    const meta = (name) => (metas.find((m) => (m.name || m.property || '').toLowerCase() === name)?.content || '').trim();
    const inline = scripts.filter((s) => !s.attrs.src).map((s) => s.inner).join('\n');
    const words = text(clean);

    if (!title) add('fix', 'title', page, `${page} has no title. The browser tab and search results show the bare address.`, 'Add a <title> that says what the page is, in about 60 characters.', page);
    if (!meta('description')) add('fix', 'description', page, `${page} has no description. Search results and share previews make up their own.`, 'Add <meta name="description" content="..."> with one or two sentences about the page.', page);
    if (!meta('viewport')) add('fix', 'viewport', page, `${page} has no viewport tag, so phones show it as a tiny desktop page.`, 'Add <meta name="viewport" content="width=device-width, initial-scale=1"> inside <head>.', page);
    if (/noindex/i.test(meta('robots'))) add('note', 'noindex', page, `${page} tells search engines to skip it (noindex).`, 'Remove the robots tag if you want the page found in search. Keep it if the page is private on purpose.', page);
    const og = meta('og:image') || meta('og:image:url') || meta('twitter:image');
    if (!og) add('fix', 'share-image', page, `${page} has no share image. A link to it shows up as plain text in messages and social posts.`, 'Add <meta property="og:image" content="..."> pointing at a picture about 1200 by 630 pixels.', page);
    else {
      const u = resolve(og);
      if (!u) add('fix', 'share-image-broken', page, `The share image address on ${page} is not valid: "${clip(og)}".`, 'Use the full address of the picture, starting with https://.', og);
      else {
        if (!/^https?:\/\//i.test(og)) add('note', 'share-image-relative', page, `The share image on ${page} is written as "${clip(og)}". Some apps need the full address to show it.`, `Write it in full: ${local ? 'https://your-site-address' : u.origin}${u.pathname}`, og);
        const list = shares.get(u.href) || []; if (!list.includes(page)) list.push(page); shares.set(u.href, list);
      }
    }
    for (const s of scanSecrets(html)) add(s.level, s.level === 'fix' ? 'secret' : 'public-key', page, `The source of ${page} shows ${s.name}: ${s.shown}`, s.level === 'fix' ? 'Take it out of the page, then make a new key where it came from. The old one counts as public from the moment it was online.' : 'Google keys for maps and sign-in are often meant to be public. Confirm in your Google console that this one is limited to your site.', s.shown);
    for (const p of scanPlaceholders(words)) add('fix', 'placeholder', page, `${page} still shows ${p.name}: "${p.shown}"`, 'Replace it with the finished words, or remove the section.', `${page}|${p.name}`);
    if (words.length < 150 && scripts.length) add('note', 'script-built', page, `${page} sends almost no words; a script builds it in the browser. This check reads what the server sends, so links and words made by that script were not checked.`, 'Open the page yourself and click through it once.', page);

    function link(href, label, kind, a = {}) {
      if (/^(mailto|tel):/i.test(href)) {
        const ok = /^mailto:/i.test(href) ? /^mailto:[^@\s?]+@[^@\s?]+\.[^@\s?]+/i.test(href) : href.replace(/\D/g, '').length >= 7;
        if (!ok) add('fix', 'contact-link', page, `The link "${label}" on ${page} has an address that will not work: ${clip(href)}`, /^mailto:/i.test(href) ? 'Write it as mailto:name@yoursite.com.' : 'Write it as tel: followed by the full number with country code.', `${page}|${href}`);
        else if (/@(example\.(com|org|net)|yourdomain\.com|domain\.com)\b/i.test(href)) add('fix', 'placeholder-link', page, `The link "${label}" on ${page} still uses a sample address: ${clip(href)}`, 'Put your own email address in.', href);
        return;
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^https?:/i.test(href)) return; // sms:, whatsapp: and the like open an app
      const u = resolve(href);
      if (!u || !/^https?:$/.test(u.protocol)) return add('fix', 'bad-address', page, `The ${kind === 'link' ? `link "${label}"` : kind} on ${page} has an address a browser cannot read: "${clip(href)}"`, 'Correct the address.', `${page}|${href}`);
      if (PLACEHOLDER_HOST.test(u.hostname)) return add('fix', 'placeholder-link', page, `The ${kind === 'link' ? `link "${label}"` : kind} on ${page} still points at a sample address: ${clip(u.href)}`, 'Put the address it should open in its place.', u.href);
      if (kind === 'picture' && PLACEHOLDER_PICTURE.test(u.hostname)) return add('fix', 'placeholder-picture', page, `A picture on ${page} comes from a stand-in picture service: ${clip(u.href)}`, 'Swap in your own picture.', u.href);
      if (!local && LOCAL.test(u.hostname)) return add('fix', 'local-link', page, `The ${kind === 'link' ? `link "${label}"` : kind} on ${page} points at ${u.host}, an address that only works on the computer the site was built on.`, 'Change it to the address on your site.', u.href);
      if (secure && u.protocol === 'http:' && kind !== 'link') add('fix', 'insecure', page, `${page} loads a ${kind} over plain http: ${clip(u.href)}. Browsers block it or show a warning.`, 'Change the address to https://.', u.href);
      const url = keyOf(u);
      if (kind !== 'link') return want(kind, url, page, label);
      if (!sameSite(u)) { const e = externals.get(url) || { pages: [], label }; if (!e.pages.includes(page)) e.pages.push(page); externals.set(url, e); return; }
      let hash = ''; try { hash = decodeURIComponent(u.hash.slice(1)); } catch { hash = u.hash.slice(1); }
      refs.push({ page, url, label, hash });
      if (FILE_EXT.test(u.pathname) && !/\.html?$/i.test(u.pathname) || 'download' in a) return want('file', url, page, label);
      if (!queued.has(url)) { queued.add(url); queue.push(url); }
    }

    for (const a of blocks(clean, 'a')) {
      if (!('href' in a.attrs)) continue;
      const href = a.attrs.href;
      const label = clip(text(a.inner) || a.attrs['aria-label'] || a.attrs.title || tags(a.inner, 'img')[0]?.attrs.alt || href || 'no words', 50);
      if (href === '' || href === '#' || /^javascript:/i.test(href)) {
        const wired = a.attrs.onclick || a.attrs.role === 'button' || Object.keys(a.attrs).some((k) => /^(data-|@|x-on|hx-|aria-controls)/.test(k));
        if (!wired) add('fix', 'empty-link', page, `The link "${label}" on ${page} goes nowhere (its address is "${href || 'empty'}").`, 'Give it the address it should open, or remove it.', `${page}|${label}`);
        continue;
      }
      if (href[0] === '#') {
        let name = href.slice(1); try { name = decodeURIComponent(name); } catch { /* keep it */ }
        if (name !== 'top' && !name.startsWith(':~:') && !ids.has(name)) add('fix', 'dead-anchor', page, `The link "${label}" on ${page} jumps to #${name}, and nothing on that page carries that name.`, `Add id="${name}" to the section it should jump to, or change the link.`, `${page}|${name}`);
        continue;
      }
      link(href, label, 'link', a.attrs);
    }
    let noAlt = 0;
    for (const img of tags(clean, 'img')) {
      if (!('alt' in img.attrs)) noAlt++;
      for (const src of [img.attrs.src, ...srcset(img.attrs.srcset)]) if (src && !/^(data|blob):/i.test(src)) link(src, img.attrs.alt || src, 'picture');
    }
    for (const s of tags(clean, 'source')) for (const src of srcset(s.attrs.srcset)) if (!/^(data|blob):/i.test(src)) link(src, src, 'picture');
    if (noAlt) add('note', 'alt', page, `${plural(noAlt, 'picture')} on ${page} ${noAlt === 1 ? 'has' : 'have'} no description (alt text). Screen readers and search engines rely on it.`, 'Add alt="..." with a few words on what each picture shows. Use alt="" for decoration.', page);
    let icon = false;
    for (const l of tags(clean, 'link')) {
      const rel = (l.attrs.rel || '').toLowerCase();
      if (!l.attrs.href || /^data:/i.test(l.attrs.href)) { if (/icon/.test(rel)) icon = true; continue; }
      if (/stylesheet/.test(rel)) link(l.attrs.href, l.attrs.href, 'stylesheet');
      else if (/icon/.test(rel)) { icon = true; link(l.attrs.href, l.attrs.href, 'picture'); }
    }
    const scriptUrls = [];
    for (const s of scripts) if (s.attrs.src) { link(s.attrs.src, s.attrs.src, 'script'); const u = resolve(s.attrs.src); if (u && sameSite(u)) scriptUrls.push(keyOf(u)); }
    for (const f of tags(clean, 'iframe')) if (f.attrs.src && !/^(about|data|javascript):/i.test(f.attrs.src)) link(f.attrs.src, f.attrs.title || f.attrs.src, 'embed');

    const formBlocks = blocks(clean, 'form');
    formBlocks.forEach((f, i) => {
      const fields = ['input', 'textarea', 'select'].flatMap((t) => tags(f.inner, t)).map((t) => t.attrs).filter((t) => !/^(submit|button|reset|image)$/i.test(t.type || ''));
      const seen = fields.filter((t) => !/^hidden$/i.test(t.type || ''));
      const button = text(blocks(f.inner, 'button')[0]?.inner || '') || tags(f.inner, 'input').find((t) => /^submit$/i.test(t.attrs.type || ''))?.attrs.value || '';
      const name = f.attrs.name || f.attrs.id || f.attrs['aria-label'] || (button ? `the "${button}" form` : `form ${i + 1}`);
      forms.push({ page, name, button, attrs: f.attrs, fields: seen.map((t) => t.name || t.id || t.type || 'field'), unnamed: seen.filter((t) => !t.name).length, action: 'action' in f.attrs ? f.attrs.action : null, target: f.attrs.action ? resolve(f.attrs.action) : null, method: (f.attrs.method || 'get').toUpperCase(), inline, scriptUrls });
    });
    if (!scripts.length) {
      const spans = formBlocks.map((f) => [f.index, f.end]);
      for (const b of blocks(clean, 'button')) {
        const wired = b.attrs.onclick || b.attrs.form || Object.keys(b.attrs).some((k) => /^(data-|popovertarget|commandfor|@|x-on|hx-)/.test(k));
        if (!wired && !spans.some(([from, to]) => b.index > from && b.index < to)) add('fix', 'dead-button', page, `The button "${clip(text(b.inner) || 'no words', 50)}" on ${page} does nothing. It sits outside any form and the page has no script.`, 'Turn it into a link to the page it should open, or connect it to what it should do.', `${page}|${b.index}`);
      }
    }
    return { url: res.url, path: page, status: res.status, title, ids, icon };
  }

  // Visit the pages, one at a time.
  while (queue.length) {
    const url = queue.shift();
    if (pages.has(url)) continue;
    if (visited.length >= o.maxPages) { overCap.push(url); continue; }
    o.progress(`Reading ${show(url)}`);
    const res = await request('GET', url, 'page');
    const landed = res.status ? keyOf(res.url) : url;
    if (landed !== url && pages.has(landed)) { pages.set(url, pages.get(landed)); continue; }
    let rec;
    if (failed(res) || !sameSite(new URL(landed)) || res.text === undefined) rec = { url: landed, path: pathOf(url), status: res.status, error: res.error, other: true };
    else { rec = read(res, res.text); visited.push(rec); }
    pages.set(url, rec); pages.set(landed, rec);
    if (url === start.href && failed(res)) break;
  }

  const first = pages.get(start.href);
  if (first && first.other && (first.status === 0 || first.status >= 400)) {
    add('fix', 'unreachable', pathOf(start.href), `${start.href} ${why(first)}. Nobody who opens the link sees the site.`, first.status ? 'Check that the site is published and that this is the right address.' : 'Check the address, that the domain is connected to your site, and that the site is published.');
  } else if (first.other) {
    add('fix', 'unreachable', pathOf(start.href), sameSite(new URL(first.url)) ? `${start.href} answers with something that is not a web page.` : `${start.href} sends visitors on to ${first.url}, a different site.`, sameSite(new URL(first.url)) ? 'Check that this is the address of your home page.' : `If that is your site, run the check on ${new URL(first.url).origin} instead.`);
  } else {
    if (new URL(first.url).protocol === 'http:' && !local) add('fix', 'https', first.path, `The site opens on plain http (${first.url}). Browsers mark it "Not secure" and some apps refuse to open it.`, 'Turn on https with your host (most hosts include a free certificate) and send http visitors to https.');

    // Pages past the limit still get one request each, so links to them are confirmed.
    if (overCap.length) {
      add('note', 'page-cap', first.path, `The check read ${visited.length} pages and stopped at its limit. ${plural(overCap.length, 'more page was', 'more pages were')} confirmed to load, and their own links, pictures and forms were not read.`, `Run it again with --max-pages ${Math.max(o.maxPages * 4, 200)} to read every page.`);
      await pool(overCap, 3, async (url) => { const r = await probe(url); pages.set(url, { url, path: pathOf(url), status: r.status, error: r.error, other: true }); });
    }

    // Links between pages of this site.
    for (const r of refs) {
      const rec = pages.get(r.url) || (assets.has(r.url) ? null : await probe(r.url));
      if (!rec) continue; // a file: checked with the other assets below
      if (failed(rec)) add('fix', 'dead-link', r.page, `The link "${r.label}" on ${r.page} goes to ${show(r.url)}, which ${why(rec)}.`, 'Point the link at a page that exists, or put the missing page back.', r.url);
      else if (r.hash && rec.ids && r.hash !== 'top' && !r.hash.startsWith(':~:') && !rec.ids.has(r.hash)) add('fix', 'dead-anchor', r.page, `The link "${r.label}" on ${r.page} jumps to #${r.hash} on ${rec.path}, and nothing on that page carries that name.`, `Add id="${r.hash}" to the section it should jump to, or change the link.`, `${r.url}|${r.hash}`);
    }

    // Pictures, stylesheets, scripts, files and frames.
    const mine = [...assets].filter(([url]) => !o.skipExternal || sameSite(new URL(url)));
    await pool(mine, 4, async ([url, a]) => {
      o.progress(`Loading ${show(url)}`);
      const own = sameSite(new URL(url));
      const r = a.kind === 'script' && own ? await request('GET', url, 'text') : await probe(url);
      if (a.kind === 'script' && r.text !== undefined && !failed(r)) siteScripts.set(url, r.text);
      const wrong = a.kind === 'picture' && /text\/html/.test(r.type);
      if (!failed(r) && !wrong) return;
      for (const page of a.pages) {
        if (failed(r) && !own && BLOCKED.has(r.status)) add('note', 'external-unsure', page, `The ${a.kind} ${clip(url)} on ${page} ${why(r)} when a robot asks. It may load for a person.`, 'Open the page yourself and look for it.', url);
        else if (wrong) add('fix', 'picture', page, `The picture ${show(url)} on ${page} answers with a web page where a picture should be.`, 'Check the file name and folder for a typo, or upload the picture.', url);
        else add('fix', a.kind, page, a.kind === 'file' ? `The link "${a.label}" on ${page} goes to ${show(url)}, which ${why(r)}.` : `The ${a.kind} ${show(url)} on ${page} ${why(r)}.`, a.kind === 'picture' ? 'Check the file name and folder for a typo, or upload the picture.' : a.kind === 'embed' ? 'Check the embed address with the service it comes from.' : 'Check the file name and folder for a typo, or upload the file.', url);
      }
    });
    for (const [url, source] of siteScripts) for (const s of scanSecrets(source)) add(s.level, s.level === 'fix' ? 'secret' : 'public-key', pathOf(url), `The script ${pathOf(url)} shows ${s.name}: ${s.shown}`, s.level === 'fix' ? 'Take it out of the script, then make a new key where it came from. The old one counts as public from the moment it was online.' : 'Google keys for maps and sign-in are often meant to be public. Confirm in your Google console that this one is limited to your site.', s.shown);

    // Share images: they have to load, and be a picture.
    await pool([...shares].filter(([url]) => !o.skipExternal || sameSite(new URL(url))), 2, async ([url, on]) => {
      const r = await request('GET', url, 'bytes');
      const size = r.bytes ? imageSize(r.bytes) : null;
      for (const page of on) {
        if (failed(r)) add('fix', 'share-image-broken', page, `The share image for ${page} (${show(url)}) ${why(r)}. Links to the page show no picture.`, 'Upload the picture, or correct its address in the og:image tag.', url);
        else if (!/^image\//.test(r.type)) add('fix', 'share-image-broken', page, `The share image for ${page} (${show(url)}) answers with something that is not a picture.`, 'Point og:image at a PNG or JPG file.', url);
        else if (/svg|avif/.test(r.type)) add('note', 'share-image-format', page, `The share image ${show(url)} is ${r.type.split(';')[0]}. Several apps only show PNG or JPG.`, 'Save it as a PNG or JPG about 1200 by 630 pixels.', url);
        else if (size && size.width < 600) add('note', 'share-image-small', page, `The share image ${show(url)} is ${size.width} by ${size.height} pixels. Previews look best near 1200 by 630.`, 'Make a larger version, about 1200 by 630 pixels.', url);
      }
    });

    // Links to other sites.
    if (o.skipExternal) {
      if (externals.size) add('note', 'external-skipped', first.path, `${plural(externals.size, 'link')} to other sites ${externals.size === 1 ? 'was' : 'were'} listed and not visited in this run.`, 'Run the check without --skip-external to visit them.');
    } else {
      await pool([...externals], 4, async ([url, e]) => {
        o.progress(`Asking ${clip(url, 60)}`);
        const r = await probe(url);
        if (!failed(r)) return;
        const dead = r.status === 404 || r.status === 410 || r.error === 'no site at that address';
        for (const page of e.pages) {
          if (dead) add('fix', 'external-dead', page, `The link "${e.label}" on ${page} goes to ${clip(url, 90)}, which ${why(r)}.`, 'Correct the address, or remove the link.', url);
          else add('note', 'external-unsure', page, `The link "${e.label}" on ${page} goes to ${clip(url, 90)}, which ${why(r)} when a robot asks. Many sites turn robots away and work fine for people.`, 'Click it once yourself.', url);
        }
      });
    }

    // Forms. Nothing is ever submitted; the check reads where each one would send.
    for (const f of forms) {
      const scriptText = [f.inline, ...f.scriptUrls.map((u) => siteScripts.get(u) || '')].join('\n');
      const hosted = Object.keys(f.attrs).some((k) => /^(data-netlify|netlify|hx-(post|get|put)|@submit|x-on:submit|ng-submit|data-action|data-form-id|data-static-form-name)/.test(k));
      const scripted = Boolean(f.attrs.onsubmit) || /addEventListener\(\s*['"`]submit|\.onsubmit\s*=|\.on\(\s*['"`]submit|\.submit\(\s*function|requestSubmit|new FormData\(/.test(scriptText);
      if (f.target && PLACEHOLDER_HOST.test(f.target.hostname)) { f.sends = `${f.target.href} (a sample address)`; add('fix', 'form-placeholder', f.page, `${cap(f.name)} on ${f.page} sends to a sample address: ${f.target.href}`, 'Put the address from your email or form service in the action.', `${f.page}|${f.name}`); }
      else if (f.action && /^mailto:/i.test(f.action)) { f.sends = `the visitor's email app (${f.action})`; add('note', 'form-mail', f.page, `${cap(f.name)} on ${f.page} opens the visitor's email app. Many visitors have none set up, and the form fails for them without a word.`, 'Send the form to an email or form service.', `${f.page}|${f.name}`); }
      else if (f.action && f.action !== '#' && f.target) f.sends = `${show(f.target.href)} (${f.method})`;
      else if (hosted) f.sends = 'your host or form service (the form carries its marker)';
      else if (scripted) { f.sends = 'a script on the page'; add('note', 'form-script', f.page, `${cap(f.name)} on ${f.page} is sent by a script, so this check cannot see where the entries go.`, 'Send one test entry yourself and confirm it arrives.', `${f.page}|${f.name}`); }
      else { f.sends = 'nowhere'; add('fix', 'form-no-destination', f.page, `${cap(f.name)} on ${f.page} has no destination. When a visitor presses ${f.button ? `"${f.button}"` : 'the button'}, what they typed goes nowhere.`, 'Give the form an action address from your email or form service, or connect it to the service your host provides.', `${f.page}|${f.name}`); }
      if (f.unnamed && f.sends !== 'nowhere' && !scripted) add('fix', 'form-unnamed', f.page, `${plural(f.unnamed, 'field')} in ${lower(f.name)} on ${f.page} ${f.unnamed === 1 ? 'has' : 'have'} no name, so what a visitor types there is never sent.`, 'Add a name="..." to each field.', `${f.page}|${f.name}`);
    }

    // A mistyped address should get a missing-page answer with a way back.
    const missing = await request('GET', new URL(`/launch-check-${Math.random().toString(36).slice(2, 10)}`, first.url).href, 'page');
    if (missing.status >= 200 && missing.status < 300) add('note', 'soft-404', '/', 'A made-up address on your site answers as if it were a page. Visitors who mistype get no clear "page missing" message, and this check cannot tell a missing page from a present one.', 'Ask your host for a 404 page setting. Sites built as one page in the browser often work this way on purpose.');
    else if (!(missing.status === 404 && /<a\s/i.test(missing.text || ''))) add('note', 'no-404', '/', 'A mistyped address gets a bare error with no way back to your site.', 'Add a 404 page (most hosts use a file named 404.html) with a link to your home page.');
    if (!first.icon && failed(await probe(new URL('/favicon.ico', first.url).href))) add('note', 'favicon', first.path, 'The site has no tab icon (favicon). Browser tabs and bookmarks show a blank square.', 'Add <link rel="icon" href="..."> pointing at a small square picture.');
  }

  const findings = [...found.values()].sort((a, b) => (a.level === b.level ? ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) : a.level === 'fix' ? -1 : 1));
  const fixes = findings.filter((f) => f.level === 'fix').length;
  const notes = findings.length - fixes;
  const reached = !findings.some((f) => f.kind === 'unreachable');
  const finished = new Date();
  return {
    tool: 'launch-check', version: VERSION,
    site: start.href, host: start.host,
    checkedAt: started.toISOString(), seconds: Math.round((finished - started) / 100) / 10,
    summary: {
      pass: fixes === 0, reached, fixes, notes,
      line: !reached ? 'NOT REACHABLE. The site did not answer.' : fixes === 0 ? `PASS. Nothing to fix${notes ? `, ${plural(notes, 'note')} to read` : ''}.` : `${plural(fixes, 'thing')} to fix before you share the link.`,
    },
    counts: { pages: visited.length, links: refs.length + [...externals.values()].reduce((n, e) => n + e.pages.length, 0), otherSites: externals.size, pictures: [...assets.values()].filter((a) => a.kind === 'picture').length, files: [...assets.values()].filter((a) => a.kind !== 'picture').length, forms: forms.length, requests },
    options: { maxPages: o.maxPages, skipExternal: o.skipExternal },
    pages: visited.map((p) => ({ path: p.path, title: p.title, status: p.status })),
    forms: forms.map((f) => ({ page: f.page, name: f.name, fields: f.fields, sends: f.sends })),
    findings,
  };
}

const lower = (s) => (/^(the |form )/.test(s) ? s : `the form "${s}"`);
const cap = (s) => (/^(the |form )/.test(s) ? s[0].toUpperCase() + s.slice(1) : `The form "${s}"`);
