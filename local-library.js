/**
 * dsh-vinyl-widget — 独立本地音源（宿主半区）
 *
 * 扫描用户配置的专辑文件夹，读取标签/封面，并提供支持 Range 的音频流，
 * 让插件不依赖音乐台也能播放本地音乐。
 *
 * 配置：~/.dsh/vinyl-widget/config.json  { folders: string[] }
 */
import { createReadStream, readdirSync, rmSync, renameSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import { parseFile } from 'music-metadata';

const AUDIO_EXT = new Set(['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.aac']);
const CONFIG_DIR = join(homedir(), '.dsh', 'vinyl-widget');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');
const MAX_FILES = 5000;
const MAX_DEPTH = 8;

const MIME = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg', '.wav': 'audio/wav', '.aac': 'audio/aac',
};

let config = { folders: [], albums: [] };
let cache = new Map();       // path -> { stamp, track }
let scanCache = null;        // { stamp, tracks }
let coverCache = new Map();  // path -> { mime, data }

function loadConfig() {
  try {
    const raw = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
    config = {
      folders: Array.isArray(raw.folders) ? raw.folders.filter((f) => typeof f === 'string' && f) : [],
      hiddenAlbums: Array.isArray(raw.hiddenAlbums) ? raw.hiddenAlbums.filter((f) => typeof f === 'string' && f) : [],
    };
  } catch {
    config = { folders: [], hiddenAlbums: [] };
  }
}
function saveConfigRaw() {
  try {
    mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch { /* ignore */ }
}

function saveConfig() {
  try {
    mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch { /* ignore */ }
}
loadConfig();

function underFolders(p) {
  const abs = resolve(p);
  return config.folders.some((folder) => {
    const base = resolve(folder);
    return abs === base || abs.startsWith(base + sep);
  });
}

function walkFiles(folder) {
  const out = [];
  const stack = [{ dir: resolve(folder), depth: 0 }];
  while (stack.length && out.length < MAX_FILES) {
    const { dir, depth } = stack.pop();
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH) stack.push({ dir: abs, depth: depth + 1 });
      } else if (entry.isFile() && AUDIO_EXT.has(extname(entry.name).toLowerCase())) {
        out.push(abs);
        if (out.length >= MAX_FILES) break;
      }
    }
  }
  return out;
}

async function readTrack(file) {
  let stamp;
  try {
    const stat = statSync(file);
    stamp = `${stat.size}:${stat.mtimeMs}`;
  } catch { return null; }
  const hit = cache.get(file);
  if (hit && hit.stamp === stamp) return hit.track;
  let common = {};
  let format = {};
  try {
    const meta = await parseFile(file, { duration: true, skipCovers: false });
    common = meta.common || {};
    format = meta.format || {};
  } catch { /* unreadable tags: fall back to filename */ }
  const name = file.split(/[\\/]/).pop() || '';
  const dir = file.slice(0, file.length - name.length).replace(/[\\/]+$/, '');
  const folderCover = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.png', 'front.jpg']
    .some((cover) => existsSync(join(dir, cover)));
  const track = {
    path: file,
    title: common.title || name.replace(/\.[^.]+$/, ''),
    artist: common.artist || '',
    album: common.album || '',
    durationSec: Number(format.duration) || 0,
    hasCover: Boolean(common.picture && common.picture.length) || folderCover,
    dir,
  };
  cache.set(file, { stamp, track });
  return track;
}

async function scanAll() {
  const stamp = config.folders.map((f) => {
    try { const s = statSync(f); return `${f}:${s.mtimeMs}`; } catch { return `${f}:missing`; }
  }).join('|');
  if (scanCache && scanCache.stamp === stamp) return scanCache.tracks;
  const hidden = new Set((config.hiddenAlbums || []).map((dir) => resolve(dir)));
  const files = [];
  for (const folder of config.folders) {
    for (const file of walkFiles(folder)) {
      let skip = false;
      for (const dir of hidden) {
        if (resolve(file).startsWith(dir + sep)) { skip = true; break; }
      }
      if (!skip) files.push(file);
    }
  }
  const tracks = [];
  for (const file of files) {
    const track = await readTrack(file);
    if (track) tracks.push(track);
  }
  scanCache = { stamp, tracks };
  return tracks;
}

function sendJson(res, code, body) {
  const text = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; if (raw.length > 1e6) reject(new Error('too large')); });
    req.on('end', () => {
      try { resolvePromise(raw ? JSON.parse(raw) : {}); } catch (error) { reject(error); }
    });
    req.on('error', reject);
  });
}

/** 删除一个专辑文件夹（仅允许配置目录内的子目录）。 */
export function removeLocalAlbum(dir) {
  const abs = resolve(String(dir || ''));
  if (!abs) return { ok: false, error: '缺少专辑目录' };
  if (!underFolders(abs)) return { ok: false, error: '路径不在已配置的专辑目录内' };
  if (config.folders.some((folder) => resolve(folder) === abs)) return { ok: false, error: '不能移除根目录' };
  if (!Array.isArray(config.hiddenAlbums)) config.hiddenAlbums = [];
  if (!config.hiddenAlbums.some((item) => resolve(item) === abs)) config.hiddenAlbums.push(abs);
  saveConfig();
  cache.clear();
  scanCache = null;
  return { ok: true, dir: abs, removedFromList: true };
}

/** 把目录加入本地专辑列表（导入缓存后自动注册）。 */
/** 只登记根目录（不扫描子文件夹）。 */
export function registerRoot(folder) {
  const abs = resolve(String(folder || ''));
  if (!abs) return config.folders;
  try { if (!statSync(abs).isDirectory()) return config.folders; } catch { return config.folders; }
  if (!config.folders.includes(abs)) config.folders.push(abs);
  saveConfig();
  cache.clear();
  scanCache = null;
  return config.folders;
}

export function addLocalFolder(folder) {
  const abs = resolve(String(folder || ''));
  if (!abs) return config.folders;
  try { if (!statSync(abs).isDirectory()) return config.folders; } catch { return config.folders; }
  if (!config.folders.includes(abs)) config.folders.push(abs);
  config.hiddenAlbums = (config.hiddenAlbums || []).filter((dir) => !resolve(dir).startsWith(abs + sep));
  saveConfig();
  cache.clear();
  scanCache = null;
  return config.folders;
}

/** 直接登记一张专辑目录（导入缓存后调用）。 */
export function addLocalAlbum(dir) {
  const abs = resolve(String(dir || ''));
  if (!abs || !underFolders(abs)) return config.hiddenAlbums;
  try { if (!statSync(abs).isDirectory()) return config.hiddenAlbums; } catch { return config.hiddenAlbums; }
  config.hiddenAlbums = (config.hiddenAlbums || []).filter((item) => resolve(item) !== abs);
  saveConfig();
  cache.clear();
  scanCache = null;
  return config.hiddenAlbums;
}

/** 重命名专辑文件夹。 */
export function renameLocalAlbum(dir, name) {
  const abs = resolve(String(dir || ''));
  const safe = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  if (!abs || !safe) return { ok: false, error: '缺少名称' };
  if (!underFolders(abs)) return { ok: false, error: '路径不在已配置的专辑目录内' };
  if (config.folders.some((folder) => resolve(folder) === abs)) return { ok: false, error: '根目录不能重命名' };
  try { if (!statSync(abs).isDirectory()) return { ok: false, error: '不是文件夹' }; } catch { return { ok: false, error: '文件夹不存在' }; }
  const target = join(dirname(abs), safe);
  if (resolve(target) === abs) return { ok: true, dir: abs };
  if (existsSync(target)) return { ok: false, error: '同名文件夹已存在' };
  try { renameSync(abs, target); } catch (error) { return { ok: false, error: String(error && error.message ? error.message : error) }; }
  config.hiddenAlbums = (config.hiddenAlbums || []).map((item) => (resolve(item) === abs ? target : item));
  saveConfig();
  cache.clear();
  scanCache = null;
  return { ok: true, dir: target };
}

/** 覆盖专辑封面（cover.jpg）。 */
export function setLocalAlbumCover(dir, buffer) {
  const abs = resolve(String(dir || ''));
  if (!abs || !underFolders(abs)) return { ok: false, error: '路径不在已配置的专辑目录内' };
  try { if (!statSync(abs).isDirectory()) return { ok: false, error: '不是文件夹' }; } catch { return { ok: false, error: '文件夹不存在' }; }
  if (!buffer || buffer.length === 0 || buffer.length > 12 * 1024 * 1024) return { ok: false, error: '图片大小不合适' };
  try { writeFileSync(join(abs, 'cover.jpg'), buffer); } catch (error) { return { ok: false, error: String(error && error.message ? error.message : error) }; }
  coverCache.clear();
  cache.clear();
  scanCache = null;
  return { ok: true, dir: abs };
}

/** 删除专辑里的一个曲目文件（以及同名歌词）。 */
export function removeLocalTrack(file) {
  const abs = resolve(String(file || ''));
  if (!abs || !underFolders(abs)) return { ok: false, error: '路径不在已配置的专辑目录内' };
  if (!AUDIO_EXT.has(extname(abs).toLowerCase())) return { ok: false, error: '不是音频文件' };
  try { unlinkSync(abs); } catch (error) { return { ok: false, error: String(error && error.message ? error.message : error) }; }
  try { unlinkSync(abs.replace(/\.[^.]+$/, '.lrc')); } catch { /* ignore */ }
  cache.clear();
  scanCache = null;
  return { ok: true, file: abs };
}

export function registerLocalLibrary(register, prefix) {
  register(`${prefix}/local/folders`, async (req, res) => {
    if (req.method === 'POST') {
      let body;
      try { body = await readBody(req); } catch { sendJson(res, 400, { ok: false, error: 'BAD_JSON' }); return; }
      const action = body && body.action;
      const folder = String((body && body.folder) || '').trim();
      if (action === 'add') {
        if (!folder) { sendJson(res, 400, { ok: false, error: '缺少文件夹路径' }); return; }
        const abs = resolve(folder);
        try { if (!statSync(abs).isDirectory()) throw new Error('not a folder'); } catch {
          sendJson(res, 400, { ok: false, error: '这个路径不是文件夹，或不存在' });
          return;
        }
        addLocalFolder(abs);
      } else if (action === 'remove') {
        config.folders = config.folders.filter((f) => resolve(f) !== resolve(folder));
        saveConfig();
        cache.clear();
        scanCache = null;
      } else {
        sendJson(res, 400, { ok: false, error: 'action 必须是 add 或 remove' });
        return;
      }
      sendJson(res, 200, { ok: true, folders: config.folders });
      return;
    }
    sendJson(res, 200, { ok: true, folders: config.folders });
  });

  register(`${prefix}/local/library`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.searchParams.get('refresh') === '1') { cache.clear(); scanCache = null; }
    try {
      const tracks = await scanAll();
      sendJson(res, 200, { ok: true, folders: config.folders, total: tracks.length, tracks });
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error && error.message ? error.message : error) });
    }
  });

  register(`${prefix}/local/lyrics`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const target = String(url.searchParams.get('path') || '');
    if (!target || !underFolders(target)) { sendJson(res, 403, { ok: false, error: '路径不在已配置的专辑目录内' }); return; }
    let abs;
    try { abs = resolve(target); statSync(abs); } catch { sendJson(res, 404, { ok: false, error: '文件不存在' }); return; }
    const base = abs.replace(/.[^.]+$/, '');
    for (const ext of ['.lrc', '.LRC', '.txt']) {
      const file = base + ext;
      if (!existsSync(file)) continue;
      try {
        const text = readFileSync(file, 'utf8');
        sendJson(res, 200, { ok: true, source: 'lrc', lrc: text });
        return;
      } catch { /* try next */ }
    }
    try {
      const meta = await parseFile(abs, { duration: false, skipCovers: true });
      const raw = meta.common && meta.common.lyrics;
      const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
      const text = list
        .map((item) => (typeof item === 'string' ? item : item && typeof item.text === 'string' ? item.text : ''))
        .filter(Boolean)
        .join('\n');
      if (text) { sendJson(res, 200, { ok: true, source: 'embedded', lrc: text }); return; }
    } catch { /* ignore */ }
    sendJson(res, 200, { ok: true, source: 'none', lrc: '' });
  });

  register(`${prefix}/local/cover`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const target = String(url.searchParams.get('path') || '');
    if (!target || !underFolders(target)) { sendJson(res, 403, { ok: false, error: '路径不在已配置的专辑目录内' }); return; }
    let abs;
    try { abs = resolve(target); statSync(abs); } catch { sendJson(res, 404, { ok: false, error: '文件不存在' }); return; }
    const hit = coverCache.get(abs);
    if (hit) {
      res.writeHead(200, { 'content-type': hit.mime, 'content-length': hit.data.length, 'cache-control': 'public, max-age=86400' });
      res.end(hit.data);
      return;
    }
    try {
      const meta = await parseFile(abs, { duration: false, skipCovers: false });
      const pic = meta.common && Array.isArray(meta.common.picture) ? meta.common.picture[0] : null;
      if (!pic) {
        const dir = dirname(abs);
        const fallback = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.png', 'front.jpg']
          .map((name) => join(dir, name))
          .find((file) => existsSync(file));
        if (!fallback) { sendJson(res, 404, { ok: false, error: '没有封面' }); return; }
        const ext = extname(fallback).toLowerCase();
        const entry = {
          mime: ext === '.png' ? 'image/png' : 'image/jpeg',
          data: readFileSync(fallback),
        };
        coverCache.set(abs, entry);
        res.writeHead(200, { 'content-type': entry.mime, 'content-length': entry.data.length, 'cache-control': 'public, max-age=86400' });
        res.end(entry.data);
        return;
      }
      const entry = { mime: pic.format || 'image/jpeg', data: Buffer.from(pic.data) };
      coverCache.set(abs, entry);
      res.writeHead(200, { 'content-type': entry.mime, 'content-length': entry.data.length, 'cache-control': 'public, max-age=86400' });
      res.end(entry.data);
    } catch {
      sendJson(res, 500, { ok: false, error: '读取封面失败' });
    }
  });

  register(`${prefix}/local/audio`, async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const target = String(url.searchParams.get('path') || '');
    if (!target || !underFolders(target)) { sendJson(res, 403, { ok: false, error: '路径不在已配置的专辑目录内' }); return; }
    let abs;
    let size;
    try {
      abs = resolve(target);
      size = statSync(abs).size;
    } catch { sendJson(res, 404, { ok: false, error: '文件不存在' }); return; }
    const ext = extname(abs).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const range = req.headers.range;
    if (typeof range === 'string' && /^bytes=/.test(range)) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      let start = match && match[1] ? Number(match[1]) : 0;
      let end = match && match[2] ? Number(match[2]) : size - 1;
      if (!Number.isFinite(start) || start < 0) start = 0;
      if (!Number.isFinite(end) || end >= size) end = size - 1;
      if (start > end) {
        res.writeHead(416, { 'content-range': `bytes */${size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'content-type': type,
        'content-length': end - start + 1,
        'content-range': `bytes ${start}-${end}/${size}`,
        'accept-ranges': 'bytes',
        'cache-control': 'no-store',
      });
      createReadStream(abs, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, {
      'content-type': type,
      'content-length': size,
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
    });
    createReadStream(abs).pipe(res);
  });
}
