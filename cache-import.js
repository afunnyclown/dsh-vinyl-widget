/**
 * 从音乐台（dsh-music-panel）的媒体缓存导入歌曲。
 *
 * 音乐台把「完整播放过」的在线歌曲缓存在 `cacheDir`（默认 <DSH_HOME>/music/cache）：
 *   audio/<provider>/<id>.<ext>      音频
 *   audio/<provider>/<id>.json       缓存元数据（时长/质量，没有标题）
 *   cover/<provider>/<id>.<ext>      封面
 *
 * 缓存本身没有歌名/歌手，因此按优先级补元数据：
 *   1) 客户端传来的 seen 映射（播放时记录：onlineId -> title/artist/album）
 *   2) 音乐台的歌词记录 lyric-states.json 中的 matched 元数据
 *   3) 歌词缓存文件里的文本（只用于判断是否可写 .lrc）
 * 三者都没有标题时跳过该文件（避免用平台 id 当歌名）。
 *
 * 导入结果整理成普通专辑目录，再交给 local-library 扫描：
 *   <target>/<歌手或专辑>/01 - 歌名.<ext>
 *   <target>/<歌手或专辑>/cover.jpg
 *   <target>/<歌手或专辑>/01 - 歌名.lrc
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.m4a', '.ogg', '.opus', '.wav', '.aac']);
const COVER_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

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
  return cleaned === '' ? fallback : cleaned.slice(0, 80);
}

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

function seenIndex(seen) {
  const out = new Map();
  if (seen === null || typeof seen !== 'object') return out;
  for (const [key, value] of Object.entries(seen)) {
    if (value === null || typeof value !== 'object') continue;
    out.set(String(key), {
      title: String(value.title || '').trim(),
      artist: String(value.artist || '').trim(),
      album: String(value.album || '').trim(),
    });
  }
  return out;
}

/** 播放队列（playback.json）里的在线歌曲元数据：平台:id -> 标题/歌手/专辑。 */
function queueMeta(musicDir) {
  const out = new Map();
  const playback = readJson(join(musicDir, 'playback.json'));
  const queue = playback && Array.isArray(playback.queue) ? playback.queue : [];
  for (const item of queue) {
    if (!item || typeof item.path !== 'string' || !item.path.startsWith('online:')) continue;
    out.set(item.path, {
      title: String(item.title || '').trim(),
      artist: String(item.artist || '').trim(),
      album: String(item.album || '').trim(),
    });
  }
  return out;
}

function lyricMeta(musicDir) {
  const out = new Map();
  const parsed = readJson(join(musicDir, 'lyric-states.json'));
  const rows = parsed && parsed.tracks && typeof parsed.tracks === 'object' ? parsed.tracks : {};
  for (const [key, record] of Object.entries(rows)) {
    if (!key.startsWith('online:')) continue;
    const matched = record && record.matched;
    if (!matched || typeof matched !== 'object') continue;
    out.set(key, {
      title: String(matched.title || '').trim(),
      artist: String(matched.artist || '').trim(),
      album: String(matched.album || '').trim(),
    });
  }
  return out;
}

function lyricText(musicDir, key) {
  const payloadName = createHash('sha1').update(String(key)).digest('hex') + '.json';
  const payload = readJson(join(musicDir, 'lyrics', payloadName));
  if (!payload || typeof payload.text !== 'string') return '';
  const text = payload.text.trim();
  if (!text) return '';
  // 只导出带时间轴的 .lrc（其它格式如 yrc/krc 我们的解析器不认）。
  if (!/^\[\d{1,3}:\d{2}/m.test(text)) return '';
  return text;
}

/** 音乐台「批量导出歌词」的产物：<cacheDir>/exports/lyrics/<歌手 - 歌名>/<同名>.lrc */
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

/** 已导入的歌曲如果缺 .lrc，用缓存/导出补一份（不重复复制音频）。 */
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
  const dir = join(cacheDir, 'cover', provider);
  for (const ext of COVER_EXTS) {
    const file = join(dir, id + ext);
    if (existsSync(file)) return file;
  }
  return '';
}

const MANIFEST = '.vinyl-import.json';

function normalizeTitle(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').replace(/[\u3000]/g, ' ').trim();
}

function readManifest(targetRoot) {
  const parsed = readJson(join(targetRoot, MANIFEST));
  const rows = parsed && parsed.songs && typeof parsed.songs === 'object' ? parsed.songs : {};
  return { songs: rows };
}

function writeManifest(targetRoot, manifest) {
  try { writeFileSync(join(targetRoot, MANIFEST), JSON.stringify({ v: 1, songs: manifest.songs }, null, 2), 'utf8'); } catch { /* ignore */ }
}

/** 目标目录里已有的音频：key = 专辑目录|歌名，用于跨次导入去重。 */
function scanExisting(targetRoot) {
  const bySig = new Map();
  const bySize = new Map();
  const audioDirs = [];
  try {
    for (const dir of readdirSync(targetRoot, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      audioDirs.push({ name: dir.name, dir: join(targetRoot, dir.name) });
    }
  } catch { return { bySig, bySize, audioDirs }; }
  for (const group of audioDirs) {
    let entries = [];
    try { entries = readdirSync(group.dir, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isFile() || !AUDIO_EXTS.has(extname(entry.name).toLowerCase())) continue;
      const file = join(group.dir, entry.name);
      const stem = basename(entry.name, extname(entry.name)).replace(/^\d+\s*-\s*/, '');
      bySig.set(normalizeTitle(stem), file);
      bySig.set('folder|' + normalizeTitle(group.name), file);
      try {
        const size = statSync(file).size;
        if (!bySize.has(size)) bySize.set(size, file);
      } catch { /* ignore */ }
    }
  }
  return { bySig, bySize, audioDirs };
}

function naturalCompare(a, b) {
  return a.localeCompare(b, 'zh-Hans-CN', { numeric: true });
}

/**
 * @param {{ targetDir?: string, seen?: Record<string, {title?:string,artist?:string,album?:string}> }} [options]
 */
export function importFromCache(options = {}) {
  const { musicDir, cacheDir } = resolveMusicPaths();
  const audioRoot = join(cacheDir, 'audio');
  const fallbackTarget = join(homedir(), 'Music', 'vinyl-import');
  const targetRoot = resolve(expandHome(options.targetDir) || cacheDir || fallbackTarget);
  const sameRoot = resolve(targetRoot) === resolve(cacheDir);
  const seen = seenIndex(options.seen);
  const meta = lyricMeta(musicDir);
  const queued = queueMeta(musicDir);

  if (!existsSync(audioRoot)) {
    return { ok: true, target: targetRoot, imported: 0, skipped: 0, withCover: 0, withLyrics: 0, groups: 0, reason: '音乐台缓存为空' };
  }

  const rows = [];
  for (const provider of readdirSync(audioRoot, { withFileTypes: true })) {
    if (!provider.isDirectory()) continue;
    const providerDir = join(audioRoot, provider.name);
    for (const entry of readdirSync(providerDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = extname(entry.name).toLowerCase();
      if (!AUDIO_EXTS.has(ext)) continue;
      const id = basename(entry.name, extname(entry.name));
      const key = 'online:' + provider.name + ':' + id;
      const fromSeen = seen.get(key) || null;
      const fromQueue = queued.get(key) || null;
      const fromLyric = meta.get(key) || null;
      const title = (fromSeen && fromSeen.title) || (fromQueue && fromQueue.title) || (fromLyric && fromLyric.title) || '';
      if (!title) continue; // 没有歌名就跳过，避免把平台 id 当文件名
      const artist = (fromSeen && fromSeen.artist) || (fromQueue && fromQueue.artist) || (fromLyric && fromLyric.artist) || '';
      const album = (fromSeen && fromSeen.album) || (fromQueue && fromQueue.album) || (fromLyric && fromLyric.album) || '';
      rows.push({ provider: provider.name, id, file: join(providerDir, entry.name), ext, title, artist, album, key });
    }
  }

  rows.sort((a, b) => naturalCompare(a.artist + a.title, b.artist + b.title));

  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let withCover = 0;
  let withLyrics = 0;
  const groups = new Map();
  const manifest = readManifest(targetRoot);
  const existing = scanExisting(targetRoot);
  const groupCount = new Map();
  for (const group of existing.audioDirs) {
    let count = 0;
    try {
      for (const entry of readdirSync(group.dir)) {
        if (/^\d+\s*-\s*/.test(entry) && AUDIO_EXTS.has(extname(entry).toLowerCase())) count += 1;
      }
    } catch { /* ignore */ }
    groupCount.set(group.name, count);
  }

  for (const row of rows) {
    // 每首歌一个文件夹：<歌手 - 歌名>（没有歌手时用歌名）
    const songName = sanitizeName(row.artist ? row.artist + ' - ' + row.title : row.title, row.id);
    const groupName = songName;
    const groupDir = join(targetRoot, groupName);
    const songKey = row.provider + ':' + row.id;
    const signature = normalizeTitle(songName);

    // ① 之前导入过同一个平台 id（文件仍存在才算数，删掉后允许重新导入）
    const previous = manifest.songs[songKey];
    if (previous && previous.file && existsSync(previous.file)) {
      if (backfillLyric(previous.file, songName, cacheDir, musicDir, row.key)) withLyrics += 1;
      skipped += 1; duplicates += 1; continue;
    }
    if (previous) delete manifest.songs[songKey];
    // ② 目标目录里已有同名歌曲（不同编号或不同平台）
    if (existing.bySig.has(signature)) {
      if (backfillLyric(existing.bySig.get(signature), songName, cacheDir, musicDir, row.key)) withLyrics += 1;
      skipped += 1; duplicates += 1; continue;
    }
    // ③ 与已有文件内容大小完全一致（跨平台同曲的兜底）
    try {
      const size = statSync(row.file).size;
      if (existing.bySize.has(size)) { skipped += 1; duplicates += 1; continue; }
    } catch { /* ignore */ }

    mkdirSync(groupDir, { recursive: true });
    if (!groups.has(groupDir)) groups.set(groupDir, []);
    const list = groups.get(groupDir);
    let stem = songName;
    let dest = join(groupDir, stem + row.ext);
    let copy = 2;
    while (existsSync(dest)) {
      stem = songName + ' (' + copy + ')';
      dest = join(groupDir, stem + row.ext);
      copy += 1;
    }
    try {
      try { renameSync(row.file, dest); }
      catch { copyFileSync(row.file, dest); try { unlinkSync(row.file); } catch { /* ignore */ } }
      imported += 1;
      manifest.songs[songKey] = { file: dest, title: row.title, artist: row.artist, album: row.album, at: Date.now() };
      // 搬走后清掉音乐台这条缓存的记账，避免它继续占体积/被当成已完成缓存。
      try { unlinkSync(join(dirname(row.file), row.id + '.json')); } catch { /* ignore */ }
    } catch {
      skipped += 1;
      continue;
    }
    const trySize = (() => { try { return statSync(dest).size; } catch { return 0; } })();
    existing.bySig.set(signature, dest);
    if (trySize > 0) existing.bySize.set(trySize, dest);
    list.push(dest);

    // 封面：每个专辑目录一张 cover.jpg
    const coverFile = join(groupDir, 'cover.jpg');
    if (!existsSync(coverFile)) {
      const cover = findCover(cacheDir, row.provider, row.id);
      if (cover) {
        try {
          try { renameSync(cover, coverFile); }
          catch { copyFileSync(cover, coverFile); try { unlinkSync(cover); } catch { /* ignore */ } }
          withCover += 1;
        } catch { /* ignore */ }
      }
    }

    // 歌词：与音频同名的 .lrc
    const lrcDest = join(groupDir, basename(dest, row.ext) + '.lrc');
    if (!existsSync(lrcDest)) {
      const text = exportedLyric(cacheDir, songName) || lyricText(musicDir, row.key);
      if (text) {
        try { writeFileSync(lrcDest, text, 'utf8'); withLyrics += 1; } catch { /* ignore */ }
      }
    }
  }

  if (imported > 0) writeManifest(targetRoot, manifest);

  return {
    ok: true,
    target: targetRoot,
    imported,
    skipped,
    duplicates,
    withCover,
    withLyrics,
    groups: groups.size,
    cacheDir,
    inPlace: sameRoot,
  };
}
