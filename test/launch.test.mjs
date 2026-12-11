import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-test-'));
process.env.LAUNCH_HOME = path.join(scratch, 'reports');

const { check, scanSecrets, scanPlaceholders } = await import('../src/check.mjs');
const { REPO, DEMO, save, list, toMarkdown } = await import('../src/report.mjs');
const { serveFolder } = await import('../src/site.mjs');
const { listen } = await import('../src/server.mjs');
const html = await import('../src/html.mjs');

// The tests never touch the network: any request that is not for this computer fails the run.
const localOnly = (url, init) => {
  assert.equal(new URL(url).hostname, '127.0.0.1', `a test tried to reach ${url}`);
  return fetch(url, init);
};
const addr = (server) => `http://127.0.0.1:${server.address().port}`;
const kinds = (report, level) => report.findings.filter((f) => !level || f.level === level).map((f) => f.kind);
// The test pages write their share image as a short address, which is a note of its own.
const notes = (report) => kinds(report, 'note').filter((k) => k !== 'share-image-relative').sort();
const one = (report, kind, re) => report.findings.find((f) => f.kind === kind && (!re || re.test(f.what)));

const page = (body, head = '') => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width"><title>A page</title><meta name="description" content="A page for the tests."><meta property="og:image" content="/share.png"><link rel="icon" href="/share.png">${head}</head><body>${body}</body></html>`;
const png = fs.readFileSync(path.join(DEMO, 'images', 'share.png'));
let made = 0;
async function site(files) {
  const dir = path.join(scratch, `site-${++made}`);
  for (const [name, body] of Object.entries({ 'share.png': png, '404.html': page('<a href="/">Home</a>'), ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  }
  return serveFolder(dir);
}

// The same repairs an assistant would make to the sample site.
function fixedCopy() {
  const dir = path.join(scratch, 'fixed');
  fs.cpSync(DEMO, dir, { recursive: true });
  const edit = (name, ...swaps) => {
    let s = fs.readFileSync(path.join(dir, name), 'utf8');
    for (let i = 0; i < swaps.length; i += 2) { assert.ok(s.includes(swaps[i]), `${name} no longer holds: ${swaps[i]}`); s = s.replaceAll(swaps[i], swaps[i + 1]); }
    fs.writeFileSync(path.join(dir, name), s);
  };
  for (const name of ['index.html', 'sessions.html', 'steady.html', 'challenge.html']) edit(name, '/retreat.html', '/sessions.html');
  edit('index.html', 'href="#">Listen', 'href="/challenge.html">Listen', 'maya-portriat.svg', 'maya-portrait.svg');
  edit('sessions.html',
    '<meta property="og:title"', '<meta name="description" content="Fifty-minute breathwork sessions with Maya Okafor, on Zoom or in person.">\n<meta property="og:title"',
    '<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.</p>', '<p>You leave with two practices and a card to keep by the kettle.</p>',
    '[Add client testimonial here]', 'I booked one session before a board meeting. I now book one a month. Priya, founder',
    '<h2>Prices</h2>', '<h2 id="prices">Prices</h2>',
    'https://example.com/book', '/challenge.html');
  edit('steady.html', '<link rel="icon"', '<meta property="og:image" content="/images/share.png">\n<link rel="icon"');
  edit('challenge.html', 'id="challenge-signup">', 'id="challenge-signup" action="/api/join" method="post">', '  const MAILER_SECRET_KEY = "sample-secret-key-do-not-use-0000";\n', '');
  fs.writeFileSync(path.join(dir, '404.html'), page('<p>That page is missing.</p><a href="/">Back to the home page</a>'));
  return dir;
}

test('every planted fault in the sample site is found', async () => {
  const server = await serveFolder(DEMO);
  try {
    const r = await check(addr(server), { skipExternal: true, fetch: localOnly });
    assert.equal(r.summary.pass, false);
    assert.equal(r.counts.pages, 4);
    assert.match(one(r, 'dead-link').what, /"Retreats".*\/retreat\.html.*404/);
    assert.equal(one(r, 'dead-link').pages.length, 4);
    assert.deepEqual(one(r, 'share-image').pages, ['/steady.html']);
    assert.match(one(r, 'form-no-destination').what, /challenge-signup.*"Send me day one"/);
    assert.ok(one(r, 'placeholder', /lorem ipsum/));
    assert.ok(one(r, 'placeholder', /\[Add client testimonial here\]/));
    assert.match(one(r, 'placeholder-link').what, /example\.com\/book/);
    assert.match(one(r, 'secret').what, /MAILER_SECRET_KEY/);
    assert.match(one(r, 'picture').what, /maya-portriat\.svg/);
    assert.match(one(r, 'empty-link').what, /Listen to the podcast/);
    assert.match(one(r, 'dead-anchor').what, /#prices/);
    assert.deepEqual(one(r, 'description').pages, ['/sessions.html']);
    assert.ok(one(r, 'no-404'));
    assert.ok(one(r, 'external-skipped'));
    assert.equal(r.summary.fixes, 11);
    assert.equal(r.summary.line, '11 things to fix before you share the link.');
    for (const f of r.findings) assert.ok(f.page && f.what && f.fix && f.title, `${f.kind} is missing a part`);
    assert.ok(!JSON.stringify(r).includes('sample-secret-key-do-not-use-0000'), 'the report repeats the whole key');
    assert.deepEqual([...new Set(server.seen)].sort(), ['GET', 'HEAD']);
  } finally { server.close(); }
});

test('the repaired copy of the sample site passes', async () => {
  const server = await serveFolder(fixedCopy());
  try {
    const r = await check(addr(server), { skipExternal: true, fetch: localOnly });
    assert.deepEqual(kinds(r, 'fix'), []);
    assert.equal(r.summary.pass, true);
    assert.match(r.summary.line, /^PASS\. Nothing to fix/);
    assert.deepEqual(kinds(r, 'note').sort(), ['external-skipped', 'share-image-relative']);
    assert.match(r.forms[0].sends, /\/api\/join \(POST\)/);
    assert.ok(!server.seen.includes('POST'));
  } finally { server.close(); }
});

test('links to other sites: dead ones are fixes, robot blocks are notes', async () => {
  const seen = [];
  const other = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    const status = req.url === '/gone' ? 404 : req.url === '/guarded' ? 403 : req.url === '/no-head' && req.method === 'HEAD' ? 405 : 200;
    res.writeHead(status, { 'content-type': 'text/html' }); res.end(req.method === 'HEAD' ? undefined : 'ok');
  });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const out = addr(other).replace('127.0.0.1', 'localhost');
  const server = await site({ 'index.html': page(`<a href="${out}/fine">Fine</a><a href="${out}/gone">Gone</a><a href="${out}/guarded">Guarded</a><a href="${out}/no-head">Picky</a>`) });
  try {
    const viaLocalhost = (url, init) => { assert.match(new URL(url).hostname, /^(127\.0\.0\.1|localhost)$/); return fetch(url, init); };
    const r = await check(addr(server), { fetch: viaLocalhost });
    assert.deepEqual(kinds(r, 'fix'), ['external-dead']);
    assert.match(one(r, 'external-dead').what, /"Gone".*404/);
    assert.match(one(r, 'external-unsure').what, /"Guarded".*403/);
    assert.deepEqual(notes(r), ['external-unsure']);
    assert.ok(seen.includes('HEAD /no-head') && seen.includes('GET /no-head'), 'HEAD first, then GET');
    assert.ok(seen.every((s) => /^(GET|HEAD) /.test(s)));
  } finally { server.close(); other.close(); }
});

test('forms: where each one sends, and nothing is submitted', async () => {
  const server = await site({
    'index.html': page(`
      <form id="plain" action="/subscribe" method="post"><input name="email" type="email"><button>Join</button></form>
      <form id="mail" action="mailto:maya@breath.test"><input name="note"><button>Write</button></form>
      <form id="sample" action="https://example.com/submit" method="post"><input name="email"></form>
      <form id="nameless" action="/subscribe" method="post"><input type="email"><button>Go</button></form>
      <form id="hosted" data-netlify="true"><input name="email"></form>
      <a href="/scripted.html">Scripted</a><a href="/bare.html">Bare</a>`),
    'scripted.html': page('<p>The long exhale works because it gives your nervous system something to do. Breathe in for four and out for eight, and your heart rate follows within a minute.</p><form id="scripted"><input name="email"><button>Send</button></form><script src="/app.js"></script>'),
    'app.js': 'document.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); });',
    'bare.html': page('<form><input name="email"><button>Sign up</button></form><button>Play the intro</button>'),
  });
  try {
    const r = await check(addr(server), { fetch: localOnly });
    const sends = Object.fromEntries(r.forms.map((f) => [f.name, f.sends]));
    assert.equal(sends.plain, '/subscribe (POST)');
    assert.match(sends.mail, /email app/);
    assert.match(sends.hosted, /host or form service/);
    assert.equal(sends.scripted, 'a script on the page');
    assert.equal(sends['the "Sign up" form'], 'nowhere');
    assert.deepEqual(kinds(r, 'fix').sort(), ['dead-button', 'form-no-destination', 'form-placeholder', 'form-unnamed']);
    assert.match(one(r, 'dead-button').what, /Play the intro/);
    assert.deepEqual(notes(r), ['form-mail', 'form-script']);
    assert.ok(server.seen.every((m) => m === 'GET' || m === 'HEAD'));
    assert.match(toMarkdown(r), /\| \/ \| plain \| email \| \/subscribe \(POST\) \|/);
  } finally { server.close(); }
});

test('head tags, anchors across pages, missing files and the page limit', async () => {
  const server = await site({
    'index.html': '<!DOCTYPE html><html><head></head><body><h1>Hello</h1><a href="/two.html#there">Two</a><a href="/two.html#nowhere">Lost</a><a href="/guide.pdf">Guide</a><a href="mailto:maya">Mail</a><a href="tel:+15550100200">Call</a><img src="/share.png"><link rel="stylesheet" href="/gone.css"></body></html>',
    'two.html': page('<script>var card = \'<a href="/built-by-script.html"><img src="/\' + name + \'.png"></a>\';</script><h2 id="there">There</h2><a href="/three.html">Three</a><p>TODO write this part. {{ first_name }}</p><p>The long exhale works because it gives your nervous system something to do. Breathe in for four and out for eight, and your heart rate follows.</p>', '<meta name="robots" content="noindex">'),
    'three.html': page('<a href="/four.html">Four</a>'),
    'four.html': page('<p>Never read.</p>'),
  });
  try {
    const r = await check(addr(server), { fetch: localOnly, maxPages: 3 });
    assert.deepEqual(kinds(r, 'fix').sort(), ['contact-link', 'dead-anchor', 'description', 'file', 'placeholder', 'placeholder', 'share-image', 'stylesheet', 'title', 'viewport']);
    assert.match(one(r, 'dead-anchor').what, /#nowhere on \/two\.html/);
    assert.match(one(r, 'file').what, /"Guide".*guide\.pdf/);
    assert.deepEqual(notes(r), ['alt', 'favicon', 'noindex', 'page-cap']);
    assert.equal(r.counts.pages, 3);
    const all = await check(addr(server), { fetch: localOnly });
    assert.equal(all.counts.pages, 4);
    assert.ok(!one(all, 'page-cap'));
  } finally { server.close(); }
});

test('a site that is not local: https, addresses left over from building, soft 404', async () => {
  const pages = {
    'http://breath.test/': page('<a href="http://localhost:3000/pricing">Pricing</a><a href="/about">About</a><img src="https://placehold.co/600x400" alt="">'),
    'http://breath.test/about': page('<p>About.</p>'),
    'http://breath.test/share.png': png,
  };
  const calls = [];
  const fake = async (url, init) => {
    calls.push(init.method);
    const body = pages[url] ?? page('<a href="/">Every address answers</a>');
    return new Response(init.method === 'HEAD' ? null : body, { status: 200, headers: { 'content-type': Buffer.isBuffer(body) ? 'image/png' : 'text/html' } });
  };
  const r = await check('http://breath.test', { fetch: fake, delay: 0 });
  assert.deepEqual(kinds(r, 'fix').sort(), ['https', 'local-link', 'placeholder-picture']);
  assert.deepEqual(kinds(r, 'note').sort(), ['share-image-relative', 'soft-404']);
  assert.ok(calls.every((m) => m === 'GET' || m === 'HEAD'));
  assert.equal((await check('breath.test', { fetch: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); }, delay: 0 })).site, 'https://breath.test/');
});

test('a site that does not answer is reported, with nothing claimed', async () => {
  const server = await site({ 'index.html': page('') });
  const address = addr(server);
  await new Promise((r) => server.close(r));
  const r = await check(address, { fetch: localOnly });
  assert.equal(r.summary.reached, false);
  assert.equal(r.summary.pass, false);
  assert.deepEqual(kinds(r), ['unreachable']);
  assert.match(r.summary.line, /^NOT REACHABLE/);
  await assert.rejects(check('not a site', { fetch: localOnly }), /is not a web address/);
  await assert.rejects(check('ftp://breath.test', { fetch: localOnly }), /is not a web address/);
});

test('the secret scan knows the common key shapes and leaves public ones alone', () => {
  const fill = (n, c = 'a1B2') => c.repeat(Math.ceil(n / c.length)).slice(0, n);
  const jwt = (body) => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(body)).toString('base64url'), fill(43)].join('.');
  const samples = {
    Stripe: 'sk_' + 'live_' + fill(24),
    Anthropic: 'sk-' + 'ant-' + fill(40),
    OpenAI: 'sk-' + 'proj-' + fill(48),
    AWS: 'AKIA' + fill(16, 'Q7ZK'),
    GitHub: 'ghp' + '_' + fill(36),
    Slack: 'xoxb' + '-' + fill(24, '1234'),
    'server-only': jwt({ role: 'service_role', iss: 'breath' }),
    'private key': '-----BEGIN ' + 'PRIVATE KEY-----',
    named: 'const apiSecret = "' + fill(20) + '"',
  };
  for (const [name, value] of Object.entries(samples)) {
    const hits = scanSecrets(`<script>var x = '${value}';</script>`).filter((h) => h.level === 'fix');
    assert.equal(hits.length, 1, `${name}: ${JSON.stringify(hits)}`);
    assert.ok(!hits[0].shown.includes(value.slice(-12)) || value.length < 30, `${name} is shown in full`);
  }
  assert.deepEqual(scanSecrets(`key: '${jwt({ role: 'anon' })}', pk: 'pk_live_${fill(24)}', password: "short", label: "Enter your password"`), []);
  assert.deepEqual(scanSecrets('AIza' + fill(35)).map((h) => h.level), ['note']);
});

test('the placeholder scan and the page reader', () => {
  assert.equal(scanPlaceholders('Welcome. Lorem ipsum dolor sit amet.')[0].name, 'lorem ipsum filler text');
  assert.equal(scanPlaceholders('Call [Your phone number] today').length, 1);
  assert.equal(scanPlaceholders('Hello {{first_name}}').length, 1);
  assert.deepEqual(scanPlaceholders('What I do [1] and my to-do list for today, tbd by nobody'), []);
  const doc = '<a href="/a?x=1&amp;y=2" class=btn data-x>One <b>two</b></a><!-- <a href="/hidden">no</a> --><script>var t = "<a href=\'/js\'>";</script><p id=spot>Caf&eacute; &amp; tea&#33;</p>';
  const links = html.blocks(html.stripComments(doc), 'a');
  assert.equal(links[0].attrs.href, '/a?x=1&y=2');
  assert.equal(links[0].attrs.class, 'btn');
  assert.equal(html.text(links[0].inner), 'One two');
  assert.equal(html.text(doc), 'One two Caf&eacute; & tea!');
  assert.ok(html.anchors(doc).has('spot'));
  assert.deepEqual(html.srcset('/a.png 1x, /b.png 2x'), ['/a.png', '/b.png']);
  assert.deepEqual(html.imageSize(png), { width: 1200, height: 630 });
});

test('reports are saved as .md and .json, and the page serves the latest', async () => {
  const demo = await serveFolder(DEMO);
  const server = await listen(0);
  try {
    assert.equal((await (await fetch(`${addr(server)}/api/report`)).json()).report, null);
    const r = await check(addr(demo), { skipExternal: true, fetch: localOnly });
    const files = save(r);
    assert.match(path.basename(files.md), /^\d{4}-\d{2}-\d{2}-127\.0\.0\.1-\d+\.md$/);
    const md = fs.readFileSync(files.md, 'utf8');
    assert.match(md, /\*\*11 things to fix before you share the link\.\*\*/);
    assert.match(md, /## Fix before you share the link/);
    assert.match(md, /- What is wrong: .*retreat\.html/);
    assert.match(md, /- The fix: /);
    assert.match(md, /Only GET and HEAD requests were sent/);
    assert.equal(JSON.parse(fs.readFileSync(files.json, 'utf8')).summary.fixes, 11);
    assert.equal(list().length, 1);
    const api = await (await fetch(`${addr(server)}/api/report`)).json();
    assert.equal(api.report.summary.fixes, 11);
    assert.equal(api.earlier.length, 1);
    assert.equal((await fetch(`${addr(server)}/`)).status, 200);
    assert.equal((await fetch(`${addr(server)}/package.json`)).status, 404);
    assert.equal((await fetch(`${addr(server)}/api/report?file=..%2Fpackage`)).status, 200);
    assert.equal((await (await fetch(`${addr(server)}/api/ping`)).json()).name, 'launch-check');
  } finally { demo.close(); server.close(); }
});

test('the sample site keeps to its own folder', async () => {
  const server = await serveFolder(DEMO);
  try {
    assert.equal((await fetch(`${addr(server)}/..%2F..%2Fpackage.json`)).status, 404);
    assert.equal((await fetch(`${addr(server)}/sessions`)).status, 200);
    assert.equal((await fetch(`${addr(server)}/`, { method: 'POST' })).status, 405);
  } finally { server.close(); }
});

test('the command line runs', async () => {
  const run = (...a) => new Promise((resolve) => execFile(process.execPath, [path.join(REPO, 'bin', 'launch.mjs'), ...a], { env: { ...process.env, LAUNCH_HOME: path.join(scratch, 'cli') } }, (err, stdout, stderr) => resolve({ status: err ? err.code : 0, stdout, stderr })));
  assert.match((await run('help')).stdout, /Launch Check/);
  assert.equal((await run('nonsense')).status, 2);
  assert.equal((await run('check')).status, 2);
  const demo = await run('demo', '--once');
  assert.equal(demo.status, 0);
  assert.match(demo.stdout, /11 things to fix before you share the link\./);
  assert.match(demo.stdout, /sample-maya-okafor\.md/);
  const fixed = await serveFolder(path.join(scratch, 'fixed'));
  const broken = await serveFolder(DEMO);
  try {
    const pass = await run('check', addr(fixed), '--skip-external');
    assert.equal(pass.status, 0, pass.stdout + pass.stderr);
    assert.match(pass.stdout, /PASS\. Nothing to fix/);
    assert.equal((await run('check', addr(broken), '--skip-external')).status, 1);
    assert.equal(JSON.parse((await run('check', addr(broken), '--skip-external', '--json', '--max-pages', '2')).stdout).counts.pages, 2);
    const local = await run('check', path.join(scratch, 'fixed'), '--skip-external');
    assert.equal(local.status, 0, local.stdout + local.stderr);
    assert.match(local.stdout, /folder-fixed\.md/);
    assert.equal((await run('check', path.join(REPO, 'package.json'))).status, 2);
    const gone = addr(fixed);
    await new Promise((r) => fixed.close(r));
    assert.equal((await run('check', gone)).status, 2);
  } finally { fixed.close(); broken.close(); }
});

test('shipped files are ASCII and free of long dashes', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = ['README.md', 'AGENTS.md', 'web/index.html', ...walk(path.join(REPO, 'src')), ...walk(DEMO), path.join(REPO, 'bin', 'launch.mjs')].filter((f) => /\.(md|html|mjs|css|svg)$/.test(f));
  for (const f of files) assert.ok(!/[^\x00-\x7f]/.test(fs.readFileSync(path.resolve(REPO, f), 'utf8')), `${f} has a non-ASCII character`);
});
