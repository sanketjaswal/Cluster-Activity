# DME Phenotype Decoder — Cluster Activity (Inflammation Zone)

Touchscreen booth activity (65" TV, 1920×1080, scales to any 16:9 screen) built from the
"Inflammation & Biomarker Story '26" CLM and the "Option 1 — All-in-One Touchscreen Cluster Activity" mock-up.

Visitors drag the 5 OCT biomarker balls (IRF, SRF, ELM, EZ, I-HRF) into a 3D glass tube.
The Biomarker Matrix and Inflammation Meter update live. Layout: Matrix | Drop Zone (centre) | Meter (right).

**The rule:** a cluster forms only when the balls in the tube equal one matrix column *exactly* — each "+" is one ball,
each "–" means none of that biomarker. Cluster 1 = 1 IRF + 1 I-HRF; Cluster 2 = 2 IRF + 2 I-HRF;
Cluster 3 = 2 IRF + 1 SRF + 1 EZ + 3 I-HRF; Cluster 4 = 3 IRF + 2 SRF + 1 ELM + 1 EZ + 3 I-HRF. A match bonds the balls into
a 3D molecule and shows the phenotype (Midena et al. 2025) with a generated OCT signature. Any other mix fails: the balls
try to bond, shake apart, fall back into the tube, and a card shows the closest cluster and what to add/remove.

## Run
```
npm install --include=dev
npm run dev        # http://localhost:5173 (any device on the LAN too)
npm run build      # → dist/index.html : ONE offline file, open it in Chrome on the booth PC
```
Booth tips: Chrome kiosk (`chrome --kiosk "file:///…/dist/index.html"`), or press **F** / double-tap the logo for fullscreen.
Esc returns to the start screen; it also returns there after 90 s idle.

## Admin panel
Hold the logo for 3 s (or Ctrl+Shift+A, or open with `?admin`) → PIN (default **2026**, change it under *System › PIN & backup*).

Sidebar categories: **Game** (rules & matrix, balls, cluster results, meter, mediators) · **Screens** (start, play,
not-formed & messages, result — each with show/hide switches for every component plus its texts) · **Content**
(footnotes, job code) · **Look** (colours, 3 font roles with font-file upload, 3D & animation, logo) · **Display**
(screen size presets / custom W×H, Fill / Fit / Stretch, max play width) · **System** (behaviour & sound, stats,
PIN, export/import, factory reset). A search box finds any setting.

The right-hand **live preview** runs the real app at the chosen screen size with the unsaved settings
(Start / Play / Not formed / Result, any cluster) and outlines the part of the page you are editing.
**Save & apply** stores only the changes and reloads:
- on the **live link** (served by `server.js`) they go to the server and apply to **every screen**. Other open screens
  check every 20 s and reload by themselves the next time they are on the start screen;
- when `dist/index.html` is opened as a plain file (offline kiosk) they stay in that browser (localStorage).

Use *Export settings* to back up or copy them. Fonts and logos are stored too, so prefer small .woff2 files.

## Hosting (Heroku) + shared settings
`npm start` runs `server.js`: it serves the build and keeps the admin settings.
- `MONGODB_URI` (Heroku config var) → settings in MongoDB (`MONGODB_DB`, default `dme_decoder`, collection `settings`).
  **Set this on Heroku**: without it the settings go to `data/settings.json`, which Heroku wipes on every restart/deploy.
- API: `GET /api/config`, `GET /api/config/version`, `PUT /api/config` `{pin, settings}`, `DELETE /api/config` `{pin}`
  (factory reset). Writes need the current admin PIN.

## Screen sizes (65" TV, laptops, wide screens)
Default display mode is **Fill screen**: the 1920×1080 design is scaled to the screen and the layout grows to its full
width and height (16:9 TV, 16:10 / 4:3 laptops, ultra-wide). The play area is capped at 2.2 × the height and centred,
so panels never run edge to edge; start and result screens stay centred. The 3D tube, balls and molecule follow their
boxes on every resize (window, fullscreen, zoom). *Fit* keeps 16:9 with bars, *Stretch* fills every pixel.

Preview without touching: `index.html?demo=play` or `?demo=result&mix=irf,irf,srf,ez,ihrf,ihrf,ihrf`.

## Look, sound & performance (v5)
- **Theme presets** (admin › Look & feel): Vibrant Violet (default, client reference), Clinical Blue, Ocean Teal, Coral Sunrise,
  Aurora, plus your own saved themes. Any colour edit makes the theme “Custom”.
- **Background on every screen** (`src/bgfx.js`): colour glows, a retina “eye” (painted once, static) and a particle
  wave (small 2D canvas, capped frame rate). Size, position, colours and speed are all in *Background & effects*.
- **Result screen**: the original cluster animation plus a 3D light platform under it (podium with glowing rings, turning
  floor ring, soft rising light), set in *Motion & 3D › Cluster animation*.
- **Meter**: one smooth yellow → red liquid gradient across the whole tube, surface wave; Cluster 4 fills it to 100 %.
- **Sound**: synthesised “bio-lab” set timed to the animation (whoosh on release, bloop on landing, a rising tick per ball joining the cluster, chord + whoomp on reveal) or classic beeps, each effect with its own volume and a ▶ test button.
- **Fonts & text sizes**: font + size slider for titles, headings and body text.
- **Logos**: AbbVie + Ozurdex, each replaceable and sizeable, with show/hide per screen.
- **Performance**: *Quality = Auto* measures the frame rate after start-up and switches to light effects below ~27 fps
  (1× render resolution, fewer particles, no CSS loops). *Always light* / *Always full* are available too.

## Files
- `src/data.js` — default copy/science (biomarkers, cluster profiles, mediators, footnotes)
- `src/config.js` — settings store (defaults + admin overrides) and the exact-match decoder rule
- `src/admin.js`, `src/admin.css` — the admin panel + live preview
- `src/app.js` — UI and flow (`src/main.js` is just the entry)
- `src/bgfx.js` — living background (glows, eye, particle wave)
- `src/audio.js` — synthesised sound sets
- `src/lab.js` — three.js: glass tube, ball physics, liquid + cytokine particles, drag/drop, cluster animation
- `src/oct.js` — procedural OCT B-scan in the Midena annotation colours (illustrative)
- `src/style.css`, `index.html` — layout and styling
- `reference/` — the booth renders and mock-up used for the design
