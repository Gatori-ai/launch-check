#!/bin/bash
# Double-click to start Launch Check on macOS. It opens your latest report in your browser.
# Keep this window open while you use the page; close it to stop.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Launch Check needs Node 20 or later. Install it from https://nodejs.org, then double-click this file again."
  read -r -p "Press Return to close."
  exit 1
fi
node bin/launch.mjs serve --open
read -r -p "Launch Check stopped. Press Return to close."
