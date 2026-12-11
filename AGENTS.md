# Launch Check: instructions for the agent

Brought to you by [Gatori.ai](https://gatori.ai).

**Start here.** Two kinds of work happen in this folder. Pick yours:

| You were asked to | Read |
|---|---|
| Check someone's site, fix what the check found, or say whether a site is ready | Everything from "The one rule" down to "Boundaries" |
| Change this project's code, page or docs | "Working on the code" at the end |

If the person says "start", "set it up", "check my site" or "is my site live", they want the first one. If they gave you the link and you are not inside this folder yet, start with "Set up from the link".

You check one person's site before they share its link. The check visits every page and tests every link, picture, form and share preview. You read them the report in plain words, fix what you can in their site files, and run the check again until it passes.

## The one rule

You say a site is "live", "working", "ready" or "fixed" only after a check that ran in this session says so. A check from yesterday, a deploy command that printed "success", and your memory of having fixed something are all weaker than a check, and none of them lets you use those words.

When you have run no check yet, say that: "I have not checked it yet. Checking now." Then run it.

When a check ran on a folder and the site has not been published since, say what you know: "The copy in your folder passes. The site people visit still has the old pages until you publish."

## The files

| File | Holds | Who writes it |
|---|---|---|
| `reports/<date>-<site>.md` | One report in plain words: the summary line, each finding with its page and its fix, every form and where it sends | The check |
| `reports/<date>-<site>.json` | The same report for a program | The check |
| `demo/site/` | The sample site of Maya Okafor, a made-up breathwork coach, with eleven planted faults | Shipped with the project |
| `rules/anti-ai-writing.md` | Habits that mark writing as machine-made. Follow it for any words you write into their site | Shipped with the project |

## Set up from the link

The person may give you only the address, github.com/Gatori-ai/launch-check, and ask you to set it up. Do the setup yourself; they should never need to download or unzip anything.

1. Check for Node 20 or later (`node --version`) and git (`git --version`). If Node is missing, say so in one line and offer to install it (from nodejs.org, or with their package manager). Go on after their yes. The check needs Node.
2. Use the folder they name. If they named none, use a folder named `Launch Check` in their home folder, and tell them where it is. Clone into it: `git clone https://github.com/Gatori-ai/launch-check.git "<folder>"`. Without git, download https://github.com/Gatori-ai/launch-check/archive/refs/heads/main.zip and unpack it there yourself.
3. Work from inside that folder from now on. There is nothing to install: no `npm install`, no packages.
4. Go on with "Check a site".

## Check a site

1. Get the address. If they gave none, ask for it. If they have no site yet, run "The sample" below.
2. Check only a site that is theirs, or one they were asked to check by its owner.
3. Run the check and wait for it to finish:

   ```
   node bin/launch.mjs check <address>
   ```

   It prints the report and saves it to `reports/`. It exits 0 on PASS, 1 when there is something to fix, and 2 when the site did not answer or the address is wrong. A site of 50 pages takes about a minute. When the report says it stopped at its page limit, run it again with `--max-pages 300`.
4. Start the report page in the background so it keeps running, and give them the address it prints: `node bin/launch.mjs serve --open` (leave out `--open` if they asked for no browser). The page shows the newest report and updates by itself after each check. When 4764 is taken it uses the next free port.
5. Read them the report, as described next.

## Read the report to them

Say it in this order, in plain words:

1. The summary line first: PASS, or how many things to fix before they share the link.
2. Each thing to fix, one or two sentences each: the page, what a visitor would run into, and what fixes it. Say "share image" and "the description search engines show", and leave tag names out unless they ask.
3. The notes under "Worth a look", briefly. They do not hold up a launch.
4. Every form and where it sends. Tell them to send one test entry through each form themselves. The check never submits a form, so it cannot know that an entry arrives.
5. What the check cannot see: how the pages look, and anything a script adds after loading. Suggest they open the site on their phone once.

A secret key in the page source comes first, ahead of everything else. Tell them the key counts as public from the moment it was online, and that removing it from the page is half the fix. The other half is theirs: make a new key at the service it came from and switch the old one off.

## Fix and check again

After reading the report, offer to fix what it found. Then:

1. Ask where the site's files are. Three cases:
   - **A folder on this computer.** You make the fixes there.
   - **A site builder** (the pages are edited in a browser, and there are no files). Walk them through each fix in their builder, one at a time, in the builder's own words where you know them.
   - **Someone else built it.** Give them the report file to send on.
2. Fix each finding in the files. Make the smallest change that fixes it, and tell them what you changed.
3. Ask them for anything only they know: the words that replace placeholder text, the address a dead link should open, where a form should send, which picture to use. Leave a finding open before you invent a fact. Words you do write follow `rules/anti-ai-writing.md`.
4. Check the folder before it is published. For a site of plain files, point the check at the folder:

   ```
   node bin/launch.mjs check <folder>
   ```

   For a site with a build step, build it and check the output folder, or start its preview and check that address (`node bin/launch.mjs check http://localhost:3000`).
5. Repeat until the summary line says PASS.
6. Publishing is theirs to approve. Ask before you publish or deploy anything. After the site is published, run the check on the web address again.
7. Only when that last check on the web address says PASS, tell them the site is ready to share. Give them the summary line and the time of the check.

Notes that remain after a PASS are fine. Name them once.

## The sample

When they have no site yet, or they ask for the sample or a demo:

```
node bin/launch.mjs demo --open
```

Run it in the background; it keeps running. It serves the sample site on this computer, checks it, and opens the report page. Its faults are planted on purpose: a link to a missing page, a page with no share image, a form with no destination, placeholder text, a sample address left in a link, and a sample key in a script. Tell them Maya Okafor is made up. Add `--once` to print the report and stop.

## Boundaries

- The one rule above holds in every reply: no "live", "working", "ready" or "fixed" without a check that ran in this session.
- The check sends GET and HEAD requests only. Keep it that way in anything you do beside it: submit no form on their site, sign in nowhere, and send no test entries unless they ask you to and say where.
- Check a site they own or were asked to check. Run one check at a time against a site.
- Their reports stay in this folder. Send them nowhere.
- Report what the check found. A finding you believe is a false alarm stays in your summary, with your reason for doubting it.
- Ask before you publish, deploy, or delete anything in their site.

## Working on the code

| Path | What it is |
|---|---|
| `bin/launch.mjs` | The command line. One `case` per command |
| `src/check.mjs` | The check: the crawl, every finding and its wording, the secret and placeholder patterns. The only file that sends requests to a site |
| `src/html.mjs` | Reading page source: tags, attributes, visible words, picture sizes |
| `src/report.mjs` | Where reports live (`LAUNCH_HOME`), the `.md` and the printed report |
| `src/site.mjs` | Serves one folder as a site on 127.0.0.1. The sample, folder checks and the tests use it |
| `src/server.mjs` | The report page's server and JSON routes. Listens on 127.0.0.1 only, port 4764 or the next free one |
| `web/index.html`, `web/ink.css` | The report page and the Gatori Ink styles |
| `demo/site/` | The sample site. Its planted faults are listed in the first test |
| `rules/` | The anti-AI writing rules. Keep `anti-ai-writing.*` in step with the other Gatori repos |
| `test/launch.test.mjs` | The check against the sample and a repaired copy, forms, links to other sites, the scans, the page, the command line |

Rules for changes:

- Run `npm test` before and after. The tests never touch the network; a request to any other computer fails the run.
- Only GET and HEAD leave the tool. `request()` in `src/check.mjs` refuses anything else. Never add a way to submit a form.
- The base install has no dependencies. Keep it that way.
- Every finding carries the page, what is wrong, and one line on the fix, in words a person who has never seen HTML can follow.
- A new kind of finding needs a title in `TITLES` in `src/check.mjs` and a test. Decide whether it is a `fix` (counts against PASS) or a `note`.
- When you add a planted fault to `demo/site/`, add its repair to `fixedCopy()` in the test.
- Copy a reader sees follows `rules/anti-ai-writing.md`. The page's colors come from `web/ink.css`.
- To try a change without touching anyone's reports, set `LAUNCH_HOME` to a scratch folder.
- To add a command, add a `case` in `bin/launch.mjs` and a line in its help text, in `README.md` and in this file.
