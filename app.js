import { INTERESTS, VIBES } from "./interests.js";

const HAND_SIZE = 9;
const MAX_WORLDS_PER_HAND = 4; // keeps us under GitHub's unauthenticated search limit
const CACHE_MS = 10 * 60 * 1000;

const $ = (sel) => document.querySelector(sel);
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) { localStorage.setItem(key, JSON.stringify(value)); },
};

const state = {
  custom: store.get("rr.custom", []),          // [{id,label,emoji,color,topics}]
  selected: new Set(store.get("rr.selected", ["genart", "retro", "cli"])),
  vibe: store.get("rr.vibe", "gems"),
  language: store.get("rr.language", ""),
  hideSeen: store.get("rr.hideSeen", true),
  saved: store.get("rr.saved", {}),            // full_name -> repo summary
  seen: new Set(store.get("rr.seen", [])),
  token: store.get("rr.token", ""),
  pool: [],                                    // fetched but not yet dealt
  busy: false,
};

const allWorlds = () => [...INTERESTS, ...state.custom];
const worldById = (id) => allWorlds().find((w) => w.id === id);

function persist() {
  store.set("rr.custom", state.custom);
  store.set("rr.selected", [...state.selected]);
  store.set("rr.vibe", state.vibe);
  store.set("rr.language", state.language);
  store.set("rr.hideSeen", state.hideSeen);
  store.set("rr.saved", state.saved);
  store.set("rr.seen", [...state.seen].slice(-3000));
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
  let page = 1 + Math.floor(Math.random() * maxPage);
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

// Round-robin across worlds so one busy topic can't take over the hand.
function interleave(groups) {
  const out = [];
  const queues = groups.map((g) => shuffle([...g]));
  while (queues.some((q) => q.length)) {
    for (const q of queues) if (q.length) out.push(q.shift());
  }
  return out;
}

async function fillPool() {
  const vibe = VIBES.find((v) => v.id === state.vibe) || VIBES[0];
  let worlds = [...state.selected].map(worldById).filter(Boolean);
  if (!worlds.length) throw new Error("Pick at least one world above.");
  worlds = shuffle(worlds).slice(0, MAX_WORLDS_PER_HAND);

  const results = await Promise.allSettled(worlds.map((w) => searchWorld(w, vibe)));
  const rateLimited = results.find((r) => r.status === "rejected" && r.reason instanceof RateLimitError);
  const groups = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
  if (!groups.length && rateLimited) throw rateLimited.reason;
  if (!groups.length) throw results.find((r) => r.status === "rejected")?.reason || new Error("Nothing came back.");

  const already = new Set([...state.pool.map((c) => c.full_name)]);
  const fresh = interleave(groups).filter((c) => {
    if (already.has(c.full_name)) return false;
    already.add(c.full_name);
    return !(state.hideSeen && state.seen.has(c.full_name));
  });
  state.pool.push(...fresh);
  return { fresh: fresh.length, rateLimited: !!rateLimited };
}

// ---------- Rendering ----------

function renderInterests() {
  const wrap = $("#interests");
  wrap.replaceChildren();
  for (const w of allWorlds()) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.style.setProperty("--c", w.color);
    b.setAttribute("aria-pressed", state.selected.has(w.id));
    b.title = w.topics.map((t) => `#${t}`).join("  ");
    b.textContent = `${w.emoji} ${w.label}`;
    b.onclick = () => {
      state.selected.has(w.id) ? state.selected.delete(w.id) : state.selected.add(w.id);
      state.pool = [];
      persist();
      renderInterests();
    };
    if (w.custom) {
      const x = document.createElement("span");
      x.className = "chip-x";
      x.textContent = "✕";
      x.title = "Remove";
      x.onclick = (e) => {
        e.stopPropagation();
        state.custom = state.custom.filter((c) => c.id !== w.id);
        state.selected.delete(w.id);
        persist();
        renderInterests();
      };
      b.append(x);
    }
    wrap.append(b);
  }
}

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
      state.pool = [];
      persist();
      renderVibes();
    };
    wrap.append(b);
  }
}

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
  const world = worldById(c.world) || { color: "#888", emoji: "🔎", label: c.via };
  node.style.setProperty("--c", world.color);
  node.style.animationDelay = `${animateIndex * 45}ms`;
  node.querySelector(".avatar").src = `${c.avatar}${c.avatar.includes("?") ? "&" : "?"}s=72`;
  const a = node.querySelector(".name");
  a.href = c.url;
  a.textContent = c.name;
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
    s.onclick = () => addCustomTopic(t);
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
    else state.saved[c.full_name] = { ...c, savedAt: Date.now() };
    persist();
    syncSave();
    renderSaved();
  };
  node.querySelector(".peek").onclick = () => openReadme(c);
  node.querySelector(".skip").onclick = () => {
    node.classList.add("gone");
    node.addEventListener("animationend", () => node.remove(), { once: true });
  };
  return node;
}

function setStatus(msg, kind = "") {
  const s = $("#status");
  s.textContent = msg;
  s.dataset.kind = kind;
}

async function deal({ fresh = true } = {}) {
  if (state.busy) return;
  state.busy = true;
  $("#exploreBtn").disabled = $("#moreBtn").disabled = $("#surpriseBtn").disabled = true;
  if (fresh) state.pool = [];
  setStatus("Roaming…");
  const feed = $("#feed");
  try {
    let note = "";
    if (state.pool.length < HAND_SIZE) {
      const { rateLimited } = await fillPool();
      if (rateLimited) note = " (some worlds were skipped: rate limit)";
    }
    const hand = state.pool.splice(0, HAND_SIZE);
    feed.replaceChildren();
    if (!hand.length) {
      setStatus("Nothing new here. Try another vibe, a different language, or more worlds.", "warn");
    } else {
      hand.forEach((c, i) => {
        state.seen.add(c.full_name);
        feed.append(cardEl(c, { animateIndex: i }));
      });
      persist();
      setStatus(`${hand.length} repos dealt${note}.`, note ? "warn" : "");
      feed.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    $("#moreBtn").hidden = !hand.length;
  } catch (err) {
    setStatus(err.message, "error");
  } finally {
    state.busy = false;
    $("#exploreBtn").disabled = $("#moreBtn").disabled = $("#surpriseBtn").disabled = false;
  }
}

function surprise() {
  const worlds = shuffle(allWorlds().map((w) => w.id)).slice(0, 1 + Math.floor(Math.random() * 3));
  state.selected = new Set(worlds);
  state.vibe = pick(VIBES).id;
  state.language = "";
  $("#language").value = "";
  persist();
  renderInterests();
  renderVibes();
  deal();
}

function addCustomTopic(raw) {
  const topic = raw.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
  if (!topic) return;
  const id = `custom:${topic}`;
  if (!worldById(id)) {
    const palette = ["#ff6b9d", "#a78bfa", "#34d399", "#fbbf24", "#60a5fa", "#f97316", "#22d3ee", "#e879f9"];
    state.custom.push({ id, label: topic, emoji: "🏷️", color: pick(palette), topics: [topic], custom: true });
  }
  state.selected.add(id);
  state.pool = [];
  persist();
  renderInterests();
  setStatus(`Added #${topic}. Hit "Show me" to roam it.`);
}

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
      <base href="https://raw.githubusercontent.com/${c.full_name}/HEAD/" target="_blank">
      <style>body{font:15px/1.6 system-ui,sans-serif;color:#e7e9f3;background:#151827;margin:0;padding:4px 8px}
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

function init() {
  renderInterests();
  renderVibes();
  renderSaved();
  $("#language").value = state.language;
  $("#hideSeen").checked = state.hideSeen;

  $("#language").onchange = (e) => { state.language = e.target.value; state.pool = []; persist(); };
  $("#hideSeen").onchange = (e) => { state.hideSeen = e.target.checked; state.pool = []; persist(); };
  $("#exploreBtn").onclick = () => deal({ fresh: true });
  $("#moreBtn").onclick = () => deal({ fresh: false });
  $("#surpriseBtn").onclick = surprise;
  $("#customForm").onsubmit = (e) => {
    e.preventDefault();
    addCustomTopic($("#customTopic").value);
    $("#customTopic").value = "";
  };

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
  $("#settingsBtn").onclick = () => { $("#token").value = state.token; dlg.showModal(); };
  dlg.addEventListener("close", () => {
    if (dlg.returnValue === "save") state.token = $("#token").value.trim();
    if (dlg.returnValue === "clear") state.token = "";
    store.set("rr.token", state.token);
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input, select, textarea, dialog")) return;
    if (e.key === "n") deal({ fresh: false });
    if (e.key === "s") surprise();
  });
}

init();
