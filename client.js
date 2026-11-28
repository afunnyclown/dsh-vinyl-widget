window.__ModuleLoader__.load({
  id: 'dsh-vinyl-widget',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    const React = require('react');

    /**
     * dsh-vinyl-widget — browser half.
     *
     * A draggable, resizable disc floating over the GUI. It mirrors the music
     * panel through `navigator.mediaSession.metadata` (falling back to
     * `/music/state`) and toggles playback by driving the panel's own <audio>.
     *
     * Controls:
     *   click        play / pause
     *   drag         move (position remembered)
     *   wheel        resize 48–640 px (remembered)
     *   right-click  settings: size, style (vinyl / silver / neon),
     *                custom label image, show/hide
     *   double-click back to the default corner
     */
    const inject = [];

    const MIN = 48;
    const MAX = 640;
    const DEFAULT = 92;
    const STYLES = ['vinyl', 'silver', 'neon', 'custom'];

      /* ── 共享状态核心：悬浮唱片与页面唱片都读这一份 ── */
      const VinylCore = (() => {
        const localHandle = () => {
          try { return window.__dshVinylLocal || null; } catch { return null; }
        };
        const panelPlayer = () => {
          try { return window.__dshMusicPlayer || null; } catch { return null; }
        };
        const localActive = () => {
          const handle = localHandle();
          if (!handle) return false;
          if (typeof handle.isActive === 'function') {
            try { return Boolean(handle.isActive()); } catch { /* ignore */ }
          }
          return Boolean(handle.active);
        };
        const localPlaying = () => {
          const handle = localHandle();
          return Boolean(handle && handle.audio && !handle.audio.paused);
        };
        const panelPlaying = () => {
          const p = panelPlayer();
          if (!p) return false;
          try {
            if (typeof p.getSnapshot === 'function') return Boolean(p.getSnapshot().playing);
          } catch { /* ignore */ }
          return false;
        };
        const playing = () => (localActive() ? localPlaying() : panelPlaying());
        const mediaMeta = () => {
          try { return navigator.mediaSession && navigator.mediaSession.metadata; } catch { return null; }
        };
        const artwork = () => {
          if (localActive()) {
            const handle = localHandle();
            let track = handle && handle.track;
            if (handle && typeof handle.currentTrack === 'function') {
              try { track = handle.currentTrack() || track; } catch { /* ignore */ }
            }
            if (track && track.path) return '/vinyl-widget/local/cover?path=' + encodeURIComponent(track.path);
            return '';
          }
          const md = mediaMeta();
          return md && md.artwork && md.artwork.length ? md.artwork[md.artwork.length - 1].src : '';
        };
        const track = () => {
          if (localActive()) {
            const handle = localHandle();
            let t = handle && handle.track;
            if (handle && typeof handle.currentTrack === 'function') {
              try { t = handle.currentTrack() || t; } catch { /* ignore */ }
            }
            if (t) return { title: t.title || '', artist: t.artist || '', cover: artwork() };
            return null;
          }
          const md = mediaMeta();
          if (md && md.title) return { title: md.title, artist: md.artist || '', cover: artwork() };
          return null;
        };
        const lyric = () => {
          if (typeof window.__dshVinylLyricLine === 'string') return window.__dshVinylLyricLine;
          return '';
        };
        const toggle = () => {
          const handle = localHandle();
          if (handle && handle.active && typeof handle.toggle === 'function') return handle.toggle();
          const p = panelPlayer();
          if (p && typeof p.toggle === 'function') { p.toggle(); return; }
          const audio = [...document.querySelectorAll('audio')].find((a) => !a.paused);
          if (!audio) return;
          if (audio.paused) audio.play().catch(() => {});
          else audio.pause();
        };
        const step = (dir) => {
          const handle = localHandle();
          if (handle && handle.active && typeof handle.step === 'function') return handle.step(dir);
          const p = panelPlayer();
          if (p && typeof p[dir > 0 ? 'next' : 'prev'] === 'function') { p[dir > 0 ? 'next' : 'prev'](); return; }
        };
        const emit = () => {
          try { window.dispatchEvent(new CustomEvent('dsh-vinyl:sync')); } catch { /* ignore */ }
        };
        const on = (fn) => {
          const handler = () => fn();
          window.addEventListener('dsh-vinyl:sync', handler);
          return () => window.removeEventListener('dsh-vinyl:sync', handler);
        };
        return { localActive, localPlaying, panelPlaying, playing, track, artwork, lyric, toggle, step, emit, on };
      })();

      try { window.__dshVinylCore = VinylCore; } catch { /* ignore */ }

      const LocalState = window.__dshVinylLocalState
        || (window.__dshVinylLocalState = { audio: null, queue: [], index: 0, owns: false, track: null, play: null });
      try { window.__dshVinylLocal = window.__dshVinylLocal || {}; } catch { /* ignore */ }

    function apply(ctx) {

      registerPanel(ctx);
      void migrateLibs();
      const NS = 'dsh-vinyl-widget';
      if (document.getElementById(NS)) return;

      const K = {
        pos: NS + ':pos',
        size: NS + ':size',
        label: NS + ':label',
        style: NS + ':style',
        on: NS + ':on',
        disc: NS + ':disc',
        arm: NS + ':arm',
        speed: NS + ':speed',
        cap: NS + ':cap',
        coverAuto: NS + ':coverAuto',
      };




      const read = (key, fallback) => {
        try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
      };
      const write = (key, value) => {
        try { localStorage.setItem(key, value); } catch { /* ignore */ }
      };

      let size = Number(read(K.size, DEFAULT));
      if (!Number.isFinite(size)) size = DEFAULT;
      size = Math.max(MIN, Math.min(MAX, size));
      let customLabel = read(K.label, '') || '';
      let style = read(K.style, 'vinyl');
      if (!STYLES.includes(style)) style = 'vinyl';
      let enabled = read(K.on, '1') !== '0';

      const host = document.createElement('div');
      host.id = NS;
      Object.assign(host.style, {
        position: 'fixed',
        right: '18px',
        bottom: '96px',
        width: `${size}px`,
        height: `${size}px`,
        zIndex: '900',
        cursor: 'pointer',
        touchAction: 'none',
        userSelect: 'none',
        '--s': `${size}px`,
      });

      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = `
        <style>
          :host { all: initial; }
          .wrap {
            position: relative; width: var(--s); height: var(--s);
            filter: drop-shadow(0 18px 34px rgba(0,0,0,.34)) drop-shadow(0 2px 6px rgba(0,0,0,.28));
          }

          /* ── disc ─────────────────────────────────────────────────── */
          .disc {
            position: absolute; inset: 0; border-radius: 50%;
            background:
              radial-gradient(circle at 50% 50%, rgba(255,255,255,.05), transparent 58%),
              radial-gradient(circle at 34% 26%, #2a2a2e 0%, #131315 34%, #0a0a0c 74%, #050506 100%);
            box-shadow:
              inset 0 0 0 1px rgba(255,255,255,.10),
              inset 0 0 1px 1px rgba(255,255,255,.05),
              inset 0 -10px 28px rgba(0,0,0,.75),
              inset 0 10px 24px rgba(255,255,255,.045);
            animation: spin var(--spin, 2.4s) linear infinite; animation-play-state: paused;
            overflow: hidden;
          }
          .playing .disc { animation-play-state: running; }

          .grooves {
            position: absolute; inset: 3%; border-radius: 50%;
            background: repeating-radial-gradient(circle at 50% 50%,
              rgba(255,255,255,.055) 0 1px, rgba(0,0,0,.16) 1px 2px, transparent 2px 4px);
            mask-image: radial-gradient(circle at 50% 50%, transparent 0 30%, #000 34%, #000 100%);
            opacity: .9;
          }

          .sheen {
            position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
            background:
              conic-gradient(from 205deg,
                rgba(255,255,255,.22) 0deg, rgba(255,255,255,0) 26deg,
                rgba(255,255,255,0) 150deg, rgba(255,255,255,.14) 186deg,
                rgba(255,255,255,0) 214deg, rgba(255,255,255,0) 330deg,
                rgba(255,255,255,.10) 352deg, rgba(255,255,255,.22) 360deg);
            mix-blend-mode: screen;
            opacity: .85;
          }

          .specular {
            position: absolute; inset: 0; border-radius: 50%; pointer-events: none;
            background: radial-gradient(ellipse 42% 26% at 30% 20%, rgba(255,255,255,.28), transparent 70%);
            mix-blend-mode: screen;
            opacity: .55;
          }

          .label {
            position: absolute; inset: 31%; border-radius: 50%; overflow: hidden;
            background: #1a1a1c center/cover no-repeat;
            box-shadow:
              0 0 0 3px rgba(255,255,255,.045),
              0 0 0 4px rgba(0,0,0,.55),
              0 2px 10px rgba(0,0,0,.55),
              inset 0 0 18px rgba(0,0,0,.35);
          }
          .label img { width: 100%; height: 100%; object-fit: cover; display: none; }

          .spindle {
            position: absolute; left: 50%; top: 50%;
            width: calc(var(--s) * .055); height: calc(var(--s) * .055);
            transform: translate(-50%, -50%);
            border-radius: 50%;
            background: radial-gradient(circle at 35% 30%, #f2f2f4, #9d9da2 55%, #5d5d62);
            box-shadow: 0 1px 2px rgba(0,0,0,.65), inset 0 -1px 1px rgba(0,0,0,.35);
          }

          /* ── tonearm ──────────────────────────────────────────────── */
          .arm {
            position: absolute; right: 19%; top: 5%; width: 3px; height: 46%;
            transform-origin: 50% 5px; transform: rotate(-20deg);
            transition: transform .5s cubic-bezier(.22,.9,.3,1);
            border-radius: 3px;
            background: linear-gradient(180deg, #f7f7f8 0%, #c9c9cf 28%, #8d8d94 62%, #b9b9c0 100%);
            box-shadow: 0 2px 4px rgba(0,0,0,.5), inset -1px 0 0 rgba(255,255,255,.45);
          }
          .playing .arm { transform: rotate(24deg); }
          .arm::before {
            content: ""; position: absolute; left: -5px; top: -5px;
            width: 13px; height: 13px; border-radius: 50%;
            background: radial-gradient(circle at 32% 28%, #ffffff, #b7b7be 46%, #6a6a71 100%);
            box-shadow: 0 2px 5px rgba(0,0,0,.55), inset 0 -1px 2px rgba(0,0,0,.35);
          }
          .arm::after {
            content: ""; position: absolute; left: -5px; bottom: -7px;
            width: 13px; height: 8px; border-radius: 2px;
            background: linear-gradient(180deg, #ececf0, #9a9aa1 70%, #74747b);
            transform: rotate(24deg);
            box-shadow: 0 2px 4px rgba(0,0,0,.5);
          }

          /* ── style: silver platter ────────────────────────────────── */
          .style-silver .disc {
            background: conic-gradient(from 208deg, #f4f4f7 0%, #c6c7cf 14%, #ffffff 28%, #b6b7c0 44%, #eef0f4 58%, #c2c3cc 74%, #fbfbfd 88%, #f4f4f7 100%);
            box-shadow:
              inset 0 0 0 1px rgba(255,255,255,.75),
              inset 0 -10px 22px rgba(0,0,0,.20),
              inset 0 10px 20px rgba(255,255,255,.65);
          }
          .style-silver .grooves { opacity: .22; background: repeating-radial-gradient(circle at 50% 50%, rgba(0,0,0,.10) 0 1px, rgba(255,255,255,.30) 1px 2px, transparent 2px 4px); }
          .style-silver .sheen { opacity: .45; mix-blend-mode: overlay; }
          .style-silver .specular { opacity: .8; }
          .style-silver .label { box-shadow: 0 0 0 3px rgba(255,255,255,.55), 0 0 0 4px rgba(0,0,0,.20), 0 3px 12px rgba(0,0,0,.35), inset 0 0 18px rgba(0,0,0,.25); }
          .style-silver .spindle { background: radial-gradient(circle at 35% 30%, #fff, #cfcfd6 55%, #8d8d94); }

          /* ── style: neon ──────────────────────────────────────────── */
          .style-neon .disc {
            background: radial-gradient(circle at 50% 50%, #0c1220 0%, #06080f 62%, #03040a 100%);
            box-shadow:
              inset 0 0 0 1px rgba(110,220,255,.40),
              0 0 26px rgba(80,200,255,.30),
              inset 0 0 46px rgba(0,0,0,.92);
          }
          .style-neon .grooves {
            opacity: .55;
            background: repeating-radial-gradient(circle at 50% 50%, rgba(110,220,255,.16) 0 1px, rgba(0,0,0,.25) 1px 3px, transparent 3px 5px);
          }
          .style-neon .sheen {
            opacity: .9;
            background: conic-gradient(from 0deg,
              rgba(90,220,255,.42) 0deg, rgba(90,220,255,0) 34deg,
              rgba(190,120,255,.34) 120deg, rgba(190,120,255,0) 168deg,
              rgba(90,220,255,.30) 236deg, rgba(90,220,255,0) 286deg, rgba(90,220,255,.42) 360deg);
          }
          .style-neon .specular { opacity: .35; }
          .style-neon .label { box-shadow: 0 0 0 2px rgba(120,220,255,.45), 0 0 22px rgba(90,200,255,.35), inset 0 0 18px rgba(0,0,0,.45); }
          .style-neon .spindle { background: radial-gradient(circle at 35% 30%, #f0f8ff, #7fd4ff 55%, #2b7fb0); }

          .style-custom:not(.has-disc) .disc {
            background: radial-gradient(circle at 50% 42%, #3b3b42, #1b1b1f 72%);
            box-shadow: inset 0 0 0 2px rgba(255,255,255,.14), inset 0 0 46px rgba(0,0,0,.75);
          }
          .style-custom:not(.has-disc) .grooves { opacity: .18; }

          .cap {
            position: absolute; left: 50%; top: calc(var(--s) + 6px); transform: translateX(-50%);
            width: max(var(--s), 360px); text-align: center; pointer-events: none;
            font: 12px/1.4 "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif;
            color: #23232a; text-shadow: 0 1px 2px rgba(255,255,255,.85), 0 0 10px rgba(255,255,255,.45);
            letter-spacing: .01em;
          }
          .cap-t {
            font-weight: 600; font-size: 12.5px; letter-spacing: .02em;
            white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          }
          .cap-l {
            margin-top: 3px; color: #4d4d57; font-weight: 450;
            display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical;
            overflow: hidden; white-space: normal; word-break: break-word;
          }
          .list-btn {
            position: absolute; right: 2px; top: 2px; width: 22px; height: 22px; border: 0; border-radius: 50%;
            background: rgba(255,255,255,.9); color: #3a3a40; font-size: 11px; line-height: 22px; cursor: pointer;
            padding: 0; opacity: 0; transition: opacity .15s; box-shadow: 0 2px 6px rgba(0,0,0,.18);
          }
          .wrap:hover .list-btn, .qpanel.open ~ .list-btn { opacity: 1; }
          .qpanel {
            position: absolute; right: 0; bottom: calc(100% + 6px); width: 300px; max-height: 360px;
            display: none; flex-direction: column; overflow: hidden;
            background: rgba(255,255,255,.97); color: #23232a; border-radius: 14px;
            box-shadow: 0 16px 44px rgba(0,0,0,.22); backdrop-filter: blur(10px);
            font: 12px/1.4 "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
          }
          .qpanel.open { display: flex; }
          .qhead { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px 8px; font-weight: 600; font-size: 13px; border-bottom: 1px solid rgba(0,0,0,.06); }
          .qclose { border: 0; background: transparent; font-size: 14px; color: #777; cursor: pointer; padding: 0 2px; }
          .qlist { overflow-y: auto; padding: 6px; }
          .qrow { display: flex; align-items: center; gap: 9px; padding: 6px 8px; border-radius: 9px; cursor: pointer; }
          .qrow:hover { background: rgba(209,88,43,.08); }
          .qrow.on { background: rgba(209,88,43,.14); }
          .qcover { width: 34px; height: 34px; border-radius: 6px; background: #dedad2 center/cover no-repeat; flex: none; }
          .qmain { flex: 1; min-width: 0; }
          .qname { font-size: 12.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .qartist { font-size: 11px; color: #7a7a82; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .qdur { font-size: 11px; color: #8f8f96; flex: none; }
          .qempty { padding: 18px 12px; text-align: center; color: #8f8f96; font-size: 12px; }
          .no-arm .arm { display: none; }
          .has-disc .grooves { display: none; }
          .has-disc .label { display: none; }
          .has-disc.has-cover .label { display: block; inset: 33%; }

          /* ── halo ─────────────────────────────────────────────────── */
          .halo {
            position: absolute; inset: -6%; border-radius: 50%; pointer-events: none;
            background: radial-gradient(circle, rgba(255,255,255,.10), rgba(255,255,255,0) 68%);
            opacity: 0; transition: opacity .6s ease;
          }
          .style-neon .halo { background: radial-gradient(circle, rgba(90,200,255,.22), rgba(90,200,255,0) 68%); }
          .playing .halo { opacity: 1; animation: breathe 4.5s ease-in-out infinite; }
          @keyframes breathe { 0%,100% { transform: scale(1); opacity: .35; } 50% { transform: scale(1.05); opacity: .7; } }
          @keyframes spin { to { transform: rotate(360deg); } }

          /* ── tip ──────────────────────────────────────────────────── */
          .tip {
            position: absolute; right: calc(100% + 14px); top: 50%; transform: translateY(-50%) translateX(4px);
            max-width: 260px; padding: 8px 12px; border-radius: 10px;
            background: rgba(16,16,18,.72); backdrop-filter: blur(14px) saturate(150%);
            border: 1px solid rgba(255,255,255,.10);
            color: #f5f5f5; white-space: nowrap;
            font: 12px/1.45 "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
            letter-spacing: .01em;
            opacity: 0; transition: opacity .18s ease, transform .18s ease; pointer-events: none;
            box-shadow: 0 16px 34px rgba(0,0,0,.42);
          }
          .tip b { font-weight: 600; }
          .tip span { color: #a9a9b0; margin-left: 8px; }
          .wrap:hover .tip, .wrap.hint .tip { opacity: 1; transform: translateY(-50%) translateX(0); }

          /* ── menu ─────────────────────────────────────────────────── */
          .menu {
            position: absolute; right: calc(100% + 14px); top: 50%;
            transform: translateY(-50%) scale(.97);
            width: 222px; padding: 14px; border-radius: 16px;
            background: linear-gradient(160deg, rgba(32,32,36,.88), rgba(14,14,16,.92));
            backdrop-filter: blur(22px) saturate(160%);
            border: 1px solid rgba(255,255,255,.10);
            box-shadow:
              0 28px 70px rgba(0,0,0,.55),
              0 2px 8px rgba(0,0,0,.35),
              inset 0 1px 0 rgba(255,255,255,.08);
            color: #ececf0;
            font: 12px/1.45 "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
            display: none; flex-direction: column; gap: 11px;
            transform-origin: right center;
          }
          .menu.open { display: flex; animation: menu-in .18s cubic-bezier(.2,.9,.3,1) forwards; }
          @keyframes menu-in { from { opacity: 0; transform: translateY(-50%) scale(.97); } to { opacity: 1; transform: translateY(-50%) scale(1); } }

          .m-head { display: flex; align-items: baseline; justify-content: space-between; }
          .m-title { font-size: 11px; letter-spacing: .14em; color: #8f8f98; text-transform: uppercase; }
          .m-label { font-size: 10.5px; letter-spacing: .12em; color: #83838c; text-transform: uppercase; margin-top: 2px; }
          .px { font-variant-numeric: tabular-nums; font-weight: 600; color: #f0f0f4; font-size: 12px; }
          .px::after { content: " px"; color: #7c7c85; font-weight: 400; }

          .range {
            -webkit-appearance: none; appearance: none; width: 100%; height: 4px; border-radius: 3px;
            background: linear-gradient(90deg, #e2703f, #f0a26f);
            outline: none; margin: 2px 0 0;
          }
          .range::-webkit-slider-thumb {
            -webkit-appearance: none; width: 15px; height: 15px; border-radius: 50%;
            background: radial-gradient(circle at 35% 30%, #fff, #e8e8ee 60%, #b9b9c2);
            box-shadow: 0 1px 3px rgba(0,0,0,.55), 0 0 0 3px rgba(255,255,255,.06);
            cursor: pointer;
          }
          .range::-moz-range-thumb {
            width: 15px; height: 15px; border: 0; border-radius: 50%;
            background: #f2f2f6; box-shadow: 0 1px 3px rgba(0,0,0,.55);
          }

          .styles { display: flex; gap: 6px; }
          .styles button {
            flex: 1; padding: 7px 4px; border-radius: 8px; cursor: pointer; font: inherit;
            color: #cfcfd6; background: rgba(255,255,255,.05);
            border: 1px solid rgba(255,255,255,.09);
            transition: background .16s ease, color .16s ease, border-color .16s ease;
          }
          .styles button:hover { background: rgba(255,255,255,.10); }
          .styles button.on { color: #fff; border-color: rgba(255,255,255,.30); background: rgba(255,255,255,.14); }

          .row { display: flex; gap: 8px; }
          .row button {
            flex: 1; padding: 8px 10px; border-radius: 9px; cursor: pointer;
            font: inherit; color: #e9e9ee; letter-spacing: .01em;
            background: rgba(255,255,255,.055);
            border: 1px solid rgba(255,255,255,.10);
            box-shadow: inset 0 1px 0 rgba(255,255,255,.06);
            transition: background .16s ease, transform .16s ease, border-color .16s ease;
          }
          .row button:hover { background: rgba(255,255,255,.11); border-color: rgba(255,255,255,.18); }
          .row button:active { transform: translateY(1px); }
          .row button.accent {
            background: linear-gradient(180deg, #ef7c48, #d1582b);
            border-color: rgba(255,255,255,.16);
            box-shadow: 0 6px 16px rgba(209,88,43,.35), inset 0 1px 0 rgba(255,255,255,.25);
          }
          .row button.accent:hover { background: linear-gradient(180deg, #f3864f, #d95d2f); }

          .sw { display: flex; align-items: center; justify-content: space-between; }
          .sw span { color: #cfcfd6; }
          .switch {
            width: 36px; height: 20px; border-radius: 999px; border: 1px solid rgba(255,255,255,.14);
            background: rgba(255,255,255,.10); position: relative; cursor: pointer; padding: 0;
            transition: background .18s ease, border-color .18s ease;
          }
          .switch::after {
            content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%;
            background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.5); transition: transform .18s ease;
          }
          .switch.on { background: linear-gradient(90deg, #e2703f, #d1582b); border-color: rgba(255,255,255,.2); }
          .switch.on::after { transform: translateX(16px); }

          .hint { color: #7a7a83; font-size: 10.5px; letter-spacing: .02em; }

          /* ── hidden state ─────────────────────────────────────────── */
          .dot {
            position: absolute; inset: 0; border-radius: 50%; display: none;
            background: radial-gradient(circle at 50% 50%, #232327 0 26%, #101012 30% 70%, #0a0a0b 100%);
            box-shadow: 0 6px 16px rgba(0,0,0,.4), inset 0 0 0 1px rgba(255,255,255,.10);
          }
          .dot::after {
            content: ""; position: absolute; left: 50%; top: 50%; width: 18%; height: 18%;
            transform: translate(-50%, -50%); border-radius: 50%;
            background: radial-gradient(circle at 35% 30%, #fff, #aaa 60%, #666);
          }
          .disabled .wrap { display: none; }
          .disabled .dot { display: block; }
        </style>
        <div class="wrap">
          <div class="halo"></div>
          <div class="disc">
            <div class="grooves"></div>
            <div class="sheen"></div>
            <div class="specular"></div>
          </div>
          <div class="label"><img alt="" /></div>
          <div class="spindle"></div>
          <div class="arm"></div>
          <div class="cap"><div class="cap-t"></div><div class="cap-l"></div></div>
          <button class="list-btn" title="播放队列">☰</button>
          <div class="qpanel">
            <div class="qhead"><span>播放队列</span><button class="qclose" title="关闭">✕</button></div>
            <div class="qlist"></div>
          </div>
          <div class="tip"><b>音乐</b><span>单击播放/暂停 · 右键设置</span></div>
          <div class="menu">
            <div class="m-head"><span class="m-title">唱片</span><span class="px">92</span></div>
            <input class="range" type="range" min="${MIN}" max="${MAX}" step="2" />
            <div class="m-label">样式</div>
            <div class="styles">
              <button type="button" data-style="vinyl">黑胶</button>
              <button type="button" data-style="silver">银盘</button>
              <button type="button" data-style="neon">霓虹</button>
            </div>
            <div class="row">
              <button class="pick accent">选择图片</button>
              <button class="reset">默认封面</button>
            </div>
            <div class="sw"><span>在界面显示</span><button class="switch on" type="button" aria-label="显示或隐藏"></button></div>
            <div class="hint">滚轮缩放 · 双击归位</div>
            <input class="file" type="file" accept="image/*" hidden />
          </div>
        </div>
        <div class="dot"></div>`;

      document.body.append(host);

      const wrap = shadow.querySelector('.wrap');
      const img = shadow.querySelector('.label img');
      const tip = shadow.querySelector('.tip');
      const menu = shadow.querySelector('.menu');
      const range = shadow.querySelector('.range');
      const px = shadow.querySelector('.px');
      const file = shadow.querySelector('.file');
      const sw = shadow.querySelector('.switch');
      const dot = shadow.querySelector('.dot');

      /* ── size ─────────────────────────────────────────────────────── */

      let capOn = read(K.cap, '1') !== '0';
      let coverAuto = read(K.coverAuto, '1') !== '0';
      let capHeight = 0;

      function layoutHost() {
        const width = enabled ? size : 26;
        const height = enabled ? size + (capOn ? capHeight + 8 : 0) : 26;
        host.style.width = `${width}px`;
        host.style.height = `${height}px`;
      }

      function applySize(next) {
        size = Math.max(MIN, Math.min(MAX, Math.round(next)));
        host.style.setProperty('--s', `${size}px`);
        range.value = String(size);
        px.textContent = String(size);
        write(K.size, String(size));
        layoutHost();
      }
      applySize(size);

      host.addEventListener('wheel', (ev) => {
        if (!enabled) return;
        ev.preventDefault();
        applySize(size + (ev.deltaY < 0 ? 8 : -8));
      }, { passive: false });

      /* ── style / visibility ───────────────────────────────────────── */

      function applyStyle(next, persist) {
        style = STYLES.includes(next) ? next : 'vinyl';
        wrap.classList.remove('style-vinyl', 'style-silver', 'style-neon', 'style-custom');
        wrap.classList.add(`style-${style}`);
        shadow.querySelectorAll('.styles button').forEach((b) => {
          b.classList.toggle('on', b.dataset.style === style);
        });
        if (persist !== false) write(K.style, style);
      }
      applyStyle(style);

      let discData = read(K.disc, '') || '';
      function applyDisc(next) {
        discData = next || '';
        const discEl = shadow.querySelector('.disc');
        if (!discEl) return;
        if (discData) {
          discEl.style.backgroundImage = 'url("' + discData + '")';
          discEl.style.backgroundSize = 'cover';
          discEl.style.backgroundPosition = 'center';
          wrap.classList.add('has-disc');
        } else {
          discEl.style.backgroundImage = '';
          wrap.classList.remove('has-disc');
        }
      }
      applyDisc(discData);

      const SPIN_SECONDS = { '33': 2.4, '45': 1.7, '78': 1.1 };
      function applySpeed(next) {
        const key = SPIN_SECONDS[next] ? String(next) : '33';
        host.style.setProperty('--spin', (SPIN_SECONDS[key]) + 's');
        write(K.speed, key);
      }
      applySpeed(read(K.speed, '33'));

      function applyArm(next) {
        wrap.classList.toggle('no-arm', next === false);
      }
      applyArm(read(K.arm, '1') !== '0');

      function applyEnabled(next) {
        enabled = next;
        wrap.classList.toggle('disabled', !enabled);
        layoutHost();
        host.style.display = enabled ? '' : 'none';
        host.style.visibility = enabled ? '' : 'hidden';
        host.style.opacity = '';
        sw.classList.toggle('on', enabled);
        write(K.on, enabled ? '1' : '0');
      }
      applyEnabled(enabled);

      sw.addEventListener('click', (ev) => {
        ev.stopPropagation();
        applyEnabled(!enabled);
      });

      shadow.querySelectorAll('.styles button').forEach((b) => {
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          applyStyle(b.dataset.style);
        });
      });

      /* ── position ─────────────────────────────────────────────────── */

      try {
        const saved = JSON.parse(read(K.pos, 'null'));
        if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) {
          host.style.left = `${saved.left}px`;
          host.style.top = `${saved.top}px`;
          host.style.right = 'auto';
          host.style.bottom = 'auto';
        }
      } catch { /* ignore */ }

      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let originLeft = 0;
      let originTop = 0;

      host.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 || ev.composedPath().includes(menu)) return;
        const rect = host.getBoundingClientRect();
        dragging = true;
        moved = false;
        startX = ev.clientX;
        startY = ev.clientY;
        originLeft = rect.left;
        originTop = rect.top;
        try { host.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
      });

      host.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        moved = true;
        const w = enabled ? size : 26;
        const h = enabled ? size + (capOn ? capHeight + 8 : 0) : 26;
        const left = Math.max(4, Math.min(window.innerWidth - w - 4, originLeft + dx));
        const top = Math.max(4, Math.min(window.innerHeight - h - 4, originTop + dy));
        host.style.left = `${left}px`;
        host.style.top = `${top}px`;
        host.style.right = 'auto';
        host.style.bottom = 'auto';
        positionCaption();
      });

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        if (moved) {
          const rect = host.getBoundingClientRect();
          write(K.pos, JSON.stringify({ left: Math.round(rect.left), top: Math.round(rect.top) }));
        }
      };
      host.addEventListener('pointerup', endDrag);
      host.addEventListener('pointercancel', endDrag);

      /* ── menu ─────────────────────────────────────────────────────── */

      function openMenu(open) {
        menu.classList.toggle('open', open);
        tip.style.opacity = '0';
      }

      function isVisible(el) {
        return Boolean(el && (el.offsetParent !== null || el.getClientRects().length));
      }

      function findSettingsRoot() {
        const nodes = [...document.querySelectorAll('div, section, aside, main')];
        for (let i = nodes.length - 1; i >= 0; i -= 1) {
          const node = nodes[i];
          if (!isVisible(node)) continue;
          const text = node.textContent || '';
          if (text.includes('账号与余额') || (text.includes('通用设置') && text.includes('模型'))) return node;
        }
        return null;
      }

      function findSectionItem(text) {
        const root = findSettingsRoot() || document;
        const nodes = [...root.querySelectorAll('button, [role="button"], [role="tab"], li, a, div')].filter(isVisible);
        const hit = nodes.find((n) => (n.textContent || '').trim() === text)
          || nodes.find((n) => {
            const t = (n.textContent || '').trim();
            return t.includes(text) && t.length <= text.length + 6;
          });
        if (!hit) return null;
        return hit.closest('button, [role="button"], [role="tab"], li, a') || hit;
      }

      function findTriggers() {
        const nodes = [...document.querySelectorAll('button, [role="button"], a, [tabindex]')].filter(isVisible);
        const list = [];
        for (const n of nodes) {
          const keys = n.getAttribute('aria-keyshortcuts') || '';
          if (keys.includes(',')) list.push(n);
        }
        for (const n of nodes) {
          const label = ((n.getAttribute('aria-label') || '') + ' ' + (n.getAttribute('title') || '') + ' ' + (n.dataset && n.dataset.testid ? n.dataset.testid : '')).trim();
          if ((/设置|settings|偏好/i.test(label) || /settings/i.test(n.dataset ? (n.dataset.testid || '') : '')) && !list.includes(n)) list.push(n);
        }
        return list;
      }

      function openSettings() {
        // Per-attempt state: a second right-click must try again from scratch.
        let done = false;
        const select = () => {
          if (done) return false;
          const item = findSectionItem('唱片');
          if (item) {
            item.click();
            done = true;
            return true;
          }
          return false;
        };

        if (select()) return;

        tip.innerHTML = '<b>正在打开设置…</b><span>设置 → 唱片</span>';
        wrap.classList.add('hint');
        setTimeout(() => wrap.classList.remove('hint'), 1600);

        const triggers = findTriggers();
        const attempt = (index) => {
          if (done) return;
          if (select()) return;
          if (index < triggers.length) {
            const target = triggers[index];
            try { target.click(); } catch { /* ignore */ }
            setTimeout(() => attempt(index + 1), 420);
            return;
          }
          if (index === triggers.length) {
            const ev = new KeyboardEvent('keydown', {
              key: ',', code: 'Comma', ctrlKey: true, metaKey: true, bubbles: true, cancelable: true,
            });
            document.dispatchEvent(ev);
            window.dispatchEvent(ev);
          }
        };
        attempt(0);
        for (const delay of [300, 700, 1200, 1800, 2600]) setTimeout(select, delay);
        setTimeout(() => {
          if (done) return;
          tip.innerHTML = '<b>没找到设置入口</b><span>请手动打开 设置 → 唱片</span>';
          wrap.classList.add('hint');
          setTimeout(() => wrap.classList.remove('hint'), 2600);
        }, 2400);
      }

      host.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openMenu(false);
        openSettings();
      });

      range.addEventListener('input', () => applySize(Number(range.value)));

      shadow.querySelector('.pick').addEventListener('click', (ev) => {
        ev.stopPropagation();
        file.click();
      });

      shadow.querySelector('.reset').addEventListener('click', (ev) => {
        ev.stopPropagation();
        customLabel = '';
        try { localStorage.removeItem(K.label); } catch { /* ignore */ }
        paint();
      });

      file.addEventListener('click', (ev) => ev.stopPropagation());
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        file.value = '';
        if (!f) return;
        try {
          const data = await makeCover(f, 448);
          customLabel = data;
          write(K.label, data);
          void coversAdd(data);
          paint();
        } catch { /* ignore */ }
      });

      function downscale(fileObj) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('read-failed'));
          reader.onload = () => {
            const image = new Image();
            image.onerror = () => reject(new Error('decode-failed'));
            image.onload = () => {
              const side = Math.min(768, Math.max(image.width, image.height));
              const canvas = document.createElement('canvas');
              canvas.width = side;
              canvas.height = side;
              const ctx = canvas.getContext('2d');
              const scale = Math.max(side / image.width, side / image.height);
              const w = image.width * scale;
              const h = image.height * scale;
              ctx.drawImage(image, (side - w) / 2, (side - h) / 2, w, h);
              resolve(canvas.toDataURL('image/jpeg', 0.88));
            };
            image.src = String(reader.result);
          };
          reader.readAsDataURL(fileObj);
        });
      }

      /* ── playback bridge ──────────────────────────────────────────── */

      function findAudio() {
        const list = [...document.querySelectorAll('audio')]
          .filter((a) => linkOn() || !/\/music\/stream/.test(a.currentSrc || a.src || ''));
        if (!list.length) return null;
        return list.find((a) => !a.paused && /\/music\/stream|\/vinyl-widget\/local\/audio/.test(a.currentSrc || a.src || ''))
          || list.find((a) => !a.paused)
          || list.find((a) => /\/vinyl-widget\/local\/audio/.test(a.currentSrc || a.src || ''))
          || list.find((a) => /\/music\/stream/.test(a.currentSrc || a.src || ''))
          || list[0];
      }

      let fallbackMeta = null;

      async function loadFallback() {
        try {
          const res = await fetch('/music/state', { cache: 'no-store' });
          const json = await res.json();
          const st = json?.state;
          const track = st?.queue?.[st.index];
          fallbackMeta = track ? { title: track.title, artist: track.artist, cover: track.coverUrl } : null;
        } catch { /* ignore */ }
      }

      function linkOn() {
        try { return window.__dshVinylLink !== false; } catch { return true; }
      }
      function localPlaying() {
        return [...document.querySelectorAll('audio')]
          .some((audio) => /\/vinyl-widget\/local\/audio/.test(audio.currentSrc || audio.src || '') && !audio.paused);
      }
      function localTrackInfo() {
        const local = [...document.querySelectorAll('audio')]
          .find((audio) => /\/vinyl-widget\/local\/audio/.test(audio.currentSrc || audio.src || ''));
        if (!local) return null;
        const handle = window.__dshVinylLocal;
        if (!handle || !handle.active) return null;
        const track = handle.track;
        if (!track) return null;
        return { title: track.title || '', artist: track.artist || '', cover: '' };
      }
      function meta() {
        const shared = VinylCore.track();
        if (shared) return shared;
        return fallbackMeta || null;
      }

      const qpanel = shadow.querySelector('.qpanel');
      const qlist = shadow.querySelector('.qlist');
      const listBtn = shadow.querySelector('.list-btn');
      let queueCache = { queue: [], index: -1 };

      function fmtDur(sec) {
        const n = Math.round(Number(sec) || 0);
        return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
      }

      function renderQueue() {
        const items = queueCache.queue || [];
        qlist.textContent = '';
        if (!items.length) {
          const empty = document.createElement('div');
          empty.className = 'qempty';
          empty.textContent = '队列是空的，先在音乐台里放一首';
          qlist.append(empty);
          return;
        }
        items.forEach((track, i) => {
          const row = document.createElement('div');
          row.className = 'qrow' + (i === queueCache.index ? ' on' : '');
          const cover = document.createElement('div');
          cover.className = 'qcover';
          if (track.coverUrl) cover.style.backgroundImage = 'url("' + track.coverUrl + '")';
          const main = document.createElement('div');
          main.className = 'qmain';
          const name = document.createElement('div');
          name.className = 'qname';
          name.textContent = track.title || track.path || '未知曲目';
          const artist = document.createElement('div');
          artist.className = 'qartist';
          artist.textContent = track.artist || '';
          main.append(name, artist);
          const dur = document.createElement('div');
          dur.className = 'qdur';
          dur.textContent = fmtDur(track.durationSec);
          row.append(cover, main, dur);
          row.addEventListener('click', () => { void switchTrack(i); });
          qlist.append(row);
        });
      }

      async function loadQueue() {
        try {
          const res = await fetch('/music/state', { cache: 'no-store' });
          const json = await res.json();
          const state = json && json.state ? json.state : null;
          queueCache = {
            queue: state && Array.isArray(state.queue) ? state.queue : [],
            index: state && Number.isFinite(state.index) ? state.index : -1,
          };
          renderQueue();
        } catch { /* panel offline */ }
      }

      async function switchTrack(index) {
        const clickRow = () => {
          const rows = [...document.querySelectorAll('.mpv3-queue-row, .mp-queue-row')];
          if (rows[index]) { rows[index].click(); return true; }
          return false;
        };
        if (clickRow()) return;
        const toggle = document.querySelector('button.mpv3-queue-btn')
          || [...document.querySelectorAll('button, [role="button"]')].find((b) => /播放队列|队列/.test((b.getAttribute('title') || '') + (b.getAttribute('aria-label') || '')));
        if (toggle) {
          toggle.click();
          await new Promise((r) => setTimeout(r, 320));
          if (clickRow()) return;
        }
        tip.innerHTML = '<b>没有找到音乐台队列</b><span>先在音乐台打开播放队列再试</span>';
        wrap.classList.add('hint');
        setTimeout(() => wrap.classList.remove('hint'), 2400);
      }

      async function toggleQueuePanel() {
        const open = qpanel.classList.toggle('open');
        if (open) await loadQueue();
      }

      listBtn.addEventListener('click', (ev) => { ev.stopPropagation(); void toggleQueuePanel(); });
      shadow.querySelector('.qclose').addEventListener('click', (ev) => { ev.stopPropagation(); qpanel.classList.remove('open'); });
      qpanel.addEventListener('click', (ev) => ev.stopPropagation());
      setInterval(() => { if (qpanel.classList.contains('open')) void loadQueue(); }, 4000);

      let lyricNode = null;
      let lyricObserver = null;
      let lyricRaf = 0;
      let lastLyric = '';

      function currentLyricText() {
        if (!lyricNode || !lyricNode.isConnected) return '';
        return (lyricNode.textContent || '').replace(/\s+/g, ' ').trim();
      }

      function positionCaption() {
        const cap = shadow.querySelector('.cap');
        if (!cap) return;
        const rect = host.getBoundingClientRect();
        if (!rect.width) return;
        const width = Math.min(340, window.innerWidth - 24);
        const center = rect.left + size / 2;
        const left = Math.max(12, Math.min(window.innerWidth - 12 - width, center - width / 2));
        cap.style.width = `${width}px`;
        cap.style.left = `${left - rect.left}px`;
        cap.style.transform = 'none';
      }

      function localCaptionLine() {
        const local = [...document.querySelectorAll('audio')]
          .find((audio) => /\/vinyl-widget\/local\/audio/.test(audio.currentSrc || audio.src || ''));
        if (!local) return null;
        if (local.paused) return null;
        const state = window.__dshVinylLyric;
        if (!state || !Array.isArray(state.lines) || !state.lines.length) return '';
        const now = local.currentTime || 0;
        let current = null;
        for (const line of state.lines) {
          if (line.t <= now + 0.15) current = line;
          else break;
        }
        return current ? current.text : '';
      }

      function applyLyricText() {
        lyricRaf = 0;
        const localText = localCaptionLine();
        const text = localText !== null ? localText : currentLyricText();
        if (text === lastLyric) return;
        lastLyric = text;
        const capL = shadow.querySelector('.cap-l');
        if (!capL) return;
        capL.textContent = text;
        capL.style.display = text ? '' : 'none';
        positionCaption();
        const capEl = shadow.querySelector('.cap');
        if (capEl && capEl.style.display !== 'none') {
          capHeight = Math.min(120, Math.ceil(capEl.getBoundingClientRect().height));
          layoutHost();
        }
      }

      function bindLyricNode() {
        const node = document.querySelector('.mp-composer-lyrics');
        if (node === lyricNode) return;
        lyricNode = node;
        if (lyricObserver) { lyricObserver.disconnect(); lyricObserver = null; }
        if (!node) return;
        if (lyricObserver === null) {
          lyricObserver = new MutationObserver(() => {
            if (lyricRaf) return;
            lyricRaf = requestAnimationFrame(applyLyricText);
          });
        }
        lyricObserver.observe(node, { subtree: true, childList: true, characterData: true });
        applyLyricText();
      }

      // The strip is re-rendered on track change; re-bind cheaply.
      setInterval(bindLyricNode, 500);
      bindLyricNode();

      const wLyric = { key: '', lines: [], pending: false };
      const wParseLrc = (raw) => {
        const out = [];
        if (typeof raw !== 'string' || !raw) return out;
        for (const row of raw.split(/\r?\n/)) {
          const m = row.match(/^((?:\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$/);
          if (!m) continue;
          const text = (m[2] || '').trim();
          if (!text) continue;
          const stamps = m[1].match(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g) || [];
          for (const stamp of stamps) {
            const parts = stamp.slice(1, -1).split(/[:.]/);
            const seconds = Number(parts[0]) * 60 + Number(parts[1]) + Number('0.' + (parts[2] || '0'));
            if (Number.isFinite(seconds)) out.push({ t: seconds, text });
          }
        }
        out.sort((a, b) => a.t - b.t);
        const merged = [];
        for (const line of out) {
          const last = merged[merged.length - 1];
          if (last && Math.abs(last.t - line.t) < 0.05) last.text += ' · ' + line.text;
          else merged.push({ t: line.t, text: line.text });
        }
        return merged;
      };

      const wCurrentTrack = () => {
        try {
          const p = window.__dshMusicPlayer;
          if (p && typeof p.getSnapshot === 'function') {
            const snap = p.getSnapshot();
            if (snap && Array.isArray(snap.queue) && snap.index >= 0) return snap.queue[snap.index] || null;
          }
        } catch { /* ignore */ }
        return null;
      };

      const wEnsureLyrics = (track) => {
        const key = track ? (track.onlineId || track.path || '') : '';
        if (key === wLyric.key) return;
        wLyric.key = key;
        wLyric.lines = [];
        if (!track || !track.onlineId || wLyric.pending) return;
        wLyric.pending = true;
        fetch('/music/lyrics/fetch?id=' + encodeURIComponent(track.onlineId), { cache: 'no-store' })
          .then((res) => res.json())
          .then((json) => { wLyric.lines = wParseLrc(json && json.ok ? (json.lrc || '') : ''); })
          .catch(() => { wLyric.lines = []; })
          .finally(() => { wLyric.pending = false; });
      };

      const wNow = () => {
        try {
          const p = window.__dshMusicPlayer;
          if (p && typeof p.getTime === 'function') {
            const value = p.getTime();
            const n = Number(value && typeof value === 'object' ? value.currentTime : value);
            if (Number.isFinite(n)) return n;
          }
        } catch { /* ignore */ }
        const audio = findAudio();
        return audio ? audio.currentTime || 0 : 0;
      };

      const wLocalLine = () => {
        const local = [...document.querySelectorAll('audio')]
          .find((audio) => /\/vinyl-widget\/local\/audio/.test(audio.currentSrc || audio.src || ''));
        if (!local) return null;
        const state = window.__dshVinylLyric;
        if (!state || !Array.isArray(state.lines) || !state.lines.length) return '';
        const now = local.currentTime || 0;
        let current = null;
        for (const line of state.lines) {
          if (line.t <= now + 0.15) current = line;
          else break;
        }
        return current ? current.text : '';
      };

      const wLyricLine = () => {
        const localText = wLocalLine();
        if (localText !== null) return localText;
        const track = wCurrentTrack();
        if (track) wEnsureLyrics(track);
        if (!wLyric.lines.length) return '';
        const now = wNow();
        let current = null;
        for (const line of wLyric.lines) {
          if (line.t <= now + 0.15) current = line;
          else break;
        }
        return current ? current.text : '';
      };

      function paint() {
        const audio = findAudio();
        const playing = VinylCore.playing();
        wrap.classList.toggle('playing', playing);

        const m = meta();
        if (m && !menu.classList.contains('open')) {
          tip.innerHTML = `<b>${escapeHtml(m.title)}</b><span>${escapeHtml(m.artist || (playing ? '播放中' : '已暂停'))}</span>`;
        }

        const capT = shadow.querySelector('.cap-t');
        const capL = shadow.querySelector('.cap-l');
        if (capT && capL) {
          const title = m && m.title ? m.title : '';
          const lyric = capOn ? VinylCore.lyric() : '';
          const show = enabled && capOn && (title !== '' || lyric !== '');
          capT.textContent = title || '未在播放';
          capL.textContent = lyric;
          capL.style.display = lyric ? '' : 'none';
          const capEl = capT.parentElement;
          capEl.style.display = show ? '' : 'none';
          if (show) {
            positionCaption();
            capHeight = Math.min(120, Math.ceil(capEl.getBoundingClientRect().height));
          } else {
            capHeight = 0;
          }
          layoutHost();
        }

        positionCaption();

        const cover = coverAuto ? ((m && m.cover) || customLabel) : customLabel;
        wrap.classList.toggle('has-cover', Boolean(cover));
        if (cover && img.dataset.src !== cover) {
          img.dataset.src = cover;
          img.src = cover;
          img.style.display = 'block';
        } else if (!cover && img.dataset.src) {
          img.dataset.src = '';
          img.removeAttribute('src');
          img.style.display = 'none';
        }
      }

      function localRef() {
        try { return window.__dshVinylLocal && window.__dshVinylLocal.audio ? window.__dshVinylLocal : null; } catch { return null; }
      }
      function toggle() {
        const known = Boolean(VinylCore.track()) || VinylCore.localPlaying() || VinylCore.panelPlaying();
        if (!known) {
          tip.innerHTML = '<b>还没开始播放</b><span>先在唱片页或音乐台里放一首</span>';
          wrap.classList.add('hint');
          setTimeout(() => wrap.classList.remove('hint'), 2200);
          return;
        }
        VinylCore.toggle();
        setTimeout(paint, 60);
      }

      host.addEventListener('click', (ev) => {
        if (ev.composedPath().includes(menu)) return;
        if (!enabled) {
          applyEnabled(true);
          openMenu(true);
          return;
        }
        if (moved) { moved = false; return; }
        openMenu(false);
        toggle();
      });

      host.addEventListener('dblclick', () => {
        try { localStorage.removeItem(K.pos); } catch { /* ignore */ }
        host.style.left = 'auto';
        host.style.top = 'auto';
        host.style.right = '18px';
        host.style.bottom = '96px';
      });

      document.addEventListener('pointerdown', (ev) => {
        if (!menu.classList.contains('open')) return;
        if (!ev.composedPath().includes(host)) openMenu(false);
      });

      function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      }

      function syncFromSettings() {
        try {
          const s = Number(read(K.size, DEFAULT));
          if (Number.isFinite(s)) applySize(s);
          applyStyle(read(K.style, 'vinyl'), false);
          applyEnabled(read(K.on, '1') !== '0');
          customLabel = read(K.label, '') || '';
          applyDisc(read(K.disc, '') || '');
          applyArm(read(K.arm, '1') !== '0');
          applySpeed(read(K.speed, '33'));
          capOn = read(K.cap, '1') !== '0';
          coverAuto = read(K.coverAuto, '1') !== '0';
          layoutHost();
          if (!read(K.pos, '')) {
            host.style.left = 'auto';
            host.style.top = 'auto';
            host.style.right = '18px';
            host.style.bottom = '96px';
          }
          paint();
        } catch { /* ignore */ }
      }
      window.addEventListener('dsh-vinyl:config', syncFromSettings);
      VinylCore.on(() => paint());
      window.addEventListener('dsh-vinyl:link', (ev) => {
        const off = Boolean(ev && ev.detail && ev.detail.on === false);
        if (off) {
          try { const p = window.__dshMusicPlayer; if (p && typeof p.pause === 'function') p.pause(); } catch { /* ignore */ }
          document.querySelectorAll('audio').forEach((audio) => {
            if (/\/music\/stream/.test(audio.currentSrc || audio.src || '')) {
              try { audio.pause(); } catch { /* ignore */ }
            }
          });
        }
        setTimeout(paint, 30);
      });
      window.addEventListener('resize', positionCaption);

      loadFallback();
      paint();
      setInterval(paint, 250);
      for (const evt of ['play', 'pause', 'ended', 'loadedmetadata', 'seeking']) {
        document.addEventListener(evt, () => paint(), true);
      }
      setInterval(() => { if (!navigator.mediaSession?.metadata?.title) loadFallback(); }, 12000);
    }

    const CFG = {
      size: 'dsh-vinyl-widget:size',
      style: 'dsh-vinyl-widget:style',
      label: 'dsh-vinyl-widget:label',
      on: 'dsh-vinyl-widget:on',
      pos: 'dsh-vinyl-widget:pos',
      disc: 'dsh-vinyl-widget:disc',
      arm: 'dsh-vinyl-widget:arm',
      speed: 'dsh-vinyl-widget:speed',
      cap: 'dsh-vinyl-widget:cap',
    };
    const cfgGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
    const cfgSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };
    const cfgDel = (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
    const cfgEmit = () => window.dispatchEvent(new CustomEvent('dsh-vinyl:config'));
    const COVERS_KEY = 'dsh-vinyl-widget:covers';
    const DISCS_KEY = 'dsh-vinyl-widget:discs';
    const MAX_COVERS = 100;
    const MAX_DISCS = 100;

    let idbPromise = null;
    function idb() {
      if (idbPromise) return idbPromise;
      idbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open('dsh-vinyl-widget', 1);
          req.onupgradeneeded = () => {
            const database = req.result;
            if (!database.objectStoreNames.contains('img')) database.createObjectStore('img');
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch { resolve(null); }
      });
      return idbPromise;
    }

    async function imgPut(id, data) {
      const database = await idb();
      if (!database) return false;
      return new Promise((resolve) => {
        try {
          const tx = database.transaction('img', 'readwrite');
          tx.objectStore('img').put(data, id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch { resolve(false); }
      });
    }
    async function imgGet(id) {
      const database = await idb();
      if (!database) return null;
      return new Promise((resolve) => {
        try {
          const tx = database.transaction('img', 'readonly');
          const req = tx.objectStore('img').get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        } catch { resolve(null); }
      });
    }
    async function imgDel(id) {
      const database = await idb();
      if (!database) return;
      try {
        const tx = database.transaction('img', 'readwrite');
        tx.objectStore('img').delete(id);
      } catch { /* ignore */ }
    }

    function libIds(key) {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string' && x) : [];
      } catch { return []; }
    }
    function libSet(key, ids, max) {
      try { localStorage.setItem(key, JSON.stringify(ids.slice(0, max))); } catch { /* ignore */ }
    }
    function newId() {
      return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }
    async function libAdd(key, data, max) {
      if (!data) return null;
      const id = newId();
      const ok = await imgPut(id, data);
      if (!ok) return null;
      const ids = libIds(key);
      ids.unshift(id);
      libSet(key, ids, max);
      return id;
    }
    function libDrop(key, id, max) {
      const ids = libIds(key).filter((x) => x !== id);
      libSet(key, ids, max);
      void imgDel(id);
    }
    async function libData(key) {
      const ids = libIds(key);
      const out = [];
      for (const id of ids) {
        const data = await imgGet(id);
        if (typeof data === 'string' && data) out.push({ id, data });
      }
      return out;
    }
    async function migrateLibs() {
      for (const [key, max] of [[COVERS_KEY, MAX_COVERS], [DISCS_KEY, MAX_DISCS]]) {
        const ids = libIds(key);
        const legacy = ids.filter((x) => x.startsWith('data:'));
        if (!legacy.length) continue;
        const kept = ids.filter((x) => !x.startsWith('data:'));
        const next = [];
        for (const data of legacy) {
          const id = newId();
          if (await imgPut(id, data)) next.push(id);
        }
        libSet(key, [...next, ...kept], max);
      }
    }
    const coversAdd = (data) => libAdd(COVERS_KEY, data, MAX_COVERS);
    const coversRemove = (id) => libDrop(COVERS_KEY, id, MAX_COVERS);
    const coversData = () => libData(COVERS_KEY);
    const discsAdd = (data) => libAdd(DISCS_KEY, data, MAX_DISCS);
    const discsRemove = (id) => libDrop(DISCS_KEY, id, MAX_DISCS);

    function makeCover(fileObj, side) {
      const max = side || 448;
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read-failed'));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error('decode-failed'));
          image.onload = () => {
            const s = Math.min(max, Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = s;
            canvas.height = s;
            const ctx = canvas.getContext('2d');
            const scale = Math.max(s / image.width, s / image.height);
            const w = image.width * scale;
            const h = image.height * scale;
            ctx.drawImage(image, (s - w) / 2, (s - h) / 2, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.86));
          };
          image.src = String(reader.result);
        };
        reader.readAsDataURL(fileObj);
      });
    }

    const SETTINGS_CSS = `
      .vw-set { max-width: 720px; display: flex; flex-direction: column; gap: 10px; padding: 2px 0 10px; font-size: 14px; color: var(--dsw-alias-text-1, #1b1a18); }
      .vw-card {
        display: flex; gap: 18px; align-items: center; padding: 16px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.10)); border-radius: 14px;
        background: var(--dsw-alias-bg-layer-1, #fff);
      }
      .vw-prev { width: 104px; height: 104px; flex: none; }
      .vw-prev-disc {
        position: relative; width: 104px; height: 104px; border-radius: 50%;
        background: repeating-radial-gradient(circle at 50% 50%, #0e0e0e 0 2px, #171717 2px 4px);
        box-shadow: inset 0 0 0 1px rgba(255,255,255,.10), inset 0 -6px 16px rgba(0,0,0,.7), 0 8px 20px rgba(0,0,0,.22);
      }
      .vw-prev-disc.style-silver {
        background: conic-gradient(from 208deg, #f4f4f7 0%, #c6c7cf 14%, #ffffff 28%, #b6b7c0 44%, #eef0f4 58%, #c2c3cc 74%, #fbfbfd 88%, #f4f4f7 100%);
        box-shadow: inset 0 0 0 1px rgba(255,255,255,.75), inset 0 -6px 14px rgba(0,0,0,.18), 0 8px 20px rgba(0,0,0,.18);
      }
      .vw-prev-disc.style-neon {
        background: radial-gradient(circle at 50% 50%, #0c1220 0%, #06080f 62%, #03040a 100%);
        box-shadow: inset 0 0 0 1px rgba(110,220,255,.40), 0 0 22px rgba(80,200,255,.30), 0 8px 20px rgba(0,0,0,.30);
      }
      .vw-prev-label {
        position: absolute; inset: 31%; border-radius: 50%;
        background: #1a1a1c center/cover no-repeat;
        box-shadow: inset 0 0 0 1px rgba(255,255,255,.12), 0 0 10px rgba(0,0,0,.45);
      }
      .vw-prev-label::after {
        content: ""; position: absolute; left: 50%; top: 50%; width: 8px; height: 8px;
        transform: translate(-50%, -50%); border-radius: 50%;
        background: radial-gradient(circle at 35% 30%, #fff, #aaa 60%, #666);
      }
      .vw-info { min-width: 0; }
      .vw-name { font-size: 17px; font-weight: 600; letter-spacing: .01em; }
      .vw-desc { margin-top: 6px; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-text-3, #6b6459); }
      .vw-row {
        display: flex; align-items: center; gap: 12px; min-height: 44px;
        padding: 6px 2px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.06));
      }
      .vw-row:last-of-type { border-bottom: 0; }
      .vw-k { width: 84px; flex: none; color: #4b4b4b; font-size: 14px; }
      .vw-val { margin-left: auto; font-variant-numeric: tabular-nums; font-size: 12px; color: var(--dsw-alias-text-3, #6b6459); }
      .vw-range { flex: 1; accent-color: #d1582b; height: 4px; }
      .vw-seg { display: flex; gap: 6px; }
      .vw-seg button {
        padding: 5px 14px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 12px;
        color: var(--dsw-alias-text-2, #5c554b); background: var(--dsw-alias-bg-layer-2, #f4f1ea);
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.10));
      }
      .vw-seg button.on {
        color: #fff; background: linear-gradient(180deg, #ef7c48, #d1582b); border-color: transparent;
        box-shadow: 0 4px 10px rgba(209,88,43,.28);
      }
      .vw-btn {
        padding: 6px 14px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 12px;
        color: #fff; background: linear-gradient(180deg, #ef7c48, #d1582b); border: 0;
        box-shadow: 0 4px 10px rgba(209,88,43,.24);
      }
      .vw-btn-ghost {
        color: var(--dsw-alias-text-2, #5c554b); background: transparent;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14)); box-shadow: none;
      }
      .vw-switch {
        margin-left: auto; width: 40px; height: 22px; border-radius: 999px; position: relative; cursor: pointer;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: rgba(0,0,0,.10); padding: 0;
      }
      .vw-switch::after {
        content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
        background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.35); transition: transform .18s ease;
      }
      .vw-switch.on { background: linear-gradient(90deg, #e2703f, #d1582b); border-color: transparent; }
      .vw-switch.on::after { transform: translateX(18px); }
      .vw-hint { margin: 4px 0 0; font-size: 11px; color: var(--dsw-alias-text-3, #8c8478); }
      .vw-section { display: flex; flex-direction: column; gap: 2px; margin-top: 6px; }
      .vw-section-title {
        font-size: 18px; font-weight: 700; letter-spacing: .01em;
        color: #3a5a86;
        margin: 20px 0 4px; padding-bottom: 8px;
        border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.08));
      }
      .vw-section .vw-row { border-bottom: 0; }
      .vw-val {
        margin-left: auto; font-variant-numeric: tabular-nums; font-size: 14px;
        color: #3a3a3a;
        background: var(--dsw-alias-bg-layer-1, #fff);
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.12));
        border-radius: 999px; padding: 5px 14px; min-width: 78px; text-align: center;
      }
      .vw-status { margin-left: auto; font-size: 12px; color: var(--dsw-alias-text-3, #8c8478); }
      .vw-status.ok { color: #2e7d4f; }
      .vw-dir {
        flex: 1; min-width: 0; height: 30px; border-radius: 8px; padding: 0 10px; font: inherit; font-size: 12px;
        border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14));
        background: var(--dsw-alias-bg-layer-2, #f7f5ef); color: var(--dsw-alias-text-1, #2a2724);
      }
      .vw-dir-status { font-size: 11px; color: var(--dsw-alias-text-3, #8c8478); min-width: 0; }
      .vw-lib-wrap { display: flex; flex-direction: column; gap: 8px; padding: 6px 2px 2px; }
      .vw-lib-head { display: flex; align-items: center; gap: 10px; }
      .vw-lib { display: flex; gap: 10px; overflow-x: auto; padding: 2px 0 6px; min-height: 60px; align-items: center; }
      .vw-lib-item {
        width: 56px; height: 56px; flex: none; border-radius: 10px; cursor: pointer; padding: 0;
        background: #ddd center/cover no-repeat; border: 2px solid transparent;
        box-shadow: 0 2px 8px rgba(0,0,0,.18);
      }
      .vw-lib-item.on { border-color: #d1582b; box-shadow: 0 0 0 2px rgba(209,88,43,.18); }
      .vw-lib-item:hover { border-color: rgba(0,0,0,.22); }
      .vw-gallery-wrap { display: flex; flex-direction: column; gap: 8px; padding: 8px 2px 2px; }
      .vw-gallery { display: flex; gap: 10px; overflow-x: auto; padding: 2px 0 6px; min-height: 60px; align-items: center; }
      .vw-gallery-empty { font-size: 12px; color: var(--dsw-alias-text-3, #8c8478); }
      .vw-thumb {
        width: 56px; height: 56px; flex: none; border-radius: 10px; cursor: pointer;
        background: #ddd center/cover no-repeat; border: 2px solid transparent;
        box-shadow: 0 2px 6px rgba(0,0,0,.15); padding: 0;
      }
      .vw-thumb.on { border-color: #d1582b; box-shadow: 0 0 0 2px rgba(209,88,43,.18); }
      .vw-thumb:hover { border-color: rgba(0,0,0,.22); }
      .vw-prev-disc.style-custom:not(.has-disc) {
        background: radial-gradient(circle at 50% 42%, #3b3b42, #1b1b1f 72%);
        box-shadow: inset 0 0 0 2px rgba(255,255,255,.18), 0 6px 16px rgba(0,0,0,.25);
      }
      .vw-prev-arm {
        position: absolute; right: 12%; top: 6%; width: 3px; height: 46%;
        background: linear-gradient(180deg, #f7f7f8, #9a9aa1 70%, #b9b9c0); border-radius: 2px;
        transform-origin: 50% 5px; transform: rotate(-20deg);
        box-shadow: 0 1px 3px rgba(0,0,0,.35);
      }
      .vw-prev-arm::before {
        content: ""; position: absolute; left: -4px; top: -4px; width: 11px; height: 11px; border-radius: 50%;
        background: radial-gradient(circle at 32% 28%, #fff, #b7b7be 46%, #6a6a71);
        box-shadow: 0 1px 3px rgba(0,0,0,.4);
      }
      .vw-prev.no-arm-prev .vw-prev-arm { display: none; }
      .vw-prev-disc.has-disc { background-size: cover; background-position: center; }
      .vw-prev-disc.has-disc .vw-prev-label { display: none; }
    `;

    function ensureSettingsCss() {
      if (document.querySelector('style[data-plugin-css="dsh-vinyl-widget"]')) return;
      const el = document.createElement('style');
      el.setAttribute('data-plugin-css', 'dsh-vinyl-widget');
      el.textContent = SETTINGS_CSS;
      document.head.append(el);
    }

    function mountSettings(root) {
      root.innerHTML = '';
      const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text != null) node.textContent = text;
        return node;
      };

      const card = el('div', 'vw-card');
      const prev = el('div', 'vw-prev');
      const disc = el('div', 'vw-prev-disc style-vinyl');
      const lab = el('div', 'vw-prev-label');
      const prevArm = el('div', 'vw-prev-arm');
      disc.append(lab, prevArm);
      prev.append(disc);
      const info = el('div', 'vw-info');
      info.append(
        el('div', 'vw-name', '黑胶唱片'),
        el('div', 'vw-desc', '悬浮在界面上的唱片：单击播放/暂停，拖动换位置，滚轮缩放。这里改的配置会立刻同步过去。'),
      );
      card.append(prev, info);

      const rowOn = el('div', 'vw-row');
      const rowPlay = el('div', 'vw-row');
      rowPlay.append(el('span', 'vw-k', '播放控制'));
      const playBtn = el('button', 'vw-btn', '播放 / 暂停');
      playBtn.type = 'button';
      rowPlay.append(playBtn);

      const rowCap = el('div', 'vw-row');
      const capSw = el('button', 'vw-switch');
      capSw.type = 'button';
      rowCap.append(el('span', 'vw-k', '歌词'), capSw);

      const rowStatus = el('div', 'vw-row');
      rowStatus.append(el('span', 'vw-k', '音乐台'));
      const statusText = el('span', 'vw-status', '检测中…');
      rowStatus.append(statusText);

      rowOn.append(el('span', 'vw-k', '在界面显示'));
      const sw = el('button', 'vw-switch');
      sw.type = 'button';
      rowOn.append(sw);

      const rowSize = el('div', 'vw-row');
      const range = document.createElement('input');
      range.type = 'range';
      range.min = '48';
      range.max = '640';
      range.step = '2';
      range.className = 'vw-range';
      const sizeVal = el('b', 'vw-val', '150 px');
      rowSize.append(el('span', 'vw-k', '尺寸'), range, sizeVal);

      const rowStyle = el('div', 'vw-row');
      const seg = el('div', 'vw-seg');
      const styleBtns = {};
      for (const pair of [['vinyl', '黑胶'], ['silver', '银盘'], ['neon', '霓虹'], ['custom', '自定义']]) {
        const b = el('button', '', pair[1]);
        b.type = 'button';
        b.dataset.v = pair[0];
        styleBtns[pair[0]] = b;
        seg.append(b);
      }
      rowStyle.append(el('span', 'vw-k', '碟面'), seg);

      const libWrap = el('div', 'vw-lib-wrap');
      const libHead = el('div', 'vw-lib-head');
      libHead.append(el('span', 'vw-k', '样式库'));
      const uploadStyle = el('button', 'vw-btn vw-btn-ghost', '从本地上传');
      uploadStyle.type = 'button';
      libHead.append(uploadStyle);
      const libFile = document.createElement('input');
      libFile.type = 'file';
      libFile.accept = 'image/*';
      libFile.hidden = true;
      libHead.append(libFile);
      const libGrid = el('div', 'vw-lib');
      libWrap.append(libHead, libGrid);

      const rowStyleDir = el('div', 'vw-row');
      rowStyleDir.append(el('span', 'vw-k', '文件夹'));
      const styleDirInput = document.createElement('input');
      styleDirInput.type = 'text';
      styleDirInput.className = 'vw-dir';
      styleDirInput.placeholder = 'D:\\图片\\样式文件夹';
      const styleDirBtn = el('button', 'vw-btn vw-btn-ghost', '导入');
      styleDirBtn.type = 'button';
      const styleDirStatus = el('span', 'vw-dir-status', '');
      rowStyleDir.append(styleDirInput, styleDirBtn, styleDirStatus);

      const rowArm = el('div', 'vw-row');
      const armSw = el('button', 'vw-switch');
      armSw.type = 'button';
      rowArm.append(el('span', 'vw-k', '显示唱臂'), armSw);

      const rowDisc = el('div', 'vw-row');
      const pickDisc = el('button', 'vw-btn', '选择封面图');
      pickDisc.type = 'button';
      const clearDisc = el('button', 'vw-btn vw-btn-ghost', '清除');
      clearDisc.type = 'button';
      const discFile = document.createElement('input');
      discFile.type = 'file';
      discFile.accept = 'image/*';
      discFile.hidden = true;
      rowDisc.append(el('span', 'vw-k', '封面图'), pickDisc, clearDisc, discFile);

      const rowCover = el('div', 'vw-row');
      const pick = el('button', 'vw-btn', '选择本地图片');
      pick.type = 'button';
      const clearCover = el('button', 'vw-btn vw-btn-ghost', '默认封面');
      clearCover.type = 'button';
      const file = document.createElement('input');
      file.type = 'file';
      file.accept = 'image/*';
      file.hidden = true;
      rowCover.append(el('span', 'vw-k', '专辑封面'), pick, clearCover, file);

      const galleryWrap = el('div', 'vw-gallery-wrap');
      galleryWrap.append(el('div', 'vw-k', '封面库'));
      const gallery = el('div', 'vw-gallery');
      galleryWrap.append(gallery);

      const rowCoverDir = el('div', 'vw-row');
      rowCoverDir.append(el('span', 'vw-k', '文件夹'));
      const coverDirInput = document.createElement('input');
      coverDirInput.type = 'text';
      coverDirInput.className = 'vw-dir';
      coverDirInput.placeholder = 'D:\\图片\\封面文件夹';
      const coverDirBtn = el('button', 'vw-btn vw-btn-ghost', '导入');
      coverDirBtn.type = 'button';
      const coverDirStatus = el('span', 'vw-dir-status', '');
      rowCoverDir.append(coverDirInput, coverDirBtn, coverDirStatus);

      const rowPos = el('div', 'vw-row');
      const resetPos = el('button', 'vw-btn vw-btn-ghost', '回到右下角');
      resetPos.type = 'button';
      const resetAll = el('button', 'vw-btn vw-btn-ghost', '重置全部');
      resetAll.type = 'button';
      rowPos.append(el('span', 'vw-k', '位置'), resetPos, resetAll);

      const hint = el('p', 'vw-hint', '封面图只保存在本机浏览器里，不上传；「重置全部」会清掉尺寸、样式、封面和位置。');

            const section = (title, ...children) => {
        const box = el('div', 'vw-section');
        box.append(el('div', 'vw-section-title', title));
        for (const child of children) box.append(child);
        return box;
      };

      root.append(
        card,
        section('启用', rowOn, rowPlay, rowCap, rowStatus),
        section('大小', rowSize),
        section('样式', rowStyle, libWrap, rowStyleDir),
        section('封面', rowDisc, rowCover, galleryWrap, rowCoverDir),
        section('唱臂', rowArm),
        section('位置', rowPos),
        hint,
      );

      function refresh() {
        const size = Number(cfgGet(CFG.size, '150'));
        const style = cfgGet(CFG.style, 'vinyl');
        const on = cfgGet(CFG.on, '1') !== '0';
        const label = cfgGet(CFG.label, '');
        if (Number.isFinite(size)) {
          range.value = String(size);
          sizeVal.textContent = size + ' px';
        }
        for (const key of Object.keys(styleBtns)) styleBtns[key].classList.toggle('on', key === style);
        const arm = cfgGet(CFG.arm, '1') !== '0';
        const discImg = cfgGet(CFG.disc, '');
        disc.className = 'vw-prev-disc style-' + style;
        const discBg = discImg ? 'url("' + discImg + '")' : '';
        if (disc.dataset.bg !== discBg) {
          disc.dataset.bg = discBg;
          disc.style.backgroundImage = discBg;
        }
        disc.classList.toggle('has-disc', Boolean(discImg));
        prev.classList.toggle('no-arm-prev', !arm);
        sw.classList.toggle('on', on);
        armSw.classList.toggle('on', arm);
        capSw.classList.toggle('on', cfgGet(CFG.cap, '1') !== '0');
        const labBg = label ? 'url("' + label + '")' : '';
        if (lab.dataset.bg !== labBg) {
          lab.dataset.bg = labBg;
          lab.style.backgroundImage = labBg;
        }
        const libSig = JSON.stringify(libIds(COVERS_KEY)) + '|' + JSON.stringify(libIds(DISCS_KEY)) + '|' + label + '|' + discImg + '|' + style;
        if (libSig !== lastLibSig) {
          lastLibSig = libSig;
          renderGallery();
          renderStyleGallery();
        }
      }

      let statusTimer = null;
      const MUSIC_VER_KEY = 'dsh-vinyl-widget:musicVer';
      async function musicVersion() {
        try {
          const res = await fetch('/vinyl-widget/music-version', { cache: 'no-store' });
          const json = await res.json();
          return json && json.ok && json.version ? String(json.version) : '';
        } catch { return ''; }
      }
      function versionNote(version) {
        if (!version) return '';
        let last = '';
        try { last = localStorage.getItem(MUSIC_VER_KEY) || ''; } catch { /* ignore */ }
        if (!last) {
          try { localStorage.setItem(MUSIC_VER_KEY, version); } catch { /* ignore */ }
          return '';
        }
        if (last === version) return '';
        try { localStorage.setItem(MUSIC_VER_KEY, version); } catch { /* ignore */ }
        return ' · 已升级⚠';
      }
      async function checkMusic() {
        try {
          const res = await fetch('/music/state', { cache: 'no-store' });
          const json = await res.json();
          const ok = Boolean(json && json.ok);
          if (!ok) {
            statusText.textContent = '未连接';
            statusText.classList.remove('ok');
            return;
          }
          const version = await musicVersion();
          const lyricOk = Boolean(document.querySelector('.mp-composer-lyrics'));
          const playing = document.querySelectorAll('audio[src*="/music/stream"]').length > 0;
          const parts = [];
          parts.push(version ? 'v' + version : '版本未知');
          parts.push('接口 ✓');
          parts.push('歌词 ' + (lyricOk ? '✓' : (playing ? '✗' : '—')));
          const notice = versionNote(version);
          statusText.textContent = parts.join(' · ') + notice;
          statusText.classList.toggle('ok', !notice);
          statusText.style.color = notice ? '#c26a1f' : '';
        } catch {
          statusText.textContent = '未检测到（需安装音乐台 dsh-music-panel）';
          statusText.classList.remove('ok');
        }
      }
      void checkMusic();
      statusTimer = setInterval(checkMusic, 15000);

      playBtn.addEventListener('click', () => {
        const list = [...document.querySelectorAll('audio')];
        const audio = list.find((a) => /\/music\/stream/.test(a.currentSrc || a.src || '')) || list.find((a) => !a.paused) || list[0];
        if (!audio) return;
        if (audio.paused) audio.play().catch(() => {});
        else audio.pause();
      });

      capSw.addEventListener('click', () => {
        capOn = cfgGet(CFG.cap, '1') === '0';
        cfgSet(CFG.cap, capOn ? '1' : '0');
        refresh();
        cfgEmit();
      });

      sw.addEventListener('click', () => {
        const next = cfgGet(CFG.on, '1') === '0';
        cfgSet(CFG.on, next ? '1' : '0');
        refresh();
        cfgEmit();
      });

      function importFolder(dir, kind, status) {
        const value = String(dir || '').trim();
        if (!value) { status.textContent = '先填文件夹路径'; return; }
        try { localStorage.setItem(kind === 'style' ? 'dsh-vinyl-widget:styleDir' : 'dsh-vinyl-widget:coverDir', value); } catch { /* ignore */ }
        const run = async () => {
          status.textContent = '扫描中…';
          try {
            const res = await fetch('/vinyl-widget/scan?dir=' + encodeURIComponent(value), { cache: 'no-store' });
            const json = await res.json();
            if (!json.ok) throw new Error(json.error || '扫描失败');
            const list = json.files || [];
            if (!list.length) { status.textContent = '这个文件夹里没有图片'; return; }
            const cap = kind === 'style' ? MAX_DISCS : MAX_COVERS;
            const key = kind === 'style' ? DISCS_KEY : COVERS_KEY;
            let done = 0;
            for (const f of list) {
              if (libIds(key).length >= cap) { status.textContent = '已到上限 ' + cap; break; }
              status.textContent = '导入 ' + (done + 1) + '/' + list.length + '…';
              try {
                const fres = await fetch('/vinyl-widget/file?path=' + encodeURIComponent(f.path), { cache: 'no-store' });
                if (!fres.ok) continue;
                const blob = await fres.blob();
                const file = new File([blob], f.name, { type: blob.type || 'image/png' });
                const data = await makeCover(file, kind === 'style' ? 512 : 448);
                if (kind === 'style') await discsAdd(data); else await coversAdd(data);
                done += 1;
              } catch { /* skip one file */ }
            }
            refresh();
            cfgEmit();
            status.textContent = '导入完成：' + done + ' 张';
          } catch (e) {
            status.textContent = '导入失败：' + (e && e.message ? e.message : e);
          }
        };
        void run();
      }

      styleDirBtn.addEventListener('click', () => importFolder(styleDirInput.value, 'style', styleDirStatus));
      coverDirBtn.addEventListener('click', () => importFolder(coverDirInput.value, 'cover', coverDirStatus));
      try {
        styleDirInput.value = cfgGet('dsh-vinyl-widget:styleDir', '');
        coverDirInput.value = cfgGet('dsh-vinyl-widget:coverDir', '');
      } catch { /* ignore */ }

      uploadStyle.addEventListener('click', () => libFile.click());
      libFile.addEventListener('click', (ev) => ev.stopPropagation());
      libFile.addEventListener('change', async () => {
        const f = libFile.files && libFile.files[0];
        libFile.value = '';
        if (!f) return;
        try {
          const data = await makeCover(f, 512);
          await discsAdd(data);
          cfgSet(CFG.disc, data);
          cfgSet(CFG.style, 'custom');
          refresh();
          cfgEmit();
        } catch { /* ignore */ }
      });

      armSw.addEventListener('click', () => {
        const next = cfgGet(CFG.arm, '1') === '0';
        cfgSet(CFG.arm, next ? '1' : '0');
        refresh();
        cfgEmit();
      });

      pickDisc.addEventListener('click', () => discFile.click());

      clearDisc.addEventListener('click', () => {
        cfgDel(CFG.disc);
        refresh();
        cfgEmit();
      });

      discFile.addEventListener('click', (ev) => ev.stopPropagation());
      discFile.addEventListener('change', async () => {
        const f = discFile.files && discFile.files[0];
        discFile.value = '';
        if (!f) return;
        try {
          const data = await makeCover(f, 512);
          await discsAdd(data);
          cfgSet(CFG.disc, data);
          cfgSet(CFG.style, 'custom');
          refresh();
          cfgEmit();
        } catch { /* ignore */ }
      });

      range.addEventListener('input', () => {
        cfgSet(CFG.size, String(range.value));
        sizeVal.textContent = range.value + ' px';
        cfgEmit();
      });

      seg.addEventListener('click', (ev) => {
        const b = ev.target && ev.target.closest ? ev.target.closest('button[data-v]') : null;
        if (!b) return;
        cfgSet(CFG.style, b.dataset.v);
        refresh();
        cfgEmit();
      });

      pick.addEventListener('click', () => file.click());

      clearCover.addEventListener('click', () => {
        cfgDel(CFG.label);
        refresh();
        cfgEmit();
      });

      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        file.value = '';
        if (!f) return;
        try {
          const data = await makeCover(f, 448);
          await coversAdd(data);
          cfgSet(CFG.label, data);
          refresh();
          cfgEmit();
        } catch { /* ignore */ }
      });

      resetPos.addEventListener('click', () => {
        cfgDel(CFG.pos);
        cfgEmit();
      });

      resetAll.addEventListener('click', () => {
        for (const k of Object.keys(CFG)) cfgDel(CFG[k]);
        refresh();
        cfgEmit();
      });

      let bundledCovers = null;
      async function loadBundledCovers() {
        if (bundledCovers) return bundledCovers;
        try {
          const res = await fetch('/vinyl-widget/covers.json', { cache: 'no-store' });
          const json = await res.json();
          bundledCovers = Array.isArray(json) ? json : [];
        } catch { bundledCovers = []; }
        return bundledCovers;
      }

      let bundledStyles = null;
      async function loadBundledStyles() {
        if (bundledStyles) return bundledStyles;
        try {
          const res = await fetch('/vinyl-widget/styles.json', { cache: 'no-store' });
          const json = await res.json();
          bundledStyles = Array.isArray(json) ? json : [];
        } catch { bundledStyles = []; }
        return bundledStyles;
      }

      let lastLibSig = null;

      async function renderStyleGallery() {
        const bundled = await loadBundledStyles();
        const current = cfgGet(CFG.disc, '');
        const items = [];
        for (const st of bundled) items.push({ src: st.url, name: st.name, user: false });
        for (const it of await libData(DISCS_KEY)) items.push({ src: it.data, id: it.id, name: '我的样式', user: true });
        const frag = document.createDocumentFragment();
        if (!items.length) {
          frag.append(el('span', 'vw-gallery-empty', '还没有样式：点「从本地上传」加一张唱片图'));
        }
        for (const it of items) {
          const b = el('button', 'vw-lib-item' + (it.src === current ? ' on' : ''));
          b.type = 'button';
          b.title = it.name + (it.user ? ' · 右键删除' : '');
          b.style.backgroundImage = 'url("' + it.src + '")';
          b.addEventListener('click', () => {
            cfgSet(CFG.disc, it.src);
            cfgSet(CFG.style, 'custom');
            refresh();
            cfgEmit();
          });
          if (it.user) {
            b.addEventListener('contextmenu', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              discsRemove(it.id);
              if (cfgGet(CFG.disc, '') === it.src) cfgDel(CFG.disc);
              refresh();
              cfgEmit();
            });
          }
          frag.append(b);
        }
        libGrid.replaceChildren(frag);
      }

      async function renderGallery() {
        const bundled = await loadBundledCovers();
        const items = [];
        for (const c of bundled) items.push({ src: c.url, name: c.name, user: false });
        for (const it of await coversData()) items.push({ src: it.data, id: it.id, user: true });
        const current = cfgGet(CFG.label, '');
        const frag = document.createDocumentFragment();
        if (!items.length) {
          frag.append(el('span', 'vw-gallery-empty', '还没有收藏的封面；选一张图就会自动收进来'));
        }
        for (const it of items) {
          const b = el('button', 'vw-thumb' + (it.src === current ? ' on' : ''));
          b.type = 'button';
          b.title = it.name + (it.user ? ' · 右键从封面库删除' : ' · 内置封面');
          b.style.backgroundImage = 'url("' + it.src + '")';
          b.addEventListener('click', () => {
            cfgSet(CFG.label, it.src);
            refresh();
            cfgEmit();
          });
          if (it.user) {
            b.addEventListener('contextmenu', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              coversRemove(it.id);
              if (cfgGet(CFG.label, '') === it.src) cfgDel(CFG.label);
              refresh();
              cfgEmit();
            });
          }
          frag.append(b);
        }
        gallery.replaceChildren(frag);
      }

      refresh();
      const timer = setInterval(refresh, 700);
      return () => {
        clearInterval(timer);
        if (statusTimer) clearInterval(statusTimer);
      };
    }

    function downscaleImage(fileObj) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read-failed'));
        reader.onload = () => {
          const image = new Image();
          image.onerror = () => reject(new Error('decode-failed'));
          image.onload = () => {
            const side = Math.min(768, Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = side;
            canvas.height = side;
            const ctx = canvas.getContext('2d');
            const scale = Math.max(side / image.width, side / image.height);
            const w = image.width * scale;
            const h = image.height * scale;
            ctx.drawImage(image, (side - w) / 2, (side - h) / 2, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.88));
          };
          image.src = String(reader.result);
        };
        reader.readAsDataURL(fileObj);
      });
    }

    /* ── 侧边栏「唱片」页（editorial 设计） ───────────────────────── */

    const SPEED_PRESETS = { '33': 2.4, '45': 1.7, '78': 1.1 };
    const SPEED_ORDER = ['33', '45', '78'];

    function ensurePanelCss() {
      if (document.getElementById('vw-panel-css') && document.getElementById('vw-panel-css').dataset.v === '5') {
        return panelCssText();
      }
      return panelCssText();
    }

    let panelCssCache = '';
    function panelCssText() {
      if (panelCssCache) return panelCssCache;
      panelCssCache = `
        .vp-wrap {
          box-sizing: border-box; height: 100%; min-height: 0; overflow: hidden;
          padding: 8px 22px 10px; color: var(--dsw-alias-text-1, #1c1a17);
          background: var(--dsw-alias-bg-layer-1, transparent);
          font-family: "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif;
          font-size: 13px; display: flex; flex-direction: column; gap: 5px;
        }
        .vp-wrap * { box-sizing: border-box; }
        .vp-wrap.vp-dark {
          --dsw-alias-bg-layer-1: #171512;
          --dsw-alias-bg-layer-2: #1f1c18;
          --dsw-alias-bg-layer-3: #26221d;
          --dsw-alias-text-1: #f1ece2;
          --dsw-alias-text-2: #cfc7b9;
          --dsw-alias-text-3: #9b9284;
          --dsw-alias-label-primary: #f1ece2;
          --dsw-alias-label-secondary: #cfc7b9;
          --dsw-alias-label-tertiary: #9b9284;
          --dsw-alias-label-quaternary: #857c70;
          --dsw-alias-border-l1: rgba(255,255,255,.16);
          --dsw-alias-border-l2: rgba(255,255,255,.10);
          --dsw-alias-border-l3: rgba(255,255,255,.22);
          --dsw-alias-interactive-bg-hover: rgba(255,255,255,.06);
          color: #f1ece2;
          background: #171512;
        }
        .vp-wrap.vp-dark .vp-player { background: #1e1b17; border-color: rgba(255,255,255,.10); }
        .vp-wrap.vp-dark .vp-preview-card { background: #1e1b17; border-color: rgba(255,255,255,.12); }
        .vp-wrap.vp-dark .vp-play { background: #f1ece2; color: #171512; }
        .vp-wrap.vp-dark .vp-play.playing { background: #d1582b; color: #fff; }
        .vp-wrap.vp-dark .vp-pill { border-color: rgba(255,255,255,.22); }
        .vp-wrap.vp-dark .vp-qnav button { border-color: rgba(255,255,255,.22); }
        .vp-wrap.vp-dark .vp-theme-btn { border-color: rgba(255,255,255,.22); }
        .vp-wrap.vp-dark .vp-qcard:hover { background: rgba(255,255,255,.05); }
        .vp-wrap.vp-dark .vw-btn { background: transparent; border-color: rgba(255,255,255,.18); color: #f1ece2; }
        .vp-wrap.vp-dark .vw-btn-ghost { border-color: transparent; }
        .vp-wrap.vp-dark .vw-dir { background: #141210; color: #f1ece2; border-color: rgba(255,255,255,.14); }
        .vp-wrap.vp-dark .vw-thumb, .vp-wrap.vp-dark .vw-lib-item { box-shadow: 0 0 0 1px rgba(255,255,255,.12); }
        .vp-wrap.vp-dark .vw-qhead-title, .vp-wrap.vp-dark .vp-sec-title { color: #f1ece2; }
        .vp-wrap.vp-dark .vw-k { color: #cfc7b9; }
        .vp-wrap.vp-dark .vw-val { color: #f1ece2; border-color: rgba(255,255,255,.22); background: transparent; }
        .vp-wrap.vp-dark .vw-gallery-empty { color: #9b9284; }
        .vp-wrap.vp-dark .vw-thumb { border-color: transparent; }

        /* header */
        .vp-head { display: flex; align-items: center; gap: 10px; flex: none; height: 44px; }
        .vp-logo {
          width: 30px; height: 30px; border-radius: 50%; flex: none;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
          display: grid; place-items: center;
        }
        .vp-logo i { width: 12px; height: 12px; border-radius: 50%; background: #d1582b; display: block; box-shadow: 0 0 0 3px color-mix(in srgb, #d1582b 22%, transparent); }
        .vp-head-grow { flex: 1 1 auto; }
        .vp-theme-btn {
          display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 12px;
          border-radius: 999px; cursor: pointer; font-size: 12px; color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16));
          background: transparent;
        }
        .vp-theme-btn:hover { border-color: #d1582b; }
        .vp-title-main {
          margin: 0; font-family: Georgia, "Songti SC", "Noto Serif SC", "Source Han Serif SC", serif;
          font-size: 22px; font-weight: 700; font-style: italic; letter-spacing: .02em;
        }

        .vp-grid { flex: 0 1 auto; width: 100%; min-height: 0; display: flex; gap: 0; align-items: stretch; }
        .vp-col {
          min-width: 0; min-height: 0; height: auto; display: flex; flex-direction: column; overflow: hidden;
          background: var(--dsw-alias-bg-layer-2, #f7f4ee);
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.08));
          border-radius: 14px; padding: 8px 12px;
        }
        .vp-col-left { flex: 0 0 auto; width: 460px; }
        .vp-col-mid { flex: 1 1 0; min-width: 340px; }
        .vp-col-mid { position: relative; }
        .vp-mid-body { flex: 0 1 auto; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
        .vp-float { flex: none; position: relative; border-top: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.08)); margin-top: auto; padding-top: 2px; }
        .vp-float-head {
          width: 100%; display: flex; align-items: baseline; gap: 8px; padding: 8px 0 4px;
          background: transparent; border: 0; color: inherit; cursor: pointer; text-align: left;
        }
        .vp-float-title { font-family: Georgia, "Songti SC", "Noto Serif SC", serif; font-size: 19px; font-weight: 700; }
        .vp-float-head .vp-sec-no { margin-left: 2px; }
        .vp-float-state { margin-left: auto; font-size: 11.5px; opacity: .6; }
        .vp-float-pop {
          display: none; position: absolute; right: 0; left: auto; bottom: calc(100% + 6px); z-index: 40;
          width: min(360px, 100%); padding: 10px 12px; border-radius: 12px; max-height: 52vh; overflow: auto;
          background: var(--dsw-alias-bg-layer-1, #fdfcf9);
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12));
          box-shadow: 0 16px 40px rgba(0,0,0,.18);
        }
        .vp-float.open .vp-float-pop { display: flex; flex-direction: column; gap: 6px; }
        .vp-wrap.vp-dark .vp-float-pop { background: #1e1b17; border-color: rgba(255,255,255,.14); box-shadow: 0 16px 40px rgba(0,0,0,.5); }
        .vp-float-pop .vp-side-section { gap: 0; }
        .vp-gear {
          width: 26px; height: 26px; border-radius: 50%; cursor: pointer; margin-right: 6px;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); background: transparent; color: inherit; font-size: 13px; line-height: 1;
        }
        .vp-gear:hover { border-color: #d1582b; color: #d1582b; }
        .vp-settings-pop {
          display: none; position: absolute; right: 22px; top: 46px; z-index: 60; width: 312px;
          padding: 8px 12px; border-radius: 12px;
          background: var(--dsw-alias-bg-layer-1, #fdfcf9); color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12));
          box-shadow: 0 16px 40px rgba(0,0,0,.18);
        }
        .vp-settings-pop.open { display: block; }
        .vp-wrap.vp-dark .vp-settings-pop { background: #1e1b17; border-color: rgba(255,255,255,.14); box-shadow: 0 16px 40px rgba(0,0,0,.5); }
        .vp-set-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; font-size: 12.5px; }
        .vp-set-ver {
          margin-top: 2px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
          font-size: 10.5px; opacity: .5; text-align: right; letter-spacing: .02em;
        }
        .vp-toggle {
          flex: none; width: 34px; height: 18px; border-radius: 9px; cursor: pointer; position: relative;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.2)); background: transparent;
        }
        .vp-toggle::after {
          content: ''; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%;
          background: currentColor; opacity: .45; transition: left .18s ease, opacity .18s ease, background .18s ease;
        }
        .vp-toggle.on { background: #d1582b; border-color: #d1582b; }
        .vp-toggle.on::after { left: 18px; opacity: 1; background: #fff; }
        .vp-seg { display: flex; gap: 2px; padding: 2px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14)); }
        .vp-seg button {
          height: 22px; padding: 0 9px; border: 0; border-radius: 999px; background: transparent;
          color: inherit; font-size: 11px; cursor: pointer; opacity: .62;
        }
        .vp-seg button.on { background: #d1582b; color: #fff; opacity: 1; }
        .vp-panel-sec { margin-top: 10px; padding-top: 0; display: flex; flex-direction: column; gap: 2px; }
        .vp-panel-sec.hidden { display: none; }
        .vp-panel-list { display: flex; gap: 10px; overflow-x: auto; overflow-y: hidden; padding: 4px 0 6px; }
        .vp-panel-list .vp-qcard { width: 228px; }
        .vp-panel-list .vp-qcover { width: 44px; height: 44px; }
        .vp-panel-list .vp-qname { font-size: 13px; }
        .vp-panel-list .vp-qartist { font-size: 11px; }
        .vp-panel-list .vp-mini { max-width: 200px; }
        .vp-panel-count { font-size: 12px; opacity: .6; }
        .vp-queue-restore {
          margin-left: 6px; height: 18px; padding: 0 6px; border-radius: 999px; cursor: pointer;
          font: inherit; font-size: 10.5px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
          background: transparent; color: inherit; opacity: .7;
        }
        .vp-queue-restore:hover { border-color: #d1582b; color: #d1582b; opacity: 1; }
        .vp-panel-card { position: relative; }
        .vp-qcard .vp-card-x {
          position: absolute; top: 4px; right: 4px; width: 16px; height: 16px; border-radius: 50%;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.18)); background: var(--dsw-alias-bg-layer-1, #fdfcf9);
          color: inherit; font-size: 11px; line-height: 1; cursor: pointer; display: none; align-items: center; justify-content: center;
          z-index: 2;
        }
        .vp-qcard:hover .vp-card-x { display: flex; }
        .vp-panel-card.dragging { opacity: .45; }
        .vp-panel-card.drag-over { outline: 2px solid #d1582b; outline-offset: 1px; }
        .vp-panel-icon { color: #d1582b; font-size: 15px; margin-right: 2px; }
        .vp-import-menu {
          position: fixed; z-index: 120; display: none; flex-direction: column; min-width: 220px; padding: 6px;
          border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #fdfcf9); color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14)); box-shadow: 0 18px 44px rgba(0,0,0,.22);
        }
        .vp-import-menu.open { display: flex; }
        .vp-import-menu button {
          text-align: left; padding: 7px 10px; border: 0; border-radius: 7px; background: transparent; color: inherit;
          font: inherit; font-size: 12px; cursor: pointer;
        }
        .vp-import-menu button:hover { background: color-mix(in srgb, #d1582b 12%, transparent); }
        .vp-modal {
          position: fixed; inset: 0; z-index: 130; display: flex; align-items: center; justify-content: center;
          background: rgba(0,0,0,.28); backdrop-filter: blur(2px);
        }
        .vp-modal-panel {
          width: min(560px, calc(100vw - 40px)); max-height: 80vh; display: flex; flex-direction: column;
          border-radius: 14px; background: var(--dsw-alias-bg-layer-1, #fdfcf9); color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12)); box-shadow: 0 24px 60px rgba(0,0,0,.3);
        }
        .vp-wrap.vp-dark .vp-modal-panel { background: #1e1b17; border-color: rgba(255,255,255,.14); }
        .vp-modal-head { padding: 14px 16px 8px; font-size: 13px; font-weight: 600; }
        .vp-modal-tabs { display: flex; gap: 6px; padding: 0 16px 8px; }
        .vp-modal-tabs button {
          height: 24px; padding: 0 10px; border-radius: 999px; cursor: pointer; font: inherit; font-size: 11.5px;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14)); background: transparent; color: inherit; opacity: .7;
        }
        .vp-modal-tabs button.on { border-color: #d1582b; color: #d1582b; opacity: 1; }
        .vp-modal-tabs .vp-modal-selectall { margin-left: auto; }
        .vp-modal-tag {
          flex: none; font-size: 10px; padding: 1px 6px; border-radius: 999px;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); opacity: .7;
        }
        .vp-modal-list { overflow: auto; padding: 0 8px; }
        .vp-modal-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 7px; cursor: pointer; font-size: 12px; }
        .vp-modal-row:hover { background: color-mix(in srgb, var(--dsw-alias-text-1, #1c1a17) 5%, transparent); }
        .vp-modal-name { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .vp-modal-album { flex: none; opacity: .55; font-size: 11px; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .vp-modal-cover { display: flex; align-items: center; gap: 8px; padding: 8px 16px 0; font-size: 12px; }
        .vp-modal-cover-preview { width: 36px; height: 36px; border-radius: 6px; object-fit: cover; }
        .vp-modal-cover button {
          height: 24px; padding: 0 10px; border-radius: 7px; font: inherit; font-size: 11.5px; cursor: pointer;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14)); background: transparent; color: inherit;
        }
        .vp-modal-foot { display: flex; gap: 8px; align-items: center; padding: 10px 16px 14px; }
        .vp-modal-foot input {
          flex: 1 1 auto; min-width: 0; height: 28px; border-radius: 8px; padding: 0 10px; font: inherit; font-size: 12px;
          border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: transparent; color: inherit;
        }
        .vp-modal-foot button {
          height: 28px; padding: 0 12px; border-radius: 8px; font: inherit; font-size: 12px; cursor: pointer;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14)); background: transparent; color: inherit;
        }
        .vp-modal-primary { border-color: #d1582b !important; background: #d1582b !important; color: #fff !important; }
        .vp-note {
          position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%);
          z-index: 95; padding: 8px 16px; border-radius: 999px;
          background: rgba(30, 27, 23, .92); color: #f4efe6; font-size: 12px;
          box-shadow: 0 10px 26px rgba(0,0,0,.25); pointer-events: none;
        }
        .vp-album-context { display: none; }
        .vp-album-context.open { display: block; }
        .vp-album-context .vp-album-menu-item {
          width: 100%; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; padding: 7px 10px; cursor: pointer;
        }
        .vp-album-menu {
          position: fixed; z-index: 90; min-width: 220px; max-height: 320px; overflow-y: auto;
          padding: 6px; border-radius: 10px; font-size: 12.5px;
          background: var(--dsw-alias-bg-layer-1, #fdfcf9); color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
          box-shadow: 0 18px 44px rgba(0,0,0,.24);
        }
        .vp-wrap.vp-dark .vp-album-menu { background: #1e1b17; border-color: rgba(255,255,255,.16); }
        .vp-album-menu-title { padding: 4px 8px 6px; font-size: 11.5px; opacity: .6; }
        .vp-album-menu-item {
          display: flex; gap: 8px; align-items: center; padding: 5px 8px; border-radius: 7px; cursor: pointer;
          white-space: nowrap;
        }
        .vp-album-menu-item:hover { background: color-mix(in srgb, #d1582b 12%, transparent); }
        .vp-album-menu-item .no { width: 18px; opacity: .55; font-variant-numeric: tabular-nums; }
        .vp-album-menu-item .nm { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; }
        .vp-album-menu-item .tm { opacity: .55; font-size: 11px; }
        .vp-mini-cover { flex: none; width: 34px; height: 34px; border-radius: 6px; background: rgba(0,0,0,.12) center/cover no-repeat; }
        .vp-mini { padding: 4px 8px 4px 4px; gap: 8px; font-size: 12.5px; }
        .vp-mini span { max-width: 170px; }
        .vp-mini .vp-eq { height: 10px; }
        .vp-mini .vp-eq i { background: #d1582b; }
        .vp-panel-idx { margin-left: auto; font-family: Georgia, serif; font-style: italic; font-size: 12.5px; opacity: .6; }

        .vp-col-albums { flex: 0 0 auto; width: 320px; }
        .vp-albums-head { display: flex; align-items: baseline; gap: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1)); }
        .vp-albums-head .vp-sec-title { font-family: Georgia, "Songti SC", "Noto Serif SC", serif; font-size: 19px; font-weight: 700; }
        .vp-album-link { margin-left: auto; background: transparent; border: 0; padding: 0; cursor: pointer; color: #d1582b; font-size: 11.5px; }
        .vp-album-link:hover { text-decoration: underline; }
        .vp-album-grid {
          display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 8px 2px 8px 0;
          overflow-y: auto; min-height: 0; flex: 0 1 46%; scrollbar-width: thin;
        }
        .vp-album-grid::-webkit-scrollbar { width: 6px; }
        .vp-album-grid::-webkit-scrollbar-thumb { background: rgba(0,0,0,.18); border-radius: 3px; }
        .vp-album.dragging { opacity: .45; }
        .vp-album.drag-over .vp-album-cover { box-shadow: 0 0 0 2px #d1582b inset; }
        .vp-album { position: relative; border: 0; background: transparent; padding: 0; cursor: pointer; text-align: left; min-width: 0; }
        .vp-album-cover { width: 100%; aspect-ratio: 1/1; border-radius: 10px; background: #dedad2 center/cover no-repeat; border: 2px solid transparent; }
        .vp-album.on .vp-album-cover { border-color: #d1582b; }
        .vp-album-x {
          position: absolute; top: 6px; right: 6px; z-index: 2; width: 18px; height: 18px; border-radius: 50%;
          display: none; align-items: center; justify-content: center; cursor: pointer; font-size: 12px; line-height: 1;
          color: #fff; background: rgba(30, 27, 23, .72); border: 1px solid rgba(255,255,255,.5);
        }
        .vp-album:hover .vp-album-x { display: flex; }
        .vp-album-x:hover { background: #d1582b; }
        .vp-album-name { margin-top: 3px; font-size: 11px; opacity: .72; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vp-album-tracks { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; padding-top: 4px; scrollbar-width: thin; }
        .vp-album-tracks::-webkit-scrollbar { width: 6px; }
        .vp-album-tracks::-webkit-scrollbar-thumb { background: rgba(0,0,0,.18); border-radius: 3px; }
        .vp-track-row { display: flex; align-items: center; gap: 8px; padding: 5px 6px; border-radius: 8px; cursor: pointer; }
        .vp-track-row:hover { background: color-mix(in srgb, var(--dsw-alias-text-1, #1c1a17) 5%, transparent); }
        .vp-track-row.on { background: color-mix(in srgb, #d1582b 14%, transparent); }
        .vp-track-no { width: 20px; flex: none; font-size: 11px; opacity: .5; font-variant-numeric: tabular-nums; }
        .vp-track-name { flex: 1 1 auto; min-width: 0; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vp-track-time { flex: none; font-size: 11px; opacity: .55; font-variant-numeric: tabular-nums; }
        .vp-album-empty { padding: 14px 8px; text-align: center; font-size: 12px; opacity: .62; line-height: 1.6; }
        .vp-wrap.vp-dark .vp-album.on .vp-album-cover { border-color: #d1582b; }

        .vp-local-row { display: flex; align-items: center; gap: 8px; padding: 6px 0 4px; flex: none; flex-wrap: wrap; row-gap: 4px; }
        .vp-local-label { font-size: 12.5px; opacity: .82; flex: none; }
        .vp-local-input {
          flex: 1 1 140px; min-width: 120px; height: 26px; border-radius: 8px; padding: 0 10px;
          font: inherit; font-size: 11.5px; color: inherit; background: transparent;
          border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14));
        }
        .vp-local-add {
          flex: none; height: 26px; padding: 0 10px; border-radius: 8px; cursor: pointer; font: inherit; font-size: 11.5px;
          border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: transparent; color: inherit;
        }
        .vp-local-add:hover { border-color: #d1582b; color: #d1582b; }
        .vp-folder-pop {
          position: absolute; right: 0; top: calc(100% + 6px); z-index: 50; width: 300px;
          background: var(--dsw-alias-bg-layer-1, #fdfcf9); color: inherit;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12)); border-radius: 12px;
          padding: 10px 12px; box-shadow: 0 16px 40px rgba(0,0,0,.18); display: none;
        }
        .vp-folder-pop.open { display: block; }
        .vp-wrap.vp-dark .vp-folder-pop { background: #1e1b17; border-color: rgba(255,255,255,.14); box-shadow: 0 16px 40px rgba(0,0,0,.5); }
        .vp-folder-row { display: flex; gap: 6px; }
        .vp-folder-row input {
          flex: 1 1 auto; min-width: 0; height: 26px; border-radius: 8px; padding: 0 8px; font: inherit; font-size: 11.5px;
          border: 1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.14)); background: transparent; color: inherit;
        }
        .vp-folder-list { margin-top: 8px; display: flex; flex-direction: column; gap: 4px; max-height: 160px; overflow: auto; }
        .vp-folder-item { display: flex; align-items: center; gap: 6px; font-size: 11.5px; }
        .vp-folder-item span { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
        .vp-folder-item button { border: 0; background: transparent; color: #d1582b; cursor: pointer; font-size: 12px; }
        .vp-folder-hint { margin-top: 6px; font-size: 10.5px; opacity: .55; line-height: 1.5; }
        .vp-splitter {
          flex: none; width: 10px; cursor: col-resize; position: relative; align-self: stretch;
        }
        .vp-splitter::after {
          content: ''; position: absolute; left: 4px; top: 10%; bottom: 10%; width: 2px; border-radius: 2px;
          background: var(--dsw-alias-border-l2, rgba(0,0,0,.10)); transition: background .15s;
        }
        .vp-splitter:hover::after, .vp-splitter.drag::after { background: #d1582b; }

        /* left player card */
        .vp-player {
          flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; align-items: center;
          padding: 0; background: transparent; border: 0; position: relative; overflow: hidden;
        }
        .vp-eyebrow {
          align-self: flex-start; display: flex; align-items: center; gap: 6px;
          font-family: Georgia, "Times New Roman", serif; font-style: italic;
          font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; opacity: .62;
        }
        .vp-eyebrow::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #d1582b; }
        .vp-stage { position: relative; width: 100%; max-width: 262px; aspect-ratio: 1/1; margin: 0 auto; flex: none; }
        .vp-disc {
          position: absolute; inset: 0; border-radius: 50%; overflow: hidden;
          background: radial-gradient(circle at 50% 50%, rgba(255,255,255,.05), transparent 58%),
            radial-gradient(circle at 34% 26%, #2a2a2e 0%, #131315 34%, #0a0a0c 74%, #050506 100%);
          box-shadow: inset 0 0 0 1px rgba(255,255,255,.10), inset 0 -12px 30px rgba(0,0,0,.75), 0 14px 30px rgba(0,0,0,.22);
        }
        .vp-disc.spin { animation: vpSpin var(--vp-spin, 2.4s) linear infinite; }
        @keyframes vpSpin { to { transform: rotate(360deg); } }
        .vp-grooves { position: absolute; inset: 3%; border-radius: 50%;
          background: repeating-radial-gradient(circle at 50% 50%, rgba(255,255,255,.055) 0 1px, rgba(0,0,0,.16) 1px 2px, transparent 2px 4px);
          mask-image: radial-gradient(circle at 50% 50%, transparent 0 30%, #000 34%, #000 100%); opacity: .9; }
        .vp-sheen { position: absolute; inset: 0; border-radius: 50%;
          background: conic-gradient(from 205deg, rgba(255,255,255,.22) 0deg, rgba(255,255,255,0) 26deg, rgba(255,255,255,0) 150deg, rgba(255,255,255,.14) 186deg, rgba(255,255,255,0) 214deg, rgba(255,255,255,0) 330deg, rgba(255,255,255,.10) 352deg, rgba(255,255,255,.22) 360deg);
          mix-blend-mode: screen; opacity: .85; }
        .vp-label { position: absolute; inset: 33%; border-radius: 50%; overflow: hidden;
          background: #1a1a1c center/cover no-repeat;
          box-shadow: 0 0 0 3px rgba(255,255,255,.05), 0 3px 12px rgba(0,0,0,.45); }
        .vp-label img { width: 100%; height: 100%; object-fit: cover; display: none; }
        .vp-spindle { position: absolute; left: 50%; top: 50%; width: 12px; height: 12px; transform: translate(-50%,-50%);
          border-radius: 50%; background: radial-gradient(circle at 40% 35%, #f4f2ee, #a9a49b 60%, #6d6961); }
        .vp-arm { position: absolute; right: -7%; top: 3%; width: 44%; height: 6px; transform-origin: 96% 50%;
          transform: rotate(-24deg); border-radius: 8px; transition: transform .35s ease;
          background: linear-gradient(90deg, #d6d1c9, #8f8a82); box-shadow: 0 4px 10px rgba(0,0,0,.3); }
        .vp-arm::after { content: ''; position: absolute; left: -9px; top: -3px; width: 18px; height: 13px; border-radius: 4px; background: #b9b4ab; }
        .vp-arm.lift { transform: rotate(-38deg); }
        .vp-stage.no-arm .vp-arm { display: none; }
        .vp-stage.has-disc .vp-grooves { display: none; }
        .vp-stage.has-disc .vp-label { display: none; }
        .vp-stage.has-disc.has-cover .vp-label { display: block; inset: 33%; }
        .vp-turntable-note {
          position: absolute; right: 10px; bottom: 6px;
          font-family: Georgia, serif; font-style: italic; font-size: 9.5px; letter-spacing: .22em; opacity: .38;
        }
        .vp-style-silver .vp-disc { background: radial-gradient(circle at 34% 26%, #f7f7f8 0%, #cfd2d6 30%, #9ea3aa 68%, #7c8188 100%); }
        .vp-style-silver .vp-grooves { opacity: .45; }
        .vp-style-neon .vp-disc { background: radial-gradient(circle at 34% 26%, #123a44 0%, #0b2830 36%, #071a20 74%, #040f13 100%);
          box-shadow: inset 0 0 0 1px rgba(120,220,255,.35), inset 0 0 30px rgba(60,200,255,.25), 0 14px 30px rgba(0,0,0,.22); }
        .vp-style-neon .vp-grooves { opacity: .7; filter: drop-shadow(0 0 3px rgba(90,220,255,.8)); }
        .vp-style-custom:not(.has-disc) .vp-disc { background: radial-gradient(circle at 50% 42%, #3b3b42, #1b1b1f 72%); }
        .vp-style-custom:not(.has-disc) .vp-grooves { opacity: .18; }

        .vp-track {
          margin-top: 10px; width: 100%; text-align: center; min-width: 0;
        }
        .vp-track-title {
          font-family: Georgia, "Songti SC", "Noto Serif SC", serif; font-style: italic;
          font-size: 16px; line-height: 1.25; font-weight: 600;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .vp-track-artist { margin-top: 3px; font-size: 11.5px; opacity: .62; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

        .vp-transport { display: flex; align-items: center; justify-content: center; gap: 18px; margin: 10px 0 4px; }
        .vp-tbtn {
          border: 0; background: transparent; color: inherit; cursor: pointer; padding: 4px; opacity: .78;
          font-size: 15px; line-height: 1;
        }
        .vp-tbtn:hover { opacity: 1; }
        .vp-play {
          width: 42px; height: 42px; border-radius: 50%; border: 0; cursor: pointer;
          display: grid; place-items: center; font-size: 15px;
          background: var(--dsw-alias-text-1, #1c1a17); color: var(--dsw-alias-bg-layer-1, #fff);
        }
        .vp-play.playing { background: #d1582b; color: #fff; }

        .vp-speed { width: 100%; padding: 0 2px 0; }
        .vp-speed-head { display: flex; align-items: baseline; justify-content: space-between; font-size: 11px; opacity: .7; }
        .vp-speed-head b { font-family: Georgia, serif; font-style: italic; font-size: 12.5px; }
        .vp-speed input[type="range"] {
          width: 100%; margin: 4px 0 2px; accent-color: #d1582b; height: 3px;
        }
        .vp-speed-ticks { display: flex; justify-content: space-between; font-size: 10.5px; opacity: .55; }

        /* section titles */
        .vp-sec { display: flex; flex-direction: column; min-height: 0; }
        .vp-sec + .vp-sec { margin-top: 12px; }
        .vp-sec-head {
          display: flex; align-items: baseline; gap: 8px; padding-bottom: 6px;
          border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        }
        .vp-sec-title {
          font-family: Georgia, "Songti SC", "Noto Serif SC", serif;
          font-size: 19px; font-weight: 700; letter-spacing: .01em;
        }
        .vp-sec-no { margin-left: auto; font-family: Georgia, serif; font-size: 11px; opacity: .45; }

        /* right column */
        .vp-side-section { display: flex; flex-direction: column; gap: 2px; }
        .vp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 34px; }
        .vp-row-label { font-size: 12.5px; opacity: .82; }
        .vp-row-value { font-family: Georgia, serif; font-style: italic; font-size: 13px; }
        .vp-pill {
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16)); border-radius: 8px;
          padding: 3px 12px; font-size: 12px; background: transparent; cursor: pointer; color: inherit;
        }
        .vp-pill:hover { border-color: #d1582b; }
        .vp-preview-card {
          margin-top: 10px; border-radius: 12px; padding: 10px 12px 8px;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.12));
          background: var(--dsw-alias-bg-layer-2, #f7f4ee);
          position: relative; overflow: hidden; min-height: 96px;
        }
        .vp-preview-title { display: flex; justify-content: space-between; font-size: 11px; opacity: .7; }
        .vp-preview-hint { font-size: 10.5px; opacity: .45; }
        .vp-preview-disc {
          position: absolute; left: 16px; bottom: 6px; width: 62px; height: 62px; border-radius: 50%;
          background: radial-gradient(circle at 35% 30%, #2c2c31, #111113 70%);
          box-shadow: 0 6px 14px rgba(0,0,0,.35);
        }
        .vp-preview-disc::after {
          content: ''; position: absolute; inset: 34%; border-radius: 50%; background: #d7cba8;
          box-shadow: 0 0 0 2px rgba(0,0,0,.35);
        }
        .vp-preview-caption {
          position: absolute; left: 88px; bottom: 12px; font-family: Georgia, serif;
          font-size: 9.5px; letter-spacing: .18em; opacity: .4;
        }
        .vp-music-status { margin-top: 6px; display: flex; justify-content: space-between; font-size: 11px; opacity: .62; }
        .vp-music-status b { font-weight: 500; }

        /* bottom queue */
        .vp-bottom { flex: 0 0 auto; flex: none; margin-top: 8px; display: flex; flex-direction: column; gap: 2px; padding-bottom: 2px; }
        .vp-qhead {
          display: flex; align-items: baseline; gap: 10px; padding-bottom: 4px;
          border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.1));
        }
        .vp-qhead-title {
          font-family: Georgia, "Songti SC", "Noto Serif SC", serif;
          font-size: 19px; font-weight: 700;
        }
        .vp-qhead-count { font-size: 12px; opacity: .6; }
        .vp-qtabs {
          display: inline-flex; gap: 2px; margin-left: 8px; padding: 2px; border-radius: 999px;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
          background: color-mix(in srgb, var(--dsw-alias-text-1, #1c1a17) 4%, transparent);
        }
        .vp-qtabs button {
          height: 24px; padding: 0 14px; border-radius: 999px; cursor: pointer; font: inherit; font-size: 12px;
          border: 0; background: transparent; color: inherit; opacity: .66;
        }
        .vp-qtabs button.on { background: #d1582b; color: #fff; opacity: 1; }
        .vp-loop {
          margin-left: auto; height: 24px; padding: 0 10px; border-radius: 999px; cursor: pointer;
          font: inherit; font-size: 11.5px; color: inherit; background: transparent;
          border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.14));
        }
        .vp-loop:hover { border-color: #d1582b; color: #d1582b; }
        .vp-qsublist { display: flex; flex-direction: column; gap: 2px; }
        .vp-qrow-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .vp-qrow-label { flex: none; width: 56px; font-size: 12px; opacity: .65; }
        .vp-qrow-cards { display: flex; gap: 8px; overflow-x: auto; overflow-y: hidden; padding: 2px 0; flex: 1 1 auto; min-width: 0; }
        .vp-qrow-cards .vp-qcard, .vp-panel-list .vp-qcard {
          width: 228px; padding: 5px 8px; position: relative;
          display: flex; align-items: center; gap: 8px;
        }
        .vp-qrow-cards .vp-qcover, .vp-panel-list .vp-qcover { width: 44px; height: 44px; flex: none; }
        .vp-qrow-cards .vp-qname, .vp-panel-list .vp-qname { font-size: 13px; }
        .vp-qrow-cards .vp-qartist, .vp-panel-list .vp-qartist { font-size: 11px; }
        .vp-qrow-cards .vp-qdur, .vp-panel-list .vp-qdur { font-size: 12px; margin-left: auto; }
        .vp-qrow-cards .vp-qcover { width: 44px; height: 44px; }
        .vp-qrow-cards .vp-qname { font-size: 13px; }
        .vp-qrow-cards .vp-qartist { font-size: 11px; }
        .vp-qrow-cards .vp-qdur { font-size: 12px; }
        .vp-qrow-cards { padding: 1px 0; }
        .vp-panel-list { padding: 2px 0 4px; }
        .vp-panel-list .vp-qcard { padding: 5px 8px; }
        .vp-panel-sec { margin-top: 6px; }
        .vp-mini {
          flex: none; display: flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 8px;
          border: 1px solid transparent; cursor: pointer; font-size: 11.5px; max-width: 220px;
        }
        .vp-mini:hover { background: color-mix(in srgb, var(--dsw-alias-text-1, #1c1a17) 5%, transparent); }
        .vp-mini.on { border-color: #d1582b; background: color-mix(in srgb, #d1582b 10%, transparent); }
        .vp-mini span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vp-qhead-grow { flex: 1 1 auto; }
        .vp-qhead-idx { font-family: Georgia, serif; font-style: italic; font-size: 12.5px; opacity: .6; }
        .vp-qnav { display: flex; gap: 4px; }
        .vp-qnav button {
          width: 22px; height: 22px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l2, rgba(0,0,0,.16));
          background: transparent; color: inherit; cursor: pointer; font-size: 11px; line-height: 1;
        }
        .vp-qnav button:hover { border-color: #d1582b; }
        .vp-qlist { display: flex; gap: 8px; overflow-x: auto; overflow-y: hidden; padding: 6px 0 8px; scrollbar-width: thin; }
        .vp-qlist::-webkit-scrollbar { height: 5px; }
        .vp-qlist::-webkit-scrollbar-thumb { background: rgba(0,0,0,.18); border-radius: 3px; }
        .vp-qcard {
          flex: none; width: 248px; display: flex; align-items: center; gap: 12px; padding: 10px 12px;
          border-radius: 12px; border: 1px solid transparent; cursor: pointer; min-width: 0;
        }
        .vp-qcard:hover { background: color-mix(in srgb, var(--dsw-alias-text-1, #1c1a17) 5%, transparent); }
        .vp-qcard.on { border-color: #d1582b; background: color-mix(in srgb, #d1582b 8%, transparent); }
        .vp-qcover { width: 54px; height: 54px; flex: none; border-radius: 6px;
          background: #dedad2 center/cover no-repeat; }
        .vp-qtext { min-width: 0; flex: 1 1 auto; }
        .vp-qname { font-size: 14.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vp-qartist { font-family: Georgia, serif; font-style: italic; font-size: 12px; opacity: .62; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .vp-qdur { flex: none; font-family: Georgia, serif; font-size: 12px; opacity: .55; font-variant-numeric: tabular-nums; }
        .vp-eq { display: inline-flex; align-items: flex-end; gap: 2px; height: 12px; flex: none; }
        .vp-eq i { width: 2px; background: #d1582b; border-radius: 1px; animation: vpEq .9s ease-in-out infinite; }
        .vp-eq i:nth-child(2) { animation-delay: .18s; }
        .vp-eq i:nth-child(3) { animation-delay: .36s; }
        @keyframes vpEq { 0%,100% { height: 3px; } 50% { height: 12px; } }

        /* lyrics */
        .vp-lyric {
          flex: none; min-height: 76px; display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 1px; padding: 0 8px 2px; position: relative; overflow: hidden;
        }
        .vp-lyric::before {
          content: '“'; position: absolute; left: 18px; top: 0; font-family: Georgia, serif;
          font-size: 34px; opacity: .25; color: #d1582b;
        }
        .vp-lyric-main {
          font-family: Georgia, "Songti SC", "Noto Serif SC", serif; font-style: italic;
          font-size: 29px; line-height: 1.18; text-align: center; max-width: 94%;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          opacity: 0; transform: translateY(14px); transition: opacity .4s ease, transform .4s ease;
        }
        .vp-lyric-main.on { opacity: 1; transform: translateY(0); }
        .vp-lyric-main.swap { opacity: 0; transform: translateY(-14px); }
        .vp-lyric-sub {
          font-size: 13px; opacity: 0; transform: translateY(8px);
          transition: opacity .4s ease .05s, transform .4s ease .05s; max-width: 92%;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .vp-lyric-sub.on { opacity: .7; transform: translateY(0); }
        .vp-lyric-sub.swap { opacity: 0; transform: translateY(-8px); }

        /* embedded settings tweaks */
        .vp-mid .vw-set, .vp-side .vw-set { max-width: none; padding: 0; gap: 0; }
        .vp-mid .vw-card, .vp-side .vw-card { display: none; }
        .vp-mid .vw-section, .vp-side .vw-section { margin: 0; }
        .vp-mid .vw-section-title, .vp-side .vw-section-title { display: none; }
        .vp-mid .vw-row, .vp-side .vw-row { min-height: 26px; gap: 8px; justify-content: space-between; }
        .vp-mid .vw-gallery-wrap { gap: 4px; padding: 4px 2px 0; }
        .vp-mid .vw-gallery { min-height: 46px; padding: 0 0 2px; }
        .vp-mid .vp-sec { gap: 0; }
        .vp-mid .vw-k, .vp-side .vw-k { width: auto; font-size: 12.5px; opacity: .82; }
        .vp-mid .vw-btn, .vp-side .vw-btn { height: 26px; padding: 0 10px; font-size: 12px; }
        .vp-mid .vw-btn-ghost, .vp-side .vw-btn-ghost { border-color: transparent; padding: 0 4px; }
        .vp-mid .vw-dir, .vp-side .vw-dir { height: 24px; font-size: 11.5px; }
        .vp-mid .vw-val, .vp-side .vw-val { margin-left: auto; font-size: 12px; }
        .vp-mid .vw-switch, .vp-side .vw-switch { transform: scale(.88); transform-origin: right center; }
        .vp-mid .vw-thumb, .vp-mid .vw-lib-item { width: 52px; height: 52px; border-radius: 8px; }
        .vp-mid .vw-gallery, .vp-mid .vw-lib { gap: 8px; min-height: 56px; }
        .vp-mid .vw-gallery-empty { font-size: 11px; }
        .vp-mid .vw-dir-status { display: none; }
        .vp-mid .vw-gallery-wrap, .vp-mid .vw-lib-wrap { padding-top: 2px; }
        .vp-mid .vw-range { height: 3px; }
        .vp-mid .vw-row.vp-cover-head { justify-content: flex-start !important; gap: 10px !important; }
        .vp-mid .vw-row.vp-cover-head .vw-k { width: auto !important; flex: none; }
        .vp-mid .vw-row.vp-cover-head button { margin-left: 0 !important; }
      `;
      return panelCssCache;
    }

    function ensurePanelCssApplied() {
      const css = panelCssText();
      let el = document.getElementById('vw-panel-css');
      if (!el) {
        el = document.createElement('style');
        el.id = 'vw-panel-css';
        document.head.append(el);
      }
      el.dataset.v = '5';
      if (el.textContent !== css) el.textContent = css;
      return css;
    }

    function vinylPlayer() {
      try { return (typeof window !== 'undefined' && window.__dshMusicPlayer) || null; } catch { return null; }
    }

    function panelAudio() {
      const list = [...document.querySelectorAll('audio')];
      return list.find((audio) => /\/music\/stream/.test(audio.currentSrc || audio.src || '')) || list[0] || null;
    }

    function panelTogglePlay() {
      const p = vinylPlayer();
      if (p && typeof p.toggle === 'function') { try { p.toggle(); return; } catch { /* fall through */ } }
      const audio = panelAudio();
      if (!audio) return;
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
    }

    function panelSkip(dir) {
      const p = vinylPlayer();
      if (p && typeof p[dir > 0 ? 'next' : 'prev'] === 'function') {
        try { p[dir > 0 ? 'next' : 'prev'](); return; } catch { /* fall through */ }
      }
      const list = [...document.querySelectorAll('button, [role="button"]')];
      const label = dir > 0 ? '下一首' : '上一首';
      const btn = list.find((b) => `${b.getAttribute('aria-label') || ''} ${b.getAttribute('title') || ''}`.includes(label));
      if (btn) btn.click();
    }

    function mountPanelPage(root) {
      ensureSettingsCss();
      const css = ensurePanelCssApplied();
      root.innerHTML = '';
      const wrap = document.createElement('div');
      wrap.className = 'vp-wrap';
      wrap.innerHTML = `
        <div class="vp-head">
          <span class="vp-logo"><i></i></span>
          <h2 class="vp-title-main">唱片</h2>
          <span class="vp-head-grow"></span>
          <button class="vp-gear" data-vp-settings title="播放设置">⚙</button>
          <button class="vp-theme-btn" data-theme-toggle title="切换深色 / 浅色">☾ 深色</button>
        </div>
        <div class="vp-settings-pop">
          <div class="vp-set-row"><span>关联音乐插件</span><button class="vp-toggle" data-set="link" type="button"></button></div>
          <div class="vp-set-row"><span>封面跟随歌曲</span><button class="vp-toggle" data-set="cover" type="button"></button></div>
          <div class="vp-set-row"><span>本地播放</span>
            <span class="vp-seg">
              <button type="button" data-loopmode="order">顺序</button>
              <button type="button" data-loopmode="all">列表循环</button>
              <button type="button" data-loopmode="one">单曲循环</button>
            </span>
          </div>
          <div class="vp-set-ver" data-plugin-ver>dsh-vinyl-widget</div>
        </div>
        <div class="vp-lyric">
          <div class="vp-lyric-main"></div>
          <div class="vp-lyric-sub"></div>
        </div>
        <div class="vp-grid">
          <div class="vp-col vp-col-left">
            <div class="vp-player">
              <div class="vp-eyebrow">Now Playing</div>
              <div class="vp-stage">
                <div class="vp-disc"><div class="vp-grooves"></div><div class="vp-sheen"></div></div>
                <div class="vp-label"><img alt="" /></div>
                <div class="vp-spindle"></div>
                <div class="vp-arm lift"></div>
                <div class="vp-turntable-note">DIRECT DRIVE</div>
              </div>
              <div class="vp-track">
                <div class="vp-track-title">未在播放</div>
                <div class="vp-track-artist"></div>
              </div>
              <div class="vp-transport">
                <button class="vp-tbtn" data-act="prev" title="上一首">◀◀</button>
                <button class="vp-play" data-act="play" title="播放 / 暂停">▶</button>
                <button class="vp-tbtn" data-act="next" title="下一首">▶▶</button>
              </div>
              <div class="vp-speed">
                <div class="vp-speed-head"><span>转速</span><b class="vp-rpm">33⅓ RPM</b></div>
                <input type="range" min="0" max="2" step="1" value="0" />
                <div class="vp-speed-ticks"><span>33⅓</span><span>45</span><span>78</span></div>
              </div>
            </div>
          </div>
                    <div class="vp-splitter" data-split="left" title="拖动调整宽度"></div>
          <div class="vp-col vp-mid vp-col-mid">
            <div class="vp-mid-body"></div>
            <div class="vp-float">
              <button class="vp-float-head" data-float-toggle type="button">
                <span class="vp-float-title">悬浮窗</span>
                <span class="vp-sec-no">03</span>
                <span class="vp-float-state">展开 ▾</span>
              </button>
              <div class="vp-float-pop">
                <div class="vp-side-section vp-side-rows"></div>
                <div class="vp-preview-card">
                  <div class="vp-preview-title"><span>悬浮窗预览</span><span class="vp-preview-hint">拖动定位 · 滚轮缩放</span></div>
                  <div class="vp-preview-disc"></div>
                  <div class="vp-preview-caption">VINYL / MINI</div>
                </div>
                <div class="vp-music-status"><span>● 音乐台</span><b class="vp-music-ver">—</b></div>
              </div>
            </div>
          </div>
          <div class="vp-splitter" data-split="albums" title="拖动调整宽度"></div>
          <div class="vp-col vp-col-albums">
            <div class="vp-albums-head">
              <span class="vp-sec-title">专辑</span>
              <span class="vp-sec-no">04</span>

            </div>
            <div class="vp-local-row">
              <span class="vp-local-label">文件夹</span>
              <input class="vp-local-input" type="text" placeholder="D:\\音乐\\专辑文件夹" />
              <button class="vp-local-add" type="button">添加</button>
              <button class="vp-local-add vp-local-import" type="button" title="导入音乐台缓存：逐首 / 按专辑 / 多选合并">导入</button>
            </div>
            <div class="vp-folder-list"></div>
            <div class="vp-album-grid"></div>
            <div class="vp-album-tracks"></div>
          </div>
        </div>
        <div class="vp-bottom">
          <div class="vp-qhead">
            <span class="vp-panel-icon">♪</span><span class="vp-qhead-title">播放队列</span>
            <span class="vp-qhead-count"></span>
            <span class="vp-qhead-grow"></span>
            <span class="vp-qhead-idx">0 / 0</span>
            <span class="vp-qnav"><button data-qnav="-1" title="上一段">‹</button><button data-qnav="1" title="下一段">›</button></span>
          </div>
          <div class="vp-qlist"></div>
          <div class="vp-qsublist"></div>
          <div class="vp-panel-sec">
            <div class="vp-qhead">
              <span class="vp-panel-icon">♪</span><span class="vp-qhead-title">音乐台</span>
              <span class="vp-panel-count">0 首</span>
              <span class="vp-qhead-grow"></span>
              <span class="vp-panel-idx">0 / 0</span>
            </div>
            <div class="vp-panel-list"></div>
          </div>

        </div>`;
      root.append(wrap);

      const fitWrap = () => {
        const rect = root.getBoundingClientRect();
        if (!rect.width && !rect.height) return;
        wrap.style.position = 'fixed';
        wrap.style.left = Math.round(rect.left) + 'px';
        wrap.style.top = Math.round(rect.top) + 'px';
        wrap.style.right = '0px';
        wrap.style.bottom = '0px';
        wrap.style.width = 'auto';
        wrap.style.height = 'auto';
        wrap.style.minHeight = '0px';
        wrap.style.overflow = 'hidden';
      };
      fitWrap();
      let fitObserver = null;
      try {
        if (typeof ResizeObserver === 'function') {
          fitObserver = new ResizeObserver(() => fitWrap());
          fitObserver.observe(root);
        }
        window.addEventListener('resize', fitWrap);
      } catch { /* ignore */ }

      const leftCol = wrap.querySelector('.vp-col-left');
      const albumsCol = wrap.querySelector('.vp-col-albums');
      const COLS_KEY = 'dsh-vinyl-widget:panelColsV6';
      const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      try {
        const saved = JSON.parse(localStorage.getItem(COLS_KEY) || 'null');
        if (saved && Number.isFinite(saved.left)) leftCol.style.width = clampNum(saved.left, 300, 620) + 'px';
        if (saved && Number.isFinite(saved.albums) && albumsCol) albumsCol.style.width = clampNum(saved.albums, 240, 460) + 'px';
      } catch { /* ignore */ }
      let colDrag = null;
      wrap.querySelectorAll('.vp-splitter').forEach((handle) => {
        handle.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
          colDrag = {
            which: handle.dataset.split,
            startX: ev.clientX,
            left: leftCol.getBoundingClientRect().width,
            albums: albumsCol ? albumsCol.getBoundingClientRect().width : 320,
            handle,
          };
          handle.classList.add('drag');
          try { handle.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
        });
        handle.addEventListener('pointermove', (ev) => {
          if (!colDrag) return;
          const dx = ev.clientX - colDrag.startX;
          if (colDrag.which === 'albums' && albumsCol) {
            albumsCol.style.width = clampNum(colDrag.albums - dx, 240, 460) + 'px';
          } else {
            leftCol.style.width = clampNum(colDrag.left + dx, 300, 620) + 'px';
          }
        });
        const endDrag = () => {
          if (!colDrag) return;
          colDrag.handle.classList.remove('drag');
          colDrag = null;
          try {
            localStorage.setItem(COLS_KEY, JSON.stringify({
              left: parseInt(leftCol.style.width, 10) || 460,
              albums: albumsCol ? (parseInt(albumsCol.style.width, 10) || 320) : 320,
            }));
          } catch { /* ignore */ }
        };
        handle.addEventListener('pointerup', endDrag);
        handle.addEventListener('pointercancel', endDrag);
      });

      const floatBox = wrap.querySelector('.vp-float');
      const floatState = wrap.querySelector('.vp-float-state');
      const FLOAT_KEY = 'dsh-vinyl-widget:panelFloatOpen';
      const applyFloat = (open) => {
        if (!floatBox) return;
        floatBox.classList.toggle('open', open);
        if (floatState) floatState.textContent = open ? '收起 ▴' : '展开 ▾';
        try { localStorage.setItem(FLOAT_KEY, open ? '1' : '0'); } catch { /* ignore */ }
      };
      let floatOpen = false;
      try { floatOpen = localStorage.getItem(FLOAT_KEY) === '1'; } catch { /* ignore */ }
      applyFloat(floatOpen);
      const floatHead = wrap.querySelector('[data-float-toggle]');
      if (floatHead) {
        floatHead.addEventListener('click', (ev) => {
          ev.stopPropagation();
          floatOpen = !floatOpen;
          applyFloat(floatOpen);
        });
      }
      const closeFloatOnOutside = (ev) => {
        if (!floatOpen) return;
        if (!ev.composedPath().includes(floatBox)) {
          floatOpen = false;
          applyFloat(false);
        }
      };
      document.addEventListener('pointerdown', closeFloatOnOutside, true);

      const themeBtn = wrap.querySelector('[data-theme-toggle]');
      const THEME_KEY = 'dsh-vinyl-widget:panelTheme';
      const applyTheme = (theme) => {
        const dark = theme === 'dark';
        wrap.classList.toggle('vp-dark', dark);
        if (themeBtn) themeBtn.textContent = dark ? '☀ 亮色' : '☾ 深色';
        try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch { /* ignore */ }

      };
      let panelTheme = 'light';
      try { panelTheme = localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { /* ignore */ }
      applyTheme(panelTheme);
      if (themeBtn) {
        themeBtn.addEventListener('click', () => {
          panelTheme = panelTheme === 'dark' ? 'light' : 'dark';
          applyTheme(panelTheme);
        });
      }

      const stage = wrap.querySelector('.vp-stage');
      const disc = wrap.querySelector('.vp-disc');
      const labelImg = wrap.querySelector('.vp-label img');
      const arm = wrap.querySelector('.vp-arm');
      const titleEl = wrap.querySelector('.vp-track-title');
      const artistEl = wrap.querySelector('.vp-track-artist');
      const playBtn = wrap.querySelector('.vp-play');
      const rpmEl = wrap.querySelector('.vp-rpm');
      const speedInput = wrap.querySelector('.vp-speed input');
      const qlist = wrap.querySelector('.vp-qlist');
      const qcount = wrap.querySelector('.vp-qhead-count');
      const qidx = wrap.querySelector('.vp-qhead-idx');
      const musicVer = wrap.querySelector('.vp-music-ver');
      const lyricMain = wrap.querySelector('.vp-lyric-main');
      const lyricSub = wrap.querySelector('.vp-lyric-sub');

      /* ── 把设置树拆进中栏/右栏 ── */
      const settingsHost = document.createElement('div');
      settingsHost.className = 'vw-set';
      const disposeSettings = mountSettings(settingsHost);
      const sections = [...settingsHost.querySelectorAll(':scope > .vw-section')];
      const byTitle = (title) => sections.find((sec) => (sec.querySelector('.vw-section-title')?.textContent || '').trim() === title);
      const mid = wrap.querySelector('.vp-mid-body');
      const sideRows = wrap.querySelector('.vp-side-rows');

      const makeSec = (title, no) => {
        const box = document.createElement('div');
        box.className = 'vp-sec';
        const head = document.createElement('div');
        head.className = 'vp-sec-head';
        const t = document.createElement('span');
        t.className = 'vp-sec-title';
        t.textContent = title;
        const n = document.createElement('span');
        n.className = 'vp-sec-no';
        n.textContent = no;
        head.append(t, n);
        const body = document.createElement('div');
        box.append(head, body);
        return { box, body };
      };

      const styleSec = makeSec('样式', '01');
      const coverSec = makeSec('封面', '02');
      const s1 = byTitle('样式');
      const s2 = byTitle('封面');
      if (s1) styleSec.body.append(s1);
      if (s2) coverSec.body.append(s2);
      mid.append(styleSec.box, coverSec.box);

      const sideSec = makeSec('悬浮窗', '03');
      const sEnable = byTitle('启用');
      const sSize = byTitle('大小');
      const sArm = byTitle('唱臂');
      const sPos = byTitle('位置');
      const renameRow = (row, label) => {
        const k = row && row.querySelector('.vw-k');
        if (k) k.textContent = label;
      };
      if (sEnable) {
        const rows = [...sEnable.querySelectorAll('.vw-row')];
        rows.forEach((row) => {
          const label = (row.querySelector('.vw-k')?.textContent || '').trim();
          if (label === '在界面显示') renameRow(row, '显示悬浮窗');
          else if (label === '播放控制') renameRow(row, '播放');
          else if (label === '歌词') renameRow(row, '显示歌词');
          else if (label === '音乐台') { row.remove(); return; }
          sideSec.body.append(row);
        });
      }
      if (sSize) {
        const rows = [...sSize.querySelectorAll('.vw-row')];
        rows.forEach((row) => { renameRow(row, '唱片大小'); sideSec.body.append(row); });
      }
      if (sArm) {
        const rows = [...sArm.querySelectorAll('.vw-row')];
        rows.forEach((row) => { renameRow(row, '显示唱臂'); sideSec.body.append(row); });
      }
      if (sPos) {
        const rows = [...sPos.querySelectorAll('.vw-row')];
        rows.forEach((row) => { renameRow(row, '窗口位置'); sideSec.body.append(row); });
      }
      sideRows.append(sideSec.box);

      const dropRow = (root, label) => {
        const row = [...root.querySelectorAll('.vw-row')]
          .find((r) => (r.querySelector('.vw-k')?.textContent || '').trim() === label);
        if (row) row.remove();
      };
      if (s1) dropRow(s1, '碟面');
      if (s2) dropRow(s2, '封面图');

      /* 封面库：与样式库同一种「标题 + 上传链接」形式 */
      if (s2) {
        const coverRow = [...s2.querySelectorAll('.vw-row')]
          .find((r) => (r.querySelector('.vw-k')?.textContent || '').trim() === '专辑封面');
        if (coverRow) {
          const label = coverRow.querySelector('.vw-k');
          if (label) {
            label.textContent = '封面库';
            label.style.width = 'auto';
            label.style.flex = 'none';
          }
          coverRow.style.justifyContent = 'flex-start';
          coverRow.style.gap = '10px';
          const btns = [...coverRow.querySelectorAll('button')];
          if (btns[0]) {
            btns[0].textContent = '上传';
            btns[0].classList.add('vw-btn-ghost');
          }
          if (btns[1]) btns[1].remove();
          coverRow.classList.add('vp-cover-head');
          const gal = s2.querySelector('.vw-gallery-wrap');
          if (gal) {
            const extra = [...gal.children].find((c) => c.classList && c.classList.contains('vw-k'));
            if (extra) extra.remove();
          }
        }
      }

      const renameButton = (which, from, to) => {
        const map = {
          '从本地上传': '上传',
          '选择封面图': '选择',
          '选择本地图片': '选择',
          '默认封面': '默认',
        };
        wrap.querySelectorAll('button').forEach((btn) => {
          const text = (btn.textContent || '').trim();
          if (map[text]) btn.textContent = map[text];
        });
      };
      renameButton();

      const playRow = [...sideSec.body.querySelectorAll('.vw-row')]
        .find((row) => (row.querySelector('.vw-k')?.textContent || '').trim() === '播放');
      const playRowBtn = playRow ? playRow.querySelector('button') : null;

      /* 播放按钮文案跟随状态 */
      const syncPlayLabel = (playing) => {
        playBtn.textContent = playing ? '❚❚' : '▶';
        playBtn.classList.toggle('playing', Boolean(playing));
      };

      /* ── 歌词（API 优先，DOM 兜底） ── */
      let lyricText = '';
      let lyricAnim = null;
      const setLyric = (text) => {
        try { window.__dshVinylLyricLine = text; } catch { /* ignore */ }
        if (text === lyricText) return;
        lyricText = text;
        if (!text) {
          lyricMain.classList.remove('on', 'swap');
          lyricSub.classList.remove('on', 'swap');
          lyricMain.textContent = '';
          lyricSub.textContent = '';
          return;
        }
        const parts = text.split(' · ');
        lyricMain.classList.add('swap');
        lyricSub.classList.add('swap');
        lyricMain.classList.remove('on');
        lyricSub.classList.remove('on');
        if (lyricAnim) clearTimeout(lyricAnim);
        lyricAnim = setTimeout(() => {
          lyricMain.textContent = parts[0] || '';
          lyricSub.textContent = parts.slice(1).join(' · ');
          lyricMain.classList.remove('swap');
          lyricSub.classList.remove('swap');
          requestAnimationFrame(() => {
            lyricMain.classList.add('on');
            if (lyricSub.textContent) lyricSub.classList.add('on');
          });
        }, 180);
      };

      const parseLrc = (raw) => {
        const out = [];
        if (typeof raw !== 'string' || !raw) return out;
        for (const row of raw.split(/\r?\n/)) {
          const m = row.match(/^((?:\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\])+)(.*)$/);
          if (!m) continue;
          const text = (m[2] || '').trim();
          if (!text) continue;
          const stamps = m[1].match(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g) || [];
          for (const stamp of stamps) {
            const parts = stamp.slice(1, -1).split(/[:.]/);
            const seconds = Number(parts[0]) * 60 + Number(parts[1]) + Number('0.' + (parts[2] || '0'));
            if (Number.isFinite(seconds)) out.push({ t: seconds, text });
          }
        }
        out.sort((a, b) => a.t - b.t);
        const merged = [];
        for (const line of out) {
          const last = merged[merged.length - 1];
          if (last && Math.abs(last.t - line.t) < 0.05) last.text += ' · ' + line.text;
          else merged.push({ t: line.t, text: line.text });
        }
        return merged;
      };

      const lyricState = { key: '', lines: [], source: 'panel' };
      const loadLyricFor = async (track) => {
        if (localOwns) return;
        const key = track ? (track.onlineId || track.path || '') : '';
        if (key === lyricState.key) return;
        lyricState.key = key;
        lyricState.lines = [];
        lyricState.source = 'panel';
        if (!track || !track.onlineId) { setLyric(''); return; }
        try {
          const res = await fetch('/music/lyrics/fetch?id=' + encodeURIComponent(track.onlineId), { cache: 'no-store' });
          const json = await res.json();
          lyricState.lines = parseLrc(json && json.ok ? (json.lrc || '') : '');
          if (!lyricState.lines.length) setLyric('');
        } catch {
          lyricState.lines = [];
          setLyric('');
        }
      };

      const loadLocalLyric = async (track) => {
        const key = track && track.path ? 'local:' + track.path : '';
        if (!key || key === lyricState.key) return;
        lyricState.key = key;
        lyricState.lines = [];
        lyricState.source = 'local';
        try {
          const res = await fetch('/vinyl-widget/local/lyrics?path=' + encodeURIComponent(track.path), { cache: 'no-store' });
          const json = await res.json();
          const lines = parseLrc(json && json.lrc ? json.lrc : '');
          lyricState.lines = lines;
          try { window.__dshVinylLyric = { path: track.path, lines }; } catch { /* ignore */ }
          if (!lines.length) setLyric('');
        } catch {
          lyricState.lines = [];
          setLyric('');
        }
      };

      const nowSeconds = () => {
        if (localOwns && localAudio && (localAudio.currentSrc || localAudio.src)) {
          return localAudio.currentTime || 0;
        }
        const p = vinylPlayer();
        try {
          if (p && typeof p.getTime === 'function') {
            const value = p.getTime();
            const n = Number(value && typeof value === 'object' ? value.currentTime : value);
            if (Number.isFinite(n)) return n;
          }
        } catch { /* ignore */ }
        const audio = panelAudio();
        return audio ? audio.currentTime || 0 : 0;
      };

      const lyricTick = () => {
        if (!lyricState.lines.length) {
          if (lyricState.source === 'local') { setLyric(''); return; }
          const node = document.querySelector('.mp-composer-lyrics');
          setLyric(node ? (node.textContent || '').replace(/\s+/g, ' ').trim() : '');
          return;
        }
        const now = nowSeconds();
        let current = null;
        for (const line of lyricState.lines) {
          if (line.t <= now + 0.15) current = line;
          else break;
        }
        setLyric(current ? current.text : '');
      };

      /* ── 队列 ── */
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const queueRows = () => [...document.querySelectorAll('.mpv3-queue-row, .mp-queue-row')];
      let queueSig = '';
      let queueTracks = [];
      let queueIndex = -1;

      const switchTo = async (index) => {
        localOwns = false;
        LocalState.owns = false;
        try { window.__dshVinylLocal.active = false; } catch { /* ignore */ }
        try {
          if (window.__dshVinylPanelFrozen) {
            window.__dshVinylPanelFrozen = false;
            const p0 = vinylPlayer();
            if (p0 && typeof p0.setLeader === 'function') p0.setLeader(true);
          }
        } catch { /* ignore */ }
        try { window.__dshVinylLyric = null; } catch { /* ignore */ }
        void loadLyricFor(panelQueue.tracks[index]);
        if (!localAudio.paused) localAudio.pause();
        document.querySelectorAll('audio').forEach((audio) => {
          try { audio.muted = false; } catch { /* ignore */ }
        });
        const p = vinylPlayer();
        try {
          if (p && typeof p.getSnapshot === 'function' && typeof p.select === 'function') {
            const snap = p.getSnapshot();
            const queue = snap && Array.isArray(snap.queue) ? snap.queue : null;
            if (queue && queue[index]) { p.select(queue, index); return; }
          }
        } catch { /* fall through */ }
      };

      const fmtDur = (sec) => {
        const n = Math.round(Number(sec) || 0);
        return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
      };

      const qsublist = wrap.querySelector('.vp-qsublist');
      const panelSec = wrap.querySelector('.vp-panel-sec');
      const panelList = wrap.querySelector('.vp-panel-list');
      const panelCount = wrap.querySelector('.vp-panel-count');
      const panelIdx = wrap.querySelector('.vp-panel-idx');
      const panelQueue = { tracks: [], index: -1 };
      const LOOP_LABEL = { order: '顺序', all: '列表循环', one: '单曲循环' };
      let loopMode = 'order';
      try { loopMode = localStorage.getItem('dsh-vinyl-widget:loopMode') || 'order'; } catch { /* ignore */ }
      const loopBtns = [...wrap.querySelectorAll('[data-loopmode]')];
      const applyLoop = (mode) => {
        loopMode = LOOP_LABEL[mode] ? mode : 'order';
        loopBtns.forEach((b) => b.classList.toggle('on', b.dataset.loopmode === loopMode));
        try { localStorage.setItem('dsh-vinyl-widget:loopMode', loopMode); } catch { /* ignore */ }
        const p = vinylPlayer();
        if (p && typeof p.setLoop === 'function') {
          try { p.setLoop(loopMode === 'one' ? 'one' : loopMode === 'all' ? 'all' : 'none'); } catch { /* ignore */ }
        }
      };
      loopBtns.forEach((b) => b.addEventListener('click', () => applyLoop(b.dataset.loopmode)));
      applyLoop(loopMode);

      const settings = { link: true };
      try { settings.link = localStorage.getItem('dsh-vinyl-widget:linkPanel') !== '0'; } catch { /* ignore */ }
      const settingsPop = wrap.querySelector('.vp-settings-pop');
      const gear = wrap.querySelector('[data-vp-settings]');
      const toggleLink = wrap.querySelector('[data-set="link"]');
      const toggleCover = wrap.querySelector('[data-set="cover"]');
      let coverAuto = (() => { try { return localStorage.getItem('dsh-vinyl-widget:coverAuto') !== '0'; } catch { return true; } })();
      const setCoverAuto = (value) => {
        coverAuto = value;
        try { localStorage.setItem('dsh-vinyl-widget:coverAuto', coverAuto ? '1' : '0'); } catch { /* ignore */ }
        if (toggleCover) toggleCover.classList.toggle('on', coverAuto);
        try { window.dispatchEvent(new CustomEvent('dsh-vinyl:config')); } catch { /* ignore */ }
        refresh();
      };
      if (toggleCover) toggleCover.addEventListener('click', () => setCoverAuto(!coverAuto));
      const syncSettingsUI = () => {
        const musicRow = [...wrap.querySelectorAll('.vw-row')]
          .find((row) => (row.querySelector('.vw-k')?.textContent || '').trim() === '音乐台');
        if (musicRow) musicRow.style.display = settings.link ? '' : 'none';
        if (toggleLink) toggleLink.classList.toggle('on', settings.link);
        if (toggleCover) toggleCover.classList.toggle('on', coverAuto);
        if (panelSec) panelSec.classList.toggle('hidden', !settings.link);
      };
      const pausePanelPlayback = () => {
        const p = vinylPlayer();
        if (p && typeof p.pause === 'function') {
          try { p.pause(); } catch { /* ignore */ }
        }
        const inPanel = (node) => node.closest('[class*="mp-"]') !== null;
        const pauseBtn = [...document.querySelectorAll('button, [role="button"]')].find((b) => inPanel(b)
          && /暂停/.test((b.getAttribute('title') || '') + (b.getAttribute('aria-label') || '') + (b.textContent || '').trim().slice(0, 6)));
        if (pauseBtn) { try { pauseBtn.click(); } catch { /* ignore */ } }
        document.querySelectorAll('audio').forEach((audio) => {
          if (/\/music\/stream/.test(audio.currentSrc || audio.src || '')) {
            try { audio.pause(); } catch { /* ignore */ }
            try { audio.muted = true; } catch { /* ignore */ }
          }
        });
        try { window.dispatchEvent(new CustomEvent('dsh-vinyl:panelmute')); } catch { /* ignore */ }
      };
      const broadcastLink = () => {
        try { window.__dshVinylLink = settings.link; } catch { /* ignore */ }
        try { window.dispatchEvent(new CustomEvent('dsh-vinyl:link', { detail: { on: settings.link } })); } catch { /* ignore */ }
      };
      const persistSettings = () => {
        try { localStorage.setItem('dsh-vinyl-widget:linkPanel', settings.link ? '1' : '0'); } catch { /* ignore */ }
      };
      if (gear && settingsPop) {
        gear.addEventListener('click', (ev) => {
          ev.stopPropagation();
          settingsPop.classList.toggle('open');
        });
        settingsPop.addEventListener('click', (ev) => ev.stopPropagation());
        document.addEventListener('pointerdown', (ev) => {
          if (!settingsPop.classList.contains('open')) return;
          const path = ev.composedPath();
          if (!path.includes(settingsPop) && !path.includes(gear)) settingsPop.classList.remove('open');
        }, true);
      }
      if (toggleLink) {
        toggleLink.addEventListener('click', () => {
          settings.link = !settings.link;
          if (!settings.link) {
            pausePanelPlayback();
          } else {
            document.querySelectorAll('audio').forEach((audio) => {
              if (/\/music\/stream/.test(audio.currentSrc || audio.src || '')) {
                try { audio.muted = false; } catch { /* ignore */ }
              }
            });
          }
          persistSettings();
          syncSettingsUI();
          broadcastLink();
          renderPanelList();
          void loadQueue();
        });
      }
      syncSettingsUI();

      const renderMiniRow = (label, tracks, index, onPick) => {
        const line = document.createElement('div');
        line.className = 'vp-qrow-line';
        const lab = document.createElement('span');
        lab.className = 'vp-qrow-label';
        lab.textContent = label;
        const cards = document.createElement('div');
        cards.className = 'vp-qrow-cards';
        (tracks || []).forEach((track, i) => {
          const card = document.createElement('div');
          card.className = 'vp-qcard' + (i === index ? ' on' : '');
          const cover = document.createElement('div');
          cover.className = 'vp-qcover';
          let src = '';
          if (track && track.cover) src = track.cover;
          else if (track && track.path) {
            src = track.hasCover === false
              ? '/vinyl-widget/default-cover.jpg'
              : '/vinyl-widget/local/cover?path=' + encodeURIComponent(track.path);
          }
          if (src) cover.style.backgroundImage = 'url("' + src + '")';
          const text = document.createElement('div');
          text.className = 'vp-qtext';
          const name = document.createElement('div');
          name.className = 'vp-qname';
          name.textContent = (track && (track.title || track.path)) || '未知曲目';
          const artist = document.createElement('div');
          artist.className = 'vp-qartist';
          artist.textContent = (track && track.artist) || '';
          text.append(name, artist);
          card.append(cover, text);
          if (i === index) {
            const eq = document.createElement('span');
            eq.className = 'vp-eq';
            eq.innerHTML = '<i></i><i></i><i></i>';
            card.append(eq);
          }
          const dur = document.createElement('div');
          dur.className = 'vp-qdur';
          dur.textContent = fmtDur(track && track.durationSec);
          card.append(dur);
          card.addEventListener('click', () => onPick(i));
          cards.append(card);
        });
        line.append(lab, cards);
        qsublist.append(line);
        return line;
      };

      let panelDragFrom = -1;
      const renderPanelList = () => {
        if (!panelList) return;
        panelList.textContent = '';
        const tracks = panelQueue.tracks;
        const index = panelQueue.index;
        if (panelCount) panelCount.textContent = (tracks ? tracks.length : 0) + ' 首';
        if (panelIdx) panelIdx.textContent = (index >= 0 ? index + 1 : 0) + ' / ' + (tracks ? tracks.length : 0);
        if (!settings.link) return;
        if (!tracks || !tracks.length) {
          const empty = document.createElement('div');
          empty.className = 'vp-album-empty';
          empty.textContent = '音乐台没有正在播放的队列';
          panelList.append(empty);
          return;
        }
        tracks.forEach((track, i) => {
          const card = document.createElement('div');
          card.className = 'vp-qcard vp-panel-card' + (i === index ? ' on' : '');
          card.draggable = true;
          card.dataset.index = String(i);
          card.addEventListener('dragstart', (ev) => {
            panelDragFrom = i;
            card.classList.add('dragging');
            try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(i)); } catch { /* ignore */ }
          });
          card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            panelList.querySelectorAll('.vp-panel-card.drag-over').forEach((n) => n.classList.remove('drag-over'));
          });
          card.addEventListener('dragover', (ev) => { ev.preventDefault(); card.classList.add('drag-over'); });
          card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
          card.addEventListener('drop', (ev) => {
            ev.preventDefault();
            card.classList.remove('drag-over');
            const from = panelDragFrom;
            const to = Number(card.dataset.index);
            panelDragFrom = -1;
            if (!Number.isInteger(from) || from < 0 || from === to) return;
            const p = vinylPlayer();
            if (p && typeof p.moveQueue === 'function') { try { p.moveQueue(from, to); } catch { /* ignore */ } }
            setTimeout(() => { void loadQueue(); renderPanelList(); }, 200);
          });
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'vp-card-x';
          removeBtn.title = '移出队列';
          removeBtn.textContent = '×';
          removeBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const p = vinylPlayer();
            if (p && typeof p.removeQueueAt === 'function') { try { p.removeQueueAt(i); } catch { /* ignore */ } }
            setTimeout(() => { void loadQueue(); renderPanelList(); }, 200);
          });
          card.append(removeBtn);
          const cover = document.createElement('div');
          cover.className = 'vp-qcover';
          if (track && track.coverUrl) cover.style.backgroundImage = 'url("' + track.coverUrl + '")';
          const text = document.createElement('div');
          text.className = 'vp-qtext';
          const name = document.createElement('div');
          name.className = 'vp-qname';
          name.textContent = (track && (track.title || track.path)) || '未知曲目';
          const artist = document.createElement('div');
          artist.className = 'vp-qartist';
          artist.textContent = (track && track.artist) || '';
          text.append(name, artist);
          card.append(cover, text);
          if (i === index) {
            const eq = document.createElement('span');
            eq.className = 'vp-eq';
            eq.innerHTML = '<i></i><i></i><i></i>';
            card.append(eq);
          }
          const dur = document.createElement('div');
          dur.className = 'vp-qdur';
          dur.textContent = fmtDur(track && track.durationSec);
          card.append(dur);
          card.addEventListener('click', () => switchTo(i));
          panelList.append(card);
        });
      };

      let albumMenu = null;
      const closeAlbumMenu = () => {
        if (albumMenu) { albumMenu.remove(); albumMenu = null; }
      };
      const openAlbumMenu = (entry, x, y) => {
        closeAlbumMenu();
        const menu = document.createElement('div');
        menu.className = 'vp-album-menu';
        const title = document.createElement('div');
        title.className = 'vp-album-menu-title';
        title.textContent = entry.name + ' · ' + entry.tracks.length + ' 首';
        menu.append(title);
        entry.tracks.forEach((track, i) => {
          const row = document.createElement('div');
          row.className = 'vp-album-menu-item';
          const no = document.createElement('span');
          no.className = 'no';
          no.textContent = String(i + 1).padStart(2, '0');
          const name = document.createElement('span');
          name.className = 'nm';
          name.textContent = track.title || track.path;
          const time = document.createElement('span');
          time.className = 'tm';
          time.textContent = fmtDur(track.durationSec);
          row.append(no, name, time);
          row.addEventListener('click', () => {
            closeAlbumMenu();
            playLocal(entry.tracks, i);
          });
          menu.append(row);
        });
        wrap.append(menu);
        const rect = menu.getBoundingClientRect();
        menu.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
        menu.style.top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) + 'px';
        albumMenu = menu;
      };
      document.addEventListener('pointerdown', (ev) => {
        if (!albumMenu) return;
        if (!ev.composedPath().includes(albumMenu)) closeAlbumMenu();
      }, true);
      window.addEventListener('scroll', closeAlbumMenu, true);

      const ALBUM_HIDDEN_KEY = 'dsh-vinyl-widget:albumQueueHidden';
      const albumHidden = () => {
        try { return new Set(JSON.parse(localStorage.getItem(ALBUM_HIDDEN_KEY) || '[]')); } catch { return new Set(); }
      };
      const saveAlbumHidden = (set) => {
        try { localStorage.setItem(ALBUM_HIDDEN_KEY, JSON.stringify([...set])); } catch { /* ignore */ }
      };
      const reorderAlbums = (fromKey, toKey) => {
        const fromIndex = albums.findIndex((a) => a.key === fromKey);
        const toIndex = albums.findIndex((a) => a.key === toKey);
        if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
        const [moved] = albums.splice(fromIndex, 1);
        albums.splice(toIndex, 0, moved);
        try { localStorage.setItem(ALBUM_ORDER_KEY, JSON.stringify(albums.map((a) => a.key))); } catch { /* ignore */ }
        renderAlbums();
        renderQueueList();
      };

      const renderAlbumRow = () => {
        const line = document.createElement('div');
        line.className = 'vp-qrow-line';
        const lab = document.createElement('span');
        lab.className = 'vp-qrow-label';
        lab.textContent = '专辑队列';
        const hidden = albumHidden();
        if (hidden.size > 0) {
          const restore = document.createElement('button');
          restore.type = 'button';
          restore.className = 'vp-queue-restore';
          restore.textContent = '恢复 ' + hidden.size;
          restore.title = '恢复被移出队列的专辑';
          restore.addEventListener('click', () => {
            saveAlbumHidden(new Set());
            renderQueueList();
          });
          lab.append(restore);
        }
        const cards = document.createElement('div');
        cards.className = 'vp-qrow-cards';
        albums.filter((entry) => !hidden.has(entry.key)).forEach((entry) => {
          const card = document.createElement('div');
          card.className = 'vp-qcard vp-album-card' + (entry.key === selectedAlbum ? ' on' : '');
          const cover = document.createElement('div');
          cover.className = 'vp-qcover';
          if (entry.cover) cover.style.backgroundImage = 'url("' + entry.cover + '")';
          const text = document.createElement('div');
          text.className = 'vp-qtext';
          const name = document.createElement('div');
          name.className = 'vp-qname';
          name.textContent = entry.name;
          const sub = document.createElement('div');
          sub.className = 'vp-qartist';
          sub.textContent = entry.tracks.length + ' 首';
          text.append(name, sub);
          card.append(cover, text);
          card.addEventListener('click', () => {
            if (selectedAlbum === entry.key) { playLocal(entry.tracks, 0); return; }
            selectedAlbum = entry.key;
            try { localStorage.setItem(ALBUM_KEY, entry.key); } catch { /* ignore */ }
            renderAlbums();
            renderTracks();
            renderQueueList();
          });
          card.draggable = true;
          card.addEventListener('dragstart', (ev) => {
            albumDragKey = entry.key;
            card.classList.add('dragging');
            try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', entry.key); } catch { /* ignore */ }
          });
          card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            albumGrid.querySelectorAll('.vp-album.drag-over').forEach((n) => n.classList.remove('drag-over'));
          });
          card.addEventListener('dragover', (ev) => { ev.preventDefault(); card.classList.add('drag-over'); });
          card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
          card.addEventListener('drop', (ev) => {
            ev.preventDefault();
            card.classList.remove('drag-over');
            const from = albumDragKey;
            albumDragKey = '';
            if (from && from !== entry.key) reorderAlbums(from, entry.key);
          });
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'vp-card-x';
          removeBtn.title = '移出队列';
          removeBtn.textContent = '×';
          removeBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const set = albumHidden();
            set.add(entry.key);
            saveAlbumHidden(set);
            renderQueueList();
          });
          card.append(removeBtn);
          card.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            if (selectedAlbum !== entry.key) {
              selectedAlbum = entry.key;
              try { localStorage.setItem(ALBUM_KEY, entry.key); } catch { /* ignore */ }
              renderAlbums();
              renderTracks();
              renderQueueList();
            }
            openAlbumMenu(entry, ev.clientX, ev.clientY);
          });
          cards.append(card);
        });
        if (!albums.length) {
          const empty = document.createElement('div');
          empty.className = 'vp-album-empty';
          empty.textContent = '还没有本地专辑';
          cards.append(empty);
        }
        line.append(lab, cards);
        qsublist.append(line);
      };

      const renderQueueList = () => {
        qlist.textContent = '';
        qsublist.textContent = '';
        qcount.textContent = (localQueue ? localQueue.length : 0) + ' 首';
        qidx.textContent = (localIndex >= 0 ? localIndex + 1 : 0) + ' / ' + (localQueue ? localQueue.length : 0);
        const album = albums.find((a) => a.key === selectedAlbum);
        renderAlbumRow();
        if (!album && !(localQueue && localQueue.length)) {
          const empty = document.createElement('div');
          empty.className = 'vp-album-empty';
          empty.textContent = '先在右侧专辑栏选择一张专辑';
          qsublist.append(empty);
        }
      };

      const loadQueue = async () => {
        if (!settings.link) {
          panelQueue.tracks = [];
          panelQueue.index = -1;
          renderPanelList();
          return;
        }
        try {
          const res = await fetch('/music/state', { cache: 'no-store' });
          const json = await res.json();
          const state = json && json.state ? json.state : null;
          const queue = state && Array.isArray(state.queue) ? state.queue : [];
          const index = state && Number.isFinite(state.index) ? state.index : -1;
          panelQueue.tracks = queue;
          panelQueue.index = index;
          rememberOnline(queue);
          if (!localOwns) void loadLyricFor(queue[index]);
          const sig = queue.map((t) => (t && (t.title || t.path || '')) + '|' + (t && t.artist ? t.artist : '')).join('~') + '#' + index;
          if (sig === queueSig) return;
          queueSig = sig;
          renderPanelList();
        } catch { /* panel offline */ }
      };

      wrap.querySelectorAll('[data-qnav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const dir = Number(btn.dataset.qnav) || 1;
          qlist.scrollBy({ left: dir * 460, behavior: 'smooth' });
        });
      });

      /* ── 专辑区 ── */
      const albumGrid = wrap.querySelector('.vp-album-grid');
      const albumTracksEl = wrap.querySelector('.vp-album-tracks');
      const albumLink = wrap.querySelector('[data-lib-settings]');
      const ALBUM_KEY = 'dsh-vinyl-widget:albumSelected';
      const ALBUM_ORDER_KEY = 'dsh-vinyl-widget:albumOrder';
      let albumDragKey = '';
      let albums = [];
      let selectedAlbum = '';
      const dirOf = (p) => String(p || '').replace(/[\\/][^\\/]+$/, '').replace(/\\/g, '/');
      const baseOf = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
      const playTracks = (tracks, index) => {
        if (albumSource === 'local') { playLocal(tracks, index || 0); return true; }
        const p = vinylPlayer();
        if (!p || typeof p.playList !== 'function') return false;
        try { p.playList(tracks, index || 0); return true; } catch { return false; }
      };

      /* ── 专辑右键菜单与编辑 ── */
      const albumParentOf = (p) => String(p || '').replace(/[\\/][^\\/]+$/, '');
      const albumBaseOf = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
      const albumMenuEl = document.createElement('div');
      albumMenuEl.className = 'vp-album-menu vp-album-context';
      wrap.append(albumMenuEl);
      const closeAlbumMenuEl = () => albumMenuEl.classList.remove('open');
      const albumModal = (title) => {
        const modal = document.createElement('div');
        modal.className = 'vp-modal';
        const panel = document.createElement('div');
        panel.className = 'vp-modal-panel';
        const head = document.createElement('div');
        head.className = 'vp-modal-head';
        head.textContent = title;
        const body = document.createElement('div');
        body.className = 'vp-modal-list';
        const foot = document.createElement('div');
        foot.className = 'vp-modal-foot';
        panel.append(head, body, foot);
        modal.append(panel);
        wrap.append(modal);
        return { modal, body, foot };
      };
      const reloadAlbumList = async () => {
        await loadAlbums();
        renderAlbums();
        renderQueueList();
      };
      const openAlbumView = (album) => {
        const { modal, body, foot } = albumModal('查看专辑：' + album.name);
        album.tracks.forEach((track, i) => {
          const row = document.createElement('label');
          row.className = 'vp-modal-row';
          const name = document.createElement('span');
          name.className = 'vp-modal-name';
          name.textContent = String(i + 1).padStart(2, '0') + ' ' + (track.title || albumBaseOf(track.path));
          const time = document.createElement('span');
          time.className = 'vp-modal-album';
          time.textContent = fmtDur(track.durationSec);
          row.append(name, time);
          row.addEventListener('click', () => { modal.remove(); playTracks(album.tracks, i); });
          body.append(row);
        });
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '关闭';
        close.addEventListener('click', () => modal.remove());
        foot.append(close);
      };
      const openAlbumRename = (album) => {
        const { modal, body, foot } = albumModal('重命名专辑');
        const input = document.createElement('input');
        input.type = 'text';
        input.value = album.name;
        input.style.cssText = 'width:100%;height:30px;border-radius:8px;padding:0 10px;font:inherit;';
        body.append(input);
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = '取消';
        cancel.addEventListener('click', () => modal.remove());
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'vp-modal-primary';
        ok.textContent = '保存';
        ok.addEventListener('click', async () => {
          const name = (input.value || '').trim();
          if (!name) return;
          try {
            const res = await fetch('/vinyl-widget/local/rename-album', {
              method: 'POST', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ dir: album.key, name }),
            });
            const json = await res.json();
            if (!json || !json.ok) { showPageNote('重命名失败：' + ((json && json.error) || '未知错误')); return; }
            modal.remove();
            showPageNote('已重命名为：' + name);
            await reloadAlbumList();
          } catch (error) { showPageNote('重命名失败：' + (error && error.message ? error.message : error)); }
        });
        foot.append(cancel, ok);
        setTimeout(() => input.focus(), 30);
      };
      const openAlbumCover = (album) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.addEventListener('change', () => {
          const file = input.files && input.files[0];
          if (!file) return;
          if (file.size > 8 * 1024 * 1024) { showPageNote('图片太大（上限 8MB）'); return; }
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const res = await fetch('/vinyl-widget/local/album-cover', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ dir: album.key, dataUrl: String(reader.result || '') }),
              });
              const json = await res.json();
              if (!json || !json.ok) { showPageNote('更换封面失败：' + ((json && json.error) || '未知错误')); return; }
              showPageNote('已更新封面：' + album.name);
              await reloadAlbumList();
            } catch (error) { showPageNote('更换封面失败：' + (error && error.message ? error.message : error)); }
          };
          reader.readAsDataURL(file);
        });
        input.click();
      };
      const openAlbumTracks = (album) => {
        const { modal, body, foot } = albumModal('管理曲目：' + album.name);
        album.tracks.forEach((track) => {
          const row = document.createElement('div');
          row.className = 'vp-modal-row';
          const name = document.createElement('span');
          name.className = 'vp-modal-name';
          name.textContent = track.title || albumBaseOf(track.path);
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = '移除';
          del.title = '从专辑中删除该曲目（不可恢复）';
          del.addEventListener('click', async () => {
            if (!window.confirm('从专辑删除「' + (track.title || '该曲目') + '」？\n会删除磁盘文件与同名歌词，不可恢复。')) return;
            try {
              const res = await fetch('/vinyl-widget/local/remove-track', {
                method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ path: track.path }),
              });
              const json = await res.json();
              if (!json || !json.ok) { showPageNote('删除失败：' + ((json && json.error) || '未知错误')); return; }
              modal.remove();
              await reloadAlbumList();
            } catch (error) { showPageNote('删除失败：' + (error && error.message ? error.message : error)); }
          });
          row.append(name, del);
          body.append(row);
        });
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'vp-modal-primary';
        add.textContent = '从缓存添加曲目…';
        add.addEventListener('click', () => {
          modal.remove();
          void openManualImport({ targetDir: albumParentOf(album.key), albumName: album.name });
        });
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '关闭';
        close.addEventListener('click', () => modal.remove());
        foot.append(add, close);
      };
      const openAlbumContext = (album, x, y) => {
        albumMenuEl.textContent = '';
        const actions = [
          ['查看专辑', () => openAlbumView(album)],
          ['编辑名称', () => openAlbumRename(album)],
          ['更换封面', () => openAlbumCover(album)],
          ['管理曲目（增删）', () => openAlbumTracks(album)],
        ];
        actions.forEach(([label, run]) => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'vp-album-menu-item';
          item.textContent = label;
          item.addEventListener('click', () => { closeAlbumMenuEl(); run(); });
          albumMenuEl.append(item);
        });
        albumMenuEl.classList.add('open');
        const rect = albumMenuEl.getBoundingClientRect();
        albumMenuEl.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
        albumMenuEl.style.top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) + 'px';
      };
      document.addEventListener('pointerdown', (ev) => {
        if (!albumMenuEl.classList.contains('open')) return;
        if (!ev.composedPath().includes(albumMenuEl)) closeAlbumMenuEl();
      }, true);

      const markCurrentTrack = () => {
        const p = vinylPlayer();
        let path = '';
        if (localOwns && localQueue[localIndex]) {
          path = localQueue[localIndex].path || '';
        } else {
          try {
            const snap = p && typeof p.getSnapshot === 'function' ? p.getSnapshot() : null;
            if (snap && snap.index >= 0 && snap.queue) path = (snap.queue[snap.index] || {}).path || '';
          } catch { /* ignore */ }
        }
        if (!path) return;
        const dir = dirOf(path);
        if (dir && dir !== selectedAlbum && albums.some((a) => a.key === dir)) {
          selectedAlbum = dir;
          try { localStorage.setItem(ALBUM_KEY, dir); } catch { /* ignore */ }
          renderAlbums();
          renderTracks();
          return;
        }
        const album = albums.find((a) => a.key === selectedAlbum);
        if (!album) return;
        [...albumTracksEl.children].forEach((row, i) => {
          const track = album.tracks[i];
          row.classList.toggle('on', Boolean(track && track.path === path));
        });
      };

      const renderTracks = () => {
        const album = albums.find((a) => a.key === selectedAlbum);
        albumTracksEl.textContent = '';
        if (!album) return;
        album.tracks.forEach((track, i) => {
          const row = document.createElement('div');
          row.className = 'vp-track-row';
          const no = document.createElement('span');
          no.className = 'vp-track-no';
          no.textContent = String(i + 1).padStart(2, '0');
          const name = document.createElement('span');
          name.className = 'vp-track-name';
          name.textContent = track.title || baseOf(track.path);
          const time = document.createElement('span');
          time.className = 'vp-track-time';
          time.textContent = fmtDur(track.durationSec);
          row.append(no, name, time);
          row.addEventListener('click', () => playTracks(album.tracks, i));
          albumTracksEl.append(row);
        });
        markCurrentTrack();
      };

      const renderAlbums = () => {
        albumGrid.textContent = '';
        for (const album of albums) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = 'vp-album' + (album.key === selectedAlbum ? ' on' : '');
          const cover = document.createElement('div');
          cover.className = 'vp-album-cover';
          cover.style.backgroundImage = 'url("' + album.cover + '")';
          const name = document.createElement('div');
          name.className = 'vp-album-name';
          name.textContent = album.name;
          const del = document.createElement('span');
          del.className = 'vp-album-x';
          del.textContent = '×';
          del.title = '从列表移除';
          del.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            const ok = window.confirm('从专辑列表移除「' + album.name + '」？\n只影响列表，不会删除磁盘文件；重新「添加」该文件夹可恢复。');
            if (!ok) return;
            try {
              const res = await fetch('/vinyl-widget/local/remove-album', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ dir: album.key }),
              });
              const json = await res.json();
              if (!json || !json.ok) { showPageNote('删除失败：' + ((json && json.error) || '未知错误')); return; }
              showPageNote('已从列表移除：' + album.name);
              await loadFolders();
              await loadAlbums();
              renderQueueList();
            } catch (error) {
              showPageNote('删除失败：' + (error && error.message ? error.message : error));
            }
          });
          card.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            openAlbumContext(album, ev.clientX, ev.clientY);
          });
          card.append(cover, name, del);
          card.draggable = true;
          card.addEventListener('dragstart', (ev) => {
            albumDragKey = album.key;
            card.classList.add('dragging');
            try { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', album.key); } catch { /* ignore */ }
          });
          card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            albumGrid.querySelectorAll('.vp-album.drag-over').forEach((n) => n.classList.remove('drag-over'));
          });
          card.addEventListener('dragover', (ev) => {
            ev.preventDefault();
            try { ev.dataTransfer.dropEffect = 'move'; } catch { /* ignore */ }
            card.classList.add('drag-over');
          });
          card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
          card.addEventListener('drop', (ev) => {
            ev.preventDefault();
            card.classList.remove('drag-over');
            const from = albumDragKey;
            const to = album.key;
            if (!from || from === to) return;
            const fromIndex = albums.findIndex((a) => a.key === from);
            const toIndex = albums.findIndex((a) => a.key === to);
            if (fromIndex < 0 || toIndex < 0) return;
            const [moved] = albums.splice(fromIndex, 1);
            albums.splice(toIndex, 0, moved);
            try { localStorage.setItem(ALBUM_ORDER_KEY, JSON.stringify(albums.map((a) => a.key))); } catch { /* ignore */ }
            renderAlbums();
            renderTracks();
          });
          card.addEventListener('click', () => {
            if (selectedAlbum === album.key) { playTracks(album.tracks, 0); return; }
            selectedAlbum = album.key;
            try { localStorage.setItem(ALBUM_KEY, album.key); } catch { /* ignore */ }
            renderAlbums();
            renderTracks();
          });
          albumGrid.append(card);
        }
        if (!albums.length) {
          const empty = document.createElement('div');
          empty.className = 'vp-album-empty';
          empty.textContent = '还没有本地专辑：把专辑文件夹加入音乐台的「音乐目录」后会自动出现';
          albumTracksEl.append(empty);
        }
      };

      const loadAlbums = async () => {
        try {
          const filesRes = await fetch('/vinyl-widget/local/folders', { cache: 'no-store' });
          const filesJson = await filesRes.json();
          localFolders = (filesJson && filesJson.folders) || [];
          renderFolders();
          let list = [];
          albumSource = 'panel';
          if (localFolders.length) {
            try {
              const localRes = await fetch('/vinyl-widget/local/library', { cache: 'no-store' });
              const localJson = await localRes.json();
              list = (localJson && localJson.tracks) || [];
              if (list.length) albumSource = 'local';
            } catch { /* fall back */ }
          }
          if (!list.length) {
            const res = await fetch('/music/library', { cache: 'no-store' });
            const json = await res.json();
            list = (json && (json.tracks || (json.result && json.result.tracks))) || [];
            albumSource = 'panel';
          }
          const map = new Map();
          for (const track of list) {
            if (!track || !track.path) continue;
            const dir = dirOf(track.path);
            if (!dir) continue;
            if (!map.has(dir)) {
              map.set(dir, {
                key: dir,
                name: baseOf(dir) || '未命名专辑',
                cover: albumSource !== 'local'
                  ? '/music/cover?path=' + encodeURIComponent(track.path)
                  : (track.hasCover ? '/vinyl-widget/local/cover?path=' + encodeURIComponent(track.path) : '/vinyl-widget/default-cover.jpg'),
                tracks: [],
              });
            }
            map.get(dir).tracks.push(track);
          }
          albums = [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }));
          let savedOrder = [];
          try { savedOrder = JSON.parse(localStorage.getItem(ALBUM_ORDER_KEY) || '[]'); } catch { savedOrder = []; }
          if (Array.isArray(savedOrder) && savedOrder.length) {
            const rank = new Map(savedOrder.map((key, i) => [key, i]));
            albums.sort((a, b) => {
              const ra = rank.has(a.key) ? rank.get(a.key) : 1e9;
              const rb = rank.has(b.key) ? rank.get(b.key) : 1e9;
              return ra - rb;
            });
          }
          for (const album of albums) {
            album.tracks.sort((a, b) => String(a.path).localeCompare(String(b.path), 'zh-Hans-CN', { numeric: true }));
          }
          let saved = '';
          try { saved = localStorage.getItem(ALBUM_KEY) || ''; } catch { /* ignore */ }
          if (!albums.some((a) => a.key === saved)) saved = albums.length ? albums[0].key : '';
          selectedAlbum = saved;
          renderAlbums();
          renderTracks();
          renderQueueList();
      renderPanelList();
        } catch { /* library unavailable */ }
      };

      const folderInput = wrap.querySelector('.vp-local-input');
      const folderList = wrap.querySelector('.vp-folder-list');
      const localAddBtn = wrap.querySelector('.vp-local-add');
      const localAudio = new Audio();
      localAudio.preload = 'metadata';
      localAudio.style.display = 'none';
      wrap.append(localAudio);
      let localQueue = [];
      let localIndex = 0;
      let localOwns = false;
      let albumSource = 'panel';
      let localFolders = [];

      const deepCollect = (selector) => {
        const out = [];
        const visit = (root) => {
          if (!root || !root.querySelectorAll) return;
          try { root.querySelectorAll(selector).forEach((node) => out.push(node)); } catch { /* ignore */ }
          try {
            root.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) visit(el.shadowRoot); });
          } catch { /* ignore */ }
          try {
            root.querySelectorAll('iframe').forEach((frame) => {
              try { const doc = frame.contentDocument; if (doc) visit(doc); } catch { /* cross-origin */ }
            });
          } catch { /* ignore */ }
        };
        visit(document);
        return out;
      };
      document.addEventListener('pointerdown', (ev) => {
        const target = ev.target;
        if (!target || typeof target.closest !== 'function') return;
        if (!target.closest('[class*="mp-"]')) return;
        if (!localOwns) return;
        localOwns = false;
        LocalState.owns = false;
        try { window.__dshVinylLocal.active = false; } catch { /* ignore */ }
        try {
          if (window.__dshVinylPanelFrozen) {
            window.__dshVinylPanelFrozen = false;
            const p = vinylPlayer();
            if (p && typeof p.setLeader === 'function') p.setLeader(true);
          }
        } catch { /* ignore */ }
        if (!localAudio.paused) { try { localAudio.pause(); } catch { /* ignore */ } }
        deepCollect('audio').forEach((audio) => {
          try { audio.muted = false; } catch { /* ignore */ }
        });
      }, true);
      let lastNoteAt = 0;
      const showPageNote = (text) => {
        const now = Date.now();
        if (now - lastNoteAt < 12000) return;
        lastNoteAt = now;
        const note = document.createElement('div');
        note.className = 'vp-note';
        note.textContent = text;
        wrap.append(note);
        setTimeout(() => note.remove(), 4200);
      };
      const pausePanelAudio = () => {
        const p = vinylPlayer();
        if (p && typeof p.pause === 'function') { try { p.pause(); } catch { /* ignore */ } }
        const inPanel = (node) => node.closest('[class*="mp-"]') !== null;
        const pauseBtn = deepCollect('button, [role="button"]').find((b) => inPanel(b)
          && /暂停/.test((b.getAttribute('title') || '') + (b.getAttribute('aria-label') || '') + (b.textContent || '').trim().slice(0, 6)));
        if (pauseBtn) { try { pauseBtn.click(); } catch { /* ignore */ } }
        deepCollect('audio').forEach((audio) => {
          if (audio === localAudio) return;
          const src = audio.currentSrc || audio.src || '';
          if (/\/vinyl-widget\/local\/audio/.test(src)) return;
          if (!audio.paused) { try { audio.pause(); } catch { /* ignore */ } }
          try { audio.muted = true; } catch { /* ignore */ }
        });
      };

      const setLocalMetadata = (track) => {
        try {
          const art = '/vinyl-widget/local/cover?path=' + encodeURIComponent(track.path);
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title || '',
            artist: track.artist || '',
            album: track.album || '',
            artwork: [{ src: art, sizes: '512x512', type: 'image/jpeg' }],
          });
        } catch { /* ignore */ }
      };

      const playLocal = (tracks, index) => {
        if (!tracks || !tracks.length) return;
        localQueue = tracks;
        localIndex = Math.max(0, Math.min(Number(index) || 0, tracks.length - 1));
        const track = localQueue[localIndex];
        localAudio.src = '/vinyl-widget/local/audio?path=' + encodeURIComponent(track.path);
        localAudio.play().catch(() => {});
        localOwns = true;
        LocalState.audio = localAudio;
        LocalState.queue = tracks;
        LocalState.index = localIndex;
        LocalState.owns = true;
        LocalState.track = track;
        LocalState.play = playLocal;
        try { window.__dshVinylLocal.active = true; } catch { /* ignore */ }
        pausePanelAudio();
        setTimeout(() => {
          if (!localOwns) return;
          try {
            const p = vinylPlayer();
            const playing = Boolean(p && typeof p.getSnapshot === 'function' && p.getSnapshot().playing);
            if (playing && typeof p.setLeader === 'function') {
              p.pause();
              p.setLeader(false);
              window.__dshVinylPanelFrozen = true;
            }
          } catch { /* ignore */ }
        }, 350);
        setTimeout(() => {
          if (!localOwns) return;
          let still = false;
          try {
            const p = vinylPlayer();
            still = Boolean(p && typeof p.getSnapshot === 'function' && p.getSnapshot().playing);
          } catch { /* ignore */ }
          if (!still) {
            still = deepCollect('audio').some((audio) => !audio.paused
              && !/\/vinyl-widget\/local\/audio/.test(audio.currentSrc || audio.src || ''));
          }
          if (still) showPageNote('音乐台仍在播放：它可能运行在独立窗口，请手动暂停');
        }, 800);
        setLocalMetadata(track);
        try { window.__dshVinylLocal.track = track; } catch { /* ignore */ }
        void loadLocalLyric(track);
        renderQueueList();
        refresh();
      };

      localAudio.addEventListener('ended', () => {
        if (loopMode === 'one') {
          localAudio.currentTime = 0;
          localAudio.play().catch(() => {});
          return;
        }
        if (localIndex + 1 < localQueue.length) { playLocal(localQueue, localIndex + 1); return; }
        if (loopMode === 'all' && localQueue.length) playLocal(localQueue, 0);
      });

      document.addEventListener('play', (ev) => {
        const el = ev.target;
        if (!(el instanceof HTMLAudioElement) || el === localAudio) return;
        if (/\/music\/stream/.test(el.currentSrc || el.src || '')) {
          if (!settings.link) {
            try { el.pause(); } catch { /* ignore */ }
            const p = vinylPlayer();
            if (p && typeof p.pause === 'function') { try { p.pause(); } catch { /* ignore */ } }
            return;
          }
          if (localOwns && localAudio.paused) {
            localOwns = false;
            try { window.__dshVinylLyric = null; } catch { /* ignore */ }
            try { el.muted = false; } catch { /* ignore */ }
            renderPanelList();
            return;
          }
          if (localOwns && !localAudio.paused) {
            try { el.pause(); } catch { /* ignore */ }
            try { el.muted = true; } catch { /* ignore */ }
            const p = vinylPlayer();
            if (p && typeof p.pause === 'function') { try { p.pause(); } catch { /* ignore */ } }
            return;
          }
          if (!localAudio.paused) localAudio.pause();
          renderPanelList();
        }
      }, true);

      const localToggle = () => {
        if (localAudio.paused) localAudio.play().catch(() => {});
        else localAudio.pause();
        setTimeout(refresh, 60);
      };
      const localStep = (dir) => {
        const next = localIndex + (dir > 0 ? 1 : -1);
        if (next >= 0 && next < localQueue.length) playLocal(localQueue, next);
      };
      window.__dshVinylLocal = {
        audio: localAudio, play: playLocal, track: null, active: false,
        isActive: () => LocalState.owns,
        currentTrack: () => LocalState.track || LocalState.queue[LocalState.index] || null,
        toggle: () => {
          const audio = LocalState.audio;
          if (!audio) return;
          if (audio.paused) audio.play().catch(() => {});
          else audio.pause();
          setTimeout(refresh, 60);
        },
        step: (dir) => {
          if (typeof LocalState.play !== 'function') return;
          const next = LocalState.index + (dir > 0 ? 1 : -1);
          if (next >= 0 && next < LocalState.queue.length) LocalState.play(LocalState.queue, next);
        },
      };

      const renderFolders = () => {
        if (!folderList) return;
        folderList.textContent = '';
        localFolders.forEach((folder) => {
          const row = document.createElement('div');
          row.className = 'vp-folder-item';
          const name = document.createElement('span');
          name.textContent = folder;
          name.title = folder;
          const del = document.createElement('button');
          del.type = 'button';
          del.textContent = '移除';
          del.addEventListener('click', () => { void postFolder('remove', folder); });
          row.append(name, del);
          folderList.append(row);
        });
      };

      const underAnyFolder = (p) => {
        const norm = String(p || '').replace(/\\/g, '/').toLowerCase();
        return localFolders.some((folder) => {
          const base = String(folder || '').replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
          return norm === base || norm.startsWith(base + '/');
        });
      };
      const pruneLocalState = () => {
        if (!localQueue.length) return;
        const alive = localQueue.filter((track) => underAnyFolder(track.path));
        if (alive.length === localQueue.length) return;
        const current = localQueue[localIndex];
        if (!current || !underAnyFolder(current.path)) {
          try { localAudio.pause(); } catch { /* ignore */ }
          localOwns = false;
          localQueue = [];
          localIndex = 0;
          try { window.__dshVinylLyric = null; } catch { /* ignore */ }
        } else {
          const idx = alive.findIndex((track) => track.path === current.path);
          localQueue = alive;
          localIndex = Math.max(0, idx);
        }
      };
      const postFolder = async (action, folder) => {
        try {
          const res = await fetch('/vinyl-widget/local/folders', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action, folder }),
          });
          const json = await res.json();
          localFolders = (json && json.folders) || [];
          renderFolders();
          if (action === 'remove') pruneLocalState();
          await loadAlbums();
          renderQueueList();
          refresh();
        } catch { /* ignore */ }
      };

      const seenKey = 'dsh-vinyl-widget:onlineSeen';
      const rememberOnline = (tracks) => {
        try {
          const map = JSON.parse(localStorage.getItem(seenKey) || '{}') || {};
          let changed = false;
          for (const track of tracks || []) {
            if (!track) continue;
            const onlineId = String(track.onlineId || '');
            const provider = String(track.provider || (onlineId.includes(':') ? onlineId.split(':')[0] : ''));
            const id = String(track.id || (onlineId.includes(':') ? onlineId.split(':').slice(1).join(':') : ''));
            if (!provider || !id || !track.title) continue;
            const key = 'online:' + provider + ':' + id;
            map[key] = { title: track.title, artist: track.artist || '', album: track.album || '' };
            changed = true;
          }
          if (changed) {
            const keys = Object.keys(map);
            if (keys.length > 400) for (const key of keys.slice(0, keys.length - 400)) delete map[key];
            localStorage.setItem(seenKey, JSON.stringify(map));
          }
        } catch { /* ignore */ }
      };
      const importCache = async (mode, extra = {}) => {
        const btn = wrap.querySelector('.vp-local-import');
        if (!btn || btn.dataset.busy === '1') return;
        btn.dataset.busy = '1';
        const label = btn.textContent;
        btn.textContent = '导入中…';
        try {
          let seen = {};
          try { seen = JSON.parse(localStorage.getItem(seenKey) || '{}') || {}; } catch { seen = {}; }
          const target = (folderInput && folderInput.value ? folderInput.value : '').trim();
          const res = await fetch('/vinyl-widget/local/import-cache', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ mode, seen, targetDir: extra.targetDir || target, ...extra }),
          });
          const json = await res.json();
          if (!json || !json.ok) {
            showPageNote('导入失败：' + ((json && json.error) || '未知错误'));
            return;
          }
          if (!json.imported) {
            showPageNote('缓存里没有可导入的歌：先在音乐台完整播放要导入的歌曲，再点导入（自动整理已关闭）');
            return;
          }
          showPageNote('导入完成：新增 ' + json.imported + ' 首，跳过 ' + (json.skipped || 0)
            + ' 首（重复 ' + (json.duplicates || 0) + '），封面 ' + (json.withCover || 0)
            + '，歌词 ' + (json.withLyrics || 0) + (json.inPlace ? '（原地整理，无复制）' : ' → ' + json.target));
          await loadFolders();
          await loadAlbums();
          renderQueueList();
        } catch (error) {
          showPageNote('导入失败：' + (error && error.message ? error.message : error));
        } finally {
          btn.dataset.busy = '0';
          btn.textContent = label;
        }
      };

      const importMenu = document.createElement('div');
      importMenu.className = 'vp-import-menu';
      [['song', '导入单曲（逐首）'], ['album', '按专辑导入'], ['manual', '手动创建专辑…']].forEach(([mode, text]) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = text;
        item.addEventListener('click', () => {
          closeImportMenu();
          if (mode === 'manual') { void openManualImport(); return; }
          void importCache(mode);
        });
        importMenu.append(item);
      });
      wrap.append(importMenu);
      const closeImportMenu = () => importMenu.classList.remove('open');
      document.addEventListener('pointerdown', (ev) => {
        if (!importMenu.classList.contains('open')) return;
        const path = ev.composedPath();
        if (!path.includes(importMenu) && !path.includes(wrap.querySelector('.vp-local-import'))) closeImportMenu();
      }, true);

      const openManualImport = async (overrides = {}) => {
        let seen = {};
        try { seen = JSON.parse(localStorage.getItem(seenKey) || '{}') || {}; } catch { seen = {}; }
        const target = String(overrides.targetDir || (folderInput && folderInput.value ? folderInput.value : '')).trim();
        const query = '/vinyl-widget/local/cache-songs?seen=' + encodeURIComponent(JSON.stringify(seen))
          + (target ? '&targetDir=' + encodeURIComponent(target) : '');
        let songs = [];
        try {
          const res = await fetch(query, { cache: 'no-store' });
          const json = await res.json();
          songs = (json && json.songs) || [];
        } catch { songs = []; }
        if (!songs.length) {
          showPageNote('缓存里还没有歌：先在音乐台完整播放要归入专辑的歌，再回来创建');
          return;
        }

        const modal = document.createElement('div');
        modal.className = 'vp-modal';
        const panel = document.createElement('div');
        panel.className = 'vp-modal-panel';
        const head = document.createElement('div');
        head.className = 'vp-modal-head';
        head.textContent = '手动创建专辑';
        const tabs = document.createElement('div');
        tabs.className = 'vp-modal-tabs';
        let filter = 'all';
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.textContent = '全部 ' + songs.length;
        const newBtn = document.createElement('button');
        newBtn.type = 'button';
        newBtn.textContent = '未导入 ' + songs.filter((song) => !song.imported).length;
        const selectAll = document.createElement('button');
        selectAll.type = 'button';
        selectAll.className = 'vp-modal-selectall';
        selectAll.textContent = '全选';
        tabs.append(allBtn, newBtn, selectAll);
        const list = document.createElement('div');
        list.className = 'vp-modal-list';
        const checked = new Set();
        const renderRows = () => {
          allBtn.classList.toggle('on', filter === 'all');
          newBtn.classList.toggle('on', filter === 'new');
          list.textContent = '';
          const visible = songs.filter((song) => filter === 'all' || !song.imported);
          visible.forEach((song) => {
            const row = document.createElement('label');
            row.className = 'vp-modal-row';
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.checked = checked.has(song.key);
            box.addEventListener('change', () => {
              if (box.checked) checked.add(song.key); else checked.delete(song.key);
            });
            const name = document.createElement('span');
            name.className = 'vp-modal-name';
            name.textContent = (song.artist ? song.artist + ' - ' : '') + song.title;
            const album = document.createElement('span');
            album.className = 'vp-modal-album';
            album.textContent = song.album || '';
            row.append(box, name, album);
            if (song.imported) {
              const tag = document.createElement('span');
              tag.className = 'vp-modal-tag';
              tag.textContent = '已导入';
              row.append(tag);
            }
            list.append(row);
          });
          selectAll.textContent = visible.every((song) => checked.has(song.key)) ? '取消全选' : '全选';
        };
        allBtn.addEventListener('click', () => { filter = 'all'; renderRows(); });
        newBtn.addEventListener('click', () => { filter = 'new'; renderRows(); });
        selectAll.addEventListener('click', () => {
          const visible = songs.filter((song) => filter === 'all' || !song.imported);
          const all = visible.every((song) => checked.has(song.key));
          visible.forEach((song) => { if (all) checked.delete(song.key); else checked.add(song.key); });
          renderRows();
        });
        const coverRow = document.createElement('div');
        coverRow.className = 'vp-modal-cover';
        const coverLabel = document.createElement('span');
        coverLabel.textContent = '封面';
        const coverBtn = document.createElement('button');
        coverBtn.type = 'button';
        coverBtn.textContent = '选择图片…';
        const coverPreview = document.createElement('img');
        coverPreview.className = 'vp-modal-cover-preview';
        coverPreview.style.display = 'none';
        const coverClear = document.createElement('button');
        coverClear.type = 'button';
        coverClear.textContent = '清除';
        coverClear.style.display = 'none';
        const coverFile = document.createElement('input');
        coverFile.type = 'file';
        coverFile.accept = 'image/*';
        coverFile.style.display = 'none';
        let coverDataUrl = '';
        coverBtn.addEventListener('click', () => coverFile.click());
        coverFile.addEventListener('change', () => {
          const file = coverFile.files && coverFile.files[0];
          if (!file) return;
          if (file.size > 8 * 1024 * 1024) { showPageNote('图片太大（上限 8MB）'); return; }
          const reader = new FileReader();
          reader.onload = () => {
            coverDataUrl = String(reader.result || '');
            coverPreview.src = coverDataUrl;
            coverPreview.style.display = 'block';
            coverClear.style.display = '';
          };
          reader.readAsDataURL(file);
        });
        coverClear.addEventListener('click', () => {
          coverDataUrl = '';
          coverPreview.removeAttribute('src');
          coverPreview.style.display = 'none';
          coverClear.style.display = 'none';
          coverFile.value = '';
        });
        coverRow.append(coverLabel, coverBtn, coverPreview, coverClear, coverFile);

        const foot = document.createElement('div');
        foot.className = 'vp-modal-foot';
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.placeholder = '专辑名';
        const albumOfFirst = overrides.albumName || (songs.find((song) => song.album) || {}).album || '我的专辑';
        nameInput.value = albumOfFirst;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = '取消';
        cancel.addEventListener('click', () => modal.remove());
        const confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = 'vp-modal-primary';
        confirm.textContent = '导入';
        confirm.addEventListener('click', () => {
          const keys = [...checked];
          if (!keys.length) { showPageNote('请先勾选要导入的歌曲'); return; }
          const albumName = (nameInput.value || '').trim() || albumOfFirst;
          modal.remove();
          void importCache('manual', { trackKeys: keys, albumName, coverKey: keys[0], coverDataUrl, targetDir: overrides.targetDir });
        });
        foot.append(nameInput, cancel, confirm);
        panel.append(head, tabs, list, coverRow, foot);
        modal.append(panel);
        wrap.append(modal);
        renderRows();
      };

      const importBtn = wrap.querySelector('.vp-local-import');
      if (importBtn) importBtn.addEventListener('click', () => {
        const rect = importBtn.getBoundingClientRect();
        importMenu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 300)) + 'px';
        importMenu.style.top = (rect.bottom + 6) + 'px';
        importMenu.classList.toggle('open');
      });
      const loadFolders = async () => {
        try {
          const res = await fetch('/vinyl-widget/local/folders', { cache: 'no-store' });
          const json = await res.json();
          localFolders = (json && json.folders) || [];
          renderFolders();
        } catch { /* ignore */ }
      };

      if (localAddBtn) {
        localAddBtn.addEventListener('click', () => {
          const value = (folderInput && folderInput.value ? folderInput.value : '').trim();
          if (!value) return;
          if (folderInput) folderInput.value = '';
          void postFolder('add', value);
        });
      }
      if (folderInput) {
        folderInput.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          localAddBtn && localAddBtn.click();
        });
      }

      if (albumLink) {
        albumLink.addEventListener('click', () => {
          const inPanel = (node) => node.closest('[class*="mp-"]') !== null;
          const btn = [...document.querySelectorAll('button, [role="button"]')].find((b) => inPanel(b)
            && /设置/.test((b.getAttribute('title') || '') + (b.getAttribute('aria-label') || '')));
          if (btn) { btn.click(); return; }
          albumLink.textContent = '音乐台 → 设置 → 音乐目录';
        });
      }

      /* ── 主刷新 ── */
      const refresh = () => {
        const playing = VinylCore.playing();
        disc.classList.toggle('spin', playing);
        arm.classList.toggle('lift', !playing);
        syncPlayLabel(playing);
        if (playRowBtn) playRowBtn.textContent = playing ? '暂停播放' : '播放';

        const speed = (() => { try { return localStorage.getItem('dsh-vinyl-widget:speed') || '33'; } catch { return '33'; } })();
        const speedIdx = Math.max(0, SPEED_ORDER.indexOf(SPEED_PRESETS[speed] ? speed : '33'));
        if (Number(speedInput.value) !== speedIdx) speedInput.value = String(speedIdx);
        rpmEl.textContent = SPEED_ORDER[speedIdx] + (speedIdx === 0 ? '⅓' : '') + ' RPM';
        disc.style.setProperty('--vp-spin', (SPEED_PRESETS[SPEED_ORDER[speedIdx]] || 2.4) + 's');

        const styleName = (() => { try { return localStorage.getItem('dsh-vinyl-widget:style') || 'vinyl'; } catch { return 'vinyl'; } })();
        stage.className = 'vp-stage style-' + styleName;
        const discImg = (() => { try { return localStorage.getItem('dsh-vinyl-widget:disc') || ''; } catch { return ''; } })();
        const bg = discImg ? 'url("' + discImg + '")' : '';
        if (disc.dataset.bg !== bg) {
          disc.dataset.bg = bg;
          disc.style.backgroundImage = bg;
          disc.style.backgroundSize = 'cover';
          disc.style.backgroundPosition = 'center';
        }
        stage.classList.toggle('has-disc', Boolean(discImg));
        stage.classList.toggle('no-arm', (() => { try { return localStorage.getItem('dsh-vinyl-widget:arm') === '0'; } catch { return false; } })());

        const chosen = (() => { try { return localStorage.getItem('dsh-vinyl-widget:label') || ''; } catch { return ''; } })();
        const sharedNow = VinylCore.track();
        const queueCover = (panelQueue.tracks[panelQueue.index] || {}).coverUrl || '';
        const autoCover = (sharedNow && sharedNow.cover) || queueCover;
        const cover = coverAuto ? (autoCover || chosen) : chosen;
        if (cover && labelImg.dataset.src !== cover) {
          labelImg.dataset.src = cover;
          labelImg.src = cover;
          labelImg.style.display = 'block';
        } else if (!cover && labelImg.dataset.src) {
          labelImg.dataset.src = '';
          labelImg.removeAttribute('src');
          labelImg.style.display = 'none';
        }
        stage.classList.toggle('has-cover', Boolean(cover));

        const sharedTrack = VinylCore.track();
        titleEl.textContent = (sharedTrack && sharedTrack.title) || '未在播放';
        artistEl.textContent = (sharedTrack && sharedTrack.artist) || '';
        markCurrentTrack();
        VinylCore.emit();
      };

      speedInput.addEventListener('input', () => {
        const key = SPEED_ORDER[Number(speedInput.value)] || '33';
        try { localStorage.setItem('dsh-vinyl-widget:speed', key); } catch { /* ignore */ }
        window.dispatchEvent(new CustomEvent('dsh-vinyl:config'));
        refresh();
      });

      wrap.addEventListener('click', (ev) => {
        const btn = ev.target.closest('button');
        if (!btn) return;
        const act = btn.dataset.act || '';
        if (!act) return;
        if (act === 'play') { VinylCore.toggle(); setTimeout(refresh, 80); return; }
        if (act === 'prev') { VinylCore.step(-1); setTimeout(refresh, 300); return; }
        if (act === 'next') { VinylCore.step(1); setTimeout(refresh, 300); }
      });

      /* 音乐台版本 */
      const loadPluginVersion = async () => {
        const node = wrap.querySelector('[data-plugin-ver]');
        if (!node) return;
        try {
          const res = await fetch('/vinyl-widget/version', { cache: 'no-store' });
          const json = await res.json();
          if (json && json.version) node.textContent = 'dsh-vinyl-widget v' + json.version;
        } catch { /* ignore */ }
      };

      const loadVersion = async () => {
        try {
          const res = await fetch('/vinyl-widget/music-version', { cache: 'no-store' });
          const json = await res.json();
          musicVer.textContent = json && json.ok ? 'v' + json.version + ' · 接口 ✓' : '未连接';
        } catch { musicVer.textContent = '未连接'; }
      };

      window.addEventListener('dsh-vinyl:config', refresh);
      const audioRefresh = () => refresh();
      for (const evt of ['play', 'pause', 'ended', 'loadedmetadata', 'seeking']) {
        document.addEventListener(evt, audioRefresh, true);
      }
      const timer = setInterval(refresh, 300);
      const queueTimer = setInterval(loadQueue, 1200);
      const lyricTimer = setInterval(lyricTick, 250);
      void loadQueue();
      void loadVersion();
      void loadPluginVersion();
      void loadAlbums();
      refresh();
      return () => {
        clearInterval(timer);
        clearInterval(queueTimer);
        clearInterval(lyricTimer);
        document.removeEventListener('pointerdown', closeFloatOnOutside, true);
        window.removeEventListener('dsh-vinyl:config', refresh);
        for (const evt of ['play', 'pause', 'ended', 'loadedmetadata', 'seeking']) {
          document.removeEventListener(evt, audioRefresh, true);
        }
        if (typeof disposeSettings === 'function') disposeSettings();
        try {
          if (fitObserver) fitObserver.disconnect();
          window.removeEventListener('resize', fitWrap);

        } catch { /* ignore */ }
      };
    }

    function VinylPage() {
      const ref = React.useRef(null);
      React.useEffect(() => {
        if (!ref.current) return undefined;
        return mountPanelPage(ref.current);
      }, []);
      return React.createElement('div', { ref });
    }

    function VinylIcon() {
      return React.createElement('svg', {
        width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7,
      }, [
        React.createElement('circle', { key: 'o', cx: 12, cy: 12, r: 9 }),
        React.createElement('circle', { key: 'i', cx: 12, cy: 12, r: 2.6 }),
      ]);
    }

    function registerPanel(ctx) {
      let done = false;
      let tries = 0;
      const attempt = () => {
        if (done) return;
        try {
          const slots = ctx && typeof ctx.get === 'function' ? ctx.get('slots') : undefined;
          if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
            if (tries++ < 20) setTimeout(attempt, 500);
            return;
          }
          slots.inject('sidebar.panellist', () => slots.register(
            { name: 'sidebar.panellist', id: 'vinyl', order: 30, label: () => '唱片' },
            VinylIcon,
          ));
          slots.inject('main', () => slots.register(
            { name: 'main', key: 'vinyl' },
            () => React.createElement(VinylPage),
          ));
          done = true;
        } catch {
          if (tries++ < 20) setTimeout(attempt, 500);
        }
      };
      attempt();
    }

    function SettingsSection() {
      const ref = React.useRef(null);
      React.useEffect(() => {
        ensureSettingsCss();
        if (!ref.current) return undefined;
        return mountSettings(ref.current);
      }, []);
      return React.createElement('div', { className: 'vw-set', ref });
    }

    function registerSettings(ctx) {
      let done = false;
      let tries = 0;
      const attempt = () => {
        if (done) return;
        try {
          const slots = ctx && typeof ctx.get === 'function' ? ctx.get('slots') : undefined;
          if (!slots || typeof slots.inject !== 'function' || typeof slots.register !== 'function') {
            if (tries++ < 20) setTimeout(attempt, 500);
            return;
          }
          slots.inject('settings.section', () => slots.register(
            { name: 'settings.section', id: 'dsh-vinyl-widget.settings', order: 70, label: '唱片' },
            () => React.createElement(SettingsSection),
          ));
          done = true;
        } catch {
          if (tries++ < 20) setTimeout(attempt, 500);
        }
      };
      attempt();
    }
    module.exports = { inject, apply };
    return module.exports;
  },
});
