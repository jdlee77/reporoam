// Interest "worlds". Each one maps to a handful of GitHub topics.
// Every fetch picks one topic at random, so the same world feels different each visit.
// These are only the starting set: people can add, edit and delete worlds in the app.
export const DEFAULT_WORLDS = [
  { id: "genart", label: "Generative Art", emoji: "🎨", color: "#ff6b9d",
    topics: ["generative-art", "creative-coding", "p5js", "shaders", "glsl", "procedural-generation"] },
  { id: "music", label: "Music & Audio", emoji: "🎧", color: "#a78bfa",
    topics: ["music", "synthesizer", "audio", "midi", "music-generation", "dsp"] },
  { id: "games", label: "Indie Games", emoji: "🕹️", color: "#34d399",
    topics: ["game-development", "gamedev", "pico-8", "godot", "roguelike", "game-engine"] },
  { id: "retro", label: "Retro Computing", emoji: "📼", color: "#fbbf24",
    topics: ["retrocomputing", "emulator", "6502", "commodore-64", "gameboy", "pixel-art"] },
  { id: "ai", label: "AI Tinkering", emoji: "🤖", color: "#60a5fa",
    topics: ["llm", "ai-agents", "machine-learning", "stable-diffusion", "local-llm", "rag"] },
  { id: "selfhost", label: "Self-Hosted", emoji: "🏠", color: "#f97316",
    topics: ["self-hosted", "selfhosted", "homelab", "home-assistant", "docker-compose"] },
  { id: "cli", label: "Terminal Tools", emoji: "⌨️", color: "#22d3ee",
    topics: ["cli", "terminal", "tui", "command-line-tool", "dotfiles", "neovim"] },
  { id: "dataviz", label: "Data Viz", emoji: "📊", color: "#e879f9",
    topics: ["data-visualization", "d3", "charts", "dataviz", "maps", "gis"] },
  { id: "maker", label: "Maker & Hardware", emoji: "🔧", color: "#f43f5e",
    topics: ["arduino", "esp32", "raspberry-pi", "3d-printing", "keyboard", "iot"] },
  { id: "web", label: "Weird Web", emoji: "🌐", color: "#4ade80",
    topics: ["webgl", "threejs", "css-art", "web-components", "canvas", "animation"] },
  { id: "learn", label: "Learn Stuff", emoji: "📚", color: "#facc15",
    topics: ["awesome-list", "tutorial", "learning", "interview-preparation", "free-programming-books", "roadmap"] },
  { id: "science", label: "Science & Space", emoji: "🔭", color: "#818cf8",
    topics: ["astronomy", "physics", "bioinformatics", "space", "simulation", "climate"] },
  { id: "productivity", label: "Personal Tools", emoji: "🗂️", color: "#2dd4bf",
    topics: ["productivity", "note-taking", "obsidian", "knowledge-management", "pkm", "markdown"] },
  { id: "privacy", label: "Privacy & Security", emoji: "🔐", color: "#94a3b8",
    topics: ["privacy", "security", "encryption", "osint", "ctf", "pentesting"] },
];

// "Vibes" change what kind of repo you get back for the same interest.
export const VIBES = [
  { id: "gems", label: "Hidden gems", emoji: "💎",
    hint: "Under-the-radar repos that are still alive",
    qualifiers: () => `stars:30..800 pushed:>${daysAgo(120)}`, sort: "updated" },
  { id: "fresh", label: "Fresh this month", emoji: "🌱",
    hint: "Brand new repos already getting attention",
    qualifiers: () => `created:>${daysAgo(30)} stars:>5`, sort: "stars" },
  { id: "classics", label: "Classics", emoji: "🏛️",
    hint: "The heavyweights everyone should know",
    qualifiers: () => `stars:>3000`, sort: "stars" },
  { id: "wild", label: "Wildcard", emoji: "🎲",
    hint: "Random star range, random page. Anything goes.",
    qualifiers: () => {
      const ranges = ["10..50", "50..200", "200..1000", "1000..5000", ">5000"];
      return `stars:${ranges[Math.floor(Math.random() * ranges.length)]}`;
    }, sort: null },
];

function daysAgo(n) {
  const d = new Date(Date.now() - n * 864e5);
  return d.toISOString().slice(0, 10);
}
