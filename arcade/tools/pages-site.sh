#!/bin/sh
# PREVIEW BRANCH ONLY (claude/tempo-iron-room-1974-z6rgzi-preview): the host publishes the prebuilt workout preview in
# preview/ (sample data, cloud backups off) instead of the arcade. Never merge this branch.
set -e
cd "$(dirname "$0")/.."
rm -rf site
mkdir -p site
cp -R ../preview/. site/
printf '/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n' > site/_headers
echo "arcade/site (workout preview): $(find site -type f | wc -l | tr -d ' ') files, $(du -sh site | cut -f1)"
