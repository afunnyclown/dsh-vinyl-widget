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
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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

function findCover(cacheDir, provider, id) {
  const dir = join(cacheDir, 'cover', provider);
  for (const ext of COVER_EXTS) {
    const file = join(dir, id + ext);
    if (existsSync(file)) return file;
  }
  return '';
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
  const targetRoot = resolve(expandHome(options.targetDir) || join(homedir(), 'Music', 'vinyl-import'));
  const seen = seenIndex(options.seen);
  const meta = lyricMeta(musicDir);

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
      const fromLyric = meta.get(key) || null;
      const title = (fromSeen && fromSeen.title) || (fromLyric && fromLyric.title) || '';
      if (!title) continue; // 没有歌名就跳过，避免把平台 id 当文件名
      const artist = (fromSeen && fromSeen.artist) || (fromLyric && fromLyric.artist) || '';
      const album = (fromSeen && fromSeen.album) || (fromLyric && fromLyric.album) || '';
      rows.push({ provider: provider.name, id, file: join(providerDir, entry.name), ext, title, artist, album, key });
    }
  }

  rows.sort((a, b) => naturalCompare(a.artist + a.title, b.artist + b.title));

  let imported = 0;
  let skipped = 0;
  let withCover = 0;
  let withLyrics = 0;
  const groups = new Map();

  for (const row of rows) {
    const groupName = sanitizeName(row.album || row.artist || '在线缓存', '在线缓存');
    const groupDir = join(targetRoot, groupName);
    mkdirSync(groupDir, { recursive: true });
    if (!groups.has(groupDir)) groups.set(groupDir, []);
    const list = groups.get(groupDir);
    const index = list.length + 1;
    const stem = String(index).padStart(2, '0') + ' - ' + sanitizeName(row.title, row.id);
    let dest = join(groupDir, stem + row.ext);
    let copy = 2;
    while (existsSync(dest) && statSync(dest).size !== statSync(row.file).size) {
      dest = join(groupDir, stem + ' (' + copy + ')' + row.ext);
      copy += 1;
    }
    const existed = existsSync(dest);
    if (!existed) {
      try {
        copyFileSync(row.file, dest);
        imported += 1;
      } catch {
        skipped += 1;
        continue;
      }
    } else {
      skipped += 1;
    }
    list.push(dest);

    // 封面：每个专辑目录一张 cover.jpg
    const coverFile = join(groupDir, 'cover.jpg');
    if (!existsSync(coverFile)) {
      const cover = findCover(cacheDir, row.provider, row.id);
      if (cover) {
        try { copyFileSync(cover, coverFile); withCover += 1; } catch { /* ignore */ }
      }
    }

    // 歌词：与音频同名的 .lrc
    const lrcDest = join(groupDir, basename(dest, row.ext) + '.lrc');
    if (!existsSync(lrcDest)) {
      const text = lyricText(musicDir, row.key);
      if (text) {
        try { writeFileSync(lrcDest, text, 'utf8'); withLyrics += 1; } catch { /* ignore */ }
      }
    }
  }

  return {
    ok: true,
    target: targetRoot,
    imported,
    skipped,
    withCover,
    withLyrics,
    groups: groups.size,
    cacheDir,
  };
}
