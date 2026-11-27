# dsh-vinyl-widget

[![GitHub](https://img.shields.io/badge/GitHub-afunnyclown%2Fdsh--vinyl--widget-24292f?logo=github)](https://github.com/afunnyclown/dsh-vinyl-widget)

给 DeepSeek Harness 挂一张**悬浮黑胶唱片**：浮在界面最上层，跟着音乐台一起转，点一下就能播放 / 暂停。

![悬浮唱片](docs/vinyl.png)

- 可拖动、可缩放（48–640px），位置和尺寸都记住；
- 三种出厂碟面 + 自定义碟面，碟面库最多 100 套，支持填文件夹路径批量导入；
- 封面库最多 100 张（内置 6 张 + 自己导入），同样支持文件夹导入；
- 唱臂可开关，播放时落针、暂停时抬起；
- 设置页在**设置 → 唱片**，独立一栏，改动即时生效。

## 安装

> 路径随你放，**没有固定目录要求**。下面的 `<你的目录>` 换成自己 clone / 解压的位置即可。

### 方式 A：插件管理器（最简单）

```
设置 → 插件 → 安装插件
  ├─ 填 Git 地址： https://github.com/afunnyclown/dsh-vinyl-widget
  └─ 或选择本地目录（先按方式 B 把仓库弄到本地）
```

### 方式 B：git clone 到任意位置

```bash
git clone https://github.com/afunnyclown/dsh-vinyl-widget.git
```

然后在插件管理器里选这个目录；如果装了 `dsh` CLI，也可以直接：

```bash
# Windows
dsh plugin add "C:\Users\me\plugins\dsh-vinyl-widget"
# macOS / Linux
dsh plugin add "/Users/me/plugins/dsh-vinyl-widget"
```

### 方式 C：zip 解压

下载 Release 里的 `dsh-vinyl-widget-<version>.zip` → 解压到任意目录 → 插件管理器选该目录。

### 装完

刷新页面（F5），设置左侧出现「唱片」即为成功。

### 卸载

```bash
dsh plugin remove dsh-vinyl-widget
```

或在插件管理器里移除该 bundle。

> **依赖**：建议先安装音乐台 `dsh-music-panel`；没有它时唱片能显示、能换样式，但播放/歌词/队列不可用。

## 使用

### 悬浮唱片

| 操作 | 效果 |
|---|---|
| 单击 | 播放 / 暂停（驱动音乐台自己的播放器） |
| 拖动 | 换位置（记住） |
| 滚轮 | 缩放 48–640px（记住） |
| 双击 | 回到右下角默认位置 |
| 右键 | **直接打开设置 → 唱片**（尺寸、样式、封面、唱臂都在那里） |
| 悬停右上角 ☰ | 打开**播放队列**窗口：列出当前队列（封面/曲名/歌手/时长），点一行切歌 |
| 悬停 | 显示当前曲名与歌手 |

### 设置 → 唱片

页面按标题分六块：

| 分组 | 内容 |
|---|---|
| **启用** | 在界面显示（开关）、播放控制（播放/暂停）、音乐台状态（已连接 / 未检测到） |
| **大小** | 尺寸滑杆 48–640px，右侧数值胶囊 |
| **样式** | 碟面（黑胶 / 银盘 / 霓虹 / 自定义）、样式库、文件夹批量导入 |
| **封面** | 封面图（整张碟面图）、专辑封面（中心标贴）、封面库、文件夹批量导入 |
| **唱臂** | 显示唱臂开关 |

> 「启用」里还有「歌词」开关：开启后唱片下方显示当前曲名与音乐台正在唱的那句歌词（直接读音乐台的 `.mp-composer-lyrics`，与它同帧同步；音乐台关掉「作曲栏歌词」时这里只显示曲名）。
| **位置** | 回到右下角、重置全部 |

> 「封面图」和「专辑封面」是两件事：前者替换**整张碟面**（圆形裁切、随播放旋转），后者只换**中心标贴**；碟面图存在时会盖住标贴。

## 依赖

| 依赖 | 是否必需 | 说明 |
|---|---|---|
| DSH 0.2.x（含 `webServer` 服务） | 必需 | 宿主半区注册静态资源与目录读取接口 |
| **音乐台 `dsh-music-panel`** | 功能依赖 | 播放/暂停、当前歌曲、专辑封面都来自它 |
| React + `slots`（DSH 自带） | 必需 | 注册设置页分区 |

只装本插件也能用：唱片会显示、能换样式和封面，但点击不会控制播放（提示「先在音乐台里放一首」），也没有当前歌曲信息。设置页的「音乐台」行会显示是否检测到。

## 目录结构

```
dsh-vinyl-widget/
├─ package.json        插件清单（bundle patch + client 入口）
├─ cordis.patch.yml    插入宿主行 id: vinyl-widget
├─ index.js            宿主半区：静态资源、目录扫描、文件读取
├─ client.js           浏览器半区：悬浮唱片 + 设置页「唱片」
├─ styles/             内置碟面库
│  ├─ index.json       [{ id, name, file }]
│  └─ neon.png / cream.png / noir.png     1024×1024
├─ covers/             内置封面库
│  ├─ index.json       [{ id, name, file }]
│  └─ aurora.png / sunset.png / abyss.png / sakura.png / graphite.png / lime.png   512×512
├─ docs/vinyl.png      README 截图
├─ README.md / CHANGELOG.md / LICENSE
```

## 添加自己的内置样式 / 内置封面

两边是同一套机制，**不用改代码**：

1. 把图片放进对应目录（样式建议 1024×1024，封面 512×512；PNG/JPG/WebP）；
2. 在 `styles/index.json` 或 `covers/index.json` 里加一行：

   ```json
   { "id": "my-disc", "name": "我的碟面", "file": "my-disc.png" }
   ```

3. **重启 DSH**（清单在宿主启动时读取，刷新页面不够）。

约定：

- `file` 只允许 `[a-z0-9._-]`，不要用中文文件名；
- 内置项在界面上不能删除，用户上传的可以右键删除；
- 图片会算进插件体积，建议单张压到 300KB 以内。

## 批量导入（本机文件夹）

设置 → 唱片 → 样式库 / 封面库 下方的「文件夹」行：

- 填绝对路径（如 `D:\图片\碟面`），点「导入」；
- 扫描该目录**当前层**的 `png / jpg / jpeg / webp / gif`，单文件 ≤ 25MB，一次最多 300 个；
- 逐个压缩入库并显示进度；路径会记住；
- 两个库各自上限 100 张，到顶会提示。

## 数据与配置

**localStorage**（小配置）：

```
dsh-vinyl-widget:size / style / on / arm / pos    尺寸、样式、显示、唱臂、位置
dsh-vinyl-widget:label                            当前中心标贴（dataURL 或内置 URL）
dsh-vinyl-widget:disc                             当前碟面图（dataURL 或内置 URL）
dsh-vinyl-widget:covers / :discs                  两个库的 id 列表
dsh-vinyl-widget:coverDir / :styleDir             上次导入的文件夹路径
```

**IndexedDB**（`dsh-vinyl-widget` 库，`img` 表）：封面库与样式库的图片本体。旧版本存在 localStorage 里的 dataURL 会在首次加载时自动迁移。

## 宿主路由

| 路由 | 用途 |
|---|---|
| `GET /vinyl-widget/styles.json` | 内置样式清单 |
| `GET /vinyl-widget/styles/<file>` | 内置样式图片 |
| `GET /vinyl-widget/covers.json` | 内置封面清单 |
| `GET /vinyl-widget/covers/<file>` | 内置封面图片 |
| `GET /vinyl-widget/scan?dir=...` | 列出目录里的图片（目录导入用） |
| `GET /vinyl-widget/file?path=...` | 读取单张图片（目录导入用） |

全部只在 `127.0.0.1` 本机回环上，且只读。

## 限制

- 播放控制依赖音乐台；没装音乐台时只有展示功能；
- 目录导入不递归子文件夹；
- 碟面图 / 封面图只存在本机浏览器，不上传；
- 大图（>512px）会压缩后存储，极端情况下会有轻微模糊；
- 内置资源（styles/、covers/）随包发布，体积约 6MB。

## 版本守卫

设置页「启用 → 音乐台」会显示：`v0.47.1 · 接口 ✓ · 歌词 ✓`。音乐台版本变化时这里会标 `已升级⚠`，提示歌词/队列这类 DOM 依赖可能需要复核。

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。

## License

MIT

> 队列窗口的数据来自 `GET /music/state`；切歌是驱动音乐台自己的队列行（它的播放状态只存在于客户端，没有对外接口），所以队列面板没开时会先尝试替它打开。
