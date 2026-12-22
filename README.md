# ytdl

The page at https://ytdl.alyxyeen.com. Paste a YouTube link, then save it as MP3, MP4 or WAV.

The page does no downloading itself. It talks to a downloader running on a home computer, and `config.js` holds that computer's address.

`index.html` is only the sign-in page. The real page is `ytdl.html` in the private `private-pages` repository, so make page changes there. Replacing `index.html` here removes the login.
