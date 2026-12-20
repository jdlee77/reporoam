# 🧭 RepoRoam

Explore GitHub by what you're into. Scroll as long as you like, and RepoRoam will nudge you if you stop actually reading.

## How it works

1. **Pick your worlds.** These are interests like Generative Art, Retro Computing or Terminal Tools. Each world covers several GitHub topics, and every batch draws on a random one, so the same world shows you something different each time. Type any GitHub topic to add it as a world, or click a `#topic` on a card.
2. **Make the worlds yours.** Click **✏️ Edit worlds** to rename a world, change its emoji or color, add or remove its topics, delete worlds you're not into, or make new ones. Changes save in your browser. **Restore default worlds** brings back any built-in ones you deleted.
3. **Choose a vibe.**
   - 💎 **Hidden gems**: 30–800 stars, updated in the last 4 months
   - 🌱 **Fresh this month**: created in the last 30 days and already getting stars
   - 🏛️ **Classics**: 3k+ stars
   - 🎲 **Wildcard**: a random star range and a random page
4. **Start roaming.** Repos load as you scroll, mixed evenly across your worlds. On each card you can ☆ Save it, 📖 Peek at the README without leaving the page, or ✕ toss it.

### The doom-scroll guard

Scrolling is endless, but mindless scrolling isn't the point. If you scroll for **10 minutes** without opening, saving or peeking at a single repo, RepoRoam pauses and checks in. From there you can look at your saved repos, take a break, or keep going. Only time spent actively scrolling counts: a background tab or time spent reading a README doesn't. You can change the 10 minutes in ⚙️ Settings.

Repos you've already been shown are hidden by default, so everything is new. Saved repos go in the ⭐ drawer, where you can copy them all as a Markdown list.

Keyboard shortcut: `s` is Surprise me.

### Organizing and sharing saved repos

- **Lists.** You start with 🧪 To try, ❤️ Favorites and 📚 Learn from, and can make, rename and delete your own. A repo can be in several lists. When you save a repo in the feed, the card offers one-tap "Add to a list".
- **Notes, search and sorting.** Add a personal note to any saved repo. The ⭐ drawer has tabs for each list (plus 📥 Unsorted), a search that covers names, descriptions, topics and notes, and sorting by saved date, stars, name or last update.
- **Share a list with friends.** Open a list in the drawer and tap **📤 Share**. You can add your name and a message, and choose whether to include your notes. On phones this opens the share sheet; anywhere else, copy the link. When a friend opens it, they see the list and can save single repos or **Save all**, which creates the same list in their RepoRoam.

  There's no server. The link holds only the list name, the repo names and your optional name, message and notes, as a short readable address in the `#` fragment, which browsers never send to any server. For example:

  ```
  https://example.com/reporoam/#l=Terminal+tools&e=2328-fe0f&by=Sam&r=neovim/neovim,junegunn/fzf,sharkdp/bat
  ```

  Descriptions, stars and languages aren't in the link. Your friend's app looks them up from GitHub when the list opens, so a list of a dozen repos is only a couple hundred characters. Notes are left out by default because they make links longer. Links from the first version of sharing still open.

## Run it

No build step and no dependencies. It's plain HTML, CSS and JS modules:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

To host it for free, turn on **GitHub Pages** for this repo (Settings → Pages → deploy from branch).

## Rate limits

The app calls the GitHub API straight from your browser. Without a token, GitHub allows about 10 searches a minute, and each load uses up to 4 of them (one for each world) while bringing back enough repos for several screens. Results are cached for 10 minutes. If you hit the limit, add a fine-grained personal access token under ⚙️ Settings; it needs no permissions beyond public read access. The token stays in your browser's local storage and is sent only to `api.github.com`.

## Make it yours

The starting worlds and the vibes live in [`interests.js`](interests.js). Each person can also edit their own worlds in the app.
