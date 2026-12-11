<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-night.png">
    <img src="assets/banner.png" alt="Launch Check. Your AI says the site is live. This visits it and proves it. Brought to you by Gatori.ai" width="100%">
  </picture>
</p>

Your AI assistant says the site is live. Launch Check visits the site and proves it. It opens every page, follows every link, loads every picture, reads where every form sends, and looks at the preview people see when you share the link. You get a plain report: what is broken, on which page, and one line on how to fix it. Then your assistant fixes each thing and checks again until the report says PASS.

It works on any site with a web address: a sales page, a course site, a booking page, a podcast site, a link-in-bio page.

<p align="center"><img src="assets/demo.png" alt="A Launch Check report for the sample site of Maya Okafor, a made-up breathwork coach. It is stamped 11 TO FIX and lists a visible secret key, a link to a missing page, a link that jumps to a spot that is not on the page, and a link that goes nowhere, each with its fix." width="100%"></p>

| If you are | Start with |
|---|---|
| A person about to share a link | [Quick start](#quick-start) |
| An AI agent asked to check someone's site | [AGENTS.md](AGENTS.md) |
| An AI agent asked to change this project | [AGENTS.md, "Working on the code"](AGENTS.md#working-on-the-code) |

## Quick start

**Give your assistant the link.** Open Claude Code, Codex, Cursor or any AI assistant that can run commands, and say:

> Set up github.com/Gatori-ai/launch-check for me and check my site at ...

Your assistant puts the folder on your computer, runs the check, and opens a page with the report on it. It tells you what it found in plain words and offers to fix each thing. Nothing to download or unzip.

**No site yet?** Say "show me the Launch Check sample". You get a report for the site of Maya Okafor, a made-up breathwork coach, with eleven faults planted in it.

## What it checks

1. **Links.** Every link on your site opens a page that exists. A link that jumps to a section finds that section. No link is left as "#".
2. **Links to other sites.** Each one answers. Some sites turn robots away; those are listed for you to click once, and they do not count against you.
3. **Pictures, styles and scripts.** Every file a page asks for loads.
4. **Forms.** Each form has somewhere to send what a visitor types, and the report says where. No form is ever submitted.
5. **The share preview.** Each page has a title, a description and a share image, and the share image loads.
6. **Phones and https.** Each page is set up for a phone screen, and the site opens on https.
7. **Secrets.** No key or password sits in the page source or scripts where anyone can read it.
8. **Leftovers.** No lorem ipsum, no "TODO", no [Your name here], no link to example.com, no link to the computer the site was built on.
9. **The missing page.** A mistyped address gets a page with a way back.

## What you get

Each check saves two files in `reports/`:

```
reports/2026-12-10-mayaokafor.com.md     the report, in plain words
reports/2026-12-10-mayaokafor.com.json   the same findings for a program
```

The report opens with one line: `PASS`, or the number of things to fix before you share the link. Each finding names the page, says what is wrong, and gives the fix. "Worth a look" holds notes that do not hold up a launch. A table lists every form and where it sends.

The report also says what the check cannot see. It reads what your site sends and never opens a browser, so the look of the pages, and anything a script adds after loading, are still yours to look at.

## What it sends

Launch Check asks for pages and files the way a browser does when you visit, and nothing more. Only GET and HEAD requests ever leave it. It submits no form and signs in nowhere, and your pages and your report stay on your computer. It waits between requests so a small site is not flooded.

## Commands

```
node bin/launch.mjs check <address>   check a site and save the report
node bin/launch.mjs check <folder>    check a folder of site files before it is published
node bin/launch.mjs serve --open      the page with the latest report (your assistant starts it for you)
node bin/launch.mjs demo --open       check the sample site and show its report
```

`check` reads up to 50 pages. Add `--max-pages 300` for a larger site. Add `--skip-external` to leave links to other sites unvisited.

## What is in the folder

```
AGENTS.md        how an AI agent checks a site here, and when it may say "live"
rules/           the anti-AI writing rules, for words your assistant writes into your site
demo/site/       the sample site, with its planted faults
reports/         your reports (git ignores this folder)
bin/, src/, web/ the command line, the check, the page
test/            npm test
```

Your reports stay on your computer.

## Part of a larger system

Launch Check is one of the free tools from Gatori, each one a part of a business run with an AI assistant. [Embed Anywhere](https://github.com/Gatori-ai/embed-anywhere) puts a page on your site builder; run this after it. [Idea Tester](https://github.com/Gatori-ai/idea-tester) tests the offer before you build its page. More at [gatori.ai](https://gatori.ai).

MIT license.
