/**
 * 从音乐台（dsh-music-panel）缓存导入歌曲。
 *
 * 音乐台把「完整播放过」的在线歌曲缓存在 `cacheDir`：
 *   .cache/audio/<provider>/<id>.<ext>   （旧版为 audio/<provider>/<id>.<ext>）
 *   .cache/cover/<provider>/<id>.<ext>
 * 缓存本身没有歌名/歌手，按优先级补元数据：
 *   1) 客户端 seen（播放时记录） 2) 播放队列 playback.json 3) 歌词记录
 * 没有标题的条目跳过。
 *
 * 三种导入模式：
 *   song   每首歌一个文件夹：<target>/<歌手 - 歌名>/
 *   album  按 album 元数据分组成专辑：<target>/<专辑>/01 - 歌名
 *   manual 用户选中若干首 + 指定专辑名：<target>/<专辑名>/01 - 歌名
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.aac']);
const COVER_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const MANIFEST = '.vinyl-import.json';

function dataHome() {
  const env = String(process.env.DSH_HOME || '').trim();
  return env ? resolve(env) : resolve(homedir(), '.dsh');
}

function expandHome(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw === '~') return homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) return join(homedir(), raw.slice(2));
  return raw;
}

export function resolveMusicPaths() {
  const musicDir = join(dataHome(), 'music');
  let cacheDir = join(musicDir, 'cache');
  try {
    const settings = JSON.parse(readFileSync(join(musicDir, 'settings.json'), 'utf8'));
    const custom = expandHome(settings && settings.cacheDir);
    if (custom) cacheDir = resolve(custom);
  } catch { /* keep default */ }
  return { musicDir, cacheDir };
}

function sanitizeName(value, fallback) {
  const cleaned = String(value || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned === '' ? fallback : cleaned.slice(0, 120);
}

function normalizeTitle(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').replace(/[\u3000]/g, ' ').trim();
}

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

function metaEntry(value) {
  return {
    title: String(value && value.title || '').trim(),
    artist: String(value && value.artist || '').trim(),
    album: String(value && value.album || '').trim(),
  };
}

function seenIndex(seen) {
  const out = new Map();
  if (seen === null || typeof seen !== 'object') return out;
  for (const [key, value] of Object.entries(seen)) {
    if (value && typeof value === 'object') out.set(String(key), metaEntry(value));
  }
  return out;
}

/** 播放队列（playback.json）：平台:id -> 元数据 + 队列顺序。 */
function queueIndex(musicDir) {
  const out = new Map();
  const playback = readJson(join(musicDir, 'playback.json'));
  const queue = playback && Array.isArray(playback.queue) ? playback.queue : [];
  queue.forEach((item, index) => {
    if (!item || typeof item.path !== 'string' || !item.path.startsWith('online:')) return;
    out.set(item.path, { ...metaEntry(item), order: index });
  });
  return out;
}

function lyricMeta(musicDir) {
  const out = new Map();
  const parsed = readJson(join(musicDir, 'lyric-states.json'));
  const rows = parsed && parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {};
  for (const [key, record] of Object.entries(rows)) {
    if (!key.startsWith('online:')) continue;
    const matched = record && record.matched;
    if (matched && typeof matched === 'object') out.set(key, metaEntry(matched));
  }
  return out;
}

function lyricText(musicDir, key) {
  const payloadName = createHash('sha1').update(String(key)).digest('hex') + '.json';
  const payload = readJson(join(musicDir, 'lyrics', payloadName));
  if (!payload || typeof payload.text !== 'string') return '';
  const text = payload.text.trim();
  if (!text || !/^\[\d{1,3}:\d{2}/m.test(text)) return '';
  return text;
}

/** 音乐台导出的歌词：<cacheDir>/exports/lyrics/<歌手 - 歌名>/<同名>.lrc */
function exportedLyric(cacheDir, songName) {
  const folder = join(cacheDir, 'exports', 'lyrics', songName);
  try {
    for (const file of readdirSync(folder)) {
      if (!/\.(lrc|LRC|txt)$/.test(file)) continue;
      const text = readFileSync(join(folder, file), 'utf8').trim();
      if (text) return text;
    }
  } catch { /* 没导出过 */ }
  return '';
}

function backfillLyric(existingFile, songName, cacheDir, musicDir, key) {
  if (!existingFile || !existsSync(existingFile)) return false;
  const ext = extname(existingFile);
  const lrc = join(dirname(existingFile), basename(existingFile, ext) + '.lrc');
  if (existsSync(lrc)) return false;
  const text = exportedLyric(cacheDir, songName) || lyricText(musicDir, key);
  if (!text) return false;
  try { writeFileSync(lrc, text, 'utf8'); return true; } catch { return false; }
}

function findCover(cacheDir, provider, id) {
  for (const base of [join(cacheDir, '.cache', 'cover'), join(cacheDir, 'cover')]) {
    const dir = join(base, provider);
    for (const ext of COVER_EXTS) {
      const file = join(dir, id + ext);
      if (existsSync(file)) return file;
    }
  }
  return '';
}

function readManifest(targetRoot) {
  const parsed = readJson(join(targetRoot, MANIFEST));
  return { songs: parsed && parsed.songs && typeof parsed.songs === 'object' ? parsed.songs : {} };
}

function writeManifest(targetRoot, manifest) {
  try { writeFileSync(join(targetRoot, MANIFEST), JSON.stringify({ v: 1, songs: manifest.songs }, null, 2), 'utf8'); } catch { /* ignore */ }
}

/** 目标目录已有音频：签名（歌名 / 专辑|歌名）+ 文件大小。 */
function scanExisting(targetRoot) {
  const bySig = new Map();
  const bySize = new Map();
  const dirs = [];
  try {
    for (const dir of readdirSync(targetRoot, { withFileTypes: true })) {
      if (dir.isDirectory() && !dir.name.startsWith('.')) dirs.push({ name: dir.name, dir: join(targetRoot, dir.name) });
    }
  } catch { return { bySig, bySize, dirs }; }
  for (const group of dirs) {
    let entries = [];
    try { entries = readdirSync(group.dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isFile() || !AUDIO_EXTS.has(extname(entry.name).toLowerCase())) continue;
      const file = join(group.dir, entry.name);
      const stem = basename(entry.name, extname(entry.name)).replace(/^\d+\s*-\s*/, '');
      const titleOnly = stem.includes(' - ') ? stem.split(' - ').pop() : stem;
      bySig.set(normalizeTitle(stem), file);
      bySig.set(normalizeTitle(titleOnly), file);
      bySig.set(normalizeTitle(group.name) + '|' + normalizeTitle(stem), file);
      bySig.set(normalizeTitle(group.name) + '|' + normalizeTitle(titleOnly), file);
      try {
        const size = statSync(file).size;
        if (!bySize.has(size)) bySize.set(size, file);
      } catch { /* ignore */ }
    }
  }
  return { bySig, bySize, dirs };
}

function naturalCompare(a, b) {
  return a.localeCompare(b, 'zh-Hans-CN', { numeric: true });
}

/** 扫描缓存，返回带元数据的候选曲目。 */
export function listCacheSongs(options = {}) {
  const { musicDir, cacheDir } = resolveMusicPaths();
  const targetRoot = resolve(expandHome(options.targetDir) || cacheDir);
  const manifest = readManifest(targetRoot);
  const seen = seenIndex(options.seen);
  const queued = queueIndex(musicDir);
  const lyric = lyricMeta(musicDir);
  const rows = [];
  for (const base of [join(cacheDir, '.cache', 'audio'), join(cacheDir, 'audio')]) {
    if (!existsSync(base)) continue;
    for (const provider of readdirSync(base, { withFileTypes: true })) {
      if (!provider.isDirectory()) continue;
      const providerDir = join(base, provider.name);
      let entries = [];
      try { entries = readdirSync(providerDir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = extname(entry.name).toLowerCase();
        if (!AUDIO_EXTS.has(ext)) continue;
        const id = basename(entry.name, extname(entry.name));
        const key = 'online:' + provider.name + ':' + id;
        const fromSeen = seen.get(key) || null;
        const fromQueue = queued.get(key) || null;
        const fromLyric = lyric.get(key) || null;
        const title = (fromSeen && fromSeen.title) || (fromQueue && fromQueue.title) || (fromLyric && fromLyric.title) || '';
        if (!title) continue;
        const artist = (fromSeen && fromSeen.artist) || (fromQueue && fromQueue.artist) || (fromLyric && fromLyric.artist) || '';
        const album = (fromSeen && fromSeen.album) || (fromQueue && fromQueue.album) || (fromLyric && fromLyric.album) || '';
        const order = fromQueue && Number.isFinite(fromQueue.order) ? fromQueue.order : 9999;
        const existing = manifest.songs[provider.name + ':' + id];
        const existingFile = existing && existing.file && existsSync(existing.file) ? existing.file : '';
        rows.push({
          provider: provider.name, id, key, file: join(providerDir, entry.name), ext, title, artist, album, order,
          hasCover: Boolean(findCover(cacheDir, provider.name, id)),
          imported: Boolean(existingFile),
          existingFile,
        });
      }
    }
  }
  // 已经导入过、缓存文件已不存在的歌也要能出现在列表里（标记为已导入）。
  const rowKeys = new Set(rows.map((row) => row.key));
  for (const [key, entry] of Object.entries(manifest.songs)) {
    if (rowKeys.has(key)) continue;
    if (!entry || !entry.file || !existsSync(entry.file)) continue;
    const parts = key.split(':');
    if (parts.length !== 2) continue;
    const provider = parts[0];
    const id = parts[1];
    rows.push({
      provider, id, key, file: '', ext: extname(entry.file), title: entry.title || '',
      artist: entry.artist || '', album: entry.album || '', order: 10000,
      hasCover: false, imported: true, existingFile: entry.file,
    });
  }
  rows.sort((a, b) => (a.order - b.order) || naturalCompare(a.artist + a.title, b.artist + b.title));
  return { cacheDir, musicDir, songs: rows };
}

/**
 * @param {{
 *   mode?: 'song'|'album'|'manual',
 *   targetDir?: string,
 *   seen?: Record<string, {title?:string,artist?:string,album?:string}>,
 *   trackKeys?: string[],
 *   albumName?: string,
 *   coverKey?: string,
 * }} [options]
 */
export function importFromCache(options = {}) {
  const mode = options.mode === 'album' ? 'album' : options.mode === 'manual' ? 'manual' : 'song';
  const musicPaths = resolveMusicPaths();
  const cacheDir = musicPaths.cacheDir;
  const musicDir = musicPaths.musicDir;
  const fallbackTarget = join(homedir(), 'Music', 'vinyl-import');
  const targetRoot = resolve(expandHome(options.targetDir) || cacheDir || fallbackTarget);
  const sameRoot = resolve(targetRoot) === resolve(cacheDir);
  const { songs: allRows } = listCacheSongs({ seen: options.seen, targetDir: targetRoot });

  let rows = allRows;
  if (mode === 'manual' && Array.isArray(options.trackKeys) && options.trackKeys.length > 0) {
    const wanted = new Set(options.trackKeys.map(String));
    rows = allRows.filter((row) => wanted.has(row.key));
    const order = new Map(options.trackKeys.map((key, index) => [String(key), index]));
    rows.sort((a, b) => (order.get(a.key) ?? 9999) - (order.get(b.key) ?? 9999));
  }

  if (rows.length === 0) {
    return { ok: true, target: targetRoot, imported: 0, skipped: 0, duplicates: 0, withCover: 0, withLyrics: 0, groups: 0, cacheDir, inPlace: sameRoot, reason: '没有可导入的缓存歌曲' };
  }

  const manifest = readManifest(targetRoot);
  const existing = scanExisting(targetRoot);
  const groupCount = new Map();
  for (const dir of existing.dirs) {
    let count = 0;
    try {
      count = readdirSync(dir.dir).filter((name) => /^\d+\s*-\s*/.test(name) && AUDIO_EXTS.has(extname(name).toLowerCase())).length;
    } catch { /* ignore */ }
    groupCount.set(dir.name, count);
  }

  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let withCover = 0;
  let withLyrics = 0;
  const writtenGroups = new Map();
  const coverUsed = new Set();

  /** 已导入到库里的歌曲：把现有文件挪进新专辑目录（A 方式整理）。 */
  const consumeExisting = (row, groupName, sequence) => {
    const src = row.existingFile;
    if (!src || !existsSync(src)) return false;
    const groupDir = join(targetRoot, groupName);
    if (dirname(src) === groupDir) return false;
    mkdirSync(groupDir, { recursive: true });
    const base = String(sequence).padStart(2, '0') + ' - ' + basename(src, extname(src));
    let dest = join(groupDir, base + extname(src));
    let copy = 2;
    while (existsSync(dest)) {
      dest = join(groupDir, base + ' (' + copy + ')' + extname(src));
      copy += 1;
    }
    try {
      try { renameSync(src, dest); }
      catch { copyFileSync(src, dest); try { unlinkSync(src); } catch { /* ignore */ } }
    } catch { return false; }
    const srcLrc = join(dirname(src), base + '.lrc');
    if (existsSync(srcLrc)) {
      try { renameSync(srcLrc, join(groupDir, basename(dest, extname(dest)) + '.lrc')); } catch { /* ignore */ }
    }
    manifest.songs[row.provider + ':' + row.id] = {
      ...(manifest.songs[row.provider + ':' + row.id] || {}),
      file: dest,
      title: row.title,
      artist: row.artist,
      album: row.album,
    };
    return true;
  };

  const consumeRow = (row, groupName, sequence, numbered = true, force = false) => {
    const songKey = row.provider + ':' + row.id;
    const previous = manifest.songs[songKey];
    if (!force && previous && previous.file && existsSync(previous.file)) {
      if (backfillLyric(previous.file, sanitizeName(row.artist ? row.artist + ' - ' + row.title : row.title, row.id), cacheDir, musicDir, row.key)) withLyrics += 1;
      skipped += 1; duplicates += 1; return null;
    }
    if (previous) delete manifest.songs[songKey];
    const baseTitle = sanitizeName(row.title, row.id);
    if (existing.bySig.has(normalizeTitle(groupName) + '|' + normalizeTitle(baseTitle))) {
      skipped += 1; duplicates += 1; return null;
    }
    if (!force && existing.bySig.has(normalizeTitle(baseTitle))) {
      if (backfillLyric(existing.bySig.get(normalizeTitle(baseTitle)), sanitizeName(row.artist ? row.artist + ' - ' + row.title : row.title, row.id), cacheDir, musicDir, row.key)) withLyrics += 1;
      skipped += 1; duplicates += 1; return null;
    }
    if (!force) {
      try {
        const size = statSync(row.file).size;
        if (existing.bySize.has(size)) { skipped += 1; duplicates += 1; return null; }
      } catch { /* ignore */ }
    }

    const groupDir = join(targetRoot, groupName);
    mkdirSync(groupDir, { recursive: true });
    const prefix = numbered ? String(sequence).padStart(2, '0') + ' - ' : '';
    let stem = prefix + baseTitle;
    let dest = join(groupDir, stem + row.ext);
    let copy = 2;
    while (existsSync(dest)) {
      stem = prefix + baseTitle + ' (' + copy + ')';
      dest = join(groupDir, stem + row.ext);
      copy += 1;
    }
    try {
      try { renameSync(row.file, dest); }
      catch { copyFileSync(row.file, dest); try { unlinkSync(row.file); } catch { /* ignore */ } }
    } catch {
      skipped += 1;
      return null;
    }
    imported += 1;
    manifest.songs[songKey] = { file: dest, title: row.title, artist: row.artist, album: row.album, at: Date.now() };
    try { unlinkSync(join(dirname(row.file), row.id + '.json')); } catch { /* ignore */ }
    const sizeNow = (() => { try { return statSync(dest).size; } catch { return 0; } })();
    existing.bySig.set(normalizeTitle(baseTitle), dest);
    existing.bySig.set(normalizeTitle(groupName) + '|' + normalizeTitle(baseTitle), dest);
    if (sizeNow > 0) existing.bySize.set(sizeNow, dest);

    const lrcDest = join(groupDir, basename(dest, row.ext) + '.lrc');
    if (!existsSync(lrcDest)) {
      const text = exportedLyric(cacheDir, sanitizeName(row.artist ? row.artist + ' - ' + row.title : row.title, row.id))
        || lyricText(musicDir, row.key);
      if (text) {
        try { writeFileSync(lrcDest, text, 'utf8'); withLyrics += 1; } catch { /* ignore */ }
      }
    }
    if (!writtenGroups.has(groupDir)) writtenGroups.set(groupDir, []);
    writtenGroups.get(groupDir).push(dest);
    return dest;
  };

  const placeCover = (groupName, candidateRows) => {
    const groupDir = join(targetRoot, groupName);
    const coverDest = join(groupDir, 'cover.jpg');
    if (existsSync(coverDest)) return;
    const preferred = options.coverKey ? candidateRows.find((row) => row.key === options.coverKey) : null;
    const ordered = preferred ? [preferred, ...candidateRows.filter((row) => row !== preferred)] : candidateRows;
    for (const row of ordered) {
      const cover = findCover(cacheDir, row.provider, row.id);
      if (!cover) continue;
      try {
        try { renameSync(cover, coverDest); }
        catch { copyFileSync(cover, coverDest); try { unlinkSync(cover); } catch { /* ignore */ } }
        withCover += 1;
        coverUsed.add(row.key);
        return;
      } catch { /* try next */ }
    }
  };

  if (mode === 'song') {
    for (const row of rows) {
      const songName = sanitizeName(row.artist ? row.artist + ' - ' + row.title : row.title, row.id);
      const next = (groupCount.get(songName) || 0) + 1;
      const dest = consumeRow(row, songName, 1, false);
      if (dest) {
        groupCount.set(songName, next);
        const coverDest = join(targetRoot, songName, 'cover.jpg');
        if (!existsSync(coverDest)) {
          const cover = findCover(cacheDir, row.provider, row.id);
          if (cover) {
            try {
              try { renameSync(cover, coverDest); }
              catch { copyFileSync(cover, coverDest); try { unlinkSync(cover); } catch { /* ignore */ } }
              withCover += 1;
            } catch { /* ignore */ }
          }
        }
      }
    }
  } else {
    const groups = new Map();
    if (mode === 'manual') {
      const name = sanitizeName(options.albumName, '未命名专辑');
      groups.set(name, rows);
    } else {
      for (const row of rows) {
        const name = sanitizeName(row.album || '未分类专辑', '未分类专辑');
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(row);
      }
    }
    for (const [groupName, groupRows] of groups) {
      if (mode === 'manual') {
        // 保持用户选择顺序；已在目标目录里的专辑接着编号。
      } else {
        groupRows.sort((a, b) => (a.order - b.order) || naturalCompare(a.title, b.title));
      }
      let sequence = (groupCount.get(groupName) || 0) + 1;
      const placed = [];
      for (const row of groupRows) {
        if (row.existingFile && existsSync(row.existingFile) && consumeExisting(row, groupName, sequence)) {
          imported += 1;
          sequence += 1;
          placed.push(row);
          const gdir = join(targetRoot, groupName);
          if (!writtenGroups.has(gdir)) writtenGroups.set(gdir, []);
          continue;
        }
        if (!existsSync(row.file)) {
          if (consumeExisting(row, groupName, sequence)) {
            imported += 1;
            sequence += 1;
            placed.push(row);
            const gdir = join(targetRoot, groupName);
            if (!writtenGroups.has(gdir)) writtenGroups.set(gdir, []);
          } else {
            skipped += 1;
          }
          continue;
        }
        const dest = consumeRow(row, groupName, sequence, true, mode === 'manual');
        if (dest) { sequence += 1; placed.push(row); }
      }
      if (placed.length > 0) placeCover(groupName, placed);
    }
  }

  // 手动创建专辑时可以用自定义封面（dataURL）覆盖。
  if (mode === 'manual' && typeof options.coverDataUrl === 'string' && options.coverDataUrl.startsWith('data:image/')) {
    const match = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/.exec(options.coverDataUrl);
    if (match) {
      try {
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 0 && buffer.length <= 12 * 1024 * 1024) {
          const albumName = sanitizeName(options.albumName, '未命名专辑');
          const dir = join(targetRoot, albumName);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'cover.jpg'), buffer);
          withCover += 1;
        }
      } catch { /* ignore */ }
    }
  }

  if (imported > 0 || withLyrics > 0) writeManifest(targetRoot, manifest);

  return {
    ok: true,
    target: targetRoot,
    imported,
    skipped,
    duplicates,
    withCover,
    withLyrics,
    groups: writtenGroups.size,
    cacheDir,
    inPlace: sameRoot,
    mode,
    albumDirs: [...writtenGroups.keys()],
  };
}
