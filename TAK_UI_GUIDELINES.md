# TAK Community UI Guidelines

**Status:** Draft v0.1 · **Owners:** Community UI Working Group · **Applies to:** ATAK plugins, WinTAK plugins, iTAK extensions, WebTAK/browser tools, and standalone companion apps

This document defines one shared look and feel for the apps our community builds around TAK. Each app keeps its own purpose. The goal is that an operator who knows the core TAK client, or any one of our apps, can pick up another under stress, at night, with gloves on, and not have to learn a new visual language.

> **How to use this document**
> - **Building a new app:** read sections 1–4, then use the tokens in section 5 and the components in section 8.
> - **Reviewing a PR:** use the checklist in section 14.
> - **Proposing a change:** follow the process in section 13. Don't fork the tokens.

---

## Table of contents

1. [Why consistency matters here](#1-why-consistency-matters-here)
2. [How we stay consistent](#2-how-we-stay-consistent)
3. [Design principles](#3-design-principles)
4. [Conformance levels](#4-conformance-levels)
5. [Design tokens](#5-design-tokens)
6. [Themes: Day, Night, NVG](#6-themes-day-night-nvg)
7. [Layout and the map-first shell](#7-layout-and-the-map-first-shell)
8. [Components](#8-components)
9. [Iconography and symbology](#9-iconography-and-symbology)
10. [Data formatting](#10-data-formatting)
11. [Interaction, input and field conditions](#11-interaction-input-and-field-conditions)
12. [Writing and terminology](#12-writing-and-terminology)
13. [Governance and change process](#13-governance-and-change-process)
14. [Review checklist](#14-review-checklist)
15. [Platform notes](#15-platform-notes)
16. [Appendix: token files](#appendix-a-token-files)

---

## 1. Why consistency matters here

TAK apps are used during real operations. A mismatched UI costs more than looks:

- **Muscle memory breaks.** If "close panel" sits top-right in one plugin and bottom-left in another, operators will tap the wrong control.
- **Colors carry meaning.** Blue, red, green and yellow are *affiliation* colors on the map. A red "Save" button next to a hostile track is a mistake waiting to happen.
- **Night discipline.** One plugin with a bright white dialog can wreck dark adaptation or give away a position.
- **Training load.** Every new pattern is one more thing to teach.

**The rule underneath everything else:** *the core TAK client sets the conventions. Our apps extend them and never compete with them.*

---

## 2. How we stay consistent

You can't get consistency from a document alone. We use five mechanisms together:

| # | Mechanism | What it is | Why it works |
|---|-----------|------------|--------------|
| 1 | **One token source** | A single `tak-ui-tokens` package (JSON) that generates Android XML, CSS variables, C#/XAML resources and Swift constants | Apps consume values instead of retyping them, so a change is made in one place |
| 2 | **Shared component kits** | Thin per-platform libraries (`tak-ui-android`, `tak-ui-web`, `tak-ui-wpf`, `tak-ui-ios`) built only on the tokens | Teams reuse a reviewed button rather than reinventing it |
| 3 | **Reference app** | A small "kitchen sink" app per platform showing every component in all three themes | Gives designers, developers and reviewers one place to check against |
| 4 | **Conformance levels** | Bronze / Silver / Gold (section 4) | Teams can adopt in steps, and users know what to expect |
| 5 | **Review checklist + CI lint** | The section 14 checklist in PR templates, plus lint rules that flag hard-coded colors and sizes | Catches drift before release |

### Recommended repository layout

```
tak-ui/
├── tokens/                 # source of truth (JSON, W3C design-tokens format)
│   ├── core.json           # spacing, radius, type scale, motion
│   ├── color.day.json
│   ├── color.night.json
│   ├── color.nvg.json
│   └── affiliation.json    # reserved symbology colors (read-only)
├── build/                  # Style Dictionary (or similar) config
├── dist/                   # generated: android/, css/, xaml/, swift/
├── kits/
│   ├── android/
│   ├── web/
│   ├── wpf/
│   └── ios/
├── reference-apps/
├── icons/                  # shared SVG source + export scripts
├── docs/
│   └── TAK_UI_GUIDELINES.md  # this file
└── CHANGELOG.md
```

**Hard rule:** app code must not contain raw hex colors, pixel sizes or font names. Use tokens.

---

## 3. Design principles

1. **The map is the mission.** UI exists to support the map. Panels slide in, do their job and get out of the way. Never cover the map without a reason.
2. **Glanceable over pretty.** An operator should get the key fact in under a second. Put status, numbers and alerts first and decoration last.
3. **Meaning before color.** Never use color alone to carry meaning. Pair it with an icon, a shape or a label.
4. **Dark by default.** Design for night first. Day mode is a variant of night, not the other way round.
5. **Big, forgiving targets.** Assume gloves, vibration, rain and a moving vehicle.
6. **Degrade gracefully.** Show stale data, lost connections and partial results clearly. Never show a blank screen.
7. **Familiar beats novel.** If the core client already has a pattern, copy it. Only invent a pattern when nothing fits, and then propose it upstream (section 13).
8. **Respect the operator's attention.** No unnecessary animations, sounds or pop-ups. Interrupt only for things that need action.

---

## 4. Conformance levels

| Level | Requirements | Typical use |
|-------|--------------|-------------|
| 🥉 **Bronze** | Uses the color tokens; supports Night mode; never uses affiliation colors outside symbology; touch targets ≥ 48 dp | Prototypes, internal tools |
| 🥈 **Silver** | Bronze, plus: uses the shared component kit; type scale; standard panel layout; coordinate and time formats from section 10; passes contrast checks | Fielded plugins |
| 🥇 **Gold** | Silver, plus: NVG mode; glove mode; full keyboard/D-pad navigation; offline/stale states for every data view; reference-app parity screenshots; localization-ready strings | Flagship or widely distributed apps |

Put your app's level in its README with a badge, e.g. `TAK-UI: Silver (tokens v1.2)`.

---

## 5. Design tokens

Tokens are named design decisions. Use the **semantic** names (e.g. `color.surface.raised`) in app code, never the raw palette names (e.g. `gray.800`). That way the same code works in every theme.

### 5.1 Color: semantic roles

| Token | Purpose |
|-------|---------|
| `color.bg.map-overlay` | Translucent backing behind text drawn on the map |
| `color.surface.base` | Panel background |
| `color.surface.raised` | Cards, list rows, input fields |
| `color.surface.sunken` | Wells, code/log areas |
| `color.border.default` | Dividers, input outlines |
| `color.border.focus` | Keyboard/D-pad focus ring |
| `color.text.primary` | Main text |
| `color.text.secondary` | Labels, metadata |
| `color.text.disabled` | Disabled text |
| `color.accent` | Primary actions, selection, active tool |
| `color.on-accent` | Text and icons on the accent color |
| `color.status.ok` | Connected, healthy, complete |
| `color.status.caution` | Degraded, stale, needs attention |
| `color.status.alert` | Failure, emergency, destructive actions |
| `color.status.info` | Neutral notices |

### 5.2 Reserved colors: affiliation (do not repurpose)

These belong to the map symbology (MIL-STD-2525 / APP-6) and are **reserved**. Don't use them for buttons, branding, charts or status. The values below are the common 2525 fill colors; check them against the symbology edition and renderer your community targets, and use the renderer's output for anything drawn on the map.

| Affiliation | Token | Fill (light) | Fill (medium) | Frame shape |
|-------------|-------|--------------|---------------|-------------|
| Friend | `affiliation.friend` | `#80E0FF` | `#00A8DC` | Rectangle |
| Hostile | `affiliation.hostile` | `#FF8080` | `#FF3031` | Diamond |
| Neutral | `affiliation.neutral` | `#AAFFAA` | `#00E200` | Square |
| Unknown | `affiliation.unknown` | `#FFFF80` | `#FFFF00` | Quatrefoil |

> **Why it matters:** `color.status.alert` is deliberately a *different* red from `affiliation.hostile`, and the accent color is not friendly blue. Operators must never have to wonder whether something red is an enemy or an error.

### 5.3 Typography

| Token | Size (sp/px) | Line height | Weight | Use |
|-------|--------------|-------------|--------|-----|
| `type.display` | 24 | 32 | 600 | Rare: big readouts (range, ETA) |
| `type.title` | 18 | 24 | 600 | Panel titles |
| `type.subtitle` | 16 | 22 | 600 | Section headers |
| `type.body` | 15 | 21 | 400 | Default text |
| `type.label` | 13 | 18 | 500 | Field labels, buttons |
| `type.caption` | 12 | 16 | 400 | Metadata, timestamps |
| `type.mono` | 14 | 20 | 500 | Coordinates, DTG, callsigns, frequencies |

- **Families:** system UI font for text (Roboto on Android, Segoe UI on Windows, SF on iOS, `system-ui` on web). Use a **monospaced** font with a slashed or dotted zero for anything an operator might read aloud or copy: coordinates, grid references, frequencies, IDs.
- **Minimum size:** 12 sp. Nothing smaller, ever.
- **Respect system font scaling.** Layouts must survive 130% without clipping.
- Use **tabular (fixed-width) numerals** in any value that updates live, so it doesn't jitter.

### 5.4 Spacing, size and shape

| Token | Value | Notes |
|-------|-------|-------|
| `space.1` | 4 | |
| `space.2` | 8 | Default gap inside components |
| `space.3` | 12 | |
| `space.4` | 16 | Default panel padding |
| `space.6` | 24 | Section gap |
| `space.8` | 32 | |
| `size.target.min` | 48 | Minimum touch target (dp/px) |
| `size.target.glove` | 64 | Touch target in glove mode |
| `size.icon.sm` / `md` / `lg` | 16 / 24 / 32 | |
| `radius.sm` | 4 | Inputs, chips |
| `radius.md` | 8 | Cards, buttons |
| `radius.lg` | 12 | Panels, sheets |
| `border.width` | 1 | 2 for focus rings |

### 5.5 Elevation and motion

- **Elevation:** at most three levels (base, raised, overlay). In Night and NVG modes, show elevation by changing surface color, not with shadows, which are invisible in the dark.
- **Motion:** `motion.fast` 120 ms, `motion.base` 200 ms, standard ease-out. Panels slide; nothing bounces. Honor the OS "reduce motion" setting and **turn all non-essential motion off in NVG mode**.

---

## 6. Themes: Day, Night, NVG

Every Silver or Gold app ships all required themes and follows the host client's current mode. Never make the user switch modes separately in each app.

| Theme | When | Characteristics |
|-------|------|-----------------|
| **Night (default)** | General use, low light | Dark neutral surfaces, muted accent, text ≥ 4.5:1 contrast without glare |
| **Day** | Bright sunlight | Light or high-contrast surfaces, bolder borders, contrast ≥ 7:1 for primary text |
| **NVG / Red-light** (Gold) | Night-vision devices, light discipline | Near-black background; content in one dim hue (deep red or green to match unit SOP); no white; no gradients or animation; brightness capped |

### 6.1 Reference palette (starting point)

Tune these to match the core client you ship alongside. Only the *roles* are fixed.

| Role | Night | Day | NVG (red) |
|------|-------|-----|-----------|
| `surface.base` | `#14171A` | `#F4F5F7` | `#000000` |
| `surface.raised` | `#1E2328` | `#FFFFFF` | `#0A0000` |
| `text.primary` | `#E6E8EB` | `#111418` | `#B30000` |
| `text.secondary` | `#9AA3AD` | `#4A525C` | `#660000` |
| `border.default` | `#2E353D` | `#C9CED6` | `#330000` |
| `accent` | `#F2A900` (amber) | `#B37A00` | `#B30000` |
| `status.ok` | `#3DBE7A` | `#1F8A52` | `#990000` + icon |
| `status.caution` | `#E8C547` | `#8F6F00` | `#990000` + icon |
| `status.alert` | `#E5484D` | `#C62828` | `#CC0000` + icon |

> In NVG mode, status relies **entirely** on icon and text, since every color is the same hue. This is why principle 3 exists.

---

## 7. Layout and the map-first shell

### 7.1 Regions

```
┌──────────────────────────────────────────────┬──────────────────┐
│ [Classification / status banner — optional]  │                  │
├──────────────────────────────────────────────┤                  │
│                                              │   SIDE PANEL     │
│                    MAP                       │   (tool UI)      │
│                                              │                  │
│   ┌─────────┐                                │  Title      ✕    │
│   │ Overlay │  (HUD readouts, top-left)      │  ─────────────   │
│   └─────────┘                                │  content         │
│                                              │                  │
│                      [ toast / snackbar ]    │  [Primary act.]  │
└──────────────────────────────────────────────┴──────────────────┘
```

- **Side panel** is the standard home for plugin UI. On wide screens and landscape it opens on the trailing (right) edge; on phones in portrait it opens as a bottom sheet. Support the host's **one-third, half and full** widths, and keep the map interactive whenever the panel is less than full width.
- **Panel header:** title at the leading edge, close (✕) at the trailing edge, optional back arrow before the title. The same position in every app.
- **Primary action** sits at the bottom of the panel, full width, reachable by the thumb.
- **HUD overlays** (readouts drawn over the map) go at the top-leading corner, sit on `color.bg.map-overlay`, and never cover the host client's own controls.
- **Never** draw over the host's toolbar, compass, scale bar or self-marker.

### 7.2 Breakpoints

| Name | Width | Panel behavior |
|------|-------|----------------|
| `compact` | < 600 | Bottom sheet; peek height 30% |
| `medium` | 600–1023 | Side panel, ⅓ default |
| `expanded` | ≥ 1024 | Side panel, ⅓ default, ½ optional; may pin |

---

## 8. Components

Use the shared kit. If it lacks something, build it from tokens and propose it upstream.

| Component | Rules |
|-----------|-------|
| **Button: primary** | Fill `accent`, text `on-accent`. **One per view.** |
| **Button: secondary** | Outline `border.default`, text `text.primary` |
| **Button: destructive** | `status.alert`. Needs confirmation (hold-to-confirm or a dialog) for anything you can't undo |
| **Icon button** | Icon plus tooltip or long-press label; the hit area is always ≥ `size.target.min` even if the icon is 24 |
| **Toggle / switch** | Label on the leading side, switch on the trailing side; the state is readable without color ("ON"/"OFF" or a check) |
| **List row** | 56 dp min height; leading icon, title, secondary line, trailing meta or chevron. Swipe actions are optional and must have a visible alternative |
| **Card** | `surface.raised`, `radius.md`, no shadow in Night/NVG |
| **Text input** | Label above the field, not placeholder-only. Show the unit inside the field ("m", "km/h"). Validate on blur, not on every keystroke |
| **Coordinate field** | Monospace font; accepts MGRS, DD, DMS and UTM; shows the parsed result live ("→ 38S MB 12345 67890"); one tap to copy |
| **Dialog** | Only for decisions that block. Title as a question, two actions at most, the safe action on the leading side, the destructive one trailing and colored `status.alert` |
| **Toast / snackbar** | Bottom center, 4 s, one line, optional single action ("Undo"). Never for errors that need action |
| **Alert banner** | Top of the panel, persists until resolved; for lost connection, stale data, emergency |
| **Empty state** | Icon + one sentence on what's missing + one action. Never a blank panel |
| **Loading** | Skeleton rows for lists; a spinner only for actions under 2 s; show progress text for anything longer ("Syncing 12 of 40 packages") |
| **Radial / context menu** | When your app adds actions to a map item, add them to the host's radial or context menu rather than opening your own pop-up |

### Component states

Every interactive component must define: **default, pressed, focused, selected, disabled, loading, error**. Focus is always a visible 2 px `border.focus` ring, and it must never be hidden.

---

## 9. Iconography and symbology

- **Style:** outlined, 2 px stroke at 24 px, rounded joins, on a 24 × 24 grid with 2 px padding. Filled variants only to show "selected/active".
- **Source:** the shared `icons/` set first. If you add an icon, submit the SVG upstream.
- **Map symbology:** use the host's renderer (MIL-STD-2525 / APP-6) for anything that represents a unit, track or point. Don't draw custom shapes that could be mistaken for a 2525 frame.
- **App icon / launcher icon:** your own glyph, centered inside the shared rounded-square plate in `surface.raised` with an `accent` keyline. Each app stays recognizable while the family still looks like one set.
- **No emoji** in operational UI. They render differently on each platform and can't be themed for NVG.

---

## 10. Data formatting

Formatting must be identical across apps. Operators read these values aloud over the radio.

| Data | Default | Alternatives (user setting) | Example |
|------|---------|-----------------------------|---------|
| **Position** | Follow host setting; MGRS if none | DD, DMS, UTM | `38S MB 12345 67890` |
| **MGRS precision** | 10-digit (1 m) | 8 / 6 digit | spaces between zone, square, easting, northing |
| **Decimal degrees** | 5 decimals, signed | N/S/E/W suffix | `34.05223, -118.24368` |
| **Time** | 24-hour, Zulu, with zone letter | Local with offset | `141530Z` (DTG) or `14:15:30Z` |
| **Date-time group** | `DDHHMMZ MON YY` | ISO 8601 for exports | `141530Z DEC 26` |
| **Distance** | Follow host units | m/km, ft/mi, nmi | `1.2 km`, `850 m` |
| **Altitude** | Follow host; state datum | HAE / MSL | `312 m MSL` |
| **Bearing** | 3 digits, degrees, state reference | mils | `045° M`, `045° T`, `0800 mils` |
| **Speed** | Follow host units | km/h, mph, kn | `24 kn` |
| **Age of data** | Relative, short | Absolute on tap | `12 s ago`, `4 min ago`, then `STALE` |

**Rules**
- Always show the **unit and reference** (True, Magnetic or Grid; MSL or HAE). A bare number is a bug.
- Show **stale data** with `status.caution`, the label `STALE` and its age. Don't silently hide it.
- **Never** invent your own coordinate or unit setting if the host exposes one. Read it from the host.

---

## 11. Interaction, input and field conditions

- **Targets:** 48 dp minimum, and 8 dp between targets. **Glove mode** (Gold) raises targets to 64 dp and turns off small swipe-only gestures.
- **Gestures:** don't take over pan, pinch or long-press on the map. Those belong to the host.
- **Confirmation:** use hold-to-confirm (≈ 1 s with a progress ring) for irreversible field actions such as delete, wipe, or send emergency. Offer Undo where you can instead of asking for confirmation.
- **Hardware keys and D-pad:** every action is reachable without touch (Gold). Focus order follows reading order.
- **Sound and haptics:** off by default except for alerts, and always follow the host's quiet or light-discipline settings.
- **Offline first:** every network-backed view has loading, offline (cached + age) and error states. Queue outgoing actions and say so ("Will send when connected").
- **Battery:** no continuous animation; throttle redraws of live data to the rate a person can actually read (≈ 1 Hz for most readouts).
- **Sunlight:** test the Day theme outdoors or at maximum screen brightness, not just at a desk.

---

## 12. Writing and terminology

- **Short and direct.** Use imperatives on buttons: "Send", "Add marker", "Start route". Never "OK" when a verb fits.
- **Sentence case** everywhere except proper nouns and standard acronyms.
- **Uppercase** only for standard brevity codes and status words (`STALE`, `EMERGENCY`, `ZULU`).
- **Use the host's vocabulary.** If the core client says "Data Package", don't call it a "bundle". Keep a shared glossary in `docs/glossary.md`.
- **Error messages** say what happened and what to do: "Server unreachable. Check network, then tap Retry." No stack traces or codes in the main text (put them under "Details").
- **Localization:** no text baked into images; leave room for strings that grow by ~30%; don't build sentences by joining fragments.
- **Classification and handling markings:** where your deployment requires them, show them in the reserved top banner using the banner component. Never improvise markings in app content.

---

## 13. Governance and change process

1. **Working group.** A few maintainers drawn from several app teams own `tak-ui`. No single app controls it.
2. **Versioning.** Tokens and kits use semantic versioning.
   - *Patch:* value tweak with no change in meaning (e.g. slightly adjusted gray).
   - *Minor:* new token or component.
   - *Major:* renamed or removed token, changed semantics. Needs a migration note.
3. **Proposals (UI RFC).** Open an issue with: the problem, screenshots in all three themes, which apps need it, and whether the core client already has a pattern for it. Two maintainers from different teams approve.
4. **Exceptions.** An app may diverge only with a written note in its README explaining why. Exceptions are reviewed every release.
5. **Release cadence.** Tokens and kits release on a fixed schedule (e.g. quarterly) so apps can plan their upgrades. Urgent accessibility or safety fixes may go out at any time.
6. **Keep up with upstream.** When the core TAK client changes a convention, the working group opens a tracking issue within one release cycle.

---

## 14. Review checklist

Copy this into your PR template.

```markdown
### TAK-UI conformance
- [ ] No hard-coded colors, sizes or fonts (tokens only)
- [ ] Affiliation colors appear only in symbology
- [ ] Checked in Night, Day (and NVG if Gold) — screenshots attached
- [ ] Follows host theme/mode automatically
- [ ] Touch targets ≥ 48 dp (64 dp in glove mode)
- [ ] Color is never the only signal (icon/label present)
- [ ] Text contrast ≥ 4.5:1 (≥ 7:1 primary text in Day)
- [ ] Coordinates, time, units follow section 10 and read host settings
- [ ] Panel header layout: title leading, close trailing
- [ ] Loading, empty, offline/stale and error states implemented
- [ ] Destructive actions use confirm or undo
- [ ] Strings externalized; terminology matches glossary
- [ ] Works at 130% system font size
```

### Suggested CI lint rules

- Fail on hex color literals outside `tokens/` and `dist/` (`#[0-9a-fA-F]{3,8}` in layout/style files).
- Fail on hard-coded `dp`/`px` values not in the spacing scale.
- Fail if a component references a palette token (`gray.800`) rather than a semantic token.
- Run an automated contrast check on the reference app screenshots for every theme.

---

## 15. Platform notes

| Platform | Notes |
|----------|-------|
| **ATAK plugins (Android)** | Use the host's side-pane (drop-down) mechanism for panels and register map-item actions through the host's menus. Pull theme and units from host preferences. Generated tokens ship as `res/values/tak_ui_*.xml`. Test on rugged handsets with small, dim screens. |
| **WinTAK plugins (Windows)** | Use the host's docking panes. Tokens ship as a XAML `ResourceDictionary`. Support mouse hover tooltips *and* touch targets: many WinTAK devices are touch tablets. |
| **iTAK (iOS)** | Follow the same regions and tokens; respect safe areas and Dynamic Type. Tokens ship as a Swift package with asset-catalog colors. |
| **WebTAK / browser tools** | Tokens ship as CSS custom properties (`--tak-color-surface-base`). Switch themes with `data-theme="night|day|nvg"` on `<html>`. No web-font downloads at runtime: bundle fonts or use system fonts so the tool works offline. |
| **Standalone companion apps** | Even without a map, keep the same tokens, header layout, formatting and themes, so the app looks like part of the same family. |

---

## Appendix A: Token files

### A.1 `tokens/core.json` (W3C design-tokens format)

```json
{
  "space": {
    "1": { "$value": "4px",  "$type": "dimension" },
    "2": { "$value": "8px",  "$type": "dimension" },
    "3": { "$value": "12px", "$type": "dimension" },
    "4": { "$value": "16px", "$type": "dimension" },
    "6": { "$value": "24px", "$type": "dimension" },
    "8": { "$value": "32px", "$type": "dimension" }
  },
  "size": {
    "target": {
      "min":   { "$value": "48px", "$type": "dimension" },
      "glove": { "$value": "64px", "$type": "dimension" }
    }
  },
  "radius": {
    "sm": { "$value": "4px",  "$type": "dimension" },
    "md": { "$value": "8px",  "$type": "dimension" },
    "lg": { "$value": "12px", "$type": "dimension" }
  },
  "motion": {
    "fast": { "$value": "120ms", "$type": "duration" },
    "base": { "$value": "200ms", "$type": "duration" }
  }
}
```

### A.2 `tokens/color.night.json`

```json
{
  "color": {
    "surface": {
      "base":   { "$value": "#14171A", "$type": "color" },
      "raised": { "$value": "#1E2328", "$type": "color" },
      "sunken": { "$value": "#0E1012", "$type": "color" }
    },
    "text": {
      "primary":   { "$value": "#E6E8EB", "$type": "color" },
      "secondary": { "$value": "#9AA3AD", "$type": "color" },
      "disabled":  { "$value": "#5C646D", "$type": "color" }
    },
    "border": {
      "default": { "$value": "#2E353D", "$type": "color" },
      "focus":   { "$value": "#F2A900", "$type": "color" }
    },
    "accent":    { "$value": "#F2A900", "$type": "color" },
    "on-accent": { "$value": "#14171A", "$type": "color" },
    "status": {
      "ok":      { "$value": "#3DBE7A", "$type": "color" },
      "caution": { "$value": "#E8C547", "$type": "color" },
      "alert":   { "$value": "#E5484D", "$type": "color" },
      "info":    { "$value": "#8AA4C8", "$type": "color" }
    }
  }
}
```

### A.3 Generated CSS (web)

```css
:root,
[data-theme="night"] {
  --tak-color-surface-base: #14171A;
  --tak-color-surface-raised: #1E2328;
  --tak-color-text-primary: #E6E8EB;
  --tak-color-text-secondary: #9AA3AD;
  --tak-color-border-default: #2E353D;
  --tak-color-accent: #F2A900;
  --tak-color-on-accent: #14171A;
  --tak-color-status-ok: #3DBE7A;
  --tak-color-status-caution: #E8C547;
  --tak-color-status-alert: #E5484D;
  --tak-space-2: 8px;
  --tak-space-4: 16px;
  --tak-radius-md: 8px;
  --tak-size-target-min: 48px;
}

[data-theme="nvg"] {
  --tak-color-surface-base: #000000;
  --tak-color-surface-raised: #0A0000;
  --tak-color-text-primary: #B30000;
  --tak-color-text-secondary: #660000;
  --tak-color-border-default: #330000;
  --tak-color-accent: #B30000;
  --tak-color-on-accent: #000000;
}

.tak-btn-primary {
  min-height: var(--tak-size-target-min);
  padding: 0 var(--tak-space-4);
  border-radius: var(--tak-radius-md);
  background: var(--tak-color-accent);
  color: var(--tak-color-on-accent);
}
```

### A.4 Generated Android resources

```xml
<!-- res/values/tak_ui_colors.xml (night) -->
<resources>
    <color name="tak_surface_base">#14171A</color>
    <color name="tak_surface_raised">#1E2328</color>
    <color name="tak_text_primary">#E6E8EB</color>
    <color name="tak_accent">#F2A900</color>
    <color name="tak_status_alert">#E5484D</color>
</resources>

<!-- res/values/tak_ui_dimens.xml -->
<resources>
    <dimen name="tak_space_2">8dp</dimen>
    <dimen name="tak_space_4">16dp</dimen>
    <dimen name="tak_target_min">48dp</dimen>
    <dimen name="tak_target_glove">64dp</dimen>
</resources>
```

---

*TAK and related product names are used here only to describe compatibility. This is a community guideline and is not an official TAK Product Center publication. When this document and the core client's own guidance disagree, the core client wins. Open an issue so we can bring this document in line.*
