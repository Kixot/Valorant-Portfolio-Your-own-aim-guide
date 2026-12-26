
    (() => {
      'use strict';

      const $ = (s) => document.querySelector(s);
      const TIER = 'assets/valorant/tiers';
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!reducedMotion) {
        window.addEventListener('pointerdown', (e) => {
          if (document.pointerLockElement) return; /* mid-run the crosshair shoots, no sparks */
          for (let i = 0; i < 7; i++) {
            const s = document.createElement('span');
            s.className = 'spark';
            const ang = Math.random() * Math.PI * 2;
            const dist = 22 + Math.random() * 30;
            s.style.left = e.clientX + 'px';
            s.style.top = e.clientY + 'px';
            s.style.setProperty('--sx', Math.cos(ang) * dist + 'px');
            s.style.setProperty('--sy', Math.sin(ang) * dist + 'px');
            /* fullscreen only renders the shell's subtree - park sparks there too */
            (document.fullscreenElement || document.body).appendChild(s);
            setTimeout(() => s.remove(), 550);
          }
        }, { passive: true });
      }

      /* ============ fullscreen: available at all times on the range ============ */
      /* Fullscreen keeps the active range and its cursor in the same subtree. */
      let escWantsFullscreen = false; /* see the fullscreenchange handler below */
      const fsTarget = document.querySelector('.range-shell') || document.documentElement;
      const fsButtons = [document.getElementById('ovFs')].filter(Boolean);
      /* esc inside fullscreen is the browser's to take: it drops fullscreen before we
         ever see the key. we want the opposite - pause, stay big - so we flag the
         intent on keydown and then put the range straight back into fullscreen.
         the flag is consumed by exactly one fullscreenchange. */
      if (fsTarget.requestFullscreen && fsButtons.length) {
        const enterFs = () => {
          const p = fsTarget.requestFullscreen({ navigationUI: 'hide' });
          if (p && p.catch) p.catch(() => {
            try {
              const retry = fsTarget.requestFullscreen();
              if (retry && retry.catch) retry.catch(() => {});
            } catch (e) {}
          });
        };
        const exitFs = () => { if (document.fullscreenElement) document.exitFullscreen(); };
        const toggleFs = () => {
          escWantsFullscreen = false;
          if (document.fullscreenElement) exitFs();
          else enterFs();
        };
        fsButtons.forEach((b) => b.addEventListener('click', toggleFs));
        document.addEventListener('fullscreenchange', () => {
          const on = !!document.fullscreenElement;
          fsButtons.forEach((b) => { b.textContent = on ? 'exit fullscreen' : 'fullscreen aim'; });
          /* Shared cursor moves into the fullscreen subtree. */
          setTimeout(() => { sizeRange(); resizeXhLayer(); }, 120);
          if (escWantsFullscreen && !on) {
            escWantsFullscreen = false;
            /* the browser dropped fullscreen for our pause esc - take it back so the
               player stays fullscreen; the pause menu is already up */
            enterFs();
            return;
          }
          if (!on && (playing || counting) && !paused) {
            pauseRun();
          }
        });
        window.__fsExit = exitFs;
        window.__fsState = () => document.fullscreenElement;
      } else fsButtons.forEach((b) => b.remove());

      /* no page transition any more: every data-nav link just navigates. */

      /* ================= data ================= */
      const RANKS = [
        { id: 'iron', label: 'Iron', tier: 5, n: 'baby steps', base: 0 },
        { id: 'bronze', label: 'Bronze', tier: 8, n: 'getting better', base: 0 },
        { id: 'silver', label: 'Silver', tier: 11, n: 'not bad', base: 0 },
        { id: 'gold', label: 'Gold', tier: 14, n: 'the classic', base: 1 },
        { id: 'plat', label: 'Platinum', tier: 17, n: 'respectable', base: 1 },
        { id: 'diamond', label: 'Diamond', tier: 20, n: 'ego arc', base: 2 },
        { id: 'asc', label: 'Ascendant', tier: 23, n: 'getting serious', base: 2 },
        { id: 'imm', label: 'Immortal', tier: 26, n: 'like me', base: 3 },
        { id: 'rad', label: 'Radiant', tier: 27, n: 'why are you here 💀', base: 3 }
      ];

      const DIFFS = [
        { id: 0, label: 'Iron lobby warmup', short: 'rookie', desc: 'giant targets, zero stress. pure warmup vibes.', size: 1.5, respawn: 0.5, pts: 60, track: 0.65, medal: 'pat on the head difficulty' },
        { id: 1, label: 'Ranked lobby', short: 'ranked', desc: 'the standard grind. honest targets, honest times.', size: 1.0, respawn: 1.0, pts: 100, track: 1.0, medal: 'the classic ranked feel' },
        { id: 2, label: 'Asc lobby', short: 'ascendant', desc: 'small targets, quick swaps. no freebies.', size: 0.72, respawn: 1.4, pts: 150, track: 1.3, medal: 'targets have an ego now' },
        { id: 3, label: 'Radiant trials', short: 'radiant', desc: 'tiny, fast, merciless. good luck champion.', size: 0.52, respawn: 2.0, pts: 220, track: 1.65, medal: 'this diff is genuinely evil' }
      ];

      const BENCH = [
        { min: 15000, tier: 27, name: 'RADIANT', pun: 'OMG ur better than me (nah not really)' },
        { min: 12000, tier: 26, name: 'IMMORTAL', pun: 'ok ok we might be related' },
        { min: 10000, tier: 23, name: 'ASCENDANT', pun: 'certified kixot trainee' },
        { min: 8000, tier: 20, name: 'DIAMOND', pun: 'diamond hands, diamond aim' },
        { min: 6800, tier: 17, name: 'PLATINUM', pun: 'plat patrol reporting for duty' },
        { min: 5600, tier: 14, name: 'GOLD', pun: 'gold. shiny. like my future' },
        { min: 4400, tier: 11, name: 'SILVER', pun: 'aim still buffering' },
        { min: 2400, tier: 8, name: 'BRONZE', pun: 'bronze is just iron with confidence' },
        { min: -1, tier: 5, name: 'IRON', pun: 'the targets send their regards' }
      ];
      /* per-run benchmarks: flick + precision use the full rank ladder on solo runs.
         tracking is hold-scored (140/sec, 30s cap ~4.2k) so it gets its own honest ladder. */
      const BENCH_TRACK = [
        { min: 2500, tier: 27, name: 'RADIANT', pun: BENCH[0].pun },
        { min: 2000, tier: 26, name: 'IMMORTAL', pun: BENCH[1].pun },
        { min: 1600, tier: 23, name: 'ASCENDANT', pun: BENCH[2].pun },
        { min: 1300, tier: 20, name: 'DIAMOND', pun: BENCH[3].pun },
        { min: 1100, tier: 17, name: 'PLATINUM', pun: BENCH[4].pun },
        { min: 900, tier: 14, name: 'GOLD', pun: BENCH[5].pun },
        { min: 650, tier: 11, name: 'SILVER', pun: BENCH[6].pun },
        { min: 300, tier: 8, name: 'BRONZE', pun: BENCH[7].pun },
        { min: -1, tier: 5, name: 'IRON', pun: BENCH[8].pun }
      ];
      const runBenchFor = (m) => (m === 'track' ? BENCH_TRACK : BENCH);

      const GOALS = [
        { id: 'flicks', label: 'Flicks' },
        { id: 'precision', label: 'Precision' },
        { id: 'tracking', label: 'Tracking' },
        { id: 'sens', label: 'Sens / aim feel' },
        { id: 'consistency', label: 'Consistency' }
      ];
      const DIFF_CHOICE = [
        { id: -1, label: 'easier than my rank' },
        { id: 0, label: 'exactly my rank level' },
        { id: 1, label: 'harder than my rank' }
      ];
      const HOURS = ['0 to 5', '5 to 15', '15 to 30', '30+'];
      const SENSFEEL = ['too fast', 'just right', 'too slow', 'no idea'];

      const answers = { rank: null, goals: new Set(), diffChoice: 0, hours: null, sens: null };
      let diff = DIFFS[1];
      let session = null; // { list: [{mode,label,set,n}], idx, count, guided: bool }
      let hasPlan = false;

      const rankBase = () => (RANKS.find((r) => r.id === answers.rank) || { base: 1 }).base;
      const applyDifficulty = () => {
        const want = Math.max(0, Math.min(DIFFS.length - 1, rankBase() + (answers.diffChoice || 0)));
        diff = DIFFS[want];
        document.querySelectorAll('#optDiffLive .opt').forEach((b) =>
          b.classList.toggle('is-on', +b.dataset.v === want));
      };

      const buildOpts = (el, items, multi, onPick) => {
        items.forEach((it) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'opt';
          if (typeof it === 'string') { b.textContent = it; b.dataset.v = it; }
          else {
            b.innerHTML = (it.tier ? '<img src="' + TIER + '/' + it.tier + '-smallicon.png" alt="" width="256" height="256" fetchpriority="low" decoding="async" />' : '') +
              it.label + (it.n ? ' <span style="opacity:.82">' + it.n + '</span>' : '');
            b.dataset.v = it.id;
          }
          b.addEventListener('click', () => {
            if (multi) { b.classList.toggle('is-on'); }
            else { el.querySelectorAll('.opt').forEach((o) => o.classList.remove('is-on')); b.classList.add('is-on'); }
            onPick(b);
          });
          el.appendChild(b);
        });
      };

      const refreshSurvey = () => {
        const ok = answers.rank && answers.hours && answers.sens && answers.goals.size > 0;
        $('#btnPlan').disabled = !ok;
        $('#surveyHint').textContent = ok ? 'locked in'
          : (!answers.rank ? 'pick a rank to start'
          : answers.goals.size === 0 ? 'now pick at least one goal'
          : (!answers.hours || !answers.sens) ? 'almost there' : '');
      };

      buildOpts($('#qRank'), RANKS, false, (b) => { answers.rank = b.dataset.v; applyDifficulty(); refreshSurvey(); });
      buildOpts($('#qGoal'), GOALS, true, () => {
        answers.goals.clear();
        $('#qGoal').querySelectorAll('.opt.is-on').forEach((o) => answers.goals.add(o.dataset.v));
        refreshSurvey();
      });
      buildOpts($('#qDiff'), DIFF_CHOICE, false, (b) => { answers.diffChoice = +b.dataset.v; applyDifficulty(); refreshSurvey(); });
      buildOpts($('#qHours'), HOURS, false, (b) => { answers.hours = b.dataset.v; refreshSurvey(); });
      buildOpts($('#qSens'), SENSFEEL, false, (b) => { answers.sens = b.dataset.v; refreshSurvey(); });

      buildOpts($('#optDiffLive'), DIFFS.map((d) => ({ id: d.id, label: d.label })), false, (b) => {
        diff = DIFFS[+b.dataset.v];
        if (!playing && !paused && scene) { clearTargets(); for (let i = 0; i < MODES[mode].field; i++) spawnTarget(); }
      });

      /* ================= plan + session ================= */
      const PLAN_LIBRARY = {
        flicks: { name: 'Flick discipline', tag: 'flick range', desc: '2 flick runs daily. turn, click, dont think. thinking is for controllers.' },
        precision: { name: 'Micro precision', tag: 'precision range', desc: 'small targets, slow is smooth, smooth is fast. 2 runs minimum.' },
        tracking: { name: 'Tracking', tag: 'tracking range', desc: 'chase the bot and never let go. 3 runs. glue hands by friday.' },
        sens: { name: 'Sens calibration', tag: 'settings' },
        consistency: { name: 'Consistency', tag: 'any mode', desc: 'same mode, same time, every day. the report card will snitch on you.' }
      };
      /* guided workout steps per goal: mode + how many runs */
      const WORKOUT = {
        flicks: { mode: 'flick', runs: 2 },
        precision: { mode: 'precision', runs: 2 },
        tracking: { mode: 'track', runs: 3 },
        sens: { mode: 'flick', runs: 1 },
        consistency: { mode: 'precision', runs: 1 }
      };

      /* plain-english name for a mode, used everywhere the guide talks about itself */
      const modeLabel = (m) => ({ flick: 'flick', precision: 'precision', track: 'tracking' }[m] || m);
      /* the guide names its picks and nothing more: "2 flick runs and 3 tracking runs".
         no dashes, no pep talks, just the counts */
      const describeWorkout = (list) => {
        const parts = list.map((s) => s.runs + ' ' + modeLabel(s.mode) + ' run' + (s.runs === 1 ? '' : 's'));
        if (parts.length <= 1) return parts[0] || '';
        return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
      };

      $('#btnPlan').addEventListener('click', () => {
        hasPlan = true;
        stats = { flick: null, precision: null, track: null };
        $('#btnResults').disabled = true;
        applyDifficulty();
        const grid = $('#planGrid');
        grid.innerHTML = '';
        [...answers.goals].forEach((g) => {
          const p = PLAN_LIBRARY[g];
          const d = document.createElement('div');
          d.className = 'plan-item';
          d.innerHTML = '<span class="tag">' + p.tag + '</span><h3>' + p.name + '</h3>' + (g === 'sens' ? '' : '<p>' + p.desc + '</p>');
          grid.appendChild(d);
        });
        const base = document.createElement('div');
        base.className = 'plan-item';
        base.innerHTML = '<span class="tag">always</span><h3>Warm up first</h3><p>one flick run, one precision run, then touch grass (optional).</p>';
        grid.appendChild(base);
        const dItem = document.createElement('div');
        dItem.className = 'plan-item';
        dItem.innerHTML = '<span class="tag">difficulty</span><h3>' + diff.label + '</h3><p>' + diff.desc + '</p>';
        grid.appendChild(dItem);

        const rankName = (RANKS.find((r) => r.id === answers.rank) || {}).label || '?';
        const roasts = {
          iron: 'iron to radiant speedrun, any%, no cheats',
          bronze: 'bronze is just iron with confidence.',
          silver: 'silver: where aim goes to hibernate',
          gold: 'gold. the grind is real and so is the suffering.',
          plat: 'plat, the rank of "i almost had it"',
          diamond: 'diamond ego vs diamond aim, fight',
          asc: 'ascendant, aka immortal waiting room.',
          imm: 'immortal crew checking in we train anyway.',
          rad: 'radiant using my trainer? mom come pick me up im famous'
        };
        $('#planRoast').textContent = roasts[answers.rank] || '';

        // build the guided session from the plan
        const list = [];
        [...answers.goals].forEach((g) => {
          const w = WORKOUT[g];
          if (!w) return;
          const existing = list.find((s) => s.mode === w.mode);
          if (existing) existing.runs = Math.min(4, existing.runs + w.runs - 1);
          else list.push({ mode: w.mode, runs: w.runs });
        });
        if (!list.length) list.push({ mode: 'flick', runs: 2 });
        session = { list, idx: 0, count: 0, guided: true, done: false };
        const total = list.reduce((a, s) => a + s.runs, 0);
        /* the guide line spells out the exercises it picked, with counts */
        const gl = $('#guideList');
        if (gl) gl.textContent = describeWorkout(list);

        $('#stepSurvey').classList.add('hidden');
        enterRange(true);
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      });

      const enterRange = (guided) => {
        if (session) { session.guided = guided; session.idx = 0; session.count = 0; session.done = false; }
        updateSessionBanner();
        /* guided: land on the plan's FIRST exercise. plan says 3× tracking? the range
           opens on TRACKING. never auto flick, the guide owns the order. */
        if (guided && session && session.list && session.list.length) {
          const first = document.querySelector('.mode-btn[data-mode="' + session.list[0].mode + '"]');
          if (first && !first.disabled) first.click();
        }
        $('#stepPlan').classList.add('hidden');
        $('#stepSettings').classList.remove('hidden');
        $('#dojoLauncher').hidden = true;
        $('#btnBackPlan').textContent = 'Back to plan';
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
        setTimeout(() => { sizeRange(); resizeXhLayer(); }, 80);
      };
      $('#btnGuided').addEventListener('click', () => enterRange(true));
      $('#btnFree').addEventListener('click', () => enterRange(false));
      $('#btnRedo').addEventListener('click', () => {
        $('#stepPlan').classList.add('hidden');
        $('#stepSurvey').classList.remove('hidden');
      });
      $('#btnBackPlan').addEventListener('click', () => {
        if ((playing && !paused) || counting) return;
        if (!hasPlan) { returnToModes(); return; }
        if (paused) {
          if (!confirm('Leave this drill? This unfinished run will not be saved.')) return;
          document.querySelector('.mode-btn.is-active').click(); /* back to a clean start screen */
        }
        $('#stepSettings').classList.add('hidden');
        $('#stepPlan').classList.remove('hidden');
      });
      $('#btnResults').addEventListener('click', () => {
        $('#stepSettings').classList.add('hidden');
        $('#stepResults').classList.remove('hidden');
        buildResults();
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      });

      /* locked report card: stays greyed until earned. hovering the wrapper pops the
         right note for the session you picked (guide vs individual). */
      const lockWrap = $('#lockWrap');
      const lockPop = $('#lockPop');
      const btnResultsEl = $('#btnResults');
      if (lockWrap && lockPop && btnResultsEl) {
        const syncLock = () => lockWrap.classList.toggle('is-locked', btnResultsEl.disabled);
        new MutationObserver(syncLock).observe(btnResultsEl, { attributes: true, attributeFilter: ['disabled'] });
        syncLock();
        const fillLockPop = () => {
          lockPop.textContent = (session && session.guided)
            ? 'guided: complete the guide to unlock your report card'
            : 'individual: complete each exercise once to unlock your report card';
        };
        lockWrap.addEventListener('pointerenter', fillLockPop);
        lockWrap.addEventListener('focusin', fillLockPop);
      }

      /* the guide leads, but it never locks anyone out: every mode stays playable.
         a live run keeps its mode. pausing opens restart and the other exercises. */
      const syncModeButtons = () => {
        const busy = playing || counting;
        const live = (playing && !paused) || counting;
        overlay.parentElement.classList.toggle('is-paused', playing && paused && !counting && !lockPending);
        document.querySelectorAll('[data-pause-mode]').forEach((b) => { b.hidden = b.dataset.pauseMode === mode; });
        document.querySelectorAll('#optDiffLive button, #btnQuick').forEach(control => { control.disabled = busy; });
        $('#btnBackPlan').disabled = live;
        $('#myProgress').hidden = busy;
        document.querySelector('a[href="#myProgress"]').hidden = busy;
        document.querySelectorAll('.mode-btn').forEach((b) => {
          b.disabled = live;
        });
      };

      const updateSessionBanner = () => {
        const b = $('#sessionBanner');
        syncModeButtons();
        if (!session || !session.guided) { b.classList.remove('is-on'); return; }
        const step = session.list[session.idx];
        /* the guide leads and names the exercise it picked so the player knows what
           to aim at */
        b.textContent = 'guided · ' + modeLabel(step.mode) + ' run ' + (session.count + 1) + '/' + step.runs + ' · workout ' + (session.idx + 1) + '/' + session.list.length;
        b.classList.add('is-on');
      };

      const sessionAdvance = () => {
        if (!session || !session.guided) return null;
        const step = session.list[session.idx];
        session.count++;
        if (session.count < step.runs) { updateSessionBanner(); return step.mode; }
        session.count = 0;
        session.idx++;
        if (session.idx >= session.list.length) { session.idx = 0; session.done = true; updateSessionBanner(); return 'done'; }
        updateSessionBanner();
        return session.list[session.idx].mode;
      };

      /* ================= settings ================= */
      const settings = { dpi: 800, color: '#ffffff', style: 'cross', outline: false, len: 4, thick: 1, gap: 2, sens: 0.4 };
      /* hit: 'skin' the picked skin's kill sounds, 'soft' short ticks, 'off' none.
         volume 50 is the normal level; every Dojo sound goes through it. */
      const sound = { hit: 'skin', volume: 50, muted: false };
      try {
        const saved = JSON.parse(localStorage.getItem('kixot_sound') || 'null');
        if (saved && (saved.version === 1 || saved.version === 2)) {
          /* version 1 saved 'soft' as its default, so there it was not a choice */
          if (['soft', 'skin', 'off'].includes(saved.hit) && !(saved.version === 1 && saved.hit === 'soft')) sound.hit = saved.hit;
          if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 100) sound.volume = Math.round(saved.volume);
        }
      } catch { /* Keep defaults when settings storage is unavailable or damaged. */ }
      let mouseInputMode = 'unlocked', inputWarning = '';
      /* ---- valorant sens math, exact ----
         valorant turns 0.07 degrees per mouse COUNT per sens point, on raw input.
         request unadjusted movement and report browsers that cannot confirm it.
         DPI is already reflected in raw counts from the mouse. Do not multiply
         those counts by DPI, display scaling or frame time. */
      const sensitivityMath = window.KixotSensitivity;
      const degPerCount = (sens) => sensitivityMath.degrees(1, sens);
      try {
        const saved = JSON.parse(localStorage.getItem('kixot_sens') || 'null');
        if (saved && (saved.version === undefined || saved.version === 1)) {
          if (Number.isFinite(saved.sens) && saved.sens >= 0.001 && saved.sens <= 10) settings.sens = saved.sens;
          if (Number.isSafeInteger(saved.dpi) && saved.dpi >= 50 && saved.dpi <= 64000) settings.dpi = saved.dpi;
        }
      } catch { /* Keep defaults when settings storage is unavailable or damaged. */ }

      /* one pass paints the whole reticle in a single colour. "outline" = a fat dark
         pass laid down first, so the crosshair stays readable even on a bright target. */
      const paintXh = (g, cx, cy, L, G, dotR, w, col) => {
        g.strokeStyle = col; g.fillStyle = col; g.lineWidth = w;
        if (settings.style === 'dot' || settings.style === 'tdot') { g.beginPath(); g.arc(cx, cy, dotR(w), 0, Math.PI * 2); g.fill(); }
        if (settings.style === 'circle') { g.beginPath(); g.arc(cx, cy, G + L, 0, Math.PI * 2); g.stroke(); }
        if (settings.style === 'cross' || settings.style === 'tdot') {
          g.beginPath();
          g.moveTo(cx - G - L, cy); g.lineTo(cx - G, cy);
          g.moveTo(cx + G, cy); g.lineTo(cx + G + L, cy);
          g.moveTo(cx, cy - G - L); g.lineTo(cx, cy - G);
          g.moveTo(cx, cy + G); g.lineTo(cx, cy + G + L);
          g.stroke();
        }
        if (settings.style === 'outline') {
          g.beginPath();
          g.rect(cx - G - L, cy - w / 2, L, w);
          g.rect(cx + G, cy - w / 2, L, w);
          g.rect(cx - w / 2, cy - G - L, w, L);
          g.rect(cx - w / 2, cy + G, w, L);
          g.stroke();
        }
      };
      const drawXh = () => {
        const c = $('#xhCanvas');
        const g = c.getContext('2d');
        const S = 152, cx = S / 2, cy = S / 2;
        const L = settings.len * 4, G = settings.gap * 4, T = Math.max(1.5, settings.thick * 2);
        g.clearRect(0, 0, S, S);
        g.shadowColor = 'transparent'; g.shadowBlur = 0;
        if (settings.outline) paintXh(g, cx, cy, L, G, (w) => Math.max(1.5, w), T + 3, '#000000');
        paintXh(g, cx, cy, L, G, (w) => Math.max(1.5, w), T, settings.color);
        g.shadowBlur = 0;
      };
      const saveSensitivity = () => {
        try { localStorage.setItem('kixot_sens', JSON.stringify({ version: 1, dpi: settings.dpi, sens: settings.sens })); }
        catch { $('#sensitivityStatus').textContent = 'Settings stay in this visit. Browser storage is unavailable.'; }
      };
      const applySensitivity = sens => {
        if (!Number.isFinite(sens) || sens < 0.001 || sens > 10) {
          $('#sensitivityStatus').textContent = 'Sensitivity must be between 0.001 and 10.';
          return false;
        }
        settings.sens = sens;
        $('#rngSens').value = Number(sens.toFixed(8));
        $('#sensitivityStatus').textContent = inputWarning;
        saveSensitivity();
        return true;
      };

      const buildChips = (el, pairs, onPick) => {
        pairs.forEach((p) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'opt'; b.textContent = p[1]; b.dataset.v = p[0];
          b.addEventListener('click', () => {
            el.querySelectorAll('.opt').forEach((o) => o.classList.remove('is-on'));
            b.classList.add('is-on');
            onPick(p[0]);
          });
          el.appendChild(b);
        });
      };

      /* every crosshair control updates BOTH the preview and the live overlay */
      const updateCrosshairs = () => { drawXh(); drawXhLayer(); };

      buildChips($('#optColor'), [
        ['#ffffff', 'white'], ['#00ff88', 'green'], ['#00e5ff', 'cyan'],
        ['#ffe600', 'yellow'], ['#ff2d95', 'magenta'], ['#ff3b3b', 'red']
      ], (v) => { settings.color = v; updateCrosshairs(); });
      buildChips($('#optStyle'), [['cross', '✚ cross'], ['dot', '• dot'], ['tdot', '✚ dot center'], ['circle', '◯ circle'], ['outline', '▢ outline']], (v) => { settings.style = v; updateCrosshairs(); });
      buildChips($('#optOutline'), [['off', 'off'], ['on', 'on']], (v) => { settings.outline = v === 'on'; updateCrosshairs(); });
      $('#optColor').children[0].classList.add('is-on');
      $('#optStyle').children[0].classList.add('is-on');
      $('#optOutline').children[0].classList.add('is-on');

      const bindRange = (id, valId, key, fmt) => {
        const r = $(id);
        r.addEventListener('input', () => {
          settings[key] = parseInt(r.value, 10);
          $(valId).textContent = fmt(settings[key]);
          updateCrosshairs();
        });
      };
      bindRange('#rngLen', '#valLen', 'len', (v) => v);
      bindRange('#rngThick', '#valThick', 'thick', (v) => v);
      bindRange('#rngGap', '#valGap', 'gap', (v) => v);

      const readSensitivityInputs = () => {
        const dpi = $('#rngDpi').valueAsNumber;
        if (!$('#rngDpi').checkValidity() || !Number.isSafeInteger(dpi)) { $('#sensitivityStatus').textContent = 'Enter DPI from 50 to 64000.'; return; }
        const sens = $('#rngSens').valueAsNumber;
        if (!$('#rngSens').checkValidity() || !Number.isFinite(sens)) {
          $('#sensitivityStatus').textContent = 'Enter sens from 0.001 to 10.';
          return;
        }
        settings.dpi = dpi;
        applySensitivity(sens);
      };
      $('#rngDpi').addEventListener('input', readSensitivityInputs);
      $('#rngDpi').value = settings.dpi;
      $('#rngSens').addEventListener('input', readSensitivityInputs);
      $('#rngSens').value = settings.sens;
      drawXh();

      /* ================= live crosshair overlay ================= */
      const xhLayer = $('#xhLayer');
      const resizeXhLayer = () => {
        const w = xhLayer.clientWidth, h = xhLayer.clientHeight;
        if (w && h && (xhLayer.width !== w || xhLayer.height !== h)) { xhLayer.width = w; xhLayer.height = h; }
        drawXhLayer();
      };
      const drawXhLayer = () => {
        if (!xhLayer.width || !xhLayer.height) return;
        const g = xhLayer.getContext('2d');
        const cx = xhLayer.width / 2, cy = xhLayer.height / 2;
        const L = settings.len * 2, G = settings.gap * 2, T = Math.max(1.5, settings.thick * 1.5);
        g.clearRect(0, 0, xhLayer.width, xhLayer.height);
        g.shadowColor = 'transparent'; g.shadowBlur = 0;
        if (settings.outline) paintXh(g, cx, cy, L, G, (w) => Math.max(1.5, w * 0.8), T + 3, '#000000');
        paintXh(g, cx, cy, L, G, (w) => Math.max(1.5, w * 0.8), T, settings.color);
        g.shadowBlur = 0;
      };
      window.addEventListener('resize', () => { sizeRange(); resizeXhLayer(); });

      /* ================= 3D range ================= */
      const MODES = {
        flick:     { name: ['FLICK', 'RANGE'],     desc: 'bring out your inner you.', dur: 30, field: 3, size: 0.55 },
        precision: { name: ['PRECISION', 'RANGE'], desc: 'bring out your inner you.', dur: 30, field: 3, size: 0.3 },
        track:     { name: ['TRACKING', 'RANGE'],  desc: 'bring out your inner you.', dur: 30, field: 1, size: 0.6, how: 'hold left click and stay on the bot', howTouch: 'hold fire and stay on the bot' }
      };

      const canvas3d = $('#range3d');
      const overlay = $('#overlay');
      const ovTitle = $('#ovTitle');
      const ovDesc = $('#ovDesc');
      const ovBig = $('#ovBig');
      const ovMsg = $('#ovMsg');
      const ovRank = $('#ovRank');
      const ovNext = $('#ovNext');
      const ovBtn = $('#ovBtn');
      const ovBtn2 = $('#ovBtn2');
      const hudScore = $('#hudScore');
      const hudTime = $('#hudTime');
      const hudAcc = $('#hudAcc');
      const hudStreak = $('#hudStreak');
      const hudStreakLabel = $('#hudStreakLabel');
      const holdPrompt = $('#holdPrompt');
      const rangeNote = $('#rangeNote');
      const fireBtn = $('#fireBtn');
      const isTouch = window.matchMedia('(pointer: coarse)').matches;

      let renderer = null, scene = null, camera = null, gun = null;
      let fullscreenView = null, windowInputScale = 1;
      let yaw = 0, pitch = 0;
      let playing = false, locked = false, paused = false;
      /* true only while the 3-2-1 is on screen. the 30s exercise clock is held
         until this clears, so the countdown never eats into the run. */
      let counting = false;
      let mode = 'flick';
      let score = 0, hits = 0, shots = 0, streak = 0, bestStreak = 0, onT = 0, timeLeft = 30;
      let targets = [];
      let stats = { flick: null, precision: null, track: null };
      let runConfiguration = null;
      let runStarted = false;
      const markDrillStarted = () => {
        if (runStarted || !playing || paused || counting) return;
        runStarted = true;
        window.KixotAnalytics?.track('drill_started', { drill_mode: mode, difficulty: runConfiguration.difficulty });
      };
      let lastT = 0, rafId = null, countdownTimer = null, lockPending = false;
      let holding = false;
      /* tracking fires for as long as the button is down, at the vandal's own rate */
      const FIRE_GAP = 1 / 9.75;
      let fireWait = 0, idleFor = 0, volley = 0, onBot = false, flash = null;
      const howTo = () => (isTouch ? MODES[mode].howTouch : MODES[mode].how) || '';
      const liveNote = () => (isTouch
        ? (mode === 'track' ? 'drag to aim · hold fire on the bot' : 'drag to aim · tap fire to shoot')
        : (mode === 'track' ? 'hold left click on the bot' : 'click to shoot') + ' · esc to pause · m to ' + (sound.muted ? 'unmute' : 'mute'));

      /* valorant has NO yaw limit: you can spin all day, and big tracking turns are
         normal. the old hard ±180° wall silently swallowed every further mouse
         movement once you reached it, which reads as "my aim feels slow/stuck".
         pitch still stops at valorant's ~89° so you can't flip over. */
      const PITCH_LIMIT = 89 * Math.PI / 180;
      const clampPitch = () => { pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, pitch)); };

      /* pointer lock can be blocked right after esc (browser cooldown). never let it throw.
         unadjustedMovement:1 asks chrome to skip the os mouse accel (enhance pointer
         precision) for this pointer - raw counts like valorant. browsers that don't
         support it just take the normal path, everything still works. */
      let lockRequest = false;
      const safeLock = async () => {
        if (locked || lockRequest || isTouch) return;
        lockRequest = true;
        mouseInputMode = 'pending';
        try {
          // Older APIs may silently ignore options, even when the lock succeeds.
          let readRawOption = false;
          const request = canvas3d.requestPointerLock({ get unadjustedMovement() { readRawOption = true; return true; } });
          const confirmsRawOption = readRawOption && typeof request?.then === 'function';
          await request;
          mouseInputMode = confirmsRawOption ? 'raw' : 'unknown';
          inputWarning = confirmsRawOption ? '' : 'Raw mouse input could not be verified in this browser; sensitivity may differ.';
          $('#sensitivityStatus').textContent = inputWarning;
        } catch (error) {
          // Only unsupported raw input needs a second request. Other failures wait for a click.
          if (error?.name === 'NotSupportedError') {
            try {
              await canvas3d.requestPointerLock();
              mouseInputMode = 'adjusted';
              inputWarning = 'Raw mouse input is unavailable in this browser; sensitivity may differ.';
              $('#sensitivityStatus').textContent = inputWarning;
            } catch { mouseInputMode = 'unlocked'; }
          } else mouseInputMode = 'unlocked';
        } finally { lockRequest = false; }
      };

      const sizeRange = () => {
        if (!renderer) return;
        const cap = matchMedia('(max-width: 768px), (pointer: coarse)').matches ? 1.25 : 1.75;
        const ratio = Math.min(window.devicePixelRatio || 1, cap);
        if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
        const w = canvas3d.clientWidth, h = canvas3d.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        const fullscreen = !!document.fullscreenElement?.contains(canvas3d);
        const pixelRatio = window.devicePixelRatio || 1;
        if (fullscreen) fullscreenView = { width: w, pixelRatio };
        const reference = fullscreenView
          ? fullscreenView.width * fullscreenView.pixelRatio / pixelRatio
          : Number(window.screen?.width) || window.innerWidth;
        // Keep the wider windowed view and compensate its smaller on-screen scale.
        // Fullscreen and touch retain their existing input response.
        windowInputScale = fullscreen || isTouch ? 1 : sensitivityMath.windowScale(w, Math.max(window.innerWidth, reference));
        camera.fov = sensitivityMath.projection(w, h).verticalFov;
        camera.updateProjectionMatrix();
      };
      new ResizeObserver(() => { sizeRange(); resizeXhLayer(); }).observe(canvas3d);

      /* three.js is ~600kb and the survey takes a while, so it only loads when
         the range actually appears. loadThree() injects the script once and
         resolves when THREE is ready. if the cdn fails we fail soft and the
         rest of the page keeps working. */
      let threeLoad = null;
      const loadThree = () => {
        if (window.THREE) return Promise.resolve();
        if (threeLoad) return threeLoad;
        threeLoad = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'assets/vendor/three/three.min.js';
          s.onload = () => resolve();
          s.onerror = () => { threeLoad = null; reject(new Error('three.js cdn unreachable')); };
          document.head.appendChild(s);
        });
        return threeLoad;
      };

      const init3d = () => {
        if (!window.THREE) return; /* loadThree() has not finished yet */
        if (renderer) return;
        /* antialias only on low-dpi screens: at high dpr it's invisible and just eats frames */
        const dpr = window.devicePixelRatio || 1;
        renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: dpr < 1.5, powerPreference: 'high-performance' });
        /* cap pixel ratio: phones at dpr 3 were rendering 9x the pixels. that was the stutter */
        renderer.setPixelRatio(Math.min(dpr, matchMedia('(max-width: 768px), (pointer: coarse)').matches ? 1.25 : 1.75));
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x000000);
        scene.fog = new THREE.Fog(0x000000, 24, 70);

        /* 103 here is a placeholder; sizeRange() pins the fov to valorant's exact
           103 horizontal degrees for the current aspect ratio on every resize */
        camera = new THREE.PerspectiveCamera(71, 2, 0.1, 200);
        camera.position.set(0, 1.6, 6);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, 0);

        scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, 0.75));
        const dir = new THREE.DirectionalLight(0xffffff, 0.7);
        dir.position.set(5, 10, 4);
        scene.add(dir);
        const rim = new THREE.PointLight(0xffffff, 0.55, 34);
        rim.position.set(0, 3, -14);
        scene.add(rim);

        const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.95 }));
        floor.rotation.x = -Math.PI / 2;
        scene.add(floor);
        scene.add(new THREE.GridHelper(80, 40, 0x1c1c1c, 0x1c1c1c));

        const wallMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.9 });
        const back = new THREE.Mesh(new THREE.PlaneGeometry(44, 12), wallMat);
        back.position.set(0, 6, -22);
        scene.add(back);
        const wallL = new THREE.Mesh(new THREE.PlaneGeometry(56, 12), wallMat);
        wallL.position.set(-22, 6, 6); wallL.rotation.y = Math.PI / 2;
        scene.add(wallL);
        const wallR = wallL.clone(); wallR.position.x = 22; wallR.rotation.y = -Math.PI / 2;
        scene.add(wallR);

        const strip = new THREE.Mesh(new THREE.PlaneGeometry(44, 0.09), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        strip.position.set(0, 8.6, -21.9);
        scene.add(strip);
        const strip2 = new THREE.Mesh(new THREE.PlaneGeometry(44, 0.05), new THREE.MeshBasicMaterial({ color: 0x555555 }));
        strip2.position.set(0, 1.1, -21.9);
        scene.add(strip2);

        gun = new THREE.Group();
        gunBox = new THREE.Group();
        gun.add(gunBox);
        const metal = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.45, metalness: 0.75 });
        const dark = new THREE.MeshStandardMaterial({ color: 0x0f0f0f, roughness: 0.6, metalness: 0.4 });
        const wood = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7, metalness: 0.05 });
        const accent = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.4 });
        const box = (w, h, d, mat, x, y, z, rx) => {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
          m.position.set(x, y, z);
          if (rx) m.rotation.x = rx;
          gunBox.add(m);
          return m;
        };
        box(0.09, 0.13, 0.62, metal, 0, 0, -0.18);
        box(0.05, 0.05, 0.85, dark, 0, 0.015, -0.95);
        box(0.085, 0.1, 0.42, dark, 0, -0.005, -0.62);
        box(0.1, 0.05, 0.16, wood, 0, -0.06, -0.66);
        box(0.08, 0.11, 0.3, dark, 0, -0.02, 0.22);
        box(0.08, 0.16, 0.06, wood, 0, -0.07, 0.38, 0.25);
        box(0.06, 0.22, 0.09, dark, 0, -0.16, -0.06, 0.28);
        box(0.06, 0.16, 0.08, dark, 0, -0.13, 0.12, 0.4);
        box(0.02, 0.05, 0.05, accent, 0, 0.09, -0.42);
        box(0.02, 0.03, 0.02, accent, 0, 0.085, -0.02);
        gun.position.set(0.34, -0.34, -0.62);
        gun.rotation.y = -0.06;
        camera.add(gun);
        scene.add(camera);
        applySkinModel(window.KixotSkin);

        sizeRange();
        for (let i = 0; i < MODES[mode].field; i++) spawnTarget();
      };

      /* optional 3d skin models: a skin only swaps the gun when assets/dojo-assets.json
         lists a model file for it. anything missing or broken keeps the built-in gun. */
      let gunBox = null, gunModel = null, muzzle = null, gunEnv = null, skinToken = 0, gltfLoad = null;
      const loadGltf = () => {
        if (THREE.GLTFLoader) return Promise.resolve();
        if (gltfLoad) return gltfLoad;
        gltfLoad = new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'assets/vendor/three/GLTFLoader.js';
          s.onload = () => resolve();
          s.onerror = () => { gltfLoad = null; reject(new Error('model loader unreachable')); };
          document.head.appendChild(s);
        });
        return gltfLoad;
      };
      const applySkinModel = (skin) => {
        if (!gun || !window.THREE) return;
        if (!muzzle) muzzle = new THREE.Vector3();
        const expected = ++skinToken;
        if (gunModel) { gun.remove(gunModel); gunModel = null; }
        muzzle.set(0, 0.015, -1.4);
        gunBox.visible = true;
        if (!skin) return;
        if (!skin.model) {
          /* no 3d model for this skin: hold its official render where the gun sits.
             the standard vandal keeps the built-in gun. */
          if (!skin.icon || skin.name === 'Standard Vandal') return;
          const loader = new THREE.TextureLoader();
          loader.setCrossOrigin('anonymous');
          loader.load(skin.icon, (texture) => {
            if (expected !== skinToken) { texture.dispose(); return; }
            const ratio = texture.image && texture.image.width ? texture.image.height / texture.image.width : 0.3;
            const card = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.55 * ratio), new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, fog: false }));
            /* the render shows the gun side-on with the barrel to the left: turn it
               so the barrel runs away from the camera, angled in a little so it reads. */
            card.rotation.y = -Math.PI / 2 + 0.42;
            card.position.set(0.02, 0.0, -0.5);
            gunModel = card;
            gun.add(card);
            gunBox.visible = false;
          }, undefined, () => { if (expected === skinToken) gunBox.visible = true; });
          return;
        }
        loadGltf().then(() => new Promise((resolve, reject) => new THREE.GLTFLoader().load(skin.model.url, resolve, undefined, reject))).then((gltf) => {
          if (expected !== skinToken) return;
          let model = gltf.scene;
          if (skin.model.keep && skin.model.keep.length) {
            /* a file with several guns in it: lift out the named parts and drop the rest */
            model.updateMatrixWorld(true);
            const parts = [];
            model.traverse((node) => { if (skin.model.keep.includes(node.name)) parts.push(node); });
            if (parts.length) { const picked = new THREE.Group(); parts.forEach((node) => picked.attach(node)); model = picked; }
          }
          /* the range renders in linear space with no reflections, which turns
             textured metal flat and dark. show the textures as painted and give
             the gun a small studio to reflect. */
          if (!gunEnv) {
            const studio = new THREE.Scene();
            studio.background = new THREE.Color(0x2a2a2a);
            const panel = (w, h, x, y, z, bright) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(bright, bright, bright), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
            panel(6, 3, 0, 5, 0, 3); panel(4, 4, -5, 1, 2, 1.6); panel(4, 4, 5, 1, -2, 1.1); panel(8, 2, 0, -4, 0, 0.35);
            const pmrem = new THREE.PMREMGenerator(renderer);
            gunEnv = pmrem.fromScene(studio, 0.03).texture;
            pmrem.dispose();
          }
          model.traverse((part) => {
            if (!part.isMesh) return;
            (Array.isArray(part.material) ? part.material : [part.material]).forEach((material) => {
              if (!material) return;
              if (material.map) { material.map.encoding = THREE.LinearEncoding; material.map.needsUpdate = true; }
              if (material.emissiveMap) { material.emissiveMap.encoding = THREE.LinearEncoding; material.emissiveMap.needsUpdate = true; }
              if ('envMap' in material) { material.envMap = gunEnv; material.envMapIntensity = 1.15; }
              material.needsUpdate = true;
            });
          });
          /* fan models come in any size and facing: fit the longest side to the
             built-in gun's length and point it down the barrel axis (-z). */
          let size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
          if (size.x > size.z) model.rotation.y = Math.PI / 2;
          /* which end is the muzzle? a rifle is thin at the barrel and tall at the
             stock, so compare how tall each end of the model is and turn the thin
             end away from the camera. */
          model.updateMatrixWorld(true);
          const span = new THREE.Box3().setFromObject(model), length = span.max.z - span.min.z || 1;
          const ends = [[Infinity, -Infinity], [Infinity, -Infinity]], vertex = new THREE.Vector3();
          model.traverse((part) => {
            const spots = part.isMesh && part.geometry && part.geometry.attributes.position;
            if (!spots) return;
            const step = Math.max(1, Math.floor(spots.count / 4000));
            for (let i = 0; i < spots.count; i += step) {
              vertex.fromBufferAttribute(spots, i).applyMatrix4(part.matrixWorld);
              const along = (vertex.z - span.min.z) / length;
              const end = along < 0.18 ? ends[0] : along > 0.82 ? ends[1] : null;
              if (end) { end[0] = Math.min(end[0], vertex.y); end[1] = Math.max(end[1], vertex.y); }
            }
          });
          const farTall = ends[0][1] - ends[0][0], nearTall = ends[1][1] - ends[1][0];
          if (Number.isFinite(farTall) && Number.isFinite(nearTall) && farTall > nearTall) model.rotation.y += Math.PI;
          model.rotation.y += skin.model.rotateY * Math.PI / 180;
          const holder = new THREE.Group();
          holder.add(model);
          size = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
          const longest = Math.max(size.x, size.y, size.z) || 1;
          holder.scale.setScalar(1.8 / longest * skin.model.scale);
          const center = new THREE.Box3().setFromObject(holder).getCenter(new THREE.Vector3());
          holder.position.set(-center.x, -center.y - 0.03, -center.z - 0.48);
          /* the tip of this gun's barrel, for the muzzle flash */
          holder.updateMatrixWorld(true);
          const front = new THREE.Box3().setFromObject(holder).min.z, tip = new THREE.Box3();
          holder.traverse((part) => {
            const spots = part.isMesh && part.geometry && part.geometry.attributes.position;
            if (!spots) return;
            for (let i = 0; i < spots.count; i++) {
              vertex.fromBufferAttribute(spots, i).applyMatrix4(part.matrixWorld);
              if (vertex.z < front + 0.05) tip.expandByPoint(vertex);
            }
          });
          if (!tip.isEmpty()) { tip.getCenter(muzzle); muzzle.z = front - 0.03; }
          /* the range is lit for white targets on black, which leaves a textured
             gun almost unlit. two short-range lamps travel with it instead. */
          const rig = new THREE.Group();
          const key = new THREE.PointLight(0xffffff, 1.3, 5);
          key.position.set(-0.7, 0.7, 0.5);
          const fill = new THREE.PointLight(0xffffff, 0.6, 5);
          fill.position.set(0.5, 0.2, -1.2);
          rig.add(holder, key, fill);
          gunModel = rig;
          gun.add(rig);
          gunBox.visible = false;
          document.dispatchEvent(new CustomEvent('kixot:skin-model', { detail: { name: skin.name, ok: true } }));
        }).catch((error) => {
          if (expected !== skinToken) return;
          gunBox.visible = true;
          document.dispatchEvent(new CustomEvent('kixot:skin-model', { detail: { name: skin.name, ok: false, reason: (error && error.message) || 'file missing or unreadable' } }));
        });
      };
      document.addEventListener('kixot:skin', (event) => applySkinModel(event.detail));

      /* shared geometry + material caches: zero allocations while playing = no gc stutter */
      const geoCache = {};
      const matCache = {};
      const sphereGeo = (r) => {
        const k = Math.round(r * 100);
        if (!geoCache[k]) geoCache[k] = new THREE.SphereGeometry(r, 22, 22);
        return geoCache[k];
      };
      const targetMat = (isTrack) => {
        const k = isTrack ? 'track' : 'ball';
        if (!matCache[k]) {
          matCache[k] = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0x444444,
            emissiveIntensity: 0.6,
            roughness: 0.35
          });
        }
        return matCache[k];
      };

      /* one soft round light, shared by the bot's glow and the muzzle flash. the falloff
         is smooth all the way out, so there is no visible edge. */
      let glowMap = null;
      const glowSprite = () => {
        if (!glowMap) {
          const c = document.createElement('canvas'); c.width = c.height = 256;
          const g = c.getContext('2d'), light = g.createRadialGradient(128, 128, 0, 128, 128, 128);
          for (let i = 0; i <= 24; i++) { const d = i / 24; light.addColorStop(d, 'rgba(255,255,255,' + (Math.pow(1 - d, 2.6)).toFixed(4) + ')'); }
          g.fillStyle = light; g.fillRect(0, 0, 256, 256);
          glowMap = new THREE.CanvasTexture(c);
        }
        return new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      };

      const spawnTarget = () => {
        const r = MODES[mode].size * diff.size;
        const isTrack = mode === 'track';
        const t = new THREE.Mesh(sphereGeo(r), targetMat(isTrack));
        if (isTrack) {
          t.position.set(0, 2.1, -14);
          t.userData = { r, vx: (Math.random() < 0.5 ? -1 : 1) * 2.8 * diff.track, turn: 0, wob: Math.random() * 6, lit: 0 };
          /* grey while nobody is hitting it. under fire it lights up and glows. */
          const glow = glowSprite();
          glow.visible = false;
          t.add(glow);
          t.userData.glow = glow;
          t.material.color.setScalar(0.42);
          t.material.emissiveIntensity = 0.12;
        } else {
          const z = -6 - Math.random() * 13, distance = camera.position.z - z;
          const halfHeight = distance * Math.tan(camera.fov * Math.PI / 360);
          const halfWidth = halfHeight * camera.aspect;
          const xLimit = Math.min(11, Math.max(0, halfWidth * 0.9 - r));
          const yMin = Math.max(1, camera.position.y - halfHeight * 0.9 + r);
          const yMax = Math.max(yMin, Math.min(5.6, camera.position.y + halfHeight * 0.9 - r));
          t.position.set((Math.random() * 2 - 1) * xLimit, yMin + Math.random() * (yMax - yMin), z);
          t.userData = { r };
        }
        scene.add(t);
        // Make a replacement hittable even before the next rendered frame.
        t.updateMatrixWorld(true);
        targets.push(t);
      };

      const clearTargets = () => {
        if (scene) targets.forEach((t) => {
          scene.remove(t);
          if (t.userData.glow) t.userData.glow.material.dispose();
        });
        targets = [];
      };

      /* sparks share one geometry + one material per burst (they fade in sync) */
      let sparkGeo = null;
      const burst = (pos, count = 10) => {
        if (reducedMotion) return;
        if (!sparkGeo) sparkGeo = new THREE.SphereGeometry(0.05, 6, 6);
        const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
        for (let i = 0; i < count; i++) {
          const s = new THREE.Mesh(sparkGeo, sparkMat);
          s.position.copy(pos);
          s.userData = { spark: true, life: 1, mat: sparkMat, v: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6) };
          scene.add(s);
          targets.push(s);
        }
      };

      let raycaster = null; /* created lazily once three.js is actually loaded */

      /* one round of held fire: the gun kicks and flashes, and the tick is higher on the bot */
      const heldShot = (hit) => {
        volley++;
        shots++;
        if (hit) hits++;
        if (!shotSound()) {
          if (hit) beep(740, 0.035, 'triangle', 0.045); else beep(170, 0.03, 'triangle', 0.05);
        }
        if (hit) burst(hit.point, 2);
        if (gun && !reducedMotion) {
          gun.position.z = -0.565;
          gun.rotation.x = 0.012;
          showFlash();
        }
      };
      const showFlash = () => {
        if (!flash) {
          flash = glowSprite();
          flash.scale.setScalar(0.2);
          gun.add(flash);
        }
        flash.position.copy(muzzle);
        flash.material.opacity = 0.55;
      };

      const shoot = () => {
        if (!playing || paused) return;
        if (mode === 'track') return; /* held fire is handled in the loop */
        const fired = shotSound();
        if (!raycaster) raycaster = new THREE.Raycaster();
        shots++;
        camera.updateMatrixWorld(true);
        raycaster.setFromCamera({ x: 0, y: 0 }, camera);
        const balls = targets.filter((t) => t.userData.r);
        const hitArr = raycaster.intersectObjects(balls, false);
        if (hitArr.length) {
          const obj = hitArr[0].object;
          hits++;
          streak++;
          bestStreak = Math.max(bestStreak, streak);
          score += diff.pts + streak * 15;
          scene.remove(obj);
          targets = targets.filter((t) => t !== obj);
          // Replace in the same shot so pausing cannot cancel a pending spawn.
          spawnTarget();
          burst(hitArr[0].point);
          hitSound(streak);
        } else {
          streak = 0;
          if (!fired) beep(150, 0.06, 'triangle', 0.07);
        }
        updateHud();
      };

      let hudScoreR = -1;
      /* every hud write is guarded - rewriting the same string every frame forces style recalc = jank */
      const setTxt = (el, v) => { if (el.__t !== v) { el.__t = v; el.textContent = v; } };
      const updateHud = () => {
        const sc = Math.round(score);
        if (sc !== hudScoreR) { hudScoreR = sc; hudScore.textContent = sc; }
        setTxt(hudTime, Math.max(0, timeLeft).toFixed(1));
        if (mode === 'track') {
          const elapsed = MODES[mode].dur - Math.max(0, timeLeft);
          const pct = elapsed > 0.3 ? Math.round(Math.min(1, onT / elapsed) * 100) : 0;
          setTxt(hudAcc, elapsed > 0.3 ? pct + '%' : '-');
          setTxt(hudStreakLabel, 'on bot');
          setTxt(hudStreak, onT.toFixed(1) + 's');
        } else {
          setTxt(hudStreakLabel, 'streak');
          setTxt(hudAcc, shots ? Math.round(hits / shots * 100) + '%' : '-');
          setTxt(hudStreak, String(streak));
        }
      };

      /* every sound leaves through one gain node, so volume, mute and "off" reach all of them */
      const audioCtx = () => { if (!beep.ctx) beep.ctx = new (window.AudioContext || window.webkitAudioContext)(); return beep.ctx; };
      const loudness = () => (sound.muted || sound.hit === 'off' ? 0 : Math.pow(sound.volume / 50, 1.7));
      const speaker = () => {
        const ctx = audioCtx();
        if (!beep.out) { beep.out = ctx.createGain(); beep.out.gain.value = loudness(); beep.out.connect(ctx.destination); }
        return beep.out;
      };
      const applyVolume = () => { if (beep.out) beep.out.gain.setTargetAtTime(loudness(), beep.ctx.currentTime, 0.015); };
      const beep = (freq, dur, type, vol) => {
        if (!loudness()) return;
        try {
          const out = speaker();
          const o = beep.ctx.createOscillator();
          const g = beep.ctx.createGain();
          o.type = type || 'square';
          o.frequency.value = freq;
          g.gain.setValueAtTime(vol || 0.05, beep.ctx.currentTime);
          g.gain.exponentialRampToValueAtTime(0.0001, beep.ctx.currentTime + (dur || 0.08));
          o.connect(g); g.connect(out);
          o.start(); o.stop(beep.ctx.currentTime + (dur || 0.08));
        } catch (e) { /* shh */ }
      };

      /* kill streak: five rising chimes, the fifth is the ace. a missed shot zeroes
         the streak in shoot(), so the next hit starts again from the first chime.
         files listed under killSounds in assets/dojo-assets.json replace the chimes. */
      const KILL_NOTES = [523.25, 659.25, 783.99, 987.77, 1174.66];
      /* sound files are optional and listed in assets/dojo-assets.json:
         shotSound and killSounds for every skin, skinSounds[name] = { shot, kills }
         for one skin. with no shot file a hit plays a chime and a miss a low beep. */
      let soundBook = {}, soundSet = { shot: null, kills: [], sprite: null };
      const clipOf = (file) => {
        if (typeof file !== 'string' || !/^[\w .'()-]+\.(mp3|ogg|wav|m4a)$/i.test(file)) return null;
        const clip = new Audio('assets/audio/' + encodeURIComponent(file));
        clip.preload = 'auto';
        return clip;
      };
      /* a kill sprite is one file holding the first to fifth kill back to back,
         with marks = [[start, end], ...] in seconds for each of them. */
      /* the whole file is decoded once and each kill is played as a slice of it.
         seeking an <audio> element instead only works when the server supports
         byte ranges; without them every kill restarted at the first sound. */
      const spriteCache = new Map();
      /* the files are mastered very hot and at different levels. bring the loudest
         tenth of a second of every kill to the same quiet level before the volume. */
      const KILL_LEVEL = 0.045;
      const levelOf = (sprite, level) => {
        sprite.gains = sprite.gains || [];
        if (sprite.gains[level]) return sprite.gains[level];
        const buffer = sprite.buffer, rate = buffer.sampleRate, size = Math.round(rate / 10), [start, end] = sprite.marks[level];
        let loudest = 0;
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          const data = buffer.getChannelData(c), last = Math.min(data.length, Math.round(end * rate));
          for (let i = Math.round(start * rate); i < last; i += size) {
            let sum = 0, n = 0;
            for (let k = i; k < Math.min(i + size, last); k += 4) { sum += data[k] * data[k]; n++; }
            if (n) loudest = Math.max(loudest, Math.sqrt(sum / n));
          }
        }
        return (sprite.gains[level] = Math.min(1, KILL_LEVEL / Math.max(loudest, 0.001)));
      };
      const spriteOf = (file, marks) => {
        const valid = Array.isArray(marks) && marks.length === 5 && marks.every((m) => Array.isArray(m) && m.length === 2 && m.every(Number.isFinite) && m[0] >= 0 && m[1] > m[0]);
        if (!valid || typeof file !== 'string' || !/^[\w .'()-]+\.(mp3|ogg|wav|m4a)$/i.test(file)) return null;
        if (!spriteCache.has(file)) {
          const sprite = { marks, buffer: null, source: null };
          fetch('assets/audio/' + encodeURIComponent(file)).then((r) => { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
            .then((bytes) => new Promise((resolve, reject) => audioCtx().decodeAudioData(bytes, resolve, reject)))
            .then((buffer) => { sprite.buffer = buffer; if (sprite.sample) { sprite.sample = false; if (soundSet.sprite === sprite && (!playing || paused)) hitSound(1); } }).catch(() => { spriteCache.delete(file); });
          spriteCache.set(file, sprite);
        }
        const sprite = spriteCache.get(file);
        if (sprite.marks !== marks) { sprite.marks = marks; sprite.gains = null; }
        return sprite;
      };
      /* a quick fade instead of a hard cut, which clicks */
      const stopSprite = (sprite) => {
        if (!sprite || !sprite.source) return;
        try { sprite.gain.gain.setTargetAtTime(0, beep.ctx.currentTime, 0.012); sprite.source.stop(beep.ctx.currentTime + 0.06); } catch (e) { /* shh */ }
        sprite.source = null;
      };
      const pickSounds = (skin) => {
        const own = (soundBook.skinSounds && skin && soundBook.skinSounds[skin.name]) || {};
        const kills = Array.isArray(own.kills) ? own.kills : Array.isArray(soundBook.killSounds) ? soundBook.killSounds : [];
        const shared = soundBook.killSprite || {};
        stopSprite(soundSet.sprite);
        /* the kill files are only fetched when the player asked for them */
        const wanted = sound.hit === 'skin';
        soundSet = { shot: clipOf(own.shot || soundBook.shotSound), kills: wanted ? kills.slice(0, 5).map(clipOf) : [], sprite: wanted ? spriteOf(own.killSprite, own.marks) || spriteOf(shared.file, shared.marks) : null };
      };
      (window.KixotDojoAssets || Promise.resolve({})).then((extra) => { soundBook = extra || {}; pickSounds(window.KixotSkin); }).catch(() => {});
      document.addEventListener('kixot:skin', (event) => pickSounds(event.detail));
      const shotSound = () => {
        if (!soundSet.shot || !loudness()) return false;
        /* a fresh copy per shot so fast taps overlap instead of cutting each other off */
        try { const clip = soundSet.shot.cloneNode(); clip.volume = Math.min(1, 0.2 * loudness()); const played = clip.play(); if (played) played.catch(() => {}); } catch (e) { return false; }
        return true;
      };
      const hitSound = (count) => {
        if (!loudness()) return;
        /* first to fifth kill in order; every kill after the fifth keeps the ace
           sound until a miss sends the streak back to the first. */
        const level = Math.min(5, Math.max(1, count)) - 1;
        if (sound.hit === 'soft') { beep(KILL_NOTES[level], 0.07, 'triangle', 0.075); return; }
        const sprite = soundSet.sprite;
        if (sprite && sprite.buffer) {
          try {
            const ctx = audioCtx();
            if (ctx.state === 'suspended') ctx.resume();
            stopSprite(sprite);
            const [start, end] = sprite.marks[level];
            const source = ctx.createBufferSource(), gain = ctx.createGain();
            source.buffer = sprite.buffer; gain.gain.value = levelOf(sprite, level);
            source.connect(gain); gain.connect(speaker());
            source.start(0, Math.min(start, sprite.buffer.duration - 0.05), Math.max(0.1, Math.min(end, sprite.buffer.duration) - start));
            sprite.source = source; sprite.gain = gain;
            return;
          } catch (e) { /* fall through to the chime */ }
        }
        const clip = soundSet.kills[level];
        if (clip) {
          try { clip.currentTime = 0; clip.volume = Math.min(1, 0.2 * loudness()); const played = clip.play(); if (played) played.catch(() => {}); return; } catch (e) { /* fall through to the chime */ }
        }
        try {
          const ctx = audioCtx(), out = speaker();
          const tone = (freq, at, dur, vol, type) => {
            const o = ctx.createOscillator();
            const g = ctx.createGain();
            o.type = type;
            o.frequency.value = freq;
            g.gain.setValueAtTime(vol, ctx.currentTime + at);
            g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + dur);
            o.connect(g); g.connect(out);
            o.start(ctx.currentTime + at); o.stop(ctx.currentTime + at + dur);
          };
          tone(KILL_NOTES[level], 0, 0.24, 0.075, 'triangle');
          tone(KILL_NOTES[level] * 2, 0, 0.14, 0.03, 'sine');
          if (level === 4) [1318.51, 1567.98, 2093].forEach((freq, i) => tone(freq, 0.09 * (i + 1), 0.34, 0.06, 'triangle'));
        } catch (e) { /* shh */ }
      };

      const saveSound = () => { try { localStorage.setItem('kixot_sound', JSON.stringify({ version: 2, hit: sound.hit, volume: sound.volume })); } catch { /* this visit only */ } };
      const showVolume = () => {
        const label = sound.muted || sound.hit === 'off' ? 'off' : sound.volume;
        $('#rngVol').value = $('#rngVolPause').value = sound.volume;
        $('#valVol').textContent = $('#valVolPause').textContent = label;
        $('#optSound').querySelectorAll('.opt').forEach((b) => b.classList.toggle('is-on', b.dataset.v === sound.hit));
      };
      const sampleSound = () => {
        if ((playing && !paused) || counting) return;
        if (beep.ctx && beep.ctx.state === 'suspended') beep.ctx.resume();
        if (soundSet.sprite && !soundSet.sprite.buffer) soundSet.sprite.sample = true; /* plays once it has loaded */
        else hitSound(1);
      };
      buildChips($('#optSound'), [['skin', 'skin kill sounds'], ['soft', 'soft'], ['off', 'off']], (v) => {
        sound.hit = v; sound.muted = false;
        saveSound(); applyVolume(); showVolume(); pickSounds(window.KixotSkin); sampleSound();
      });
      showVolume();
      ['#rngVol', '#rngVolPause'].forEach((id) => {
        $(id).addEventListener('input', () => {
          sound.volume = parseInt($(id).value, 10); sound.muted = false;
          if (sound.hit === 'off') { sound.hit = 'skin'; pickSounds(window.KixotSkin); } /* moving the slider means they want to hear it */
          applyVolume(); showVolume();
        });
        $(id).addEventListener('change', () => { saveSound(); sampleSound(); });
      });

      const loop = (ts) => {
        if (document.hidden) { rafId = null; return; }
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.05, (ts - lastT) / 1000 || 0.016);
        lastT = ts;
        /* range hidden (survey/plan/results steps): don't burn frames rendering nothing */
        if (canvas3d.offsetParent === null) return;

        if (gun) {
          const t = ts / 1000;
          gun.position.x = 0.34 + (reducedMotion ? 0 : Math.sin(t * 1.4) * 0.006);
          gun.position.y = -0.34 + (reducedMotion ? 0 : Math.cos(t * 1.1) * 0.008);
          gun.position.z += (-0.62 - gun.position.z) * Math.min(1, dt * 9);
          gun.rotation.x += (0 - gun.rotation.x) * Math.min(1, dt * 8);
          if (flash && flash.material.opacity > 0) flash.material.opacity = Math.max(0, flash.material.opacity - dt * 9);
        }

        const live = playing && !paused && !counting && (isTouch || locked);
        onBot = false;

        if (playing && !paused && !counting && (isTouch || locked)) { /* clock only runs with the mouse really locked (touch needs no lock), and never during the 3-2-1 */
          timeLeft -= dt;
          if (timeLeft <= 0) { end(); }
          else {
            if (mode === 'track' && targets.length) {
              const t = targets[0];
              const u = t.userData;
              u.turn += dt;
              if (u.turn > 0.9 + Math.random() * 1.2) {
                u.vx = (Math.random() < 0.5 ? -1 : 1) * (2.2 + Math.random() * 2.2) * diff.track;
                u.turn = 0;
              }
              t.position.x += u.vx * dt;
              if (Math.abs(t.position.x) > 12.5) { u.vx *= -1; t.position.x = Math.sign(t.position.x) * 12.5; }
              u.wob += dt;
              t.position.y = 2.1 + Math.sin(u.wob * 0.8) * 0.9;
              fireWait = Math.max(0, fireWait - dt);
              if (holding) {
                camera.updateMatrixWorld(true);
                t.updateMatrixWorld(true);
                if (!raycaster) raycaster = new THREE.Raycaster();
                raycaster.setFromCamera({ x: 0, y: 0 }, camera);
                const hit = raycaster.intersectObject(t, false)[0];
                onBot = !!hit;
                if (fireWait <= 0) { fireWait += FIRE_GAP; heldShot(hit); }
                if (hit) {
                  onT += dt;
                  score += 140 * dt;
                  if (Math.abs(u.vx) < 5.4 * diff.track) u.vx *= 1 + 0.05 * dt;
                }
              }
            }
            updateHud();
          }
        }

        if (mode === 'track' && targets[0] && targets[0].userData.glow) {
          const bot = targets[0], u = bot.userData;
          u.lit += ((onBot ? 1 : 0) - u.lit) * Math.min(1, dt * (onBot ? 26 : 12));
          bot.material.color.setScalar(0.42 + 0.58 * u.lit);
          bot.material.emissiveIntensity = 0.12 + 2.6 * u.lit;
          u.glow.visible = u.lit > 0.02;
          u.glow.material.opacity = u.lit;
          /* breathes a little with every round that lands */
          u.glow.scale.setScalar(u.r * (6.4 + 1.2 * u.lit * (fireWait / FIRE_GAP)));
        }
        /* tell the player to hold until they do, and again whenever they let go */
        idleFor = live && mode === 'track' && !holding ? idleFor + dt : 0;
        const nag = idleFor > (volley ? 0.35 : 0);
        if (holdPrompt.__on !== nag) { holdPrompt.__on = nag; holdPrompt.classList.toggle('is-on', nag); }

        const dead = [];
        targets.forEach((t) => {
          if (t.userData.spark) {
            t.userData.life -= dt * 2.4;
            t.material.opacity = Math.max(0, t.userData.life);
            t.userData.v.y -= 9 * dt;
            t.position.addScaledVector(t.userData.v, dt);
            if (t.userData.life <= 0) dead.push(t);
          }
        });
        if (dead.length) {
          dead.forEach((t) => scene.remove(t));
          /* dispose a burst material once its last spark is gone */
          const mats = new Set(dead.map((t) => t.userData.mat).filter(Boolean));
          mats.forEach((m) => {
            const stillAlive = targets.some((t) => !dead.includes(t) && t.userData.mat === m);
            if (!stillAlive) m.dispose();
          });
          targets = targets.filter((t) => !dead.includes(t));
        }

        renderer.render(scene, camera);
      };

      const start = () => {
        if (counting || (playing && !paused) || $('#stepSettings').classList.contains('hidden')) return;
        if (!$('#rngDpi').reportValidity() || !$('#rngSens').reportValidity()) return;
        if (!threeReady) { loadThree().then(() => { threeReady = true; init3d(); start(); }).catch(() => {}); return; }
        if (!renderer) init3d();
        resizeXhLayer();
        if (beep.ctx && beep.ctx.state === 'suspended') beep.ctx.resume();
        paused = false;
        lockPending = false;
        ovBtn.disabled = false;
        ovDesc.textContent = howTo();
        score = 0; hits = 0; shots = 0; streak = 0; bestStreak = 0; onT = 0; holding = false; fireWait = 0; volley = 0;
        runConfiguration = { sens: settings.sens, dpi: settings.dpi, difficulty: diff.short };
        runStarted = false;
        timeLeft = MODES[mode].dur;
        clearTargets();
        for (let i = 0; i < MODES[mode].field; i++) spawnTarget();
        updateHud();
        ovNext.textContent = '';
        syncModeButtons();
        /* desktop: grab the mouse NOW, during the countdown. the cursor lands on the
           Start button, so a click-to-lock after countdown would instantly pause the run.
           locking here means the run always starts clean. */
        if (!isTouch && !locked) safeLock();

        let count = 3;
        /* the 30s exercise clock does not exist yet: counting holds the loop off
           the clock until the 3-2-1 has fully finished */
        counting = true;
        syncModeButtons();
        ovBig.textContent = count;
        ovBig.classList.add('is-showing');
        ovMsg.textContent = '';
        ovRank.classList.remove('is-showing');
        overlay.classList.remove('is-hidden');
        ovBtn.style.visibility = 'hidden';
        ovBtn2.hidden = true;
        beep(520, 0.09, 'square', 0.05);

        countdownTimer = setInterval(() => {
          if (document.hidden) return;
          /* right after esc the browser can refuse the mouse for a second, so ask again */
          if (!isTouch && !locked) safeLock();
          count--;
          if (count > 0) { ovBig.textContent = count; beep(520, 0.09, 'square', 0.05); }
          else {
            clearInterval(countdownTimer);
            countdownTimer = null;
            ovBig.classList.remove('is-showing');
            ovBtn.style.visibility = '';
            if (!isTouch && !locked) {
              /* lock never landed (no fresh gesture to grant it). no pause menu:
                 hold the clock, hide the overlay, and grab the lock on the next
                 click anywhere. the run resumes the moment it lands */
              counting = false;
              overlay.classList.add('is-hidden');
              playing = true; paused = true;
              lockPending = true;
              syncModeButtons();
              rangeNote.textContent = 'click anywhere to lock in';
              updateHud();
              safeLock();
              return;
            }
            overlay.classList.add('is-hidden');
            playing = true;
            paused = false;
            /* clock starts HERE - after the 3-2-1, not before it */
            counting = false;
            syncModeButtons();
            lastT = performance.now();
            markDrillStarted();
            updateHud();
            rangeNote.textContent = liveNote();
          }
        }, 700);
      };

      /* ---- one pause path for the whole range ----
         every trigger (escape key, pointer-lock loss, fullscreen exit) calls this,
         so the overlay always reads Resume and the run's timeLeft/score survive.
         resumeRun() is the only way back in, and it never resets the clock. */
      const pauseRun = (msg) => {
        if (!playing && !counting) return;
        /* already cleanly paused? nothing to do. but if we are parked waiting for the
           lock (the "click anywhere to lock in" state) esc still opens the menu */
        if (paused && !lockPending) return;
        paused = true;
        playing = true;
        holding = false;
        lockPending = false;
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        counting = false;
        ovBig.classList.remove('is-showing');
        ovRank.classList.remove('is-showing');
        ovMsg.textContent = msg || '';
        ovNext.textContent = '';
        ovTitle.innerHTML = '<span class="accent">' + MODES[mode].name[0] + '</span> ' + MODES[mode].name[1];
        ovDesc.textContent = 'paused · ' + Math.max(0, timeLeft).toFixed(1) + 's left · your score is safe';
        ovBtn.textContent = 'Resume';
        ovBtn.dataset.action = 'resume';
        ovBtn.disabled = false;
        ovBtn.style.visibility = '';
        ovBtn2.hidden = true;
        overlay.classList.remove('is-hidden');
        rangeNote.textContent = isTouch ? 'paused · tap resume' : 'paused · click resume';
        syncModeButtons();
      };

      const resumeRun = () => {
        if (!paused) return;
        if (isTouch || locked) {
          paused = false;
          playing = true;
          lastT = performance.now();
          overlay.classList.add('is-hidden');
          rangeNote.textContent = liveNote();
          syncModeButtons();
          markDrillStarted();
          return;
        }
        /* the browser refuses re-locks for a beat after esc. wait for the lock to
           ACTUALLY land before unpausing, or we get a frozen cursor mid-run */
        ovBtn.disabled = true;
        ovMsg.textContent = 'grabbing your mouse…';
        lockPending = true;
        lastT = performance.now();
        safeLock();
        setTimeout(() => { /* some browsers fail silently: no lock, no error event */
          if (lockPending) {
            lockPending = false;
            ovBtn.disabled = false;
            ovBtn.textContent = 'Resume';
            ovBtn.dataset.action = 'resume';
            ovMsg.textContent = 'pointer lock blocked · click resume again';
            overlay.classList.remove('is-hidden');
          }
        }, 1600);
      };

      $('#ovRestart').addEventListener('click', () => {
        if (!paused) return;
        lockPending = false;
        start();
      });
      document.querySelectorAll('[data-pause-mode]').forEach((b) => b.addEventListener('click', () => {
        document.querySelector('.mode-btn[data-mode="' + b.dataset.pauseMode + '"]').click();
      }));

      /* Modes change only between runs or from the pause screen. */
      const runNextExercise = (m) => {
        const b = document.querySelector('.mode-btn[data-mode="' + m + '"]');
        if (b && !b.disabled) b.click();
        start();
        if (!isTouch) safeLock();
      };

      const end = () => {
        if (!playing) return; /* never score the same run twice (end can fire from the loop and a finish()) */
        const completed = timeLeft <= 0 && runStarted;
        playing = false;
        paused = false;
        holding = false;
        counting = false;
        lockPending = false;
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        timeLeft = 0;
        updateHud();
        /* hand the cursor back the moment the run ends - no silent screen to escape from */
        if (!isTouch && locked) document.exitPointerLock();
        /* no auto-advance any more: the old build silently started the next exercise's
           countdown 4s after a run ended, which read as a glitch. the end screen now
           waits for the player ("start next"). */
        syncModeButtons(); /* run over: every mode button is playable again */
        const m = MODES[mode];
        const acc = mode === 'track'
          ? Math.max(0, Math.min(1, onT / m.dur))
          : (shots ? hits / shots : 0);
        stats[mode] = {
          mode, score: Math.round(score), acc: Math.round(acc * 100),
          streak: mode === 'track' ? Math.round((onT / m.dur) * 100) : bestStreak,
          shots, hits, sens: runConfiguration ? runConfiguration.sens : settings.sens, dpi: runConfiguration ? runConfiguration.dpi : settings.dpi, diff: runConfiguration ? runConfiguration.difficulty : diff.short
        };

        const s = stats[mode];
        window.KixotProgress.addRun(s);
        if (completed) window.KixotAnalytics?.track('drill_completed', { drill_mode: mode, difficulty: s.diff });
        const rank = runBenchFor(mode).find((r) => s.score >= r.min) || runBenchFor(mode)[runBenchFor(mode).length - 1];
        ovBig.textContent = s.score;
        ovBig.classList.add('is-showing');
        ovRank.src = TIER + '/' + rank.tier + '-largeicon.png';
        ovRank.classList.add('is-showing');
        ovMsg.textContent = rank.name + ' pace · ' + rank.pun;
        ovDesc.textContent = (mode === 'track' ? s.acc + '% time on bot' : s.acc + '% accuracy · best streak ' + s.streak) + ' · ' + diff.short + ' difficulty';

        const done = ['flick', 'precision', 'track'].filter((k) => stats[k]).length;
        /* guided session: only a run of the step's own mode advances the workout.
           playing any other mode off-guide is allowed and behaves like a free run */
        const stepNow = (session && session.guided && session.list) ? session.list[session.idx] : null;
        if (session && session.guided && stepNow && mode === stepNow.mode) {
          /* guided owns its own order, so the primary button is already the next
             exercise and no second button (or auto-roll) is needed */
          ovBtn2.hidden = true;
          const nextMode = sessionAdvance();
          if (nextMode === 'done') {
            ovNext.textContent = 'workout complete guide finished · report card unlocked';
            ovBtn.textContent = 'See report card';
            ovBtn.dataset.action = 'results';
            $('#btnResults').disabled = false; /* guide complete = card unlocks, even with modes missing */
          } else if (nextMode) {
            ovNext.textContent = 'next up: ' + modeLabel(nextMode) + ' run';
            ovBtn.textContent = 'Next exercise';
            ovBtn.dataset.action = 'next';
          } else {
            ovNext.textContent = '';
            ovBtn.textContent = 'Run it back';
            ovBtn.dataset.action = 'same';
          }
        } else {
          /* free mode: report card unlocks after one of each */
          $('#btnResults').disabled = done < 3;
          ovNext.textContent = done < 3 ? (done + '/3 done · report card unlocks after one of each (flick · precision · tracking)') : 'all three done · report card unlocked';
          ovBtn.textContent = done < 3 ? 'Run it back' : 'See report card';
          ovBtn.dataset.action = done < 3 ? 'same' : 'results';
          const order = ['flick', 'precision', 'track'];
          const oi = order.indexOf(mode);
          if (oi !== -1 && oi < order.length - 1) {
            /* The next exercise stays a deliberate choice after the full run. */
            ovBtn2.hidden = false;
            ovBtn2.textContent = 'next exercise';
            ovBtn2.dataset.mode = order[oi + 1];
          } else ovBtn2.hidden = true;
        }

        rangeNote.textContent = 'run over · pick your next';
        overlay.classList.remove('is-hidden');
        beep(220, 0.22, 'sawtooth', 0.05);
        setTimeout(() => beep(330, 0.28, 'sawtooth', 0.05), 130);
      };

      /* ================= analytics ================= */
      const buildResults = () => {
        const f = stats.flick, p = stats.precision, t = stats.track;
        if (!f && !p && !t) return;
        const solo = [f, p].filter(Boolean);
        const soloAvg = solo.length ? solo.reduce((a, s) => a + s.score, 0) / solo.length : 0;
        const tRank = t ? (BENCH_TRACK.find((b) => b.min < 0 || t.score >= b.min) || BENCH_TRACK[BENCH_TRACK.length - 1]) : null;
        /* the headline rank comes from the runs that actually happened: flick/precision
           average when we have them, otherwise the tracking pace. no "in progress". */
        const rank = solo.length
          ? (BENCH.find((b) => b.min < 0 || soloAvg >= b.min) || BENCH[BENCH.length - 1])
          : (BENCH.find((b) => tRank && b.name === tRank.name) || BENCH[BENCH.length - 1]);
        $('#resRankIcon').src = TIER + '/' + rank.tier + '-largeicon.png';
        $('#resRankName').textContent = rank.name;
        $('#resPun').textContent = rank.pun;
        const totals = [];
        if (f) totals.push('flick ' + f.score.toLocaleString());
        if (p) totals.push('precision ' + p.score.toLocaleString());
        if (t) totals.push('tracking ' + t.score.toLocaleString() + ' (' + tRank.name + ' tracking pace)');
        totals.push('on ' + ((f || p || t).diff || 'ranked') + ' difficulty');
        $('#resTotal').textContent = totals.join(' · ');

        const grid = $('#resGrid');
        grid.innerHTML = '';
        const mk = (h, b, s) => {
          const d = document.createElement('div');
          d.className = 'res-card';
          d.innerHTML = '<h3>' + h + '</h3><b>' + b + '</b>' + (s ? '<span>' + s + '</span>' : '');
          grid.appendChild(d);
        };
        if (f) mk('Flick score', f.score.toLocaleString(), f.acc + '% acc · streak ' + f.streak);
        if (p) mk('Precision score', p.score.toLocaleString(), p.acc + '% acc · streak ' + p.streak);
        if (t) mk('Tracking score', t.score.toLocaleString(), t.acc + '% time on bot');
        mk('Sensitivity', [...new Set([f, p, t].filter(Boolean).map(run => run.sens))].join(', '));
        mk('Shots fired', ((f ? f.shots : 0) + (p ? p.shots : 0)).toLocaleString(), ((f ? f.hits : 0) + (p ? p.hits : 0)) + ' hit overall');

        const rows = [];
        if (f) rows.push({ h: 'Flicks', acc: f.acc, score: f.score, sub: f.acc + '% acc · ' + f.streak + ' best streak', good: f.acc >= 60, tip: f.acc >= 60 ? 'turns are crisp. keep them warm.' : 'big moves with the arm, stop with the wrist.' });
        if (p) rows.push({ h: 'Precision', acc: p.acc, score: p.score, sub: p.acc + '% acc · ' + p.streak + ' best streak', good: p.acc >= 60, tip: p.acc >= 60 ? 'micro adjustments looking pro.' : 'small targets shaking you? sens might be too fast. or its skill issue (jk).' });
        if (t) rows.push({ h: 'Tracking', acc: t.acc, score: t.score, sub: t.acc + '% time on bot', good: t.acc >= 55, tip: t.acc >= 55 ? 'glue hands detected' : 'aim with the arm, correct with the wrist, never stop moving.' });
        const ov = $('#overview');
        ov.innerHTML = '';
        rows.forEach((r) => {
          const d = document.createElement('div');
          d.className = 'ov-row';
          d.innerHTML = '<h3>' + r.h + '</h3><div class="bar"><i></i></div><div class="meta"><span>' + r.sub + '</span><span>' + r.score.toLocaleString() + ' pts</span></div><p>' + r.tip + '</p>';
          ov.appendChild(d);
          const bar = d.querySelector('.bar i');
          bar.style.width = Math.max(3, r.acc) + '%';
        });

        /* benchmark table: solo requirement per rank + what tracking needs at half weight */
        const bt = $('#benchTable');
        bt.innerHTML = '<div class="brow" style="color:var(--text)"><span>rank</span><span>flick / precision avg · tracking</span></div>';
        const ordered = [...BENCH].reverse();
        ordered.forEach((b) => {
          const d = document.createElement('div');
          d.className = 'brow' + (b.name === rank.name ? ' is-you' : '');
          const need = b.min < 0 ? '0 (ouch)' : b.min.toLocaleString() + '+';
          const tr = BENCH_TRACK.find((x) => x.name === b.name);
          const needT = (b.min < 0 || !tr || tr.min < 0) ? '0 (ouch)' : tr.min.toLocaleString() + '+';
          d.innerHTML = '<span><img src="' + TIER + '/' + b.tier + '-smallicon.png" alt="" width="256" height="256" loading="lazy" decoding="async" />' + b.name + (b.name === rank.name ? ' ← you' : '') + '</span><span>' + need + ' · ' + needT + '</span>';
          bt.appendChild(d);
        });


        const worst = [...rows].sort((a, b) => a.acc - b.acc)[0] || { h: 'any mode', tip: 'run one and the tips write themselves.' };
        const nextRank = BENCH[BENCH.indexOf(rank) - 1];
        const rankIdx = BENCH.indexOf(rank);
        const tRankIdx = t ? BENCH.findIndex((b) => b.name === tRank.name) : -99;
        const tips = [
          { h: (worst.good ? 'Keep warm: ' : 'Fix first: ') + worst.h, b: worst.tip },
          { h: 'Climb the benchmark', b: !solo.length ? 'the benchmark runs on flick and precision scores. run one of those to see how far the next rank is.' : nextRank ? (nextRank.name + ' needs ' + nextRank.min.toLocaleString() + ' avg on flick/precision. you are ' + (nextRank.min - soloAvg).toLocaleString() + ' away. that is like ' + Math.ceil((nextRank.min - soloAvg) / 300) + ' good runs. very doable.') : 'you maxed the benchmarks. outside time. grass. touch it.' },
          { h: 'Balance check', b: !solo.length ? 'add a flick or precision run to see how it compares with your tracking.' : !t ? 'add a tracking run to see how it compares with your flicks.' : (rankIdx + 2 <= tRankIdx) ? ('your flicks say ' + rank.name + ' but your tracking says ' + tRank.name + '. in game that looks like winning duels but losing crosshair placement while moving. grind track mode.') : (tRankIdx + 2 <= rankIdx) ? 'tracking carries you (' + tRank.name + ') but flicks lag at ' + rank.name + '. stop holding angles, go click heads.' : 'all three modes are in the same tier. balanced setup, rare and beautiful.' },
          { h: 'Difficulty', b: (diff.id === 3 && solo.length && soloAvg < 6000) ? 'you volunteered for radiant trials and got humbled, respect. drop to asc lobby until you crack 6k avg.' :
            (diff.id === 0 && soloAvg > 9000) ? 'bore diff detected, you are smurfing the warmup tier. go up a level, champ.' :
            'training at ' + diff.label.toLowerCase() + ' (' + diff.medal + '). switch it up anytime in settings.' },
          { h: 'Crosshair', b: settings.gap > 6 ? 'huge gap crosshair. its fine, but tighter gap = better precision reference. try gap 2 to 4.' : 'crosshair setup looks sane. keep it at head height, thats free kills.' },
          { h: 'Routine', b: 'one flick + one precision + one track run before ranked. your rank will thank you or at least stop crying.' }
        ];
        if (f && p && f.acc < 35 && p.acc < 35) tips.splice(1, 0, { h: 'Big picture', b: 'crosshair placement > raw flicks. half your flicks disappear when the crosshair lives at head height.' });
        const tipsEl = $('#resTips');
        tipsEl.innerHTML = '';
        tips.forEach((tp) => {
          const d = document.createElement('div');
          d.className = 'tip';
          d.innerHTML = '<b>' + tp.h + '</b>' + tp.b;
          tipsEl.appendChild(d);
        });
      };

      $('#btnAgain').addEventListener('click', () => {
        stats = { flick: null, precision: null, track: null };
        $('#btnResults').disabled = true;
        $('#stepResults').classList.add('hidden');
        $('#stepSettings').classList.remove('hidden');
        if (session) { session.idx = 0; session.count = 0; }
        updateSessionBanner();
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      });

      const runBack = (preMode) => {
        stats = { flick: null, precision: null, track: null };
        $('#btnResults').disabled = true;
        $('#stepResults').classList.add('hidden');
        $('#stepSettings').classList.remove('hidden');
        if (session) { session.guided = false; session.idx = 0; session.count = 0; }
        updateSessionBanner();
        if (preMode) {
          const b = document.querySelector('.mode-btn[data-mode="' + preMode + '"]');
          if (b && !b.disabled) b.click();
        }
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      };

      $('#btnShare').addEventListener('click', async () => {
        const f = stats.flick, p = stats.precision, t = stats.track;
        if (!f && !p && !t) return;
        const bits = [];
        if (f) bits.push('flick ' + f.score);
        if (p) bits.push('precision ' + p.score);
        if (t) bits.push('tracking ' + t.score);
        const txt = 'my kixot range report card ' + bits.join(' · ') + ' · sens ' + settings.sens.toFixed(2) + ' · beat me: ' + location.href;
        try { await navigator.clipboard.writeText(txt); $('#btnShare').textContent = 'copied'; }
        catch (e) { $('#btnShare').textContent = 'copy failed'; }
        setTimeout(() => { $('#btnShare').textContent = 'copy my results'; }, 1800);
      });

      /* ================= mode buttons ================= */
      document.querySelectorAll('.mode-btn').forEach((b) => {
        b.addEventListener('click', () => {
          if ((playing && !paused) || counting) return;
          /* switching exercises from the pause menu drops the current run. say so,
             so nobody wonders where their score went */
          const dropped = playing && paused;
          document.querySelectorAll('.mode-btn').forEach((o) => o.classList.remove('is-active'));
          b.classList.add('is-active');
          mode = b.dataset.mode;
          playing = false; paused = false; counting = false;
          lockPending = false;
          if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
          holding = false;
          if (!isTouch && locked) document.exitPointerLock();
          ovTitle.innerHTML = '<span class="accent">' + MODES[mode].name[0] + '</span> ' + MODES[mode].name[1];
          ovDesc.textContent = howTo();
          ovBig.classList.remove('is-showing');
          ovRank.classList.remove('is-showing');
          ovMsg.textContent = dropped ? 'switched exercise · that run is gone' : '';
          ovNext.textContent = '';
          ovBtn.textContent = 'Start';
          ovBtn.dataset.action = 'same';
          ovBtn.disabled = false;
          ovBtn.style.visibility = '';
          ovBtn2.hidden = true;
          overlay.classList.remove('is-hidden');
          clearTargets();
          if (scene) for (let i = 0; i < MODES[mode].field; i++) spawnTarget();
          score = 0; hits = 0; shots = 0; streak = 0; bestStreak = 0; onT = 0; timeLeft = MODES[mode].dur;
          updateHud();
          updateSessionBanner();
          rangeNote.textContent = 'ready · press start · Esc to pause';
        });
      });

      /* ================= pointer lock + fire =================
         Valorant turns 0.07 degrees per count per sens point. Request raw counts;
         browsers without raw input use their normal pointer-lock deltas. */

      canvas3d.addEventListener('click', () => {
        if (playing) return; /* mid-run: clicks shoot, they never re-open the pause menu */
        if (!threeReady) { loadThree().then(() => { threeReady = true; init3d(); }).catch(() => {}); return; }
        if (!renderer) init3d();
        if (!isTouch && !locked) safeLock();
      });

      document.addEventListener('pointerlockchange', () => {
        const wasLocked = locked;
        locked = document.pointerLockElement === canvas3d;
        rangeNote.textContent = locked || isTouch ? liveNote() : 'click the range to lock in';
        /* a resume waits for this exact moment: lock landed -> NOW unpause */
        if (lockPending && locked) {
          lockPending = false;
          ovBtn.disabled = false;
          ovBtn.style.visibility = '';
          if (playing || paused) {
            paused = false;
            playing = true;
            lastT = performance.now();
            overlay.classList.add('is-hidden');
            syncModeButtons();
            markDrillStarted();
          }
          return;
        }
        if (wasLocked && !locked && (playing || counting) && !paused) {
          /* ANY unlock during a live run is a pause now. the old build tried to
             guess "esc vs glitch" from a 600ms keydown window, but browsers
             routinely swallow the escape keydown that ends pointer lock - so a
             real esc looked like a glitch and silently re-locked instead of
             pausing. the button is always Resume and it always continues. */
          pauseRun();
          return;
        }
      });

      /* re-lock refused (esc cooldown etc). without this the run would keep playing
         with a frozen cursor - the "range stuck" bug. */
      document.addEventListener('pointerlockerror', () => {
        if (lockPending) {
          /* a resume's re-lock was refused. settle into the normal pause screen so the
             player still sees Resume (and their progress) instead of a silent stall */
          pauseRun('pointer lock blocked · click resume again');
        }
      });

      /* any click while waiting on the lock re-grabs it: a click is a user gesture,
         so the browser grants it. this is what kills the random mid-aim escapes */
      document.addEventListener('click', () => {
        if (lockPending && !locked && !isTouch) safeLock();
      }, true);

      document.addEventListener('mousemove', (e) => {
        if (!locked) return;
        /* Apply every finite delta, including batched movements after a busy frame.
           Clipping a batch changes physical sensitivity during faster turns. */
        const radPerCount = degPerCount(settings.sens) * (Math.PI / 180) * windowInputScale;
        const mx = e.movementX, my = e.movementY;
        if (!Number.isFinite(mx) || !Number.isFinite(my)) return;
        yaw -= mx * radPerCount;
        pitch -= my * radPerCount;
        clampPitch();
        camera.rotation.set(pitch, yaw, 0);
        /* a button already down when the lock landed counts as holding */
        if (mode === 'track') holding = (e.buttons & 1) === 1;
      });

      document.addEventListener('mousedown', (e) => {
        if (!locked) return;
        if (e.button === 0) { holding = true; shoot(); if (gun && !reducedMotion && mode !== 'track') gun.position.z = -0.5; }
      });
      document.addEventListener('mouseup', (e) => { if (e.button === 0) holding = false; });

      document.addEventListener('keydown', (e) => {
        /* escape always pauses a live run. when the pointer is locked the browser
           tears the lock down itself (pointerlockchange pauses us); when it isn't
           (fullscreen, or the lock was already gone) we pause here. */
        if (e.key === 'Escape') {
          if (locked) { document.exitPointerLock(); return; }
          /* fullscreen: first esc pauses WITHOUT leaving fullscreen, a second esc
             (or the exit-fullscreen button) is what actually drops out of it */
          if (document.fullscreenElement) {
            if (paused) { escWantsFullscreen = false; document.exitFullscreen(); }
            else {
              pauseRun();
              escWantsFullscreen = true;
            }
            return;
          }
          if (playing || counting) pauseRun();
        }
        if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
        if ((e.key === 'r' || e.key === 'R') && locked && !playing) start();
        if ((e.key === 'm' || e.key === 'M') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && (playing || counting)) {
          sound.muted = !sound.muted;
          applyVolume(); showVolume();
          if (playing && !paused) rangeNote.textContent = liveNote();
        }
        /* fullscreen from inside a run, keyboard-first: F flips it without breaking the lock */
        if ((e.key === 'f' || e.key === 'F') && !e.repeat) {
          if (document.fullscreenElement) document.exitFullscreen();
          else fsTarget.requestFullscreen?.().catch(() => {});
          e.preventDefault();
        }
      });

      ovBtn.addEventListener('click', () => {
        const action = ovBtn.dataset.action || 'same';
        if (action === 'resume') { resumeRun(); return; }
        if (action === 'results') {
          $('#btnResults').click();
          return;
        }
        if (action === 'next' && session && session.guided) {
          const step = session.list[session.idx];
          /* resume the workout where it stopped: flip to this step's mode and start
             without resetting progress (count/runs) */
          document.querySelector('[data-mode="' + step.mode + '"]').click();
          start();
          if (!isTouch) safeLock();
          return;
        }
        start();
        if (!isTouch) safeLock();
      });

      /* "next exercise" (free mode) / "start next" (guided): roll straight into the
         countdown and cancel the auto-advance timer */
      ovBtn2.addEventListener('click', () => runNextExercise(ovBtn2.dataset.mode || mode));

      /* ================= touch ================= */
      let touchAim = null;
      canvas3d.addEventListener('touchstart', (e) => {
        if (!threeReady) { loadThree().then(() => { threeReady = true; init3d(); }).catch(() => {}); return; }
        if (!renderer) init3d();
        const t = e.targetTouches[0];
        touchAim = { x: t.clientX, y: t.clientY };
        e.preventDefault();
      }, { passive: false });
      canvas3d.addEventListener('touchmove', (e) => {
        if (!touchAim) return;
        const t = e.targetTouches[0];
        const dx = t.clientX - touchAim.x, dy = t.clientY - touchAim.y;
        touchAim = { x: t.clientX, y: t.clientY };
        /* same valorant scaling as desktop (deg per raw count), with a finger damping
           factor so a thumb drag covers roughly the same turn as a wrist flick */
        const radPerPx = degPerCount(settings.sens) * 0.55 * (Math.PI / 180);
        yaw -= dx * radPerPx;
        pitch -= dy * radPerPx;
        clampPitch();
        camera.rotation.set(pitch, yaw, 0);
        e.preventDefault();
      }, { passive: false });
      canvas3d.addEventListener('touchend', () => { touchAim = null; }, { passive: true });

      fireBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (playing) { holding = true; shoot(); }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((name) => fireBtn.addEventListener(name, () => { holding = false; }));
      fireBtn.addEventListener('contextmenu', (e) => e.preventDefault());

      if (isTouch) {
        fireBtn.style.display = 'grid';
        rangeNote.textContent = liveNote();
        holdPrompt.querySelector('span').textContent = 'hold fire';
        holdPrompt.classList.add('is-touch');
      } else {
        rangeNote.textContent = 'click the range to lock in';
      }

      /* ============ apple emojis everywhere (emoji-datasource-apple pngs) ============ */
      const EMJ_CDN = 'assets/img/emoji/';
      const EMJ_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;
      const applefy = (root) => {
        if (!root) return;
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
          acceptNode: (n) => (n.parentElement && n.parentElement.closest('script, style, noscript, .emj, [data-emj-skip]'))
            ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
        });
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach((n) => {
          const txt = n.nodeValue;
          if (!txt) return;
          EMJ_RE.lastIndex = 0;
          if (!EMJ_RE.test(txt)) return;
          EMJ_RE.lastIndex = 0;
          const frag = document.createDocumentFragment();
          let last = 0, m;
          while ((m = EMJ_RE.exec(txt))) {
            const emoji = m[0];
            if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
            const cps = [...emoji].map((c) => c.codePointAt(0).toString(16)).join('-');
            const img = document.createElement('img');
            img.className = 'emj';
            img.src = EMJ_CDN + cps + '.png';
            img.alt = emoji;
            img.draggable = false;
            img.onerror = () => img.replaceWith(document.createTextNode(emoji));
            frag.appendChild(img);
            last = m.index + emoji.length;
          }
          if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
          n.replaceWith(frag);
        });
      };
      applefy(document.body);
      const emjObs = new MutationObserver((muts) => {
        emjObs.disconnect();
        const roots = new Set();
        muts.forEach((mu) => {
          const fresh = [...mu.addedNodes].some((n) => !(n.nodeType === 1 && (n.classList.contains('spark') || n.classList.contains('emj'))));
          if (!fresh || !mu.target.closest || mu.target.closest('script, style, [data-emj-skip]')) return;
          roots.add(mu.target);
        });
        roots.forEach((el) => applefy(el.nodeType === 1 ? el : el.parentElement));
        emjObs.observe(document.body, { childList: true, subtree: true });
      });
      emjObs.observe(document.body, { childList: true, subtree: true });



      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          cancelAnimationFrame(rafId);
          rafId = null;
          holding = false;
          if (playing || counting) pauseRun();
        } else if (renderer && !rafId) {
          lastT = performance.now();
          rafId = requestAnimationFrame(loop);
        }
      });

      let launchMode = 'flick';
      document.querySelectorAll('[data-launch-mode]').forEach(button => {
        button.addEventListener('click', () => {
          launchMode = button.dataset.launchMode;
          document.querySelectorAll('[data-launch-mode]').forEach(item => {
            const selected = item === button;
            item.classList.toggle('is-active', selected);
            item.setAttribute('aria-pressed', String(selected));
          });
        });
      });
      const resetExercise = () => {
        if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
        playing = false; paused = false; counting = false; holding = false; lockPending = false;
        if (locked) document.exitPointerLock();
        syncModeButtons();
      };
      const returnToModes = () => {
        if (playing || counting) {
          pauseRun();
          if (!confirm('Leave this drill? This unfinished run will not be saved.')) return;
        }
        resetExercise();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        hasPlan = false;
        ['stepSurvey', 'stepPlan', 'stepSettings', 'stepResults'].forEach(id => $('#' + id).classList.add('hidden'));
        $('#dojoLauncher').hidden = false;
        $('#backToModes').hidden = true;
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
      };
      $('#btnOpenPlan').addEventListener('click', () => {
        resetExercise();
        $('#dojoLauncher').hidden = true;
        $('#backToModes').hidden = false;
        $('#stepPlan').classList.add('hidden');
        $('#stepSettings').classList.add('hidden');
        $('#stepResults').classList.add('hidden');
        $('#stepSurvey').classList.remove('hidden');
        const goal = { flick: 'flicks', precision: 'precision', track: 'tracking' }[launchMode];
        answers.goals = new Set([goal]);
        document.querySelectorAll('#qGoal button').forEach(button => button.classList.toggle('is-on', button.dataset.v === goal));
        refreshSurvey();
        $('#planBuilder').open = true;
        $('#planBuilder').scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
      });
      $('#btnQuick').addEventListener('click', () => {
        resetExercise();
        hasPlan = false;
        session = { guided: false, idx: 0, count: 0, done: false, list: [] };
        stats = { flick: null, precision: null, track: null };
        $('#btnResults').disabled = true;
        diff = DIFFS[1];
        $('#dojoLauncher').hidden = true;
        $('#backToModes').hidden = false;
        $('#stepSurvey').classList.add('hidden');
        $('#stepPlan').classList.add('hidden');
        $('#stepResults').classList.add('hidden');
        $('#stepSettings').classList.remove('hidden');
        document.querySelector('.mode-btn[data-mode="' + launchMode + '"]').click();
        document.querySelectorAll('#optDiffLive button').forEach(button => button.classList.toggle('is-on', button.dataset.v === String(diff.id)));
        $('#btnBackPlan').textContent = 'Back to modes';
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
        setTimeout(() => { sizeRange(); resizeXhLayer(); }, 80);
      });
      $('#backToModes').addEventListener('click', returnToModes);
      document.querySelector('a[href="#myProgress"]').addEventListener('click', () => { $('#progressPanel').open = true; });

      /* ================= boot ================= */
      let threeReady = false;
      const bootObs = new MutationObserver(() => {
        if (!$('#stepSettings').classList.contains('hidden')) {
          bootObs.disconnect();
          /* kick off the cdn fetch the moment the range step is visible */
          loadThree().then(() => {
            threeReady = true;
            init3d();
            resizeXhLayer();
            updateCrosshairs();
            if (!rafId && !document.hidden) { lastT = performance.now(); rafId = requestAnimationFrame(loop); }
          }).catch(() => {
            rangeNote.textContent = '3d engine failed to load, check your connection and refresh';
          });
        }
      });
      bootObs.observe($('#stepSettings'), { attributes: true });

      window.addEventListener('orientationchange', () => setTimeout(() => { sizeRange(); resizeXhLayer(); }, 200));

      window.__range = {
        start, shoot, spawnTarget, end, pause: pauseRun, resume: resumeRun,
        get state() { return { playing, paused, locked, counting, mode, timeLeft, score }; },
        get stats() { return stats; },
        get fire() { return { holding, onBot, volley, onT, prompt: !!holdPrompt.__on }; },
        get sound() { return { ...sound, level: loudness() }; },
        get playing() { return playing; },
        get score() { return score; },
        get diff() { return diff; },
        setDiff(id) { diff = DIFFS[id]; },
        get session() { return session; },
        get targets() { return targets.filter((t) => t.userData.r).map((t) => ({ x: +t.position.x.toFixed(1), y: +t.position.y.toFixed(1), z: +t.position.z.toFixed(1), r: t.userData.r })); },
        setSens(v) { applySensitivity(v); },
        get sensV() { return settings.sens; },
        get degPerPx() { return degPerCount(settings.sens); },
        aimAt(x, y, z) {
          const p = camera.position;
          const dx = x - p.x, dy = y - p.y, dz = z - p.z;
          yaw = Math.atan2(-dx, -dz);
          pitch = Math.atan2(dy, Math.hypot(dx, dz));
          clampPitch();
          camera.rotation.set(pitch, yaw, 0);
        },
        setMode(m) { document.querySelector('[data-mode="' + m + '"]').click(); },
        finish() { timeLeft = 0.01; },
        get cameraYaw() { return yaw; },
        get cameraPitch() { return pitch; },
        get inputMode() { return mouseInputMode; },
        get view() { return camera ? { aspect: camera.aspect, verticalFov: camera.fov, inputScale: windowInputScale, horizontalFov: 2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) * 180 / Math.PI } : null; }
      };
      if (new URLSearchParams(location.search).get('quick') === '1') $('#btnQuick').click();
      window.KixotAnalytics?.track('dojo_opened');
    })();

