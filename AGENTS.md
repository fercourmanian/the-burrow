# The Burrow — AI Agent Operating Manual (`AGENTS.md` / `CLAUDE.md`)

Welcome! When you open **Claude Code**, **OpenAI Codex**, **Cursor**, or **Antigravity** in this repository, this file is loaded automatically (`CLAUDE.md` is a symlink to `AGENTS.md`).

The Burrow is a local-first, self-hosted family command center and 1920×1080 kitchen wall dashboard built with **Bun + TypeScript**, **React + Vite**, and **SQLite (`bun:sqlite`)**. It runs on any computer, NAS, Docker host, VM, or Raspberry Pi and opens on any iPad, tablet, browser, or touchscreen monitor.

Follow the six sections below whenever you customize this repository for a family, draw their house floorplan, swap integrations, or build new modules.

---

## 1. Architecture: Shared Content, Per-Person State

The one load-bearing idea across the entire database is: **shared household content, per-person interaction state.**

- **The Remembrall (`scriptorium`)**: `notes` and `cards` are shared (one row per memory verse, quote, or flashcard for the whole family), while `verse_state` and `review_state` are keyed by `(note_id, user_id)` / `(card_id, user_id)`. Every person carries an independent FSRS-6.0 spaced-repetition schedule over the same shared material.
- **Tasks & Household Coins (`tasks`)**: task definitions (`tasks_tasks`) and chore zones are shared across the household, while task completion marks (`tasks_events`) and the coin ledger (`tasks_koin`) are append-only per person. Coin rows are immutable (enforced by SQLite triggers); a child's balance is always `SUM(amount)` over their `tasks_koin` rows, never a mutable column.
- **The Owlery (`owlery`)**: `owlery_letters` and the kitchen wall's finger-drawn Note Board (`owlery_note_sheets`) are shared household surfaces with per-recipient mail delivery.
- **Groceries & Tonight's Dinner (`grocery`)**: shared shopping list items (`grocery_items`) plus one shared dinner line per house day (`grocery_dinners`).
- **The Calendar (`calendar`)**: shared household schedule (`calendar_events`) and durable countdowns (`calendar_countdowns`, `calendar_countdown_hidden`), with automatic 60-day birthday and holiday countdowns.
- **Pensieve & The Daily Burrow (`pensieve`)**: On-This-Day family photo memories, face rings (`pensieve_faces`), and the Harry Potter–style moving-photo front page (`The Daily Burrow`). Photos come from Immich (`immich.ts`) or, without it, from a shared Apple Photos album's public link (`BURROW_ICLOUD_ALBUM_URL`, `icloud.ts`). These two files are the module's only network doors. The album has no people, search or Live Photos, and a day it has no photo for shows a few of its photos marked `album` ("FOTÓN" on the wall). iCloud's answers also name the album's owner; `icloud.ts` reads none of that.
- **The Marauder's Map (`map`)**: two-floor interactive SVG house floorplan (`server/modules/map/rooms.ts`, `server/modules/map/plan-v2.ts`, `client/public/map/plan/rooms/<id>.svg`), room lamps (drawn as light bulbs, lit ones with rays), house spells (`map_spells`), timers, and header weather.
- **Music (`music`)**: shared household favorites (`music_hearts`) and per-person default speakers (`music_home_speakers`).

### Configurable Family Profile & Zero-Key Demo Mode

- **Personal Family Profile (`data/family.local.json`) vs. Demo Defaults (`data/family.json`)**: `data/family.json` ships the tracked demo family (`houseName`: `"The Burrow"`, `dailyTitle`: `"The Daily Burrow"`, `coinName`: `"Burrow Koin"`, and sample members). When customizing for a real family, **always write personal family rosters to `data/family.local.json`** (which is gitignored and preferred automatically by `server/seed.ts` so public GitHub forks never commit real children's names, birthdays, or PINs!). After writing `data/family.local.json`, run `bun run reset-family --yes` to checkpoint WAL frames, archive any existing `var/burrow.sqlite`, and reseed cleanly (avoiding append-only `tasks_koin` trigger conflicts).
- **In-Memory Demo Providers**: when `.env` credentials for Google Calendar, Immich, Home Assistant, or Music Assistant are unset, each module falls back independently to an in-memory demo provider so `/panel` and `/` work out of the box in 30 seconds.
- **Hard Rule for Demo Providers**: demo providers must **never** write fake events, photos, or smart-home states into durable SQLite tables. They compute and serve demo responses in memory only, so setting a live `.env` key switches that single integration to live data cleanly.

---

## 2. The module contract

A module in The Burrow is **one `BurrowModule` object** registered in `MODULES` inside `server/modules/index.ts`. That single registry entry automatically wires six surfaces:

1. **Schema migrations** (`migrations`)
2. **Authenticated portal API routes** (`/api/m/<id>/*`) and **Wall panel API routes** (`/api/panel/m/<id>/*`)
3. **Navigation entry** (`nav`)
4. **Home screen widget** (`widget`)
5. **1920×1080 Wall panel block** (`panel`)
6. **Durable Markdown/JSON export and restore** (`exportContent` and `restore`)

Deleting a module's entry from `MODULES` removes all six surfaces cleanly.

### Files a New Module Must Touch

When adding or removing a module, update this exact checklist:

| File | What to Update |
|---|---|
| `server/modules/<id>/index.ts` | Export the `BurrowModule` implementation (`id`, `title`, `nav`, `migrations`, `routes`, `panelApi`, `widget`, `panel`, `exportContent`, `restore`). |
| `server/modules/index.ts` | Import the module and add it to the `MODULES` array. |
| `server/auth.ts` | Add `'<id>:keeper'` to `KEEPER_SCOPES` (hand-written by design so registering a module never silently opens an admin-by-proxy lane). If the module is family-only or parents-only, add `'<id>'` to `FAMILY_ONLY_MODULES` or `PARENTS_ONLY_MODULES`. |
| `server/admin.ts` | Add a human-readable label for `'<id>:keeper'` in `scopeOptions`. |
| `client/src/nav.ts` | Add the module's `href` (`/<id>`) to its group in `NAV_GROUPS` and map its icon in `NAV_ICON`. |
| `client/src/api.ts`, `client/src/App.tsx`, `client/src/screens/Home.tsx`, `client/src/screens/Panel.tsx` | Add TypeScript response types, the route screen in `client/src/App.tsx`, the home widget card in `client/src/screens/Home.tsx`, and (if shown on the kitchen wall) the wall place in `client/src/screens/Panel.tsx` / `client/src/wall/contract.ts` (`WALL_BLOCK_PLACES`). |
| `server/restore-drill.ts` | If your module creates any intentionally transient or cache tables, list each one in `NOT_IN_THE_EXPORT` with a clear explanation. Every durable table **must** be exported in `module.exportContent()` and restored in `module.restore()`. |

### Server Handler Invariants

- **Audit Every Mutation**: every non-GET route handler that mutates state must call `audit(db, ...)` inside the handler body (`test/burrow.test.ts` sweeps handler sources to enforce this).
- **One Request Body Guard**: always read JSON, multipart, or binary request bodies through `ctx.body` / `readRequestBody` (`server/lib/request-body.ts`), never raw `req.json()`. It validates malformed Unicode before any SQLite write.
- **Magic-Byte Media Validation**: never trust a filename extension for uploaded files; verify media types via magic bytes.

---

## 3. The 1920×1080 No-Scroll Wall Geometry Contract

The kitchen wall (`/panel`) is a fixed **1920×1080** stage (`WALL_W = 1920`, `WALL_H = 1080` in `client/src/wall/contract.ts`). Whether displayed on a 27-inch wall monitor, a TV, or an iPad/tablet scaled to fit, its internal coordinate system is locked:

- **Zero Scrollbars Ever**: at `1920×1080`, `document.documentElement.scrollWidth` must equal `1920` and `scrollHeight` must equal `1080`. Content inside cards must budget its row counts (like `TODAY_BUDGET` in `client/src/wall/home/places.ts`) rather than overflowing the stage.
- **Fixed Card & Place Boxes (`client/src/wall/home/places.ts`)**: `WALL_CARDS` (`header`, `today`, `music`, `tasks`, `photo`, `verse`, `dock`) and `WALL_PLACES` (`weather`, `timer`, `note`, `dinner`, `countdown`, `koin`, `people`) define exact pixel bounding boxes so features never collide.
- **Arm's-Length Touch Ergonomics**:
  - Interactive touch targets on the wall must be at least **`64×64px`**.
  - Readable body text on wall cards must be at least **`20px`**.
- **LAN-Only Wall Security**:
  - Every `/api/panel` and `/api/panel/*` route returns **HTTP `404`** if the request carries untrusted reverse-proxy headers (`cf-connecting-ip`, `x-forwarded-for`, `x-real-ip`, `forwarded`, `true-client-ip`) unless `BURROW_TRUST_PROXY=1`.
  - Wall writes (such as Note pad saves, Timer starts, Burrow Koin reward requests, or wall calendar event adds) and full photo album reads require the client IP to match `BURROW_WALL_NETS` (which defaults to `127.0.0.1,::1` when unset).

---

## 4. The Mockup-First Workflow

Whenever a human asks for a new screen, a new wall card, or a visual layout redesign:

1. **Build a Standalone HTML Mockup First**: before editing React components in `client/src/`, create a self-contained HTML mockup file (for example in `var/mockup-draft.html`) that inline-imports or copies the CSS tokens from `design/tokens.css`.
2. **Include Realistic States**: render the screen at its real target dimensions (`1920×1080` for the kitchen wall, `390×844` for mobile phones, `1280×800` for desktop portal) including fullest-data and empty-data states.
3. **Get Human Approval Before Wiring React**: once the human confirms the layout, typography, and contrast in the HTML mockup, port the markup and styles into `client/src/` and verify with `bun run verify-custom`.

---

### The everyday look (bright and flat, 2026-12-17)

- The `base` theme is **bright and flat**, after the Headspace meditation page: a white ground, warm cream cards (`#f9f4f2`), near-black ink, 32px corners, pill buttons, no outlines and no shadows. Four fills keep their old token names: `--house-blue` blue, `--house-red` orange, `--house-yellow` yellow, `--house-green` near-black, each with a `-soft` tint. Text on blue uses `--on-house-blue`, on near-black `--on-charcoal`; orange and yellow carry dark ink (`--on-house`), because white on that orange is 2.9:1. Action fills use the deeper `--accent` orange (`#b84f00`) so cream text on them reads. `--frame` is now a soft warm grey: the whole family's mark and a disc's hairline. Because the ground is light, the `--on-*` scale is **dark** ink in `base`; the two-scale rule below still applies.
- The wall header's second line comes from `wallSubtitle` in the family file (default "Nuestra casa"; an empty string means no second line).
- **Each person has a colour** (`users.color`, core migration 013; `shared/person-colors.ts`): one of `charcoal`, `oak`, `sage`, `lemon`, set per member as `"color"` in the family file, else the next in family order. The wall paints a person's letter disc, their progress ring and their events with it through `data-person-color` (`--pc`, `--pc-soft`, `--pc-on` in `client/src/wall/people/people.css`). An event for the whole family stays neutral in the grey `--frame`. The Month page still waits for a chosen face (`facesPicked`), because rings narrow its lines.
- Shape and weight for the new look live in `client/src/casas.css`, loaded last and scoped to `:root[data-theme="base"]`. The note slip and the photo keep their slight slant. The home photo is a **Polaroid**: a white frame with straight edges (`--polaroid*` tokens, white in every season, the one card with a faint lift) and its caption in **Permanent Marker** (`@fontsource/permanent-marker`, bundled, no network fetch). The doors' bar is pills (Home, the pages, the page showing filled near-black). FAMILY's tasks board on the wall is `client/src/wall/views/WallTasksBoard.tsx`: one row per child, the day's parts side by side, 64 px rows budgeted by `rowsPerPart`, a zone task shown as its room with a "zona" tag. THE DAY's Today page sits on a yellow band (the season's `--house-yellow`): the day card with its dinner pill and "Falta poco" (`DayCountdowns` in `WallDay.tsx`), the photo as a big Polaroid, and the groceries; the Bread gets a pane only on a day with a plan, and the work pill is left out while no work calendar was ever set up (`workPillWanted`). The Week page is flat too: days gone by white, today outlined near-black with a yellow "hoy". The Diario (the front page, `client/src/wall/front/`) is a broadsheet: white sheet, a blackletter masthead (`@fontsource/unifrakturmaguntia`), Source Serif for headlines and Libre Franklin for labels, all bundled, through the `--news-*` tokens; three columns (the photo story, the dinner, countdowns and agenda, then the weather, chores and note). THE DAY's month draws the family's events in the grey `--frame`, today near-black with a yellow "hoy".
- **The parents' phone bar** (2026-12-18): an `admin` sees Hoy, Chicos (`/chicos`), Compras (`/grocery`), Casa (`/casa`) and More (`PARENT_PINNED_HREFS` in `client/src/nav.ts`, chosen by `mobileNavigationModel(nav, role)`); a child keeps Hoy, Repaso, Tareas and Cartas. `/chicos` and `/casa` are client routes for an admin only, not modules. The bar is flat in `base`: the page you are on in a yellow pill.
- **The parents' Today** (2026-12-18): an `admin`'s home is `client/src/screens/ParentHome.tsx` (styles in `client/src/screens/parent.css`, tokens only): a yellow band with the date, greeting and weather, tonight's dinner (written straight to the wall), four quick doors (Compras, Evento, Nota, Timer), "Para vos" (shop asks to approve, children done for the day, unread letters) and today's agenda. The Perch bell is hidden for admins; its letters line lives in "Para vos". The portal map `/state` now carries `weather` for the band.
- **The parents' Chicos** (2026-12-18): `/chicos` is `client/src/screens/ParentKids.tsx`: a card per child with their colour ring, coins and the part of the day that is now (`kidRows`), a sheet to mark a task for them (POST `/api/m/tasks/marks` with `user_id`; the server writes the parent into `by_person`), a sheet to give coins by hand (`sendHand`), "Ver la semana" (`/tasks/keeper`) and the shop's asks. The old family lists stay at `/tasks/family`. Sheets render through a portal to `document.body` so the phone bar never covers them.
- **The parents' Compras and La casa** (2026-12-18): for an `admin`, `/grocery` is `client/src/screens/ParentShopping.tsx` (one field to add, a tap to check off, the week's dinners each a tap to set, change or clear); a child keeps `Grocery.tsx`. `/casa` is `client/src/screens/ParentHouse.tsx`: the scenes (the first near-black), lights counted per floor with one "Apagar" per floor (`mapPower` for each lit light), and the music card (back, play or pause, next, volume, a speaker picker) over the music module's rooms. The full map stays at `/map`.
- **The parents' More** (2026-12-20): for an `admin` the phone's More sheet is flat and drawn from `parentMoreGroups(nav)` in `client/src/nav.ts`: "Todos los días" (Calendario, Repaso, Cartas), "Ajustes de la casa" (La familia at `/admin`, Tareas at `/tasks/family`, La pared at `/wall-settings`), then "Otros lugares" with every other door the server sent, and "Cerrar sesión". A child keeps the full grouped list.
- **The parents' settings in Spanish** (2026-12-20): every `/wall-settings` section (the coins' Pedidos, Dar o sacar, Qué pagan, La tienda, Quién gana; Caras, Cuentas regresivas, Cenas, Horas de noche, Agregar eventos, La nota), the shop's picture words (`shared/koin-shop.ts`) and the full map's words (`/map`: floors, scenes through `sceneWord`, rooms through `roomWord`, the dinner call) read in Spanish. Voice phrases stay English ("Hey Pat, count down to"), because Pat understands those. Server error messages and the admin screens (`Admin.tsx`, `KeeperMap.tsx`) are still English.
- **House seasons** (`shared/seasons.ts`): the calendar module's `season` hook names the season for the house day, a family birthday first, then a holiday (Navidad, Pascuas, Halloween, fechas patrias), then the time of year. Every season keeps `data-theme="base"`; the season only sets `data-season` on the root and the wall stage, and its `[data-season="x"]` block in `design/tokens.css` swaps the four `--house-*` fills, their `--on-*` inks and sometimes `--bg`. The header shows the season's greeting (`words`, at most 60 characters, no markup) with its picture (`mark`, `client/src/wall/home/SeasonMark.tsx`). A birthday's name goes through `nameFor`. People keep their colour across seasons through the fixed `--person-*` tokens. `BURROW_SEASON_DAY=YYYY-MM-DD` previews the house on another day.
- The client draws in **Figtree** (`@fontsource-variable/figtree`, upright and italic, bundled by Vite, no network fetch), a free face close to Apercu. `client/src/main.tsx` waits for the face to load before the first render (capped at 1.2 s), because the wall fits words to the face they are drawn in. In `base` the Marauder's Map is flat too (its block at the end of `casas.css`): cream floor cards, no parchment, crease or frame, room names as white pills, scenes as pills (the first near-black). The map translates the demo's English room and scene names on display only (`client/src/wall/map/words-es.ts`), because the names are keys that many tests and the export read.

## 5. CSS & React Traps That Have Actually Bitten

Read these carefully before writing a single line of CSS or React in `client/src/`:

1. **Two Ink Scales (`--ink*` vs `--on-*`)**:
   - `--ink`, `--ink-2`, and `--ink-muted` are dark ink tokens for text painted **on a cream/parchment card** (`background: var(--paper)` or `var(--card)`).
   - `--on-ground` and `--on-ground-muted` are light cream/gold tokens for text painted **directly on the dark crimson/jewel ground**.
   - Which scale applies depends on **whether the element paints its own card background**, never where it sits in the component hierarchy. Mixing them up produces unreadable `1.2:1` contrast.
2. **Never Transition a `var()` Background Colour Across `[data-theme]`**:
   - Do **not** write `transition: background ...` or `transition: background-color ...` anywhere in client CSS. When `[data-theme]` or `[aria-pressed]` swaps a CSS custom property (`var(--paper)`), browsers can pin the computed value at the old colour permanently.
   - `grep -nE 'transition:[^;]*background'` over `client/src/` must return **0 matches** (enforced by `bun run verify-custom`).
3. **No Raw Hex Colours in Component CSS**:
   - Every colour in `client/src/**/*.css` must use a semantic token from `design/tokens.css` (`var(--ink)`, `var(--paper)`, `var(--gold)`, `var(--crimson)`, etc.).
4. **Never Read a React Event (or Mutable Ref) Inside a `setState` Updater**:
   - React nulls `event.currentTarget` as soon as the event handler returns, while `setState(prev => ...)` updater functions run asynchronously during flush.
   - **Always capture event fields (`clientX`, `clientY`, `value`, `getBoundingClientRect()`) into local `const` variables at the top of the event handler**, and use only `prev` and those local constants inside the state updater.
5. **Interactive Touch Surfaces Must Be HTML Elements, Never `<svg>` Roots**:
   - WebKit on iPads and touch monitors does not reliably honor `touch-action` or pointer events on `<svg>` roots. Keep `<svg>` elements purely presentational (`pointer-events: none`) inside interactive HTML `<button>` or `<div>` hit targets.
6. **Use `overflow-x: clip` (Not `hidden`) and `100dvh` (Not `100%`)**:
   - `overflow-x: hidden` turns an ancestor into a scroll container and silently breaks `position: sticky` headers. Use `overflow-x: clip`.
   - `min-height: 100%` cannot resolve against a `min-height` parent; use `100dvh`.

---

## 6. Verification Gates

Never claim a customization or feature is complete without running these verification commands and reading their output:

```bash
# 1. Validate family.json / family.local.json, Map ROOMS/MAP_PLAN/SVG parity, CSS token rules, AGENTS.md, and TypeScript types:
bun run verify-custom

# 2. Run the TypeScript compiler check directly (must exit 0 with zero output):
bunx tsc --noEmit

# 3. Build the production Vite client bundle:
bun run build

# 4. Run the automated test suite (size to the test file you touched while iterating, then full suite):
bun test

# 5. Verify durable export and restore-drill parity across all SQLite tables:
bun run seed && bun run export && bun run restore-drill && bun run roundtrip
```
