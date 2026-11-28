# AGENTS.md

`dsh-vinyl-widget` — DeepSeek Harness（DSH）的悬浮黑胶唱片插件，附带一页完整的「唱片」页面（样式库、封面库、本地专辑、双队列、歌词）。

**AGENT 的任务**：帮助维护、修复、更新这个插件；改代码前先读本文件与 README。

---

## 边界

✅ **总是做**

- **改任何界面/交互前，先读本文件「音源所有权」与「踩坑」两节**：本地播放器与音乐台是两套音源，几乎所有“不同步/串台/切不了”的 bug 都出在这条边界上。
- **改完 `client.js` 必须 `node --check`**，并在本地用 mock harness 实际渲染确认（见「验证」），不要只靠肉眼读代码。
- **前端界面统一化（硬性规则）**：做前端界面时注重**形式与文字简洁**；相同或类似的功能必须使用**统一的视图形式与统一措辞**（例如两条队列的卡片尺寸、删除按钮位置与提示文字必须一致），不要为同一类操作发明两套外观。
- **每次改动都要留痕（硬性规则）**：
  1. 改完先验证，再立即 `git commit` 存一个保存点，message 用中文写清「改了什么、为什么」，方便随时 `git reset` / `git revert` 回退；
  2. 一个保存点只做一件事，不要把不相关的改动攒在一起；
  3. 同步更新说明文档：`README.md`（功能/路由/存储）、`AGENTS.md`（边界/架构/踩坑）、`CHANGELOG.md`（未发布条目）；文档没更新视为该改动未完成；
  4. 版本号与发布单独提交并打 tag，不混在功能提交里。
- **同步更新文档**：改路由/存储/功能时更新 README 的对应章节；改公开行为时更新 CHANGELOG。
- **改宿主（`index.js` / `local-library.js`）后要重挂插件**：`plugin_manager` 关闭再开启，或重启 DSH；只刷新页面不会加载新宿主代码。
- **改 `package.json` 的 `files` 时把所有运行必需文件列全**（`local-library.js`、`assets/` 曾漏过，会导致打包安装缺文件）。

🚫 **不要做**

- **不要在设置页重复放「唱片」分区**：所有设置只存在于侧边栏「唱片」页，设置页不注册 section。
- **不要出现「交互预览」「预览」字样**：右上角只有深色/浅色主题切换，这是用户明确要求。
- **不要提交 `node_modules/`**；依赖写进 `package.json` + `pnpm-lock.yaml`。
- **不要直接搬音乐台（AGPL-3.0）的代码**：本地音源用 MIT 的 `music-metadata` 自己实现；内置唱片/封面图片是 PNGimg CC BY-NC 4.0，只用于图片，授权见 `docs/credits.md`。
- **不要假设页面只挂载一次**：DSH 的 React 可能重复挂载，播放状态必须走单例（见下）。

---

## 命令

```bash
# 语法检查（没有构建步骤，client.js 直接加载）
node --check client.js
node --check index.js
node --check local-library.js

# 本地依赖（宿主扫描标签用）
pnpm install

# 打包内容自检（可选，验证 files 字段）
pnpm pack && tar -tzf dsh-vinyl-widget-*.tgz | head

# 安装到本机 DSH profile 后必须 F5；宿主改动需重启 DSH
```

---

## 架构

```text
index.js               Host 入口：静态资源、scan/file、music-version、挂载本地音源
local-library.js       Host 本地音源：文件夹配置、扫描、封面、歌词、Range 音频流
client.js              Client（浏览器）：悬浮唱片 + 唱片页 + 本地播放器 + 双队列 + 歌词
assets/default-cover.jpg   无封面时的默认专辑图
styles/ covers/        内置碟面/封面库（index.json + 图片）
docs/                  credits、设计说明
```

### Host 路由（全部仅 127.0.0.1、只读）

| 路由 | 说明 |
|---|---|
| `GET /vinyl-widget/styles.json`、`/styles/<file>` | 内置碟面 |
| `GET /vinyl-widget/covers.json`、`/covers/<file>` | 内置封面 |
| `GET /vinyl-widget/scan?dir=`、`/file?path=` | 目录导入图片（不递归、≤25MB） |
| `GET /vinyl-widget/music-version` | 探测音乐台版本 |
| `GET/POST /vinyl-widget/local/folders` | 本地专辑文件夹 增删查 |
| `GET /vinyl-widget/local/library?refresh=1` | 扫描曲库 |
| `GET /vinyl-widget/local/cover?path=` | 内嵌封面 → 同目录 cover.jpg 回退 |
| `GET /vinyl-widget/local/lyrics?path=` | 同名 .lrc → 内嵌歌词 |
| `GET /vinyl-widget/local/audio?path=` | 音频流（Range，可拖动进度） |
| `GET /vinyl-widget/default-cover.jpg` | 默认封面 |
| `POST /vinyl-widget/local/remove-album` | 从专辑列表隐藏（写 config.json 的 `hiddenAlbums`，不删磁盘） |
| `POST /vinyl-widget/local/rename-album` | 重命名专辑文件夹 |
| `POST /vinyl-widget/local/album-cover` | 覆盖专辑 `cover.jpg`（dataURL） |
| `POST /vinyl-widget/local/remove-track` | 删除专辑里的单个曲目文件（+同名 .lrc） |
| `POST /vinyl-widget/local/import-cache` | 从音乐台缓存导入（body: `{ targetDir?, seen }`） |

### Client 结构

```text
factory 作用域
├─ VinylCore            共享状态：playing / track / artwork / lyric / toggle / step
├─ LocalState           window 单例：owns / audio / queue / index / track / play
├─ apply(ctx)
│  ├─ 悬浮唱片（shadow DOM）：拖动、缩放、点击播放/暂停、歌词贴片
│  └─ 唱片页：歌词、四栏布局、专辑区、播放队列 + 音乐台队列
└─ registerPanel(ctx)   悬浮唱片的挂载逻辑
```

关键：`VinylCore` 与 `LocalState` 必须留在 **factory 作用域**（两者都被 `registerPanel` 和页面使用）；放进 `apply` 里会导致 `VinylCore is not defined`。

---

### 本地专辑约定（导入格式）

用户在「专辑 → 文件夹」填**父目录**；每个子文件夹 = 一张专辑：

```
D:\音乐库\
├─ 专辑 A\                 ← 专辑名 = 文件夹名
│  ├─ 01 - 歌名.flac        ← 曲目名默认取文件名/tag
│  ├─ 02 - 歌名.mp3
│  ├─ cover.jpg             ← 可选：文件夹封面
│  └─ 01 - 歌名.lrc         ← 可选：与音频同名的歌词
└─ 专辑 B\
```

| 项 | 规则 |
|---|---|
| 音频格式 | `.mp3 .flac .m4a .ogg .opus .wav .aac`（见 `local-library.js` 的 `AUDIO_EXT`） |
| 封面查找顺序 | ① 音频内嵌图 ② 同目录 `cover.jpg / cover.jpeg / cover.png / folder.jpg / folder.png / front.jpg` ③ `/vinyl-widget/default-cover.jpg` |
| 歌词查找顺序 | ① 同名 `.lrc`（其次 `.LRC` / `.txt`）② 内嵌歌词（ID3 USLT / FLAC LYRICS / M4A ©lyr） |
| 曲目排序 | 文件名自然排序（`01 -` 前缀最稳） |
| 扫描范围 | 递归子目录，最多 8 层、5000 个文件；目录变更后全量重扫 |
| 配置位置 | `~/.dsh/vinyl-widget/config.json`：`folders` 根目录 + `hiddenAlbums` 隐藏列表（× 只隐藏） |
| 路径安全 | 只允许访问 `folders` 内的文件，越权返回 403 |

> **缓存目录只是中间产物**：`audio/`、`cover/`、`exports/`、`lyrics/` 都可删除；导入后的歌曲文件夹（音频+封面+.lrc）已自包含。重复导入会为缺歌词的旧歌补写 .lrc。
>
> **缓存导入模式**：`POST /local/import-cache` 的 `mode` 为 `song | album | manual`。`song` 每首一个文件夹；`album` 按 album 元数据分组、曲目用 `NN - 歌名` 编号；`manual` 用 `trackKeys` + `albumName` 合并成一张专辑（顺序按 trackKeys）。预览接口 `GET /local/cache-songs`。
>
> **缓存导入结构**：**每首歌一个文件夹**，目录名 `歌手 - 歌名`（无歌手用歌名），音频/歌词同名；封面为文件夹内 `cover.jpg`；去重签名用的是这个目录名。
>
> **缓存导入是「移动」不是复制**：默认 `targetDir` = 音乐台 `cacheDir`，导入后删除 `audio/<provider>/<id>.json` 记账并把文件搬进专辑目录，返回 `inPlace:true`；跨盘时才复制+删除源文件。
>
> **缓存导入去重**：目标目录根部写 `.vinyl-import.json`（平台:id 清单），并用「专辑目录|歌名」签名与文件大小做二次去重；重复导入时 `imported=0, duplicates=N`。
>
> **缓存导入**：`cache-import.js` 读取音乐台 `settings.json` 的 `cacheDir`（默认 `<DSH_HOME>/music/cache`）、`lyric-states.json` 与 `lyrics/<sha1>.json`；没有标题的缓存条目会跳过。播放时 `loadQueue` 会把在线曲目元数据记到 `dsh-vinyl-widget:onlineSeen`（上限 400 条），导入时作为命名依据。
>
> **新增音频格式**：改 `local-library.js` 的 `AUDIO_EXT` 集合与 `MIME` 表（流接口按扩展名给 Content-Type），改完重挂插件。
>
> 注意区分：样式/封面库的「文件夹导入」是另一条路径——只扫**当前层**、`png/jpg/jpeg/webp/gif`、单文件 ≤25MB、最多 300 张，不递归。

## 音源所有权（最重要）

本地播放器与音乐台是两套独立音源，靠所有权隔离：

| 状态 | 页面标题/歌词 | 悬浮唱片 | 页面 ◀◀ ⏸ ▶▶ |
|---|---|---|---|
| `LocalState.owns = true` | 本地曲目 / 本地歌词 | 本地 | 本地队列 |
| 所有权为假 + 关联开 | 音乐台 `mediaSession` / 在线歌词 | 音乐台 | 音乐台 |
| 关联关 | 只允许本地 | 只显示本地 | 本地 |

规则：

1. `playLocal()` 置 `LocalState.owns = true`，并暂停/静音音乐台（API → 面板暂停按钮 → 深度遍历 shadow/iframe 的 audio）；
2. 350ms 后若音乐台仍 `playing`，调用 `setLeader(false)` 冻结；
3. 点「音乐台」队列、点音乐台界面、或本地暂停后音乐台开播 → 交还所有权并 `setLeader(true)`；
4. 本地播放期间，音乐台的播放事件会被立即暂停，防止抢音；
5. 关掉「关联音乐插件」：暂停+静音音乐台、停止轮询、隐藏音乐台区块。

⚠️ 改动这里必须同时检查：页面 `refresh()`、悬浮唱片 `paint()`、`toggle()/step()`、`loadQueue()`、歌词 tick、`localAudio` 的 ended 处理。

---

## 踩坑记录

### 1. 两个 UI 状态不同步

- 现象：悬浮唱片显示/控制与页面不一致。
- 原因：两套实现各自读 DOM / `mediaSession`；且页面可能重复挂载，拿到的是另一份 `localOwns/localAudio`。
- 做法：状态与操作全部走 `VinylCore` + `LocalState` 单例；两个 UI 只做渲染，禁止再各自维护播放判断。

### 2. 本地播放时音乐台歌词串台

- 原因：音乐台队列每 1.2s 同步一次，会调用 `loadLyricFor()` 把歌词源切回音乐台；悬浮窗还会读 `.mp-composer-lyrics` 的 DOM。
- 做法：`localOwns` 期间 `loadLyricFor` 直接 return；歌词源标记 `local`，没有 `.lrc` 时显示空，不回退 DOM。

### 3. 音乐台“静音了但还在播”

- 原因：面板音频可能在 shadow DOM / iframe，`document.querySelectorAll('audio')` 找不到；`pause()` 也可能被状态机恢复。
- 做法：`deepCollect()` 递归 shadow/iframe；API `pause()` + 界面暂停按钮 + 音频静音；仍不行则 `setLeader(false)`。

### 4. 页面高度/布局

- 页面是 `position: fixed` 锚定内容区，禁止整页滚动；
- `.vp-wrap` 是 flex column，`.vp-grid` 不能 `flex: 1 1 auto` 撑满（会把底部队列挤出屏幕）；用 `flex: 0 1 auto`；
- 三栏卡片等高；底部两行队列卡片尺寸必须一致（228px 宽、44px 封面、13px 曲名）。

### 5. 定时器与样式库闪烁

- 画廊重建前先比较内容签名，build-then-swap；不要每 900ms 无条件重建；
- 样式/封面库图片存 IndexedDB（上限各 100 张），localStorage 只存索引和当前选择。

### 6. 歌词

- 本地歌词只认同名 `.lrc` / 内嵌（ID3 USLT、FLAC LYRICS、M4A ©lyr）；
- 必须带时间轴才会滚动；纯文本不显示；
- 切回音乐台时要清空 `window.__dshVinylLyric` 并恢复面板歌词源。

### 7. 宿主改动

- 改 `index.js` / `local-library.js` 后 F5 无效，必须重挂插件或重启 DSH；
- `package.json` 的 `files` 必须包含 `local-library.js` 与 `assets/`。

---

## 验证

1. **语法**：三个 `node --check`；
2. **mock harness**：在临时目录写一个 HTML，mock `window.__dshMusicPlayer`、`fetch`、`React` 与 `__ModuleLoader__`，引入 `client.js`，用浏览器工具打开截图并看 console；
3. **真实环境**：F5 → 专辑栏加文件夹 → 播放 → 检查：
   - 音乐台是否停下（页面/悬浮均不串台）；
   - 标题、歌手、歌词是否来自本地；
   - ◀◀ ▶▶ 是否切本地队列；
   - 悬浮唱片点击是否暂停/继续本地；
4. **打包自检**：`pnpm pack` 后确认 `local-library.js`、`assets/` 在包里。

---

## 参考

- [README](README.md) — 功能、安装、代码结构、权限模型
- [CHANGELOG](CHANGELOG.md)
- [授权说明](docs/credits.md) — 内置图片为 CC BY-NC 4.0，代码 MIT
- 音乐台上游：https://github.com/Aliboder/dsh-music-panel （AGPL-3.0，仅通过公开 HTTP 接口集成，不复制其代码）
