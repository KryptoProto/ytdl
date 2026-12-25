"use strict";

const $ = (id) => document.getElementById(id);
const form = $("form"), url = $("url"), go = $("go"), options = $("options"), message = $("message");

const RATES = {
  mp3: [["320", "320 kbps"], ["256", "256 kbps"], ["192", "192 kbps"], ["128", "128 kbps"], ["96", "96 kbps"]],
  mp4: [["original", "Original"], ["12", "12 Mbps"], ["8", "8 Mbps"], ["5", "5 Mbps"], ["2.5", "2.5 Mbps"], ["1", "1 Mbps"]],
  wav: [["2304", "2304 kbps"], ["1536", "1536 kbps"], ["1411", "1411 kbps"], ["705", "705 kbps"]],
};
const WAV_DETAIL = {
  2304: "24-bit, 48 kHz stereo. For editing in studio software.",
  1536: "16-bit, 48 kHz stereo. The usual choice for video projects.",
  1411: "16-bit, 44.1 kHz stereo. CD quality settings.",
  705: "16-bit, 44.1 kHz mono. Good for speech.",
};
const MP3_DETAIL = {
  320: "The highest MP3 setting. YouTube's own audio is usually under 160 kbps, so this won't add detail.",
  256: "More than enough to match YouTube's own audio.",
  192: "Matches YouTube's own audio without a bigger file than you need.",
  128: "Smaller files. Fine for casual listening.",
  96: "The smallest files. Best for speech.",
};
const HEIGHTS = [2160, 1440, 1080, 720, 480, 360];

const chosen = { mp3: "192", mp4: "original", wav: "1411" };
let video = null;      // details of the video in the link field
let lookup = 0;        // number of the newest lookup, so older replies are ignored
let lookupTimer = 0;
let job = null;        // id of the running download

const format = () => form.elements.format.value;

/* Formatting */
function size(bytes) {
  if (!bytes) return "";
  if (bytes >= 1e9) return (bytes / 1e9).toFixed(1) + " GB";
  if (bytes >= 1e7) return Math.round(bytes / 1e6) + " MB";
  return Math.max(bytes / 1e6, 0.1).toFixed(1) + " MB";
}
function clock(seconds) {
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  const two = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

/* Options */
function drawRates() {
  const kind = format();
  $("rates").replaceChildren(...RATES[kind].map(([value, text]) => {
    const label = document.createElement("label"), input = document.createElement("input"), span = document.createElement("span");
    Object.assign(input, { type: "radio", name: "bitrate", value, checked: value === chosen[kind] });
    span.textContent = text;
    label.append(input, span);
    return label;
  }));
  const count = RATES[kind].length;
  $("rates").style.setProperty("--cols", count === 6 ? 3 : count);
  $("rates").style.setProperty("--cols-small", count === 4 ? 2 : 3);
  $("resolution").hidden = kind !== "mp4";
  refresh();
}

function drawHeights() {
  const select = $("height"), before = select.value;
  const list = video && video.heights.length ? video.heights.map((h) => h.height) : HEIGHTS;
  select.replaceChildren(new Option(`Best available${video && video.heights.length ? ` (${list[0]}p)` : ""}`, ""),
    ...list.map((h) => new Option(`${h}p`, h)));
  if ([...select.options].some((o) => o.value === before)) select.value = before;
}

function estimate() {
  if (!video || !video.duration) return 0;
  const kind = format(), rate = chosen[kind];
  if (kind !== "mp4") return Number(rate) * 125 * video.duration;
  if (rate !== "original") return (Number(rate) * 1000 + 192) * 125 * video.duration;
  const height = Number($("height").value);
  const match = height ? video.heights.find((h) => h.height === height) : video.heights[0];
  return match ? match.bytes : 0;
}

function hint() {
  const kind = format(), rate = chosen[kind];
  if (kind === "mp3") return MP3_DETAIL[rate];
  if (kind === "wav") return WAV_DETAIL[rate];
  if (rate !== "original") return "Converts the video to this bit rate. Long videos can take a while.";
  const height = Number($("height").value) || (video && video.heights[0] ? video.heights[0].height : 0);
  return height > 1080
    ? "Keeps YouTube's quality. Above 1080p, some older players can't open the file."
    : "Keeps YouTube's quality with no conversion, so it's the fastest.";
}

function refresh() {
  $("hint").textContent = hint();
  if (job) return;
  if (waiting) { label(`Save ${waiting.name.split(".").pop().toUpperCase()}`, size(waiting.size)); return; }
  const about = size(estimate());
  label(`Download ${format().toUpperCase()}`, about && `About ${about}`);
}

/* The flag */
function label(text, side = "") {
  for (const el of go.querySelectorAll(".text")) el.textContent = text;
  for (const el of go.querySelectorAll(".side")) el.textContent = side;
}
function fill(p, instant = false) {
  go.classList.toggle("reset", instant);
  go.style.setProperty("--p", p);
  if (instant) { void go.offsetWidth; go.classList.remove("reset"); }
}
function busy(on) {
  go.setAttribute("aria-disabled", String(on));
  options.disabled = on;
  url.readOnly = on;
  $("clear").disabled = $("paste").disabled = on;
  $("cancel").hidden = !on;
}

/* Messages */
function say(text, bad = false) {
  message.textContent = text;
  message.hidden = !text;
  message.classList.toggle("bad", bad);
  url.closest(".field").classList.toggle("bad", bad);
  url.setAttribute("aria-invalid", String(bad));
}

/* Server */
const OFFLINE = "The downloader is offline. Turn on the computer that runs it, then try again.";
const SERVER = (window.SERVER || "").replace(/\/+$/, "");
const at = (path) => (SERVER ? `${SERVER}/${path}` : path);

async function api(path, method = "GET", data) {
  const headers = {};
  if (data) headers["Content-Type"] = "application/json";
  if (password) headers.Authorization = `Bearer ${password}`;
  let reply;
  try {
    reply = await fetch(at(path), {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch {
    throw Object.assign(new Error(OFFLINE), { offline: true });
  }
  const json = await reply.json().catch(() => null);
  if (reply.status === 401) {
    $("lock").hidden = false;
    throw Object.assign(new Error((json && json.error) || "Enter the password first."), { locked: true });
  }
  if (!json && reply.status !== 204) throw Object.assign(new Error(OFFLINE), { offline: true });
  if (!reply.ok) throw new Error((json && json.error) || "The server lost track of that download. Start it again.");
  return json;
}

/* Looking up the link */
function showVideo(info) {
  video = info;
  $("video").hidden = !info;
  if (info) {
    $("thumb").src = `https://i.ytimg.com/vi/${encodeURIComponent(info.id)}/mqdefault.jpg`;
    $("title").textContent = info.title;
    $("byline").textContent = [info.channel, info.duration && clock(info.duration)].filter(Boolean).join(", ");
  }
  drawHeights();
  refresh();
}

async function look() {
  waiting = null;
  clearTimeout(lookupTimer);
  const mine = ++lookup, link = url.value.trim();
  $("clear").hidden = !link;
  $("paste").hidden = Boolean(link) || !canPaste;
  showVideo(null);
  say("");
  if (!link) return;
  say("Finding the video…");
  try {
    const info = await api("api/info", "POST", { url: link });
    if (mine !== lookup) return;
    say("");
    showVideo(info);
  } catch (error) {
    if (mine === lookup) say(error.message, true);
  }
}

/* Password, kept in this browser for up to 7 days so it isn't asked for on every visit.
   The limit is checked when this page loads. Signing out here removes it. After signing out on another site,
   it goes when this one is next opened, unless there has been a new sign-in by then. */
const KEEP_PASSWORD = 7 * 24 * 60 * 60 * 1000;
let password = "";
try {
  password = localStorage.getItem("password") || "";
  const until = Number(localStorage.getItem("password-until")), latest = Date.now() + KEEP_PASSWORD;
  if (password && !until) localStorage.setItem("password-until", latest); // saved before there was a limit
  else if (until && !(until > Date.now() && until <= latest)) {
    password = "";
    localStorage.removeItem("password");
    localStorage.removeItem("password-until");
  }
} catch { /* storage is off */ }

async function connect() {
  try {
    await api("api/ping");
    return true;
  } catch (error) {
    say(error.message, !error.locked || Boolean(password));
    return false;
  }
}
async function unlock() {
  password = $("password").value.trim();
  if (!password || !(await connect())) { $("password").focus(); return; }
  try {
    localStorage.setItem("password-until", Date.now() + KEEP_PASSWORD);
    localStorage.setItem("password", password);
  } catch { /* storage is off */ }
  $("password").value = "";
  $("lock").hidden = true;
  say("");
  if (url.value.trim()) look(); else url.focus();
}
$("unlock").addEventListener("click", unlock);
$("password").addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); unlock(); }
});

const canPaste = Boolean(navigator.clipboard && navigator.clipboard.readText);
$("paste").hidden = !canPaste;
$("paste").addEventListener("click", async () => {
  try {
    url.value = (await navigator.clipboard.readText()).trim();
    look();
  } catch {
    say("Your browser blocked the clipboard. Press and hold in the field to paste.", true);
    url.focus();
  }
});
$("clear").addEventListener("click", () => { url.value = ""; look(); url.focus(); });
url.addEventListener("input", (event) => {
  clearTimeout(lookupTimer);
  const pasted = event.inputType === "insertFromPaste";
  lookupTimer = setTimeout(look, pasted || !url.value ? 0 : 700);
});

/* Downloading */
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/* Bring the finished file into this page, so saving it never opens another one */
const HOLD_LIMIT = 700e6; // bigger files go straight to the browser's own downloads
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const TYPES = { mp3: "audio/mpeg", mp4: "video/mp4", wav: "audio/wav" };
let transfer = null;   // stops the copy from the server when cancelled
let waiting = null;    // a file ready for the big button to save

function fileName(done) {
  const name = done.title.replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120).replace(/^[. ]+|[. ]+$/g, "");
  return `${name || "video"}.${done.kind}`;
}

async function fetchFile(done) {
  transfer = new AbortController();
  try {
    const reply = await fetch(at(`api/jobs/${done.id}/file`), { signal: transfer.signal });
    if (!reply.ok) throw new Error();
    const reader = reply.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      parts.push(value);
      got += value.length;
      fill(Math.min(got / done.size, 1));
      label("Saving", `${Math.min(Math.round((got / done.size) * 100), 100)}%`);
    }
    if (got !== done.size) throw new Error();
    return new File(parts, fileName(done), { type: TYPES[done.kind] });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("The file stopped partway. Check your connection and try again.");
  } finally {
    transfer = null;
  }
}

function click(href, name) {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
}

async function save(file) {
  if (IOS && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === "AbortError") return; // the menu was closed
    }
  }
  const href = URL.createObjectURL(file);
  click(href, file.name);
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

function addFile(done, detail, file) {
  const item = document.createElement("li"), text = document.createElement("div");
  const title = document.createElement("strong"), info = document.createElement("small"), button = document.createElement("button");
  title.textContent = done.title;
  info.textContent = `${detail}, ${size(done.size)}`;
  button.type = "button";
  button.textContent = "Save file";
  button.setAttribute("aria-label", `Save ${done.title}`);
  button.addEventListener("click", () => (file ? save(file) : click(at(`api/jobs/${done.id}/file`), "")));
  text.append(title, info);
  item.append(text, button);
  $("list").prepend(item);
  $("files").hidden = false;
  setTimeout(() => { item.remove(); $("files").hidden = !$("list").children.length; }, 30 * 60 * 1000);
}

async function follow(id) {
  let misses = 0;
  for (;;) {
    let state;
    try {
      state = await api(`api/jobs/${id}`);
      misses = 0;
    } catch (error) {
      // Phones drop connections when the screen locks, so allow a few misses.
      if (!error.offline || ++misses > 8) throw error;
      await wait(2000);
      continue;
    }
    if (!["queued", "working"].includes(state.state)) return state;
    fill(state.progress);
    label(state.step, `${Math.round(state.progress * 100)}%`);
    if ($("live").textContent !== state.step) $("live").textContent = state.step;
    await wait(600);
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (job) return;
  if (waiting) { const file = waiting; await save(file); if (waiting === file) { waiting = null; refresh(); } return; }
  const link = url.value.trim();
  if (!link) { say("Paste a YouTube link first.", true); url.focus(); return; }

  const kind = format(), rate = chosen[kind], height = kind === "mp4" && $("height").value ? Number($("height").value) : null;
  const rateName = RATES[kind].find(([value]) => value === rate)[1];
  const detail = kind === "mp4" && rate === "original" ? "MP4 at original quality" : `${kind.toUpperCase()} at ${rateName}`;

  job = "starting";
  busy(true);
  say("");
  fill(0, true);
  label("Starting", "0%");
  try {
    const started = await api("api/jobs", "POST", { url: link, format: kind, bitrate: rate, height });
    job = started.id;
    const end = await follow(job);
    if (end.state === "error") throw new Error(end.error);
    if (end.state === "done") {
      const file = end.size <= HOLD_LIMIT ? await fetchFile(end) : null;
      job = "saved"; // The file is safe now, so leaving the page is fine.
      $("cancel").hidden = true;
      fill(1);
      addFile(end, detail, file);
      if (file && IOS) {
        waiting = file;
        $("live").textContent = `${end.title} is ready to save`;
      } else {
        if (file) await save(file); else click(at(`api/jobs/${end.id}/file`), "");
        label("Downloaded", size(end.size));
        $("live").textContent = `Downloaded ${end.title}`;
        await wait(2600);
      }
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      say(error.message, true);
      message.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }
  job = null;
  $("cancel").disabled = false;
  busy(false);
  fill(1);
  refresh();
});

$("cancel").addEventListener("click", () => {
  if (!job || job === "starting") return;
  $("cancel").disabled = true;
  label("Cancelling");
  if (transfer) { transfer.abort(); return; }
  api(`api/jobs/${job}`, "DELETE").catch(() => { $("cancel").disabled = false; });
});
window.addEventListener("beforeunload", (event) => { if (job && job !== "saved") event.preventDefault(); });

/* "Check for updates" in the site menu calls this before it reloads the page, sometimes more than once per check.
   iPhones ignore the warning above, so ask here before a file that isn't saved yet is lost. */
let agreed = 0;
window.beforeUpdate = () => {
  if (!(job && job !== "saved") && !waiting) return;
  if (Date.now() - agreed < 60000) return;
  if (!confirm("You have a download that isn't saved yet. Updating reloads the page and loses it. Check for updates anyway?")) throw new Error("Kept the download");
  agreed = Date.now();
};

form.addEventListener("change", (event) => {
  if (event.target !== $("password")) waiting = null; // new choices, so offer a new download
  if (event.target.name === "format") drawRates();
  if (event.target.name === "bitrate") { chosen[format()] = event.target.value; refresh(); }
  if (event.target.id === "height") refresh();
});

drawHeights();
drawRates();
connect().then((ok) => { if (ok && url.value) look(); });
