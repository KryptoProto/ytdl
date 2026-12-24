# ytdl

The page at https://ytdl.alyxyeen.com. Paste a YouTube link, then save it as MP3, MP4 or WAV.

The page does no downloading itself. It talks to a downloader running on a home computer, and `config.js` holds that computer's address.

`index.html` is only the sign-in page. The real page is `ytdl.html` in the private `private-pages` repository, so make page changes there. Replacing `index.html` here removes the login.

`version.json` and the `site-version` tag in `index.html` hold the same stamp, the date and that day's count, such as `2026-12-24.1`. Raise both with every change to this repository so "Check for updates" in the site menu finds it, then run `./check-version.sh`. `ytdl.html` has its own stamp, raised when that page changes.
