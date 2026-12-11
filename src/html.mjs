// Reading a page's source without a browser: tags, attributes, visible text.
// Small on purpose. It reads what the server sends, the same thing a share preview reads.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '...', mdash: '-', ndash: '-', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', copy: '(c)', middot: '.' };

export function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

export const stripComments = (html) => html.replace(/<!--[\s\S]*?-->/g, '');

const ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

export function attrs(s) {
  const out = {};
  for (const m of String(s).matchAll(ATTR)) {
    const k = m[1].toLowerCase();
    if (!(k in out)) out[k] = decode(m[2] ?? m[3] ?? m[4] ?? '').trim();
  }
  return out;
}

const OPEN = (name) => `<${name}\\b((?:"[^"]*"|'[^']*'|[^>"'])*)>`;

// Every opening tag with this name: [{ attrs, index }]
export function tags(html, name) {
  return [...html.matchAll(new RegExp(OPEN(name), 'gi'))].map((m) => ({ attrs: attrs(m[1]), index: m.index }));
}

// Every element with this name and what sits inside it: [{ attrs, inner, index, end }]
export function blocks(html, name) {
  const re = new RegExp(`${OPEN(name)}([\\s\\S]*?)<\\/${name}\\s*>`, 'gi');
  return [...html.matchAll(re)].map((m) => ({ attrs: attrs(m[1]), inner: m[2], index: m.index, end: m.index + m[0].length }));
}

// The words a visitor reads. Scripts, styles and comments are left out.
export function text(html) {
  return decode(stripComments(html)
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

// Every name a link can jump to on this page.
export function anchors(html) {
  const ids = new Set();
  for (const m of html.matchAll(/\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) ids.add(decode(m[1] ?? m[2] ?? m[3]));
  for (const a of tags(html, 'a')) if (a.attrs.name) ids.add(a.attrs.name);
  return ids;
}

// The addresses in a srcset attribute.
export const srcset = (value) => String(value || '').split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean);

// Width and height of a PNG, JPEG or GIF, read from its first bytes. Null when unknown.
export function imageSize(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.toString('latin1', 0, 3) === 'GIF') return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}
