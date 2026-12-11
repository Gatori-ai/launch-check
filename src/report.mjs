// Reports: one .md for reading and one .json for programs, saved side by side in reports/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEMO = path.join(REPO, 'demo', 'site');
export const home = () => (process.env.LAUNCH_HOME ? path.resolve(process.env.LAUNCH_HOME) : path.join(REPO, 'reports'));

const two = (n) => String(n).padStart(2, '0');
export const day = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const clock = (d) => `${two(d.getHours())}:${two(d.getMinutes())}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const where = (f) => (f.pages.length > 1 ? `${f.pages[0]} (and ${plural(f.pages.length - 1, 'other page')}: ${f.pages.slice(1, 6).join(', ')}${f.pages.length > 6 ? ', and more' : ''})` : f.pages[0]);

export function visited(r) {
  const c = r.counts;
  return `Visited ${plural(c.pages, 'page')}, ${plural(c.links, 'link')}, ${plural(c.pictures, 'picture')} and ${plural(c.forms, 'form')} in ${r.seconds < 1 ? 'under a second' : `${Math.round(r.seconds)} seconds`}.`;
}

export const CANNOT_SEE = [
  'How the pages look. It reads the source the server sends and never opens a browser, so layout, fonts and colors are yours to look at.',
  'Anything a script adds after the page loads, such as a menu, a pop-up or a booking calendar.',
  'Whether a form entry arrives. It reads where each form would send and never submits one. Send one test entry yourself.',
  'Pages behind a login, and pages nothing links to.',
];

export function toMarkdown(r) {
  const at = new Date(r.checkedAt);
  const fixes = r.findings.filter((f) => f.level === 'fix');
  const notes = r.findings.filter((f) => f.level === 'note');
  const item = (f, i) => `### ${i + 1}. ${f.title}\n\n- Page: ${where(f)}\n- What is wrong: ${f.what}\n- The fix: ${f.fix}\n`;
  const out = [`# Launch Check: ${r.name || r.host}`, '', `**${r.summary.line}**`, '', `Checked ${r.site} on ${day(at)} at ${clock(at)}. ${visited(r)}`, ''];
  if (fixes.length) out.push('## Fix before you share the link', '', ...fixes.map(item));
  if (notes.length) out.push('## Worth a look', '', 'These do not hold up the launch. Read them once.', '', ...notes.map(item));
  if (r.forms.length) out.push('## Forms and where they send', '', '| Page | Form | Fields | Sends to |', '|---|---|---|---|', ...r.forms.map((f) => `| ${f.page} | ${f.name} | ${f.fields.join(', ') || 'none'} | ${f.sends} |`), '', 'No form was submitted. Send one test entry through each form yourself.', '');
  if (r.pages.length) out.push('## Pages visited', '', ...r.pages.map((p) => `- ${p.path}${p.title ? ` (${p.title})` : ''}`), '');
  out.push('## What this check cannot see', '', ...CANNOT_SEE.map((l) => `- ${l}`), '', `Launch Check ${r.version}. Only GET and HEAD requests were sent (${r.counts.requests} in all).`, '');
  return out.join('\n');
}

export function toText(r) {
  const out = [r.summary.line, `${r.site}. ${visited(r)}`, ''];
  for (const f of r.findings) out.push(`  ${f.level === 'fix' ? 'fix ' : 'note'}  ${f.title} (${where(f)})`, `        ${f.what}`, `        The fix: ${f.fix}`, '');
  for (const f of r.forms) out.push(`  form  ${f.name} on ${f.page} ${f.sends === 'nowhere' ? 'has no destination' : `sends to ${f.sends}`}`);
  return out.join('\n');
}

export function save(report, name) {
  const dir = home();
  fs.mkdirSync(dir, { recursive: true });
  const stem = `${day(new Date(report.checkedAt))}-${String(name || report.host).toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '')}`;
  const files = { md: path.join(dir, `${stem}.md`), json: path.join(dir, `${stem}.json`) };
  fs.writeFileSync(files.json, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(files.md, toMarkdown(report));
  return files;
}

// Every saved report, newest first.
export function list() {
  const dir = home();
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}-[a-z0-9.-]+\.json$/.test(f)).map((f) => {
    try {
      const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      return r.tool === 'launch-check' ? { file: f.replace(/\.json$/, ''), report: r } : null;
    } catch { return null; }
  }).filter(Boolean).sort((a, b) => (a.report.checkedAt < b.report.checkedAt ? 1 : -1));
}
