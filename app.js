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
  saved: store.get("rr.saved", {}),            // full_name -> repo summary + {lists: [ids], note}
  lists: store.get("rr.lists", null) ?? [       // folders for saved repos; a repo can be in several
    { id: "l-try", name: "To try", emoji: "🧪" },
    { id: "l-fav", name: "Favorites", emoji: "❤️" },
    { id: "l-learn", name: "Learn from", emoji: "📚" },
  ],
  savedView: "all",                            // "all" | "unsorted" | list id
  savedQuery: "",
  savedSort: store.get("rr.savedSort", "saved"),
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
  store.set("rr.lists", state.lists);
  store.set("rr.savedSort", state.savedSort);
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
  const quick = node.querySelector(".quick-lists");
  const syncSave = () => {
    const item = state.saved[c.full_name];
    save.textContent = item ? "★ Saved" : "☆ Save";
    save.classList.toggle("on", !!item);
    if (!item) { quick.hidden = true; return; }
    if (!quick.hidden) {
      const label = Object.assign(document.createElement("span"), { className: "quick-label", textContent: "Add to a list:" });
      quick.replaceChildren(label, listPicker(item));
    }
  };
  node._syncSave = syncSave;
  syncSave();
  save.onclick = () => {
    if (state.saved[c.full_name]) {
      delete state.saved[c.full_name];
    } else {
      state.saved[c.full_name] = { ...c, savedAt: Date.now(), lists: [], note: "" };
      quick.hidden = false; // offer to file it right away
      engaged();
    }
    persist();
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

// ---------- Saved repos: lists, notes, search ----------

const listById = (id) => state.lists.find((l) => l.id === id);
const itemLists = (item) => (item.lists || []).filter(listById);

function splitEmoji(raw) {
  const m = raw.trim().match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.*)$/u);
  return m ? { emoji: m[1], name: m[2].trim() } : { emoji: "📁", name: raw.trim() };
}

function createList(raw) {
  const { emoji, name } = splitEmoji(raw);
  if (!name) return null;
  const existing = state.lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;
  const list = { id: `l-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: name.slice(0, 40), emoji };
  state.lists.push(list);
  return list;
}

function toggleInList(item, listId) {
  item.lists = itemLists(item);
  item.lists = item.lists.includes(listId) ? item.lists.filter((x) => x !== listId) : [...item.lists, listId];
  persist();
  renderSaved();
}

// A row of toggle chips (one per list) plus an inline "+ New list" field.
function listPicker(item) {
  const wrap = document.createElement("div");
  wrap.className = "list-picker";
  for (const l of state.lists) {
    const on = itemLists(item).includes(l.id);
    const b = Object.assign(document.createElement("button"), { type: "button", className: "list-chip", textContent: `${l.emoji} ${l.name}` });
    b.setAttribute("aria-pressed", on);
    b.onclick = () => toggleInList(item, l.id);
    wrap.append(b);
  }
  wrap.append(newListControl((list) => toggleInList(item, list.id)));
  return wrap;
}

function newListControl(onCreate, label = "+ New list") {
  const btn = Object.assign(document.createElement("button"), { type: "button", className: "list-chip add", textContent: label });
  btn.onclick = () => {
    const form = document.createElement("form");
    form.className = "new-list-form";
    const input = Object.assign(document.createElement("input"), { placeholder: "e.g. 🎸 Music gear", maxLength: 44, autocomplete: "off" });
    input.setAttribute("aria-label", "New list name");
    form.append(input);
    form.onsubmit = (e) => {
      e.preventDefault();
      const list = createList(input.value);
      if (list) onCreate(list);
      else form.replaceWith(btn);
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); form.replaceWith(btn); } });
    btn.replaceWith(form);
    input.focus();
  };
  return btn;
}

function savedItems() {
  const q = state.savedQuery.trim().toLowerCase();
  let items = Object.values(state.saved);
  if (state.savedView === "unsorted") items = items.filter((c) => !itemLists(c).length);
  else if (state.savedView !== "all") items = items.filter((c) => itemLists(c).includes(state.savedView));
  if (q) {
    items = items.filter((c) =>
      [c.full_name, c.description, c.note, c.language, ...(c.topics || []), ...itemLists(c).map((id) => listById(id).name)]
        .filter(Boolean).join(" ").toLowerCase().includes(q));
  }
  const by = {
    saved: (a, b) => b.savedAt - a.savedAt,
    stars: (a, b) => b.stars - a.stars,
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    updated: (a, b) => (Date.parse(b.pushed_at) || 0) - (Date.parse(a.pushed_at) || 0),
  }[state.savedSort] || ((a, b) => b.savedAt - a.savedAt);
  return items.sort(by);
}

function renderListTabs() {
  const all = Object.values(state.saved);
  const tabs = $("#listTabs");
  tabs.replaceChildren();
  const tab = (view, text, count) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "list-tab" });
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", state.savedView === view);
    b.append(text, Object.assign(document.createElement("span"), { className: "count", textContent: count }));
    b.onclick = () => { state.savedView = view; renderSaved(); };
    tabs.append(b);
  };
  tab("all", "All ", all.length);
  tab("unsorted", "📥 Unsorted ", all.filter((c) => !itemLists(c).length).length);
  for (const l of state.lists) tab(l.id, `${l.emoji} ${l.name} `, all.filter((c) => itemLists(c).includes(l.id)).length);
  tabs.append(newListControl((list) => { state.savedView = list.id; persist(); renderSaved(); }));
}

function renderListBar() {
  const bar = $("#listBar");
  const list = listById(state.savedView);
  bar.hidden = !list;
  bar.replaceChildren();
  if (!list) return;
  const title = Object.assign(document.createElement("strong"), { textContent: `${list.emoji} ${list.name}` });
  const rename = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "✏️ Rename" });
  rename.onclick = () => {
    const form = document.createElement("form");
    form.className = "new-list-form";
    const input = Object.assign(document.createElement("input"), { value: `${list.emoji} ${list.name}`, maxLength: 44 });
    input.setAttribute("aria-label", "List name");
    form.append(input);
    form.onsubmit = (e) => {
      e.preventDefault();
      const { emoji, name } = splitEmoji(input.value);
      if (name) { list.name = name.slice(0, 40); list.emoji = emoji; persist(); }
      renderSaved();
    };
    title.replaceWith(form);
    rename.hidden = true;
    input.focus();
    input.select();
  };
  const del = Object.assign(document.createElement("button"), { type: "button", className: "ghost small danger", textContent: "🗑 Delete list" });
  del.onclick = () => {
    if (!confirm(`Delete the list "${list.name}"? The repos in it stay saved.`)) return;
    state.lists = state.lists.filter((l) => l !== list);
    for (const c of Object.values(state.saved)) c.lists = itemLists(c);
    state.savedView = "all";
    persist();
    renderSaved();
  };
  const share = Object.assign(document.createElement("button"), { type: "button", className: "ghost small share-btn", textContent: "📤 Share" });
  share.onclick = () => openShare(list);
  bar.append(title, share, rename, del);
}

function savedItemEl(c) {
  const li = document.createElement("li");
  li.className = "saved-item";

  const head = document.createElement("div");
  head.className = "saved-head";
  const img = Object.assign(document.createElement("img"), { className: "avatar", alt: "", loading: "lazy", width: 28, height: 28 });
  img.src = `${c.avatar}${c.avatar.includes("?") ? "&" : "?"}s=56`;
  const a = Object.assign(document.createElement("a"), { href: c.url, target: "_blank", rel: "noopener", textContent: c.full_name });
  a.addEventListener("click", engaged);
  const stars = Object.assign(document.createElement("span"), { className: "hint", textContent: `★ ${fmt.format(c.stars)}` });
  head.append(img, a, stars);

  const desc = Object.assign(document.createElement("p"), { textContent: c.description || "" });

  const chips = document.createElement("div");
  chips.className = "item-lists";
  for (const id of itemLists(c)) {
    const l = listById(id);
    const chip = Object.assign(document.createElement("button"), { type: "button", className: "list-chip small-chip", textContent: `${l.emoji} ${l.name}`, title: `Show ${l.name}` });
    chip.onclick = () => { state.savedView = id; renderSaved(); };
    chips.append(chip);
  }

  const note = document.createElement("div");
  note.className = "note";
  const noteText = Object.assign(document.createElement("p"), { className: "note-text", textContent: c.note ? `📝 ${c.note}` : "" });
  noteText.hidden = !c.note;
  note.append(noteText);

  const actions = document.createElement("div");
  actions.className = "saved-actions";
  const listsBtn = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "🗂 Lists" });
  listsBtn.setAttribute("aria-expanded", "false");
  const noteBtn = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "📝 Note", title: c.note ? "Edit note" : "Add a note" });
  const peek = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "📖 Read", title: "Peek at the README" });
  peek.onclick = () => { engaged(); openReadme(c); };
  const rm = Object.assign(document.createElement("button"), { type: "button", className: "ghost small danger", textContent: "🗑" });
  rm.setAttribute("aria-label", `Remove ${c.full_name} from saved`);
  rm.append(Object.assign(document.createElement("span"), { className: "del-label", textContent: " Remove" }));
  rm.onclick = () => { delete state.saved[c.full_name]; persist(); renderSaved(); };
  actions.append(listsBtn, noteBtn, peek, rm);

  const picker = document.createElement("div");
  picker.className = "picker-wrap";
  picker.hidden = true;
  listsBtn.onclick = () => {
    picker.hidden = !picker.hidden;
    listsBtn.setAttribute("aria-expanded", !picker.hidden);
    if (!picker.hidden) picker.replaceChildren(listPicker(c));
    openPickers.add(c.full_name);
    if (picker.hidden) openPickers.delete(c.full_name);
  };
  if (openPickers.has(c.full_name)) { picker.hidden = false; listsBtn.setAttribute("aria-expanded", "true"); picker.append(listPicker(c)); }

  noteBtn.onclick = () => {
    const ta = Object.assign(document.createElement("textarea"), { value: c.note || "", rows: 3, placeholder: "Why did you save this? What do you want to try?", maxLength: 1000 });
    ta.setAttribute("aria-label", `Note for ${c.full_name}`);
    const done = Object.assign(document.createElement("button"), { type: "button", className: "primary small", textContent: "Save note" });
    const commit = () => { c.note = ta.value.trim(); persist(); renderSaved(); };
    done.onclick = commit;
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commit(); });
    note.replaceChildren(ta, done);
    noteBtn.hidden = true;
    ta.focus();
  };

  li.append(head, desc);
  if (chips.childElementCount) li.append(chips);
  li.append(note, actions, picker);
  return li;
}

const openPickers = new Set(); // keep a repo's list picker open while you toggle lists

function renderSaved() {
  const all = Object.values(state.saved);
  $("#savedCount").textContent = all.length;
  if (state.savedView !== "all" && state.savedView !== "unsorted" && !listById(state.savedView)) state.savedView = "all";
  renderListTabs();
  renderListBar();

  const items = savedItems();
  const list = $("#savedList");
  list.replaceChildren();
  const view = state.savedView === "all" ? "" : state.savedView === "unsorted" ? " unsorted" : ` in ${listById(state.savedView).name}`;
  $("#savedSummary").textContent = all.length ? `${items.length} repo${items.length === 1 ? "" : "s"}${view}${state.savedQuery ? ` matching "${state.savedQuery}"` : ""}` : "";

  if (!items.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = !all.length ? "Nothing saved yet. Hit ☆ Save on anything that sparks joy."
      : state.savedQuery ? "No saved repos match that search."
      : state.savedView === "unsorted" ? "Everything is filed into a list. Nice! 🎉"
      : "This list is empty. Open 🗂 Lists on any saved repo to add it here.";
    list.append(li);
  } else {
    for (const c of items) list.append(savedItemEl(c));
  }
  // Keep the Save buttons on feed cards in step.
  document.querySelectorAll(".card").forEach((n) => n._syncSave?.());
}

async function exportSaved() {
  const line = (c) => `- [${c.full_name}](${c.url})${c.description ? `: ${c.description}` : ""}${c.note ? `\n  - 📝 ${c.note.replace(/\n+/g, " ")}` : ""}`;
  let md;
  if (state.savedView === "all" && !state.savedQuery) {
    // Grouped by list. A repo in several lists appears under each.
    const items = savedItems();
    const sections = state.lists
      .map((l) => [l, items.filter((c) => itemLists(c).includes(l.id))])
      .filter(([, xs]) => xs.length)
      .map(([l, xs]) => `## ${l.emoji} ${l.name}\n\n${xs.map(line).join("\n")}`);
    const unsorted = items.filter((c) => !itemLists(c).length);
    if (unsorted.length) sections.push(`## 📥 Unsorted\n\n${unsorted.map(line).join("\n")}`);
    md = sections.join("\n\n");
  } else {
    md = savedItems().map(line).join("\n");
  }
  try {
    await navigator.clipboard.writeText(md || "(nothing saved yet)");
    $("#exportSaved").textContent = "Copied ✓";
  } catch {
    $("#exportSaved").textContent = "Copy failed";
  }
  setTimeout(() => ($("#exportSaved").textContent = "Copy as Markdown"), 1500);
}

// ---------- Sharing lists ----------
// A shared list lives entirely in the link's #fragment (never sent to any server), as a plain,
// readable address that carries only what can't be looked up: the list name, the repo names,
// and an optional name, message and notes. Descriptions, stars and so on are fetched from
// GitHub when the link is opened, which keeps the link short and normal-looking:
//
//   https://example.com/reporoam/#l=Synth+stuff&e=1f39b&by=Sam&r=VCVRack/Rack,vital-synth/vital
//
// Older links (#share=...) from the first version still open.

const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const clip = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");
const LONG_LINK = 1500; // characters; past this, some apps may cut a link short

// encodeURIComponent, but spaces as "+" and "/" "," left readable.
const enc = (v) => encodeURIComponent(v).replace(/%20/g, "+").replace(/%2F/gi, "/").replace(/%2C/gi, ",").replace(/~/g, "%7E");
const dec = (v) => decodeURIComponent(v.replace(/\+/g, "%20"));

// Emoji travel as hex code points ("1f39b" or "2328-fe0f") so they don't balloon into %E2%8C%A8%EF%B8%8F.
const emojiToHex = (e) => [...e].map((ch) => ch.codePointAt(0).toString(16)).join("-");
function hexToEmoji(h) {
  try {
    const cps = h.split("-").slice(0, 8).map((x) => parseInt(x, 16));
    return cps.every((n) => n > 0x7f && n <= 0x10ffff) ? String.fromCodePoint(...cps) : "";
  } catch { return ""; }
}

function buildShareUrl(list, { from, message, withNotes }) {
  const items = shareItemsFor(list);
  const parts = [`l=${enc(list.name)}`];
  if (list.emoji) parts.push(`e=${emojiToHex(list.emoji)}`);
  if (from) parts.push(`by=${enc(from)}`);
  if (message) parts.push(`m=${enc(message)}`);
  parts.push(`r=${items.map((c) => c.full_name).join(",")}`);
  if (withNotes && items.some((c) => c.note)) parts.push(`n=${items.map((c) => enc(c.note || "")).join("~")}`);
  const url = new URL(location.href);
  return `${url.origin}${url.pathname}#${parts.join("&")}`;
}

function parseShare(hash) {
  const q = Object.fromEntries(hash.slice(1).split("&").map((kv) => {
    const i = kv.indexOf("=");
    return i < 0 ? [kv, ""] : [kv.slice(0, i), kv.slice(i + 1)];
  }));
  const names = (q.r || "").split(",").filter((n) => REPO_RE.test(n)).slice(0, 300);
  if (!names.length) throw new Error("Not a RepoRoam list");
  const notes = q.n ? q.n.split("~").map((n) => clip(dec(n), 1000)) : [];
  return {
    name: clip(dec(q.l || ""), 40) || "Shared list",
    emoji: hexToEmoji(q.e || "") || "📁",
    from: clip(dec(q.by || ""), 40),
    message: clip(dec(q.m || ""), 280),
    repos: names.map((full_name, i) => ({ full_name, note: notes[i] || "", loaded: false, stars: 0, topics: [] })),
  };
}

// --- Older links: JSON -> deflate -> base64url ---
function b64urlDecode(str) {
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}
async function inflate(bytes) {
  const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(out).arrayBuffer());
}
async function parseLegacyShare(code) {
  const [ver, data] = code.split(".", 2);
  let bytes = b64urlDecode(data || "");
  if (ver === "1") bytes = await inflate(bytes);
  else if (ver !== "0") throw new Error("Unknown link format");
  const p = JSON.parse(new TextDecoder().decode(bytes));
  if (!p || typeof p !== "object" || !Array.isArray(p.r)) throw new Error("Not a RepoRoam list");
  const repos = p.r.slice(0, 300).map((r) => (Array.isArray(r) ? r : [])).filter((r) => REPO_RE.test(r[0])).map((r) => ({
    full_name: r[0], loaded: true,
    description: clip(r[1], 300),
    stars: Number.isFinite(r[2]) ? Math.max(0, Math.floor(r[2])) : 0,
    language: clip(r[3], 40),
    note: clip(r[4], 1000),
    topics: Array.isArray(r[5]) ? r[5].slice(0, 6).map((t) => clip(t, 50)).filter(Boolean) : [],
  }));
  return { name: clip(p.n, 40) || "Shared list", emoji: clip(p.e, 16) || "📁", from: clip(p.by, 40), message: clip(p.m, 280), repos };
}

function shareItemsFor(list) {
  return Object.values(state.saved).filter((c) => itemLists(c).includes(list.id)).sort((a, b) => b.savedAt - a.savedAt);
}

let shareTarget = null;

function currentShareUrl() {
  return buildShareUrl(shareTarget, {
    from: $("#shareFrom").value.trim(),
    message: $("#shareMessage").value.trim(),
    withNotes: $("#shareNotes").checked,
  });
}

function refreshSharePreview() {
  const url = currentShareUrl();
  $("#shareLink").value = url;
  const n = url.length;
  const warn = $("#shareWarn");
  warn.hidden = n < LONG_LINK;
  warn.textContent = "That's a long link. Some apps (like SMS) may cut it off. Try shortening the message or leaving the notes out.";
  $("#shareLen").textContent = `${n} characters`;
}

function openShare(list) {
  shareTarget = list;
  const items = shareItemsFor(list);
  $("#shareTitle").textContent = `Share ${list.emoji} ${list.name}`;
  $("#shareSummary").textContent = items.length
    ? `${items.length} repo${items.length === 1 ? "" : "s"}. Your friend can save any of them, or the whole list, into their own RepoRoam.`
    : "This list is empty. Add some repos first.";
  $("#shareFrom").value = store.get("rr.shareFrom", "");
  $("#shareMessage").value = "";
  $("#shareNotes").checked = false;
  $("#shareNotes").closest("label").hidden = !items.some((c) => c.note);
  $("#shareNative").hidden = !navigator.share;
  $("#shareNative").disabled = $("#shareCopy").disabled = !items.length;
  refreshSharePreview();
  $("#shareDialog").showModal();
}

async function shareNative() {
  store.set("rr.shareFrom", $("#shareFrom").value.trim());
  const url = currentShareUrl();
  const who = $("#shareFrom").value.trim();
  try {
    await navigator.share({
      title: `${shareTarget.emoji} ${shareTarget.name} · RepoRoam`,
      text: `${who ? `${who} shared` : "Check out"} a list of GitHub repos: ${shareTarget.emoji} ${shareTarget.name}`,
      url,
    });
    $("#shareDialog").close();
  } catch (err) {
    if (err.name !== "AbortError") flash($("#shareNative"), "Couldn't share. Try Copy link");
  }
}

async function shareCopy() {
  store.set("rr.shareFrom", $("#shareFrom").value.trim());
  const url = currentShareUrl();
  try {
    await navigator.clipboard.writeText(url);
    flash($("#shareCopy"), "Link copied ✓");
  } catch {
    $("#shareLink").select();
    flash($("#shareCopy"), "Press Ctrl/⌘+C to copy");
  }
}

function flash(btn, text) {
  const orig = btn.dataset.label || (btn.dataset.label = btn.textContent);
  btn.textContent = text;
  clearTimeout(btn._t);
  btn._t = setTimeout(() => (btn.textContent = orig), 1800);
}

// ---------- Opening a shared list ----------

let incoming = null;

function sharedToSaved(r, from) {
  const [owner, name] = r.full_name.split("/");
  return {
    full_name: r.full_name, name, owner,
    avatar: `https://avatars.githubusercontent.com/${owner}`,
    url: `https://github.com/${r.full_name}`,
    description: r.description || "", stars: r.stars || 0, language: r.language || "", topics: r.topics || [],
    pushed_at: r.pushed_at, created_at: r.created_at, homepage: r.homepage,
    note: r.note ? `${from || "Friend"}: ${r.note}` : "",
    lists: [], savedAt: Date.now(),
  };
}

function saveShared(r, listId) {
  const existing = state.saved[r.full_name];
  const item = existing || sharedToSaved(r, incoming.from);
  if (!existing) state.saved[r.full_name] = item;
  if (listId && !itemLists(item).includes(listId)) item.lists = [...itemLists(item), listId];
  return item;
}

// Shared links carry only repo names, so fill in the details from GitHub, a few at a time.
async function loadSharedDetails(s, rows) {
  const queue = s.repos.filter((r) => !r.loaded);
  let rateLimited = false;
  let dirty = false;
  const worker = async () => {
    while (queue.length && incoming === s) {
      const r = queue.shift();
      try {
        const d = await gh(`/repos/${r.full_name}`);
        if (d) {
          Object.assign(r, {
            description: d.description || "", stars: d.stargazers_count, language: d.language || "",
            topics: d.topics || [], pushed_at: d.pushed_at, created_at: d.created_at, homepage: d.homepage,
            full_name: d.full_name, loaded: true,
          });
          // Saved before the details arrived? Fill them in now.
          const sv = state.saved[r.full_name];
          if (sv && !sv.description && !sv.stars) {
            Object.assign(sv, { description: r.description, stars: r.stars, language: r.language, topics: r.topics, pushed_at: r.pushed_at, created_at: r.created_at, homepage: r.homepage });
            dirty = true;
          }
        } else r.missing = true; // deleted, renamed away, or private
      } catch (err) {
        if (err instanceof RateLimitError) { rateLimited = true; queue.length = 0; }
      }
      rows.get(r)?.();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (dirty) { persist(); renderSaved(); }
  const note = $("#sharedNotice");
  note.hidden = !rateLimited;
  note.textContent = "GitHub is limiting requests right now, so some details didn't load. The repos are all still here and you can save them.";
}

function renderIncoming() {
  const s = incoming;
  $("#sharedTitle").textContent = `${s.emoji} ${s.name}`;
  $("#sharedBy").textContent = `${s.from ? `${s.from} shared` : "Someone shared"} ${s.repos.length} repo${s.repos.length === 1 ? "" : "s"} with you`;
  $("#sharedMessage").hidden = !s.message;
  $("#sharedMessage").textContent = s.message ? `“${s.message}”` : "";
  $("#sharedNotice").hidden = true;
  const ul = $("#sharedList");
  ul.replaceChildren();
  const rows = new Map(); // repo -> function that refreshes its row
  for (const r of s.repos) {
    const li = document.createElement("li");
    li.className = "saved-item";
    const head = document.createElement("div");
    head.className = "saved-head";
    const img = Object.assign(document.createElement("img"), { className: "avatar", alt: "", loading: "lazy", width: 28, height: 28 });
    img.src = `https://avatars.githubusercontent.com/${r.full_name.split("/")[0]}?s=56`;
    const a = Object.assign(document.createElement("a"), { href: `https://github.com/${r.full_name}`, target: "_blank", rel: "noopener", textContent: r.full_name });
    a.addEventListener("click", engaged);
    const meta = Object.assign(document.createElement("span"), { className: "hint" });
    head.append(img, a, meta);
    const desc = Object.assign(document.createElement("p"), { className: "shared-desc" });
    li.append(head, desc);
    if (r.note) li.append(Object.assign(document.createElement("p"), { className: "note-text", textContent: `💬 ${s.from || "Note"}: ${r.note}` }));
    const actions = document.createElement("div");
    actions.className = "saved-actions";
    const save = Object.assign(document.createElement("button"), { type: "button", className: "ghost small" });
    const sync = () => {
      const on = !!state.saved[r.full_name];
      save.textContent = on ? "★ Saved" : "☆ Save";
      save.classList.toggle("on", on);
    };
    sync();
    save.onclick = () => {
      if (state.saved[r.full_name]) delete state.saved[r.full_name];
      else saveShared(r);
      persist();
      renderSaved();
      sync();
    };
    const read = Object.assign(document.createElement("button"), { type: "button", className: "ghost small", textContent: "📖 Read" });
    read.onclick = () => openReadme({ full_name: r.full_name });
    actions.append(save, read);
    li.append(actions);
    ul.append(li);

    const fill = () => {
      meta.textContent = r.loaded ? [`★ ${fmt.format(r.stars)}`, r.language].filter(Boolean).join(" · ") : "";
      desc.textContent = r.missing ? "Couldn't find this repo. It may be private, renamed or deleted."
        : r.loaded ? r.description : "Loading details…";
      desc.hidden = !desc.textContent;
      desc.classList.toggle("loading", !r.loaded && !r.missing);
    };
    rows.set(r, fill);
    fill();
  }
  const all = $("#sharedSaveAll");
  all.disabled = !s.repos.length;
  all.textContent = "⭐ Save all to my lists";
  all.onclick = saveAllIncoming;
  loadSharedDetails(s, rows);
}

function saveAllIncoming() {
  const s = incoming;
  const list = createList(`${s.emoji} ${s.name}`);
  const found = s.repos.filter((r) => !r.missing); // don't file repos that no longer exist
  for (const r of found) saveShared(r, list.id);
  persist();
  renderSaved();
  const skipped = s.repos.length - found.length;
  const btn = $("#sharedSaveAll");
  btn.textContent = `✓ Saved to “${list.emoji} ${list.name}”. Open it`;
  if (skipped) $("#sharedNotice").textContent = `${skipped} repo${skipped === 1 ? " wasn't" : "s weren't"} saved because ${skipped === 1 ? "it" : "they"} couldn't be found.`, $("#sharedNotice").hidden = false;
  btn.onclick = () => {
    closeIncoming();
    state.savedView = list.id;
    renderSaved();
    $("#savedDrawer").hidden = false;
  };
  document.querySelectorAll("#sharedList .save").forEach((b) => b.isConnected && b.classList.add("on"));
}

function closeIncoming() {
  $("#sharedDialog").close();
}

async function checkIncomingShare() {
  const hash = location.hash;
  const legacy = hash.startsWith("#share=");
  if (!legacy && !hash.startsWith("#l=")) return;
  history.replaceState(null, "", location.pathname + location.search); // tidy the address bar
  try {
    incoming = legacy ? await parseLegacyShare(hash.slice(7)) : parseShare(hash);
  } catch {
    setStatus("That shared link looks broken or incomplete. Ask your friend to send it again.", "error");
    return;
  }
  renderIncoming();
  $("#sharedDialog").showModal();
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

  const drawer = $("#savedDrawer");
  $("#savedBtn").onclick = () => { drawer.hidden = false; $("#closeSaved").focus(); };
  $("#closeSaved").onclick = () => { drawer.hidden = true; openPickers.clear(); };
  drawer.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.target.closest("form, textarea")) $("#closeSaved").click();
  });
  $("#savedSort").value = state.savedSort;
  $("#savedSort").onchange = (e) => { state.savedSort = e.target.value; persist(); renderSaved(); };
  $("#savedSearch").oninput = (e) => { state.savedQuery = e.target.value; renderSaved(); };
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

  $("#shareCopy").onclick = shareCopy;
  for (const id of ["#shareFrom", "#shareMessage", "#shareNotes"]) $(id).addEventListener("input", refreshSharePreview);
  $("#shareLink").addEventListener("focus", (e) => e.target.select());
  $("#shareNative").onclick = shareNative;
  $("#sharedClose").onclick = closeIncoming;
  $("#sharedBrowse").onclick = closeIncoming;
  window.addEventListener("hashchange", checkIncomingShare);
  checkIncomingShare();

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea, dialog")) return;
    if (e.key === "s") surprise();
  });
}

init();
