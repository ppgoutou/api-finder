# API-Finder 品牌素材（粗腿 A）

这里是 API-Finder 标志的唯一来源。需要 logo、字标、图标、社交头像时直接用这里的文件，不要重新绘制，也不要用字体打出 "API-Finder" 来冒充字标。

总览图：`overview.png`

## 标志构成

- **图形**：两条粗圆腿在顶部合成一个实心 A，A 的横梁换成一颗星芒，代表 AI 生成。
- **字标**：自绘的粗重几何无衬线体，字距紧凑。
  - 只有 A 的两只脚在基线上切平。
  - d、e 等圆形字母保持完整圆弧，并略微超出基线（过冲）。
  - A 带横梁，Finder 的 i 点是星芒。
  - 全部是实心路径，不依赖任何字体。

## 颜色

| 名称 | HEX | RGB | 用途 |
|---|---|---|---|
| 夜墨 Ink | `#0B0F1F` | 11 15 31 | 浅色底上的默认颜色 |
| 品牌蓝 Blue | `#2563EB` | 37 99 235 | 网站、图标底色、强调 |
| 白 White | `#FFFFFF` | 255 255 255 | 深色底、视频画面、品牌蓝底 |

标志始终只用一种颜色，不加渐变、描边、阴影或发光。

唯一的例外是视频片尾卡：在夜墨底上用浅一点的蓝图形（`#3B82F6`）配白色字标，见 `service/watermark_assets/card.png`。其他地方不要混用两种颜色。

## 文件

| 路径 | 内容 |
|---|---|
| `svg/` | 主文件，每种都有 ink、white、blue 三色：<br>- `symbol`：图形<br>- `wordmark`：字标<br>- `horizontal`：横版组合<br>- `stacked`：竖版组合<br>另有 `symbol-small` / `symbol-small-blue`，是 32 px 以下用的小尺寸图形，星芒更大、腿更粗。 |
| `png/` | 横版和竖版组合的 PNG，宽 1600，透明底 |
| `icons/` | - favicon：`favicon.ico`、`favicon.svg`、16/32/48 PNG<br>- 移动端：`apple-touch-icon.png`、`icon-192.png`、`icon-512.png`、`maskable-512.png`<br>- App 图标、黑 / 白 / 单色 / 方形变体<br>- `site.webmanifest`、`head-snippet.html` |
| `social/` | 3D 风格社交头像，每个都有 SVG 源文件和 1024 PNG：<br>- `x-avatar`：X 头像，上传用 400<br>- `telegram-en-main`、`telegram-en-2`、`telegram-ru`、`telegram-support`：Telegram 头像，上传用 640 |

## 网站上用在哪里

| 位置 | 文件 |
|---|---|
| 页面里所有 logo 图片（`DEFAULT_LOGO`） | `web/public/api-finder-logo.png`（256 px 蓝色图形，透明底） |
| 浏览器标签图标 | `web/public/api-finder-favicon.ico`、`web/public/api-finder-icon.svg` |
| 主屏 / PWA 图标 | `web/public/apple-touch-icon.png`、`icon-192.png`、`icon-512.png`、`maskable-512.png`、`site.webmanifest` |
| 页头、页脚、登录页、手机菜单、控制台的站名 | React 组件 `ApiFinderWordmark`（`web/src/assets/custom/api-finder-wordmark.tsx`），通过 `SiteNameMark`（`web/src/components/site-name-mark.tsx`）使用，颜色跟随 `currentColor` |
| 视频水印 | `service/watermark_assets/brand.png`（角标，白色）、`card.png`（片尾卡） |
| 搜索引擎结构化数据 | `router/web_seo.go` 指向 `/api-finder-logo.png` |

旧的 `web/public/logo.png` 和 `favicon.ico` 也是新 logo，只是为外部链接保留。

**再换 logo 时要用新文件名**：Cloudflare 和浏览器会把静态图片缓存 7 天，同名文件替换后访客仍会看到旧图。

## 安全区与最小尺寸

- 四周至少留出一个星芒的高度，约为字标大写字母高度的 1/2。
- 横版组合最小 24 px 高（屏幕）或 8 mm 高（印刷）；再小只用图形。
- 图形最小 16 px；32 px 以下用 `symbol-small`。

## 允许的背景

- 白色、浅灰：用夜墨或品牌蓝。
- 夜墨、深色视频画面、品牌蓝：用白色。
- 画面较杂时，把标志放在画面较暗、较平的区域，不加底框。

## 不要这样用

- 不要拉伸、旋转、倾斜，不要改变图形和字标的大小比例与间距。
- 不要给字标换字体，不要把 i 点换成圆点。
- 片尾卡以外不要两种颜色混用，例如图形蓝、字标黑。
- 不要加渐变、阴影、描边或发光。社交头像的 3D 风格只用于头像。
