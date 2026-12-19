# 🧭 RepoRoam

Explore GitHub by what you're into, a handful of repos at a time, without the doom scrolling.

## How it works

1. **Pick your worlds.** These are interests like Generative Art, Retro Computing or Terminal Tools. Each world covers several GitHub topics, and every hand draws on a random one, so the same world shows you something different each time. You can also add any GitHub topic as a world of your own, or click a `#topic` on a card to add it.
2. **Choose a vibe.**
   - 💎 **Hidden gems**: 30–800 stars, updated in the last 4 months
   - 🌱 **Fresh this month**: created in the last 30 days and already getting stars
   - 🏛️ **Classics**: 3k+ stars
   - 🎲 **Wildcard**: a random star range and a random page
3. **Deal a hand.** You get 9 cards, mixed evenly across your worlds. On each card you can ☆ Save it, 📖 Peek at the README without leaving the page, or ✕ toss it.

Repos you've already been shown are hidden by default, so every hand is new. Saved repos go in the ⭐ drawer, where you can copy them all as a Markdown list.

Keyboard shortcuts: `n` deals the next hand, `s` is Surprise me.

## Run it

No build step and no dependencies. It's plain HTML, CSS and JS modules:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

To host it for free, turn on **GitHub Pages** for this repo (Settings → Pages → deploy from branch).

## Rate limits

The app calls the GitHub API straight from your browser. Without a token, GitHub allows about 10 searches a minute, and each hand uses up to 4 (one for each world). Results are cached for 10 minutes. If you hit the limit, add a fine-grained personal access token under ⚙️ Settings; it needs no permissions beyond public read access. The token stays in your browser's local storage and is sent only to `api.github.com`.

## Make it yours

The worlds and vibes live in [`interests.js`](interests.js). Add a world with an emoji, a color and a list of topics.
