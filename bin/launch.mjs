#!/usr/bin/env node
// Launch Check: the command line. One case per command.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { check } from '../src/check.mjs';
import { DEMO, home, save, toText, list } from '../src/report.mjs';
import { PORT, listen, running } from '../src/server.mjs';
import { serveFolder } from '../src/site.mjs';

const HELP = `Launch Check

  node bin/launch.mjs check <address> [--max-pages 50] [--skip-external] [--json]
        visit the site, check every link, picture, form and share preview, save the report
  node bin/launch.mjs check <folder>
        the same check on a folder of site files, before it is published
  node bin/launch.mjs serve [--open] [--port 4764]
        the local page: the latest report, each finding with its fix
  node bin/launch.mjs demo [--open] [--once]
        check the sample site in demo/site/ (planted faults) and show its report

check exits 0 on PASS, 1 when there is something to fix, 2 when the site did not answer.
Reports are saved in reports/, which git ignores. Set LAUNCH_HOME to keep them somewhere else.
Only GET and HEAD requests are ever sent. No form is submitted.`;

function flags(args) {
  const out = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) out[a.slice(2)] = true;
      else out[a.slice(2)] = args[++i];
    } else out._.push(a);
  }
  return out;
}

function openUrl(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try { spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref(); } catch { /* the address is printed */ }
}

// Start the report page, or find the one already running. Returns its address.
async function page(f) {
  let port = Number(f.port) || PORT;
  let state = await running(port);
  for (let i = 0; state === 'other' && i < 20; i++) state = await running(++port);
  const url = `http://localhost:${port}/`;
  if (state === 'same') console.log(`Launch Check is already running at ${url}`);
  else {
    await listen(port);
    console.log(`Launch Check is running at ${url}\nYour reports: ${home()}\nThe page works while this process runs. Press Ctrl+C to stop it.`);
  }
  if (f.open) openUrl(url);
  return state !== 'same';
}

function print(report, files) {
  console.log(toText(report));
  const near = (file) => { const rel = path.relative(process.cwd(), file); return rel && !rel.startsWith('..') ? rel : file; };
  console.log(`\nReport: ${near(files.md)}\nData:   ${near(files.json)}`);
}

const [cmd, ...rest] = process.argv.slice(2);
const f = flags(rest);

try {
  switch (cmd) {
    case 'check': {
      const address = f._[0];
      if (!address) throw new Error('Give the address to check: node bin/launch.mjs check https://yoursite.com');
      const maxPages = f['max-pages'] === undefined ? 50 : Number(f['max-pages']);
      if (!Number.isInteger(maxPages) || maxPages < 1) throw new Error('--max-pages takes a whole number, 1 or more.');
      if (!f.json) console.log(`Checking ${address} (up to ${maxPages} pages). This can take a minute on a large site.\n`);
      // A folder of site files is served on this computer for the length of the check.
      const folder = fs.existsSync(address) && fs.statSync(address).isDirectory() ? await serveFolder(address) : null;
      if (!folder && fs.existsSync(address)) throw new Error(`${address} is a file. Give a web address, or the folder that holds the site.`);
      const label = folder ? path.basename(path.resolve(address)) : null;
      const report = await check(folder ? `http://127.0.0.1:${folder.address().port}/` : address, { maxPages, skipExternal: Boolean(f['skip-external']) });
      if (folder) { folder.close(); report.name = `${label} (a folder on this computer)`; report.folder = path.resolve(address); }
      const files = save(report, folder ? `folder-${label}` : undefined);
      if (f.json) console.log(JSON.stringify(report, null, 2)); else print(report, files);
      if (folder && !f.json) console.log('\nThis was the copy in the folder. The site people visit changes when the folder is published. Check the web address after that.');
      process.exitCode = !report.summary.reached ? 2 : report.summary.pass ? 0 : 1;
      break;
    }
    case 'serve': {
      await page(f);
      if (!list().length) console.log('No report yet. Run: node bin/launch.mjs check <address>   (or: node bin/launch.mjs demo)');
      break;
    }
    case 'demo': {
      const site = await serveFolder(DEMO);
      const address = `http://127.0.0.1:${site.address().port}/`;
      console.log(`The sample site (Maya Okafor, a made-up breathwork coach) is at ${address}\nChecking it. Its faults are planted on purpose.\n`);
      const report = await check(address, { skipExternal: true });
      report.name = "Maya Okafor's site (the sample)";
      const files = save(report, 'sample-maya-okafor');
      print(report, files);
      console.log('');
      if (f.once) { site.close(); break; }
      const mine = await page(f);
      if (!mine) console.log(`The sample site stays up at ${address} while this process runs. Press Ctrl+C to stop it.`);
      break;
    }
    case undefined: case 'help': case '--help': case '-h':
      console.log(HELP); break;
    default:
      console.log(`There is no "${cmd}" command.\n\n${HELP}`); process.exitCode = 2;
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
