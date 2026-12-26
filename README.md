# Kixot

Plain HTML, CSS and JavaScript, with an optional private Node service for round analysis. No framework or build step.

- `index.html`: existing hero, portfolio and Dojo/VOD previews.
- `dojo.html`: mode chooser, quick start, plan builder, range sensitivity and local progress.
- `vod.html`: review of the player's own recordings in a full-screen review room: on-device round detection, drawing on the video, mistake tags, custom points and local saves.
- `css/`, `js/`, `assets/`: styles, behavior and existing site assets.
- `training.html` and `pages/training.html`: compatibility redirects to the Dojo.

Serve the pages with any static web server. The VOD page takes only the player's own recordings; round detection runs entirely in the browser, with no server, API key or upload. Canonical pages are listed in `sitemap.xml`; compatibility redirects are excluded.

Search appearance uses crawlable PNG/ICO favicons, an Apple touch icon, social preview tags and JSON-LD for the creator and tools. On phones, opening the folder menu makes space above the page content. See [mobile and search validation](docs/search-mobile.md) for checks and Search Console steps after redeploying.

For Vercel, select the Other framework preset. `vercel.json` leaves the build command empty and only defines routes. `.vercelignore` uploads the static website while excluding local secrets, test artifacts, documentation and preview tooling. Protected routes block direct access to server source and development files. No build step or new framework was added. The hosted deployment has not been exercised by the local checks.

There are no server functions or environment variables. After deploying, verify a completed drill in GA4 Realtime.

On Windows, double-click `Preview.cmd`. It opens the VOD page at a local web address, reusing this site's matching preview or starting one on a free port. It finds Node or the existing Codex bundled Node runtime; built-in PowerShell/.NET provides a static-only fallback. The listener is bound only to 127.0.0.1. Use it rather than opening the HTML files directly, because 3D models and sound files cannot load from an opened file. Local playback and on-device analysis stay on the visitor's device. The preview answers `/__preview` so Preview.cmd can tell a current preview from an old one.

Sensitivity uses 0.07 degrees per raw mouse count per sens point for Valorant. The range requests unadjusted pointer-lock input where the browser supports it. DPI and sensitivity are shown without converters or distance metrics; both persist locally. DPI records the actual mouse configuration and is not multiplied into already-raw movement counts. Unsupported raw input shows a warning. Quick 30 opens the selected range ready to adjust settings, then Start begins the countdown. The completed survey opens a guided range. Escape pauses a drill; progress is hidden until the drill ends. Homepage quick start opens the same range.

Mouse look preserves complete finite input batches, with no per-event clipping or frame-time multiplier. All views show the full 103-degree field of view. Desktop windowed mode compensates mouse movement for its smaller display area to preserve fullscreen's on-screen aim speed without cropping the view. Fullscreen input and touch controls stay unchanged. Projection and compensation update when the window or range element changes size. The range reports when raw input is unavailable or cannot be verified, and keeps that warning while sensitivity is edited. See [sensitivity validation](docs/sensitivity.md).

Public routes are `/`, `/dojo` and `/vod`. Vercel serves the existing HTML files at those paths and redirects old `.html` and training links, preserving query parameters. The local preview uses the same routes. Canonical URLs, social metadata, the sitemap and navigation all use the clean routes.

Progress uses `kixot_drill_progress_v1` with a versioned JSON schema. Completed runs record date, mode, difficulty, DPI, sens, score and accuracy. Imports validate the complete file and merge unique run IDs. Invalid storage is preserved; unavailable or full storage keeps new results in memory for export. Clear requires confirmation. Exports are JSON, with no account or network storage.

The shared cursor stays a plus and becomes a dot over interactive controls. Pointer coordinates have no transition. Sliders keep the plus; text fields, dropdowns and video controls retain native cursors. Touch, coarse-pointer and reduced-motion users retain the native cursor. It mounts inside the active fullscreen element and returns on exit. Coding-style fonts remain outside the original hero; the folder menu uses the Apple system font stack with platform fallbacks.

The black folder and branched menu are vanilla adaptations of React Bits, with the source license in `THIRD_PARTY_NOTICES.md`. The folder label reads Kixot in the Apple system font stack; the branches use Courier. The gap beneath the folder keeps the menu open while crossing into its branches.

Choosing or dropping a video opens the review room (`#studio`), which fills the window: a toolbar down the side (drawing tools, tag a mistake, mark a point, and the Rounds, Tags and Summary panels), the video, and its own play bar with rounds and tags marked on it. Only the open panel scrolls. On upright phones and tablets the video sits on top and the toolbar runs under it. `js/vod-draw.js` is the drawing layer: shapes are saved with the review as whole units of 1/10000 of the picture against one moment, show for three seconds while playing, and stay on their own frame when paused. Undo covers drawings only. A frame can be saved as a PNG with its drawings.

VOD reviews are versioned browser saves, exported as plain-text notes files (one review or all of them) and shareable as text. There is no JSON export or import. Local playback uses object URLs. Round detection is an on-device HUD detector: no API key or upload is needed. It reads the visible Valorant timer and scores with lazy-loaded Tesseract.js, requiring observed buy-to-live timer resets and persistent score increments. It samples every two seconds and refines readable transitions to a 0.25-second window. Up to four readers (half the device's cores) read the timeline in parallel, each with its own copy of the video and its own text reader; on a generated 16-minute test recording this cut the scan from about 24 to about 9 seconds. Results are unconfirmed candidates: replays and delayed score updates require review. Standard HUD boxes can be adjusted for cropped footage. Missing WebM duration metadata is recovered without autoplay.

Vercel Analytics uses its bundled vanilla JavaScript SDK, without React or a build step. There is no analytics popup. Enable Analytics in the Vercel project and redeploy to collect page views. Local previews do not send Vercel page views. GA4 uses the owner's supplied `G-YKWM2XBXYY` ID. Browser tests intercept analytics so synthetic visits do not reach Google. The owner reports Search Console is already verified. Live collection still needs confirmation after publication. See [analytics setup](docs/analytics.md).

Validation covers exact drill yaw, quick start, the plan builder, three modes, pause/resume, fullscreen, touch controls, mobile pixel ratio, hidden-tab pause, progress persistence, import/export, corruption/quota failures and layouts at 360, 390, 768 and 1440 pixels.

The on-device detector passed a real browser OCR check using a generated recording with irregular transitions and no network uploads. Real gameplay accuracy remains unverified. `tests/hud-browser.cjs` exercises this flow, and `tests/hud-analysis.test.cjs` covers unreadable HUDs, unfinished rounds and cancellation. Back to Dojo can leave a running drill after confirmation, without saving a partial result. Review edits reject times past the loaded video's duration.

Run all dependency-free checks with `node --test tests/*.test.cjs`. Browser tests require separately available Playwright and Chrome, without adding them to the website. Generated screenshots and reports go to ignored `.task-test-output/`, which can be removed after testing. Current results are in [the deployment audit](docs/site-audit.md).

Backups: `713f52e` is the original site; `b780288` is the prompt 1 state before the full Dojo work.

The Dojo has a Vandal skin picker. Skin names, tiers and renders load from valorant-api.com at runtime, grouped by tier, and the choice persists locally. Kill streaks play five rising chimes generated in the browser, the fifth being the ace, and a missed shot restarts the streak. `assets/dojo-assets.json` optionally lists replacement sound files in `assets/audio/` (`killSounds`, first to fifth kill) and 3D models in `assets/models/vandal/` (`vandalModels`, skin name to a `.glb` file, or `{ "file", "rotateY", "scale" }`). A skin without a model shows its official render held in the gun position; the Standard Vandal keeps the built-in gun. No models or audio files are bundled, eight fan-made Vandal models (CC Attribution, credited in `assets/models/vandal/CREDITS.txt`) are fetched with `tools/get-vandal-models.cjs`, which reads a Sketchfab token from the environment.

VOD round detection starts by itself when a video is ready; there is no Analyze button. The on-device scan shows a live ETA. `Scan again` in the Rounds panel reruns it, for example after moving the HUD boxes, which are dragged directly on the video. The Playwright scripts that drive `/vod` predate this and the review room, and need rewriting before they are run again.

All Dojo sound goes through one volume setting (Advanced settings, the pause screen, or `M` to mute mid-run), saved locally as `kixot_sound`. The default is `skin kill sounds`: the picked skin's kill sounds, first to fifth and then the ace until a miss, with every clip brought to the same quiet level first. `soft` is short hit ticks and `off` is silent.

Tracking fires for as long as the left mouse button (or the on-screen fire button) is held. The bot is grey until it is being hit, then lights up and glows, and a prompt says to hold whenever the button is up. Pausing opens restart and the other exercises; both drop the unfinished run.

Range sounds are optional files in `assets/audio/`, listed in `assets/dojo-assets.json`: `shotSound` plays on every shot, `killSounds` on the first to fifth kill, and `skinSounds[skin name] = { shot, kills }` overrides both for one skin. With no files the range uses generated sounds; no game audio is bundled. The skin panel reports whether a skin's 3D model loaded.

Kill sounds can also come from one file per skin holding the first to fifth kill back to back: `skinSounds[skin name] = { killSprite, marks }`, with `marks` as five `[start, end]` pairs in seconds, and a top-level `killSprite: { file, marks }` for skins without their own. The audio files in `assets/audio/` were supplied by the site owner. A model entry may be `{ file, keep, rotateY, scale }`; `keep` names the parts to show when a file holds several guns. The range turns each model so its thin end (the muzzle) points away from the camera.

Third-party code and game data are served from the site itself so pages work on networks that block public CDNs: three.js, Vanta and Tesseract.js live in `assets/vendor/`, and rank and Vandal skin data and images live in `assets/valorant/` (refresh with `node tools/update-valorant-data.cjs`). Only the Retroica heading font still loads from fonts.cdnfonts.com, and the page falls back to a system font without it. See THIRD_PARTY_NOTICES.md.
