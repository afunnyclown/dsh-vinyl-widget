# dsh-vinyl-widget

[![GitHub](https://img.shields.io/badge/GitHub-afunnyclown%2Fdsh--vinyl--widget-24292f?logo=github)](https://github.com/afunnyclown/dsh-vinyl-widget)

给 DeepSeek Harness 挂一张**悬浮黑胶唱片**，并在侧边栏提供一页完整的「唱片」页面：
唱片画面、样式/封面库、**本地专辑库**、双播放队列、歌词字幕，全部在这一页里完成。

![悬浮唱片](docs/vinyl.png)

- 悬浮唱片可拖动、缩放（48–640px）、换碟面/标贴、开关唱臂，位置与尺寸都会记住；
- 侧边栏「唱片」页：歌词、唱片、设置、专辑四个区域，可拖动分隔条调整宽度；
- **本地音源**：不依赖音乐台也能导入自己的专辑文件夹并播放（自带扫描/封面/流式播放/歌词）；
- **双队列**：插件本地队列 + 音乐台队列，自动互斥（谁在放控制谁）；
- 支持深色/浅色主题、专辑拖拽排序、右键选曲、循环模式。

## 功能指引

### 1. 悬浮唱片

| 操作 | 效果 |
|---|---|
| 单击 | 播放 / 暂停（自动分辨当前在放的是本地还是音乐台） |
| 拖动 | 换位置（记住） |
| 滚轮 | 缩放 48–640px（记住） |
| 双击 | 回到右下角默认位置 |
| 右键 | 打开「唱片」页 |
| 悬停 | 显示当前曲名、歌手、歌词 |

悬浮唱片底部标题/歌词在本地播放时读本地曲目，在音乐台播放时读音乐台元数据；关掉「关联音乐插件」后只显示本地内容。

### 2. 侧边栏「唱片」页

```
歌词（大字，本地/音乐台自动切换）
┌ 唱片卡 ┐ ┌ 样式 01 / 封面 02 / 悬浮窗 03 ┐ ┌ 专辑 04 ┐
│ 唱片画面│ │ 样式库、封面库、文件夹导入     │ │ 文件夹行 │
│ 控制/转速│ │ 悬浮窗尺寸/位置/唱臂/歌词开关 │ │ 封面网格 │
└────────┘ └───────────────────────────────┘ │ 曲目列表 │
♪ 播放队列（专辑卡片，右键选曲）              └─────────┘
♪ 音乐台（音乐台当前队列）
```

- **拖分隔条**调整左栏 / 专辑栏宽度，宽度本地记忆；
- 专辑网格**滚轮滚动**、**拖动排序**（顺序本地记忆）；
- 点专辑一次 = 选中并展开曲目；再点一次 = 播放整张；
- 专辑卡片**右键** = 弹出曲目菜单，直接选曲播放；
- 底部「播放队列」显示本地专辑卡片；「音乐台」显示音乐台当前队列，右侧「清空」可直接清空音乐台队列（含失效的旧缓存项）。

### 3. 右上角 ⚙ 播放设置

| 项 | 说明 |
|---|---|
| **关联音乐插件** | 开 = 自动上线音乐台（读队列、同步歌词、控制播放）；关 = 硬断开：暂停音乐台、暂停并静音它的音频、隐藏音乐台区块与状态行 |
| **本地播放** | 顺序 / 列表循环 / 单曲循环（作用于本地播放器，并尽量同步给音乐台） |

### 4. 导入本地专辑

在「专辑 → 文件夹」填入**父目录**，点「添加」或回车：

```
D:\音乐库\
├─ 专辑 A\            ← 一个子文件夹 = 一张专辑
│  ├─ 01 - 歌名.flac
│  ├─ 02 - 歌名.flac
│  ├─ cover.jpg       ← 可选，没有就用内嵌封面，再没有用默认封面
│  └─ 01 - 歌名.lrc   ← 可选，每首歌同名歌词
└─ 专辑 B\
```

- 支持格式：`mp3 / flac / m4a / ogg / opus / wav / aac`；
- 递归子文件夹（最多 8 层、5000 首）；
- 专辑名取文件夹名，曲目按文件名自然排序；
- 文件夹列表保存在 `~/.dsh/vinyl-widget/config.json`，可点「移除」取消。

> 音乐台的内部缓存（audio/cover/歌词索引）现在统一放在 `<缓存目录>/.cache`（Windows 自动隐藏），用户目录只保留每首歌的文件夹与 `exports/`。
>
> 音乐台现在的在线缓存会**自动整理成每首歌一个文件夹**（`<cacheDir>/歌手 - 歌名/`），所以正常情况下播放完就已经是唱片插件可直接扫描的结构；「导入缓存」主要用于整理旧版缓存（`audio/<provider>/<id>`）。

### 4.1 从音乐台缓存导入

音乐台把「完整播放过」的在线歌曲缓存在缓存目录（设置 → 存储与备份）。唱片页「专辑 → 文件夹」旁的「导入缓存」可以：

- 读取音乐台缓存里的音频与封面；
- 用播放时记录的歌名/歌手/专辑（或音乐台歌词记录里的元数据）命名；
- **每首歌一个文件夹**：`歌手 - 歌名/歌手 - 歌名.ext` + `cover.jpg` + `歌手 - 歌名.lrc`；
- **默认直接导入到音乐台缓存目录**（和缓存同一个文件夹，采用「移动」而不是复制，不会占双份空间）；
- 也可以在文件夹输入框里填别的目标目录（跨盘时会退化为复制 + 删除源文件）；
- 导入后自动注册该目录并刷新专辑列表；导入时一并清理音乐台该条缓存的记账文件，缓存统计不会继续占体积。

只有带标题的缓存条目会被导入（没有元数据的跳过，避免用平台 id 当文件名）。

**与音乐台「批量导出歌词」的关系**：音乐台导出的是纯歌词，目录结构同样是「每首歌一个文件夹」（`<cacheDir>/exports/lyrics/歌手 - 歌名/歌手 - 歌名.lrc`）；缓存导入时优先使用这份已导出的歌词，其次才读内部歌词缓存。

**重复导入保护**（第二次点「导入缓存」不会产生副本）：

- 目标目录根部的 `.vinyl-import.json` 记录已导入的 `平台:id`；
- 已有的「专辑目录 + 歌名」签名会跳过，跨平台同曲（网易云/QQ 各缓存一份）也只导入一份；
- 文件大小与已有文件完全一致时同样视为重复。

### 5. 歌词

| 来源 | 说明 |
|---|---|
| 同名 `.lrc`（推荐） | 与音频同目录、同文件名，如 `01 - 歌名.lrc` |
| 内嵌歌词 | MP3 的 ID3 `USLT`、FLAC/OGG 的 `LYRICS`、M4A 的 `©lyr` |
| 音乐台歌词 | 播放音乐台曲目时走 `/music/lyrics/fetch` |

> 本地歌词必须有时间轴（`[00:12.30]歌词`）才会滚动；无时间轴的纯文本不会显示。

## 安装

### 方式 A：插件管理器

```
设置 → 插件 → 安装插件 → 填 https://github.com/afunnyclown/dsh-vinyl-widget
```

### 方式 B：本地目录

```bash
git clone https://github.com/afunnyclown/dsh-vinyl-widget.git
dsh plugin add "C:\path\to\dsh-vinyl-widget"
```

装完刷新页面（F5），侧边栏出现「唱片」即可。

> 依赖：DSH 0.2.x。**音乐台 `dsh-music-panel` 可选**——装了才能用「音乐台队列/在线歌词」；不装也能用本地专辑完整播放。

## 代码结构

```
dsh-vinyl-widget/
├─ package.json         插件清单（bundle patch + client 入口）
├─ cordis.patch.yml     插入宿主行 id: vinyl-widget
├─ index.js             宿主半区：静态资源 + 调用本地音源模块
├─ local-library.js     宿主半区：本地专辑扫描 / 封面 / 歌词 / Range 音频流
├─ client.js            浏览器半区：悬浮唱片 + 唱片页 + 本地播放器 + 双队列
├─ assets/
│  └─ default-cover.jpg 无封面时的默认专辑图
├─ styles/              内置碟面库（index.json + 图片）
├─ covers/              内置封面库（index.json + 图片）
├─ docs/                README 截图、设计说明、授权说明
└─ README.md / CHANGELOG.md / LICENSE
```

### 宿主路由（全部仅本机回环、只读）

| 路由 | 用途 |
|---|---|
| `GET /vinyl-widget/styles.json` · `/styles/<file>` | 内置碟面清单与图片 |
| `GET /vinyl-widget/covers.json` · `/covers/<file>` | 内置封面清单与图片 |
| `GET /vinyl-widget/scan?dir=` · `/file?path=` | 目录导入图片（不递归，单文件 ≤25MB） |
| `GET /vinyl-widget/music-version` | 音乐台版本探测 |
| `GET /vinyl-widget/local/folders` · `POST` | 本地专辑文件夹列表 / 增删 |
| `GET /vinyl-widget/local/library?refresh=1` | 扫描曲库（标题/歌手/专辑/时长/是否有封面） |
| `GET /vinyl-widget/local/cover?path=` | 内嵌封面 → 文件夹 `cover.jpg` 回退 |
| `GET /vinyl-widget/local/lyrics?path=` | 同名 `.lrc` → 内嵌歌词 |
| `GET /vinyl-widget/local/audio?path=` | 音频流，支持 Range（拖动进度） |
| `GET /vinyl-widget/default-cover.jpg` | 默认专辑封面 |

### 浏览器半区（client.js）分区

| 区段 | 职责 |
|---|---|
| 悬浮唱片 | 独立 shadow DOM；拖动/缩放/主题同步；播放/暂停；标题与歌词贴片 |
| 唱片页 | 歌词、四栏布局、分栏拖拽、主题切换、⚙ 设置弹层 |
| 样式/封面 | 复用内置设置组件，拆进中栏；IndexedDB 存图 |
| 本地播放器 | 隐藏 `<audio>`、`playLocal()`、循环模式、歌词加载、`mediaSession` |
| 双队列 | `localQueue/localIndex` 与 `panelQueue` 两条独立状态；专辑行 + 音乐台行 |
| 专辑区 | 文件夹配置、封面网格、曲目列表、右键菜单、拖拽排序 |
| 歌词引擎 | `parseLrc / loadLyricFor / loadLocalLyric / lyricTick`（250ms） |

### 状态与存储

| 存储 | 键 | 内容 |
|---|---|---|
| localStorage | `:size :style :label :disc :arm :speed :on :pos` | 悬浮唱片配置 |
| localStorage | `:covers :discs :coverDir :styleDir` | 图片库索引与导入路径 |
| localStorage | `:panelColsV6` | 分栏宽度 |
| localStorage | `:panelTheme` | 深色/浅色 |
| localStorage | `:linkPanel` | 是否关联音乐台 |
| localStorage | `:loopMode` | 本地循环模式 |
| localStorage | `:albumSelected :albumOrder` | 选中的专辑 / 专辑排序 |
| IndexedDB | `dsh-vinyl-widget` / `img` | 封面库、样式库图片本体 |
| 文件 | `~/.dsh/vinyl-widget/config.json` | 本地专辑文件夹列表 |

## 音源权限模型（重要）

本地播放器与音乐台是**两套独立音源**，用「音频所有权」隔离：

| 状态 | 谁拥有音频 | 页面标题/歌词 | 悬浮唱片 | 页面 ◀◀ ⏸ ▶▶ |
|---|---|---|---|---|
| `localOwns = true` | 插件本地 `<audio>` | 本地曲目 / 本地歌词 | 本地曲目 / 本地歌词 | 控制本地队列 |
| `localOwns = false` + 关联开 | 音乐台播放器 | 音乐台 `mediaSession` / 在线歌词 | 音乐台元数据 | 音乐台上一首/下一首 |
| 关联关 | 只允许本地 | 本地；无本地则空 | 只显示本地 | 本地 |

切换规则：

1. 点本地专辑/曲目 → 置 `localOwns`，暂停并静音音乐台（API + 面板暂停按钮 + 深度遍历 shadow/iframe 的 audio）；
2. 点「音乐台队列」或**点音乐台界面任意位置** → 交还所有权，取消静音，恢复音乐台；
3. 本地播放期间，音乐台的播放事件会被立即暂停（防止它自己续播抢音）；
4. 本地暂停后若音乐台开始播放 → 自动交还所有权，页面/悬浮窗改为显示音乐台内容；
5. 关掉「关联音乐插件」：暂停+静音音乐台、停止轮询、隐藏音乐台区块、悬浮唱片不再读写它的元数据。

## 数据与限制

- 播放控制：本地音源自带播放器；音乐台控制依赖 `window.__dshMusicPlayer`（或其界面按钮）；若音乐台运行在独立窗口，插件无法自动暂停，会提示手动处理；
- 本地曲库只读，不复制文件；删除源文件后列表会在下次刷新消失；移除文件夹会同时清掉不在目录内的本地队列；
- 歌词只做本地 `.lrc` / 内嵌与音乐台在线歌词，**不做在线匹配**；
- 内置碟面/封面图片为 PNGimg CC BY-NC 4.0（见 `docs/credits.md`），代码为 MIT；
- 目录导入不递归；单图 >512px 会压缩存储。

## 开发

维护与扩展说明见 [AGENTS.md](AGENTS.md)（架构、音源所有权、踩坑记录、验证流程）。


无构建步骤：改 `client.js` 后 F5 即可；改宿主（`index.js` / `local-library.js`）需要重启 DSH 或重挂插件。

```bash
node --check client.js
node --check index.js
node --check local-library.js
```

## License

MIT。内置图片素材授权见 `docs/credits.md`。
