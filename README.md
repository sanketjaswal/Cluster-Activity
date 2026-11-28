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
**Save & apply** stores only the changes in this browser (localStorage) and reloads. Use *Export settings* to back up
or copy them to another screen. Fonts and logos are stored too, so prefer small .woff2 files.

## Wide screens
Default display mode is **Fill width**: the height fits and the play screen widens to the screen (e.g. 3840×1080);
start and result screens stay centred. *Fit* keeps 16:9 with bars, *Stretch* fills every pixel.

Preview without touching: `index.html?demo=play` or `?demo=result&mix=irf,irf,srf,ez,ihrf,ihrf,ihrf`.

## Files
- `src/data.js` — default copy/science (biomarkers, cluster profiles, mediators, footnotes)
- `src/config.js` — settings store (defaults + admin overrides) and the exact-match decoder rule
- `src/admin.js`, `src/admin.css` — the admin panel + live preview
- `src/app.js` — UI and flow (`src/main.js` is just the entry)
- `src/lab.js` — three.js: glass tube, ball physics, liquid + cytokine particles, drag/drop, cluster animation
- `src/oct.js` — procedural OCT B-scan in the Midena annotation colours (illustrative)
- `src/style.css`, `index.html` — layout and styling
- `reference/` — the booth renders and mock-up used for the design
