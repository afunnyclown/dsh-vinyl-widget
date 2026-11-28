/**
 * dsh-vinyl-widget — host half.
 *
 * Serves the bundled style library and two small local helpers the settings
 * page uses to import a whole folder of images without a file dialog:
 *   GET /vinyl-widget/scan?dir=...   list image files in a directory
 *   GET /vinyl-widget/file?path=...  stream one image file
 */
import { readFileSync, writeFileSync, mkdirSync, statSync, createReadStream, readdirSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { addLocalAlbum, addLocalFolder, registerLocalLibrary, registerRoot, removeLocalAlbum, renameLocalAlbum, removeLocalTrack, setLocalAlbumCover } from './local-library.js';
import { importFromCache, listCacheSongs, resolveMusicPaths } from './cache-import.js';
import { fileURLToPath } from 'node:url';

const NAME = 'dsh-vinyl-widget';
const PREFIX = '/vinyl-widget';
const STYLE_DIR = join(dirname(fileURLToPath(import.meta.url)), 'styles');
const COVER_DIR = join(dirname(fileURLToPath(import.meta.url)), 'covers');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif',
};
const MAX_FILE = 25 * 1024 * 1024;
const MAX_LIST = 300;

export const name = NAME;
export const inject = ['webServer'];

function sendJson(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

export function apply(ctx) {
  const register = (path, handler) => ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path, handler }),
    `${NAME}: ${path}`,
  );

  let manifest = [];
  try {
    manifest = JSON.parse(readFileSync(join(STYLE_DIR, 'index.json'), 'utf8'));
  } catch {
    manifest = [];
  }

  register(`${PREFIX}/styles.json`, async (_req, res) => {
    sendJson(res, 200, (Array.isArray(manifest) ? manifest : []).map((s) => ({
      id: s.id,
      name: s.name,
      url: `${PREFIX}/styles/${s.file}`,
    })));
  });

  for (const style of Array.isArray(manifest) ? manifest : []) {
    if (!style || typeof style.file !== 'string' || !/^[a-z0-9._-]+$/i.test(style.file)) continue;
    const abs = join(STYLE_DIR, style.file);
    register(`${PREFIX}/styles/${style.file}`, async (_req, res) => {
      let size = 0;
      try { size = statSync(abs).size; } catch { sendJson(res, 404, { error: 'missing' }); return; }
      res.writeHead(200, {
        'content-type': style.file.endsWith('.png') ? 'image/png' : 'image/jpeg',
        'content-length': size,
        'cache-control': 'public, max-age=86400',
      });
      createReadStream(abs).pipe(res);
    });
  }

  let coversManifest = [];
  try {
    coversManifest = JSON.parse(readFileSync(join(COVER_DIR, 'index.json'), 'utf8'));
  } catch {
    coversManifest = [];
  }

  register(`${PREFIX}/covers.json`, async (_req, res) => {
    sendJson(res, 200, (Array.isArray(coversManifest) ? coversManifest : []).map((c) => ({
      id: c.id,
      name: c.name,
      url: `${PREFIX}/covers/${c.file}`,
    })));
  });

  for (const cover of Array.isArray(coversManifest) ? coversManifest : []) {
    if (!cover || typeof cover.file !== 'string' || !/^[a-z0-9._-]+$/i.test(cover.file)) continue;
    const abs = join(COVER_DIR, cover.file);
    register(`${PREFIX}/covers/${cover.file}`, async (_req, res) => {
      let size = 0;
      try { size = statSync(abs).size; } catch { sendJson(res, 404, { error: 'missing' }); return; }
      res.writeHead(200, {
        'content-type': cover.file.endsWith('.png') ? 'image/png' : 'image/jpeg',
        'content-length': size,
        'cache-control': 'public, max-age=86400',
      });
      createReadStream(abs).pipe(res);
    });
  }

  register(`${PREFIX}/music-version`, async (_req, res) => {
    const candidates = [];
    try {
      candidates.push(createRequire(import.meta.url).resolve('dsh-music-panel/package.json'));
    } catch { /* not resolvable from the plugin */ }
    const home = process.env.USERPROFILE || process.env.HOME || '';
    if (home) {
      const profiles = join(home, '.dsh', 'profiles');
      try {
        for (const name of readdirSync(profiles)) {
          candidates.push(join(profiles, name, 'node_modules', 'dsh-music-panel', 'package.json'));
        }
      } catch { /* no profiles */ }
    }
    for (const file of candidates) {
      try {
        const pkg = JSON.parse(readFileSync(file, 'utf8'));
        if (pkg && typeof pkg.version === 'string') {
          sendJson(res, 200, { ok: true, version: pkg.version, path: file });
          return;
        }
      } catch { /* try next */ }
    }
    sendJson(res, 200, { ok: false, version: null });
  });

  registerLocalLibrary(register, PREFIX);

  register(`${PREFIX}/local/remove-album`, async (req, res) => {
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return; }
    const body = await new Promise((resolvePromise) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; if (raw.length > 1e5) raw = raw.slice(0, 1e5); });
      req.on('end', () => { try { resolvePromise(raw ? JSON.parse(raw) : {}); } catch { resolvePromise({}); } });
      req.on('error', () => resolvePromise({}));
    });
    const dir = String(body && body.dir || '');
    if (!dir) { sendJson(res, 400, { ok: false, error: '缺少专辑目录' }); return; }
    const result = removeLocalAlbum(dir);
    sendJson(res, result.ok ? 200 : 400, result);
  });

  const readJsonBody = (req) => new Promise((resolvePromise) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; if (raw.length > 24e6) raw = raw.slice(0, 24e6); });
    req.on('end', () => { try { resolvePromise(raw ? JSON.parse(raw) : {}); } catch { resolvePromise({}); } });
    req.on('error', () => resolvePromise({}));
  });

  register(`${PREFIX}/local/rename-album`, async (req, res) => {
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return; }
    const body = await readJsonBody(req);
    const result = renameLocalAlbum(body && body.dir, body && body.name);
    sendJson(res, result.ok ? 200 : 400, result);
  });

  register(`${PREFIX}/local/album-cover`, async (req, res) => {
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return; }
    const body = await readJsonBody(req);
    const match = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/.exec(String(body && body.dataUrl || ''));
    if (!match) { sendJson(res, 400, { ok: false, error: '图片格式不支持' }); return; }
    const buffer = Buffer.from(match[1], 'base64');
    const result = setLocalAlbumCover(body && body.dir, buffer);
    sendJson(res, result.ok ? 200 : 400, result);
  });

  register(`${PREFIX}/local/remove-track`, async (req, res) => {
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return; }
    const body = await readJsonBody(req);
    const result = removeLocalTrack(body && body.path);
    sendJson(res, result.ok ? 200 : 400, result);
  });

  register(`${PREFIX}/local/cache-songs`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    let seen = {};
    if (url.searchParams.get('seen')) {
      try { seen = JSON.parse(url.searchParams.get('seen')); } catch { seen = {}; }
    }
    try {
      const result = listCacheSongs({ seen, targetDir: url.searchParams.get('targetDir') || undefined });
      sendJson(res, 200, {
        ok: true,
        cacheDir: result.cacheDir,
        songs: result.songs.map((row) => ({
          key: row.key,
          provider: row.provider,
          id: row.id,
          title: row.title,
          artist: row.artist,
          album: row.album,
          hasCover: row.hasCover,
          imported: Boolean(row.imported),
        })),
      });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error && error.message ? error.message : error) });
    }
  });

  register(`${PREFIX}/local/import-cache`, async (req, res) => {
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' }); return; }
    const body = await new Promise((resolvePromise) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; if (raw.length > 2e6) raw = raw.slice(0, 2e6); });
      req.on('end', () => {
        try { resolvePromise(raw ? JSON.parse(raw) : {}); } catch { resolvePromise({}); }
      });
      req.on('error', () => resolvePromise({}));
    });
    try {
      const result = importFromCache({
        mode: body && body.mode,
        targetDir: body && body.targetDir,
        seen: body && body.seen,
        trackKeys: body && body.trackKeys,
        albumName: body && body.albumName,
        coverKey: body && body.coverKey,
        coverDataUrl: body && body.coverDataUrl,
      });
      if (result && result.target && result.imported > 0) {
        try {
          registerRoot(result.target);
          for (const dir of Array.isArray(result.albumDirs) ? result.albumDirs : []) addLocalAlbum(dir);
        } catch { /* ignore */ }
      }
      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error && error.message ? error.message : error) });
    }
  });

  register(`${PREFIX}/version`, async (_req, res) => {
    try {
      const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'package.json'), 'utf8'));
      sendJson(res, 200, { ok: true, version: String(pkg.version || ''), name: String(pkg.name || '') });
    } catch {
      sendJson(res, 200, { ok: true, version: '', name: 'dsh-vinyl-widget' });
    }
  });

  const DEFAULT_COVER = new URL('./assets/default-cover.jpg', import.meta.url);
  register(`${PREFIX}/default-cover.jpg`, async (_req, res) => {
    try {
      const data = readFileSync(DEFAULT_COVER);
      res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': data.length, 'cache-control': 'public, max-age=86400' });
      res.end(data);
    } catch {
      sendJson(res, 404, { error: 'missing' });
    }
  });

  register(`${PREFIX}/scan`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const raw = String(url.searchParams.get('dir') || '').trim().replace(/^"|"$/g, '');
    if (!raw) return sendJson(res, 400, { ok: false, error: '缺少目录路径' });
    const dir = resolve(raw);
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: `读不到这个目录：${e && e.message ? e.message : e}` });
    }
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!IMAGE_EXT.has(ext)) continue;
      const abs = join(dir, entry.name);
      let size = 0;
      try { size = statSync(abs).size; } catch { continue; }
      if (size > MAX_FILE) continue;
      files.push({ name: entry.name, path: abs, size });
      if (files.length >= MAX_LIST) break;
    }
    files.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN', { numeric: true }));
    sendJson(res, 200, { ok: true, dir, total: files.length, files });
  });

  register(`${PREFIX}/file`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const raw = String(url.searchParams.get('path') || '').trim();
    if (!raw) return sendJson(res, 400, { ok: false, error: '缺少文件路径' });
    const abs = resolve(raw);
    const ext = extname(abs).toLowerCase();
    if (!IMAGE_EXT.has(ext)) return sendJson(res, 400, { ok: false, error: '只支持图片文件' });
    let size = 0;
    try { size = statSync(abs).size; } catch { return sendJson(res, 404, { ok: false, error: '文件不存在' }); }
    if (size > MAX_FILE) return sendJson(res, 413, { ok: false, error: '文件太大' });
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'content-length': size,
      'cache-control': 'no-store',
    });
    createReadStream(abs).pipe(res);
  });

  console.log(`[${NAME}] 已挂载 ${PREFIX}（样式 ${manifest.length} 个、封面 ${coversManifest.length} 个，支持目录导入）`);
}
