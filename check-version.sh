#!/bin/sh
# Fails unless every page carries the same stamp as version.json. Run it before publishing.
cd "$(dirname "$0")" || exit 1
stamp=$(sed -n 's/^{"version":"\([0-9]\{4\}-[0-9][0-9]-[0-9][0-9]\.[1-9][0-9]*\)"}$/\1/p' version.json)
[ -n "$stamp" ] || { echo "version.json is missing or not in the right format"; exit 1; }
bad=0
for page in $(git ls-files -co --exclude-standard '*.html'); do
  grep -qF "<meta name=\"site-version\" content=\"$stamp\">" "$page" || { echo "$page doesn't say $stamp"; bad=1; }
done
[ $bad = 0 ] && echo "All pages say $stamp"
exit $bad
