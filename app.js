import { DEFAULT_WORLDS, VIBES } from "./interests.js";

const HAND_SIZE = 9;
const MAX_WORLDS_PER_FETCH = 4; // keeps us under GitHub's unauthenticated search limit
const CACHE_MS = 10 * 60 * 1000;
const EMPTY_FETCHES_BEFORE_END = 3;
const SCROLL_ACTIVE_WINDOW_MS = 20 * 1000; // scrolled within this window = "still scrolling"
const DOOM_TICK_MS = 5 * 1000;
const PALETTE = ["#ff6b9d", "#a78bfa", "#34d399", "#fbbf24", "#60a5fa", "#f97316", "#22d3ee", "#e879f9", "#f43f5e", "#4ade80"];

const $ = (sel) => document.querySelector(sel);
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

const clone = (x) => JSON.parse(JSON.stringify(x));

function loadWorlds() {
  const saved = store.get("rr.worlds", null);
  if (Array.isArray(saved)) return saved;
  // First visit (or upgrading from the version with separate custom topics).
  const legacyCustom = store.get("rr.custom", []).map(({ custom, ...w }) => w);
  localStorage.removeItem("rr.custom");
  return [...clone(DEFAULT_WORLDS), ...legacyCustom];
}

const state = {
  worlds: loadWorlds(),                        // [{id,label,emoji,color,topics}]
  selected: new Set(store.get("rr.selected", ["genart", "retro", "cli"])),
  vibe: store.get("rr.vibe", "gems"),
  language: store.get("rr.language", ""),
  hideSeen: store.get("rr.hideSeen", true),
  saved: store.get("rr.saved", {}),            // full_name -> repo summary
  seen: new Set(store.get("rr.seen", [])),
  token: store.get("rr.token", ""),
  doomMinutes: store.get("rr.doomMinutes", 10),
  pool: [],                                    // fetched but not yet shown
  busy: false,
  roaming: false,                              // endless scroll is on
  paused: false,                               // stopped by the doom-scroll warning or an error
  emptyStreak: 0,
};

const worldById = (id) => state.worlds.find((w) => w.id === id);

function persist() {
  store.set("rr.worlds", state.worlds);
  store.set("rr.selected", [...state.selected]);
  store.set("rr.vibe", state.vibe);
  store.set("rr.language", state.language);
  store.set("rr.hideSeen", state.hideSeen);
  store.set("rr.saved", state.saved);
  store.set("rr.seen", [...state.seen].slice(-3000));
  store.set("rr.doomMinutes", state.doomMinutes);
}

// ---------- GitHub API ----------

class RateLimitError extends Error {}

async function gh(path, { accept = "application/vnd.github+json", cache = true } = {}) {
  const url = `https://api.github.com${path}`;
  const cacheKey = `rr.cache:${accept}:${url}`;
  if (cache) {
    const hit = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
    if (hit && Date.now() - hit.t < CACHE_MS) return hit.data;
  }
  const headers = { Accept: accept, "X-GitHub-Api-Version": "2022-11-28" };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(url, { headers });
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const wait = reset ? Math.max(1, Math.ceil((reset - Date.now()) / 1000)) : 60;
    throw new RateLimitError(`GitHub needs a breather. Try again in about ${wait}s${state.token ? "" : ", or add a token in ⚙️ Settings"}.`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json() : await res.text();
  if (cache) {
    try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), data })); } catch { /* full */ }
  }
  return data;
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function searchWorld(world, vibe) {
  const topic = pick(world.topics);
  const parts = [`topic:${topic}`, vibe.qualifiers(), "fork:false", "archived:false"];
  if (state.language) parts.push(`language:"${state.language}"`);
  const q = encodeURIComponent(parts.join(" "));
  const sort = vibe.sort ? `&sort=${vibe.sort}&order=desc` : "";
  const maxPage = vibe.id === "wild" ? 5 : 3;
  const page = 1 + Math.floor(Math.random() * maxPage);
  let data = await gh(`/search/repositories?q=${q}${sort}&per_page=30&page=${page}`);
  if (data && data.items.length === 0 && page > 1) {
    data = await gh(`/search/repositories?q=${q}${sort}&per_page=30&page=1`);
  }
  return (data?.items || []).map((r) => toCard(r, world, topic));
}

function toCard(r, world, viaTopic) {
  return {
    full_name: r.full_name,
    name: r.name,
    owner: r.owner.login,
    avatar: r.owner.avatar_url,
    url: r.html_url,
    homepage: r.homepage,
    description: r.description,
    stars: r.stargazers_count,
    forks: r.forks_count,
    language: r.language,
    topics: r.topics || [],
    pushed_at: r.pushed_at,
    created_at: r.created_at,
    world: world.id,
    via: viaTopic,
  };
}

// Round-robin across worlds so one busy topic can't take over the feed.
function interleave(groups) {
  const out = [];
  const queues = groups.map((g) => shuffle([...g]));
  while (queues.some((q) => q.length)) {
    for (const q of queues) if (q.length) out.push(q.shift());
  }
  return out;
}

const onPage = new Set(); // full_names currently in the feed

async function fillPool() {
  const vibe = VIBES.find((v) => v.id === state.vibe) || VIBES[0];
  let worlds = [...state.selected].map(worldById).filter((w) => w && w.topics.length);
  if (!worlds.length) throw new Error("Pick at least one world (with at least one topic) above.");
  worlds = shuffle(worlds).slice(0, MAX_WORLDS_PER_FETCH);

  const results = await Promise.allSettled(worlds.map((w) => searchWorld(w, vibe)));
  const rateLimited = results.find((r) => r.status === "rejected" && r.reason instanceof RateLimitError);
  const groups = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!groups.length && rateLimited) throw rateLimited.reason;
  if (!groups.length) throw results.find((r) => r.status === "rejected")?.reason || new Error("Nothing came back.");

  const already = new Set([...state.pool.map((c) => c.full_name), ...onPage]);
  const fresh = interleave(groups).filter((c) => {
    if (already.has(c.full_name)) return false;
    already.add(c.full_name);
    return !(state.hideSeen && state.seen.has(c.full_name));
  });
  state.pool.push(...fresh);
  return { fresh: fresh.length, rateLimited: !!rateLimited };
}

// ---------- World picker ----------

function normalizeTopic(raw) {
  return raw.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 50);
}

function selectionChanged() {
  state.pool = [];
  state.emptyStreak = 0;
  persist();
  if (state.roaming) {
    setSentinel("Your next scroll will use the new settings.");
  }
}

function renderInterests() {
  const wrap = $("#interests");
  wrap.replaceChildren();
  if (!state.worlds.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "No worlds yet. Add a topic below, or use ✏️ Edit worlds.";
    wrap.append(p);
    return;
  }
  for (const w of state.worlds) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.style.setProperty("--c", w.color);
    b.setAttribute("aria-pressed", state.selected.has(w.id));
    b.title = w.topics.length ? w.topics.map((t) => `#${t}`).join("  ") : "No topics yet: add some in ✏️ Edit worlds";
    b.textContent = `${w.emoji} ${w.label}`;
    if (!w.topics.length) b.classList.add("empty");
    b.onclick = () => {
      state.selected.has(w.id) ? state.selected.delete(w.id) : state.selected.add(w.id);
      selectionChanged();
      renderInterests();
    };
    wrap.append(b);
  }
}

function addTopicAsWorld(raw) {
  const topic = normalizeTopic(raw);
  if (!topic) return;
  let world = state.worlds.find((w) => w.topics.length === 1 && w.topics[0] === topic);
  if (!world) {
    world = { id: `w-${Date.now().toString(36)}`, label: topic, emoji: "🏷️", color: pick(PALETTE), topics: [topic] };
    state.worlds.push(world);
  }
  state.selected.add(world.id);
  selectionChanged();
  renderInterests();
  setStatus(`Added #${topic} as a world.`);
}

// ---------- World editor ----------

function setEditing(on) {
  $("#pickView").hidden = on;
  $("#editView").hidden = !on;
  $("#editWorldsBtn").setAttribute("aria-pressed", on);
  $("#editWorldsBtn").textContent = on ? "✏️ Editing…" : "✏️ Edit worlds";
  if (on) renderEditor();
  else renderInterests();
}

function saveWorlds() {
  state.selected = new Set([...state.selected].filter((id) => worldById(id)));
  selectionChanged();
}

function renderEditor({ focusId } = {}) {
  const wrap = $("#worldEditor");
  wrap.replaceChildren();
  if (!state.worlds.length) {
    const p = document.createElement("p");
    p.className = "hint";
    p.textContent = "You deleted every world. Make a new one, or restore the defaults.";
    wrap.append(p);
  }
  for (const w of state.worlds) {
    const row = document.createElement("div");
    row.className = "world-row";
    row.style.setProperty("--c", w.color);

    const emoji = Object.assign(document.createElement("input"), { className: "emoji-in", value: w.emoji, maxLength: 8, title: "Emoji" });
    emoji.setAttribute("aria-label", "Emoji");
    emoji.onchange = () => { w.emoji = emoji.value.trim() || "🏷️"; saveWorlds(); };

    const name = Object.assign(document.createElement("input"), { className: "name-in", value: w.label, maxLength: 40 });
    name.setAttribute("aria-label", "World name");
    name.onchange = () => { w.label = name.value.trim() || "Untitled"; name.value = w.label; saveWorlds(); };

    const color = Object.assign(document.createElement("input"), { type: "color", className: "color-in", value: w.color, title: "Color" });
    color.setAttribute("aria-label", "Color");
    color.oninput = () => { w.color = color.value; row.style.setProperty("--c", w.color); };
    color.onchange = saveWorlds;

    const del = Object.assign(document.createElement("button"), { type: "button", className: "ghost small danger", textContent: "🗑" });
    del.setAttribute("aria-label", `Delete ${w.label}`);
    del.append(Object.assign(document.createElement("span"), { className: "del-label", textContent: " Delete" }));
    del.onclick = () => {
      if (!confirm(`Delete "${w.label}"? You can bring the built-in worlds back with "Restore default worlds".`)) return;
      state.worlds = state.worlds.filter((x) => x !== w);
      saveWorlds();
      renderEditor();
    };

    const head = document.createElement("div");
    head.className = "world-row-head";
    head.append(emoji, name, color, del);

    const topics = document.createElement("div");
    topics.className = "topics edit";
    for (const t of w.topics) {
      const tag = document.createElement("span");
      tag.className = "topic";
      tag.textContent = `#${t}`;
      const x = Object.assign(document.createElement("button"), { type: "button", className: "topic-x", textContent: "✕", title: `Remove #${t}` });
      x.setAttribute("aria-label", `Remove topic ${t}`);
      x.onclick = () => {
        w.topics = w.topics.filter((y) => y !== t);
        saveWorlds();
        renderEditor();
      };
      tag.append(x);
      topics.append(tag);
    }
    const addForm = document.createElement("form");
    addForm.className = "topic-add";
    const addIn = Object.assign(document.createElement("input"), { placeholder: "+ topic", autocomplete: "off" });
    addIn.setAttribute("aria-label", `Add a topic to ${w.label}`);
    addForm.append(addIn);
    addForm.onsubmit = (e) => {
      e.preventDefault();
      const added = addIn.value.split(",").map(normalizeTopic).filter((t) => t && !w.topics.includes(t));
      if (!added.length) return;
      w.topics.push(...added);
      saveWorlds();
      renderEditor({ focusId: w.id });
    };
    topics.append(addForm);

    row.append(head, topics);
    if (!w.topics.length) {
      const warn = document.createElement("p");
      warn.className = "hint warn";
      warn.textContent = "Add at least one GitHub topic so this world has something to show.";
      row.append(warn);
    }
    wrap.append(row);
    if (focusId === w.id) addIn.focus();
  }
}

function newWorld() {
  const w = { id: `w-${Date.now().toString(36)}`, label: "New world", emoji: "✨", color: pick(PALETTE), topics: [] };
  state.worlds.push(w);
  state.selected.add(w.id);
  saveWorlds();
  renderEditor();
  const inputs = $("#worldEditor").querySelectorAll(".name-in");
  const last = inputs[inputs.length - 1];
  last?.focus();
  last?.select();
}

function restoreDefaults() {
  if (!confirm("Bring back any deleted built-in worlds and reset their names and topics? Worlds you made yourself stay.")) return;
  const defaults = clone(DEFAULT_WORLDS);
  const defaultIds = new Set(defaults.map((w) => w.id));
  state.worlds = [...defaults, ...state.worlds.filter((w) => !defaultIds.has(w.id))];
  saveWorlds();
  renderEditor();
}

// ---------- Vibes ----------

function renderVibes() {
  const wrap = $("#vibes");
  wrap.replaceChildren();
  for (const v of VIBES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "vibe";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", state.vibe === v.id);
    const strong = document.createElement("strong");
    strong.textContent = `${v.emoji} ${v.label}`;
    const small = document.createElement("small");
    small.textContent = v.hint;
    b.append(strong, small);
    b.onclick = () => {
      state.vibe = v.id;
      selectionChanged();
      renderVibes();
    };
    wrap.append(b);
  }
}

// ---------- Cards ----------

const fmt = new Intl.NumberFormat("en", { notation: "compact" });
function ago(iso) {
  const days = Math.floor((Date.now() - new Date(iso)) / 864e5);
  if (days < 1) return "today";
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function cardEl(c, { animateIndex = 0 } = {}) {
  const node = $("#cardTpl").content.firstElementChild.cloneNode(true);
  const world = worldById(c.world) || { color: "#888", emoji: "🔎" };
  node.style.setProperty("--c", world.color);
  node.style.animationDelay = `${animateIndex * 45}ms`;
  node.querySelector(".avatar").src = `${c.avatar}${c.avatar.includes("?") ? "&" : "?"}s=72`;
  const a = node.querySelector(".name");
  a.href = c.url;
  a.textContent = c.name;
  a.addEventListener("click", engaged);
  node.querySelector(".owner").textContent = c.owner;
  node.querySelector(".world").textContent = `${world.emoji} #${c.via}`;
  node.querySelector(".desc").textContent = c.description || "No description. Mysterious! Peek the README.";

  const topics = node.querySelector(".topics");
  for (const t of c.topics.slice(0, 6)) {
    const s = document.createElement("button");
    s.type = "button";
    s.className = "topic";
    s.textContent = `#${t}`;
    s.title = `Add #${t} as a world`;
    s.onclick = () => addTopicAsWorld(t);
    topics.append(s);
  }

  const meta = node.querySelector(".meta");
  const bits = [`★ ${fmt.format(c.stars)}`, c.language, `updated ${ago(c.pushed_at)}`];
  meta.textContent = bits.filter(Boolean).join("  ·  ");
  if (c.homepage) {
    const h = document.createElement("a");
    h.href = c.homepage.startsWith("http") ? c.homepage : `https://${c.homepage}`;
    h.target = "_blank";
    h.rel = "noopener";
    h.textContent = "  ·  demo ↗";
    h.addEventListener("click", engaged);
    meta.append(h);
  }

  const save = node.querySelector(".save");
  const syncSave = () => {
    const on = !!state.saved[c.full_name];
    save.textContent = on ? "★ Saved" : "☆ Save";
    save.classList.toggle("on", on);
  };
  syncSave();
  save.onclick = () => {
    if (state.saved[c.full_name]) delete state.saved[c.full_name];
    else { state.saved[c.full_name] = { ...c, savedAt: Date.now() }; engaged(); }
    persist();
    syncSave();
    renderSaved();
  };
  node.querySelector(".peek").onclick = () => { engaged(); openReadme(c); };
  node.querySelector(".skip").onclick = () => {
    node.classList.add("gone");
    node.addEventListener("animationend", () => { onPage.delete(c.full_name); node.remove(); }, { once: true });
  };
  return node;
}

function setStatus(msg, kind = "") {
  const s = $("#status");
  s.textContent = msg;
  s.dataset.kind = kind;
}

function setSentinel(text, { retry = false } = {}) {
  $("#sentinel").hidden = false;
  $("#sentinelText").textContent = text;
  $("#retryBtn").hidden = !retry;
}

// ---------- Endless scroll ----------

function startRoaming() {
  state.pool = [];
  state.emptyStreak = 0;
  state.roaming = true;
  state.paused = false;
  onPage.clear();
  $("#feed").replaceChildren();
  doom.reset();
  loadMore().then(() => $("#feed").scrollIntoView({ behavior: "smooth", block: "start" }));
}

async function loadMore() {
  if (state.busy || !state.roaming || state.paused) return;
  state.busy = true;
  setSentinel("Roaming…");
  try {
    let note = "";
    if (state.pool.length < HAND_SIZE) {
      const { rateLimited } = await fillPool();
      if (rateLimited) note = "Some worlds were skipped (GitHub rate limit).";
    }
    const hand = state.pool.splice(0, HAND_SIZE);
    const feed = $("#feed");
    hand.forEach((c, i) => {
      state.seen.add(c.full_name);
      onPage.add(c.full_name);
      feed.append(cardEl(c, { animateIndex: i }));
    });
    doom.shown += hand.length;
    persist();

    state.emptyStreak = hand.length ? 0 : state.emptyStreak + 1;
    if (state.emptyStreak >= EMPTY_FETCHES_BEFORE_END) {
      state.roaming = false;
      setSentinel("🏁 You've seen everything on this trail. Try another vibe, a different language, or more worlds.");
      setStatus("");
      return;
    }
    setStatus(`${onPage.size} repos on the page.${note ? " " + note : ""}`, note ? "warn" : "");
    setSentinel("Scroll for more ↓");
  } catch (err) {
    state.paused = true;
    setSentinel(err.message, { retry: true });
    setStatus(err.message, "error");
  } finally {
    state.busy = false;
  }
  // If the sentinel is still on screen (tall window, short hand), keep going.
  // The observer only fires on changes, so check by hand.
  requestAnimationFrame(() => { if (sentinelNearView()) setTimeout(loadMore, 400); });
}

function sentinelNearView() {
  const el = $("#sentinel");
  if (el.hidden) return false;
  return el.getBoundingClientRect().top < window.innerHeight + 600;
}

function resume() {
  state.paused = false;
  state.roaming = true;
  loadMore();
}

// ---------- Doom-scroll guard ----------
// Counts time spent actively scrolling the feed. Opening a repo, peeking a README,
// saving, or following a demo link counts as reading and resets the clock.

const doom = {
  scrollMs: 0,
  shown: 0,           // repos scrolled past since the last time you read one
  lastScrollAt: 0,
  reset() { this.scrollMs = 0; this.shown = 0; },
  tick() {
    if (!state.roaming || state.paused) return;
    if (document.visibilityState !== "visible") return;
    if ($("#readme").open || $("#doomDialog").open) return;
    if (Date.now() - this.lastScrollAt > SCROLL_ACTIVE_WINDOW_MS) return;
    this.scrollMs += DOOM_TICK_MS;
    if (this.scrollMs >= state.doomMinutes * 60 * 1000) this.warn();
  },
  warn() {
    state.paused = true;
    const mins = Math.max(1, Math.round(this.scrollMs / 60000));
    $("#doomText").textContent =
      `You've been scrolling for ${mins} minute${mins === 1 ? "" : "s"} and passed ${this.shown} repos without opening one.`;
    setSentinel("Paused so you can take a breath.", { retry: true });
    $("#doomDialog").showModal();
  },
};

function engaged() { doom.reset(); }

// ---------- Saved drawer ----------

function renderSaved() {
  const items = Object.values(state.saved).sort((a, b) => b.savedAt - a.savedAt);
  $("#savedCount").textContent = items.length;
  const list = $("#savedList");
  list.replaceChildren();
  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Nothing saved yet. Hit ☆ Save on anything that sparks joy.";
    list.append(li);
    return;
  }
  for (const c of items) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = c.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = c.full_name;
    a.addEventListener("click", engaged);
    const p = document.createElement("p");
    p.textContent = c.description || "";
    const rm = document.createElement("button");
    rm.className = "ghost small";
    rm.textContent = "Remove";
    rm.onclick = () => { delete state.saved[c.full_name]; persist(); renderSaved(); };
    li.append(a, p, rm);
    list.append(li);
  }
}

async function exportSaved() {
  const md = Object.values(state.saved)
    .map((c) => `- [${c.full_name}](${c.url})${c.description ? `: ${c.description}` : ""}`)
    .join("\n");
  try {
    await navigator.clipboard.writeText(md || "(nothing saved yet)");
    $("#exportSaved").textContent = "Copied ✓";
  } catch {
    $("#exportSaved").textContent = "Copy failed";
  }
  setTimeout(() => ($("#exportSaved").textContent = "Copy as Markdown"), 1500);
}

// ---------- README peek ----------

async function openReadme(c) {
  const dlg = $("#readme");
  $("#readmeTitle").textContent = c.full_name;
  const body = $("#readmeBody");
  body.replaceChildren(Object.assign(document.createElement("p"), { textContent: "Loading README…" }));
  dlg.showModal();
  try {
    const html = await gh(`/repos/${c.full_name}/readme`, { accept: "application/vnd.github.html+json" });
    if (!html) {
      body.firstChild.textContent = "This repo has no README.";
      return;
    }
    // Render inside a sandboxed iframe with scripts disabled.
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
    frame.title = `${c.full_name} README`;
    frame.srcdoc = `<!DOCTYPE html><html><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <base href="https://raw.githubusercontent.com/${c.full_name}/HEAD/" target="_blank">
      <style>html{overflow-x:hidden}
      body{font:15px/1.6 system-ui,sans-serif;color:#e7e9f3;background:#151827;margin:0;padding:4px 8px;overflow-wrap:anywhere}
      *{max-width:100%;box-sizing:border-box}
      @media (max-width:600px){pre{white-space:pre-wrap;word-break:break-word}table{display:block;overflow-x:auto}}
      a{color:#8ab4ff}img{max-width:100%;height:auto}pre,code{background:#0d0f1a;border-radius:6px}
      pre{padding:12px;overflow:auto}code{padding:2px 4px}table{border-collapse:collapse}
      td,th{border:1px solid #2a2f45;padding:4px 8px}h1,h2{border-bottom:1px solid #2a2f45;padding-bottom:4px}</style>
      </head><body>${html}</body></html>`;
    body.replaceChildren(frame);
  } catch (err) {
    body.firstChild.textContent = err.message;
  }
}

// ---------- Wire up ----------

function surprise() {
  const ids = state.worlds.filter((w) => w.topics.length).map((w) => w.id);
  if (!ids.length) { setStatus("Add a world with at least one topic first.", "error"); return; }
  state.selected = new Set(shuffle(ids).slice(0, 1 + Math.floor(Math.random() * 3)));
  state.vibe = pick(VIBES).id;
  state.language = "";
  $("#language").value = "";
  persist();
  setEditing(false);
  renderVibes();
  startRoaming();
}

function init() {
  persist(); // writes migrated worlds on first run
  renderInterests();
  renderVibes();
  renderSaved();
  $("#language").value = state.language;
  $("#hideSeen").checked = state.hideSeen;

  $("#language").onchange = (e) => { state.language = e.target.value; selectionChanged(); };
  $("#hideSeen").onchange = (e) => { state.hideSeen = e.target.checked; selectionChanged(); };
  $("#exploreBtn").onclick = startRoaming;
  $("#retryBtn").onclick = resume;
  $("#surpriseBtn").onclick = surprise;
  $("#customForm").onsubmit = (e) => {
    e.preventDefault();
    addTopicAsWorld($("#customTopic").value);
    $("#customTopic").value = "";
  };

  $("#editWorldsBtn").onclick = () => setEditing($("#editView").hidden);
  $("#doneEditBtn").onclick = () => setEditing(false);
  $("#newWorldBtn").onclick = newWorld;
  $("#restoreWorldsBtn").onclick = restoreDefaults;

  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) loadMore();
  }, { rootMargin: "600px 0px" }).observe($("#sentinel"));

  // Back-to-top shows only while scrolling back up, so it never sits over a card while you read down.
  const toTop = $("#toTopBtn");
  let lastY = window.scrollY;
  window.addEventListener("scroll", () => {
    doom.lastScrollAt = Date.now();
    const y = window.scrollY;
    if (Math.abs(y - lastY) > 8) {
      toTop.hidden = y > lastY || y < window.innerHeight * 1.5;
      lastY = y;
    }
  }, { passive: true });
  toTop.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
  setInterval(() => doom.tick(), DOOM_TICK_MS);

  const doomDlg = $("#doomDialog");
  $("#doomContinue").onclick = () => { doom.reset(); doomDlg.close(); resume(); };
  $("#doomBreak").onclick = () => {
    doom.reset();
    doomDlg.close();
    setSentinel("🌿 Enjoy the break. Come back whenever you like.", { retry: true });
    setStatus("");
  };
  $("#doomSaved").onclick = () => { doom.reset(); doomDlg.close(); $("#savedDrawer").hidden = false; };
  doomDlg.addEventListener("cancel", () => doom.reset()); // Esc: stay paused until "Keep roaming"

  $("#savedBtn").onclick = () => { $("#savedDrawer").hidden = false; };
  $("#closeSaved").onclick = () => { $("#savedDrawer").hidden = true; };
  $("#exportSaved").onclick = exportSaved;
  $("#clearSeen").onclick = () => {
    state.seen.clear();
    persist();
    $("#clearSeen").textContent = "History cleared ✓";
    setTimeout(() => ($("#clearSeen").textContent = 'Reset "seen" history'), 1500);
  };

  const dlg = $("#settings");
  $("#settingsBtn").onclick = () => {
    $("#token").value = state.token;
    $("#doomMinutes").value = state.doomMinutes;
    dlg.showModal();
  };
  dlg.addEventListener("close", () => {
    if (dlg.returnValue === "save") {
      state.token = $("#token").value.trim();
      const m = Number($("#doomMinutes").value);
      if (m >= 1 && m <= 120) state.doomMinutes = Math.round(m);
    }
    if (dlg.returnValue === "clear") state.token = "";
    store.set("rr.token", state.token);
    persist();
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea, dialog")) return;
    if (e.key === "s") surprise();
  });
}

init();
