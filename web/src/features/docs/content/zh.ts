/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { DocContent } from '../types'
import { DOC_SAMPLES } from './samples'

export const ZH_DOCS: DocContent = {
  title: 'API 开发文档',
  intro:
    '通过兼容 OpenAI 的接口调用 Seedance、HappyWan、Gemini Omni 视频生成模型，GPT Image、Nano Banana、Seedream 等图片生成模型，以及文本对话模型：视频用提交任务、查询进度、下载视频三个接口完成，图片和对话一次请求直接返回。',
  groups: [
    {
      title: '开始使用',
      sections: ['overview', 'quickstart', 'authentication'],
    },
    {
      title: '视频生成',
      sections: [
        'models',
        'create',
        'media',
        'official',
        'query',
        'download',
        'examples',
      ],
    },
    { title: '图片与对话', sections: ['images', 'chat'] },
    { title: '参考', sections: ['billing', 'errors', 'faq', 'support'] },
  ],
  productsChapter: {
    none: '没有',
    square: ['模型广场', '标准模型页'],
    section: {
      id: 'products',
      title: '两种产品怎么付款',
      blocks: [
        {
          type: 'markdown',
          text: `用同一个 API 密钥。扣余额还是扣视频卡，由请求里的 \`model\` 决定，请求写法完全相同。

| 产品 | 怎么付款 | 不够时 |
| --- | --- | --- |
| [标准模型](/pricing) | 扣余额，按用量计费 | 请求会被拒绝，不会改扣视频卡 |
| [畅玩视频卡](/video-cards) | 扣视频卡，按分辨率扣张数，时长不影响 | 请求会被拒绝，不会改扣余额 |

### 同名模型的调用名

同一个模型可能两种产品都有，用 \`model\` 区分。畅玩视频卡的模型会更换，下表是现在能用的：

| 模型 | 标准模型（扣余额） | 畅玩视频卡（扣视频卡） |
| --- | --- | --- |
{{CARD_MODEL_NAMES}}`,
        },
        {
          type: 'code',
          label: '视频卡不够时的返回（HTTP 403）',
          code: DOC_SAMPLES.cardsErrorResponse,
        },
        {
          type: 'markdown',
          text: `- 购买、加送和兑换得到的视频卡可以用于 API；网站赠送的「仅限网站」视频卡不能用于 API；
- 没有可用于 API 的视频卡时，\`GET /v1/models\` 不会返回畅玩视频卡的模型；
- 任务失败会自动退回视频卡。`,
        },
      ],
    },
  },
  sections: [
    {
      id: 'overview',
      title: '概览',
      blocks: [
        {
          type: 'markdown',
          text: `**接口地址（Base URL）**：\`{{BASE_URL}}\`

| 接口 | 用途 |
| --- | --- |
| \`POST /v1/videos\` | 提交视频生成任务 |
| \`GET /v1/videos/{id}\` | 查询视频任务状态 |
| \`GET /v1/videos/{id}/content\` | 下载视频 |
| \`POST /v1/images/generations\` | 生成图片（同步返回） |
| \`POST /v1/images/edits\` | 上传参考图文件生成图片（部分模型） |
| \`POST /v1/chat/completions\` | 文本对话 |

视频生成是异步任务：先提交任务拿到任务 ID，再轮询任务状态，完成后下载视频。图片生成和文本对话是同步接口，一次请求直接返回结果。

各模型支持的分辨率、时长和计费方式不同，见下方「选择模型」「图片生成」和「文本对话」；最新规格和实时价格以 [模型广场](/pricing) 中的模型说明为准。`,
        },
      ],
    },
    {
      id: 'quickstart',
      title: '快速开始',
      blocks: [
        {
          type: 'markdown',
          text: `1. [注册账号](/sign-up)并登录；
2. 在控制台「钱包」页面充值；
3. 在「API 密钥」页面创建密钥（以 \`sk-\` 开头）；
4. 依次调用下面三个接口：提交任务 → 查询状态 → 下载视频。`,
        },
        { type: 'code', label: '1. 提交任务', code: DOC_SAMPLES.quickCreate },
        { type: 'code', label: '2. 查询状态', code: DOC_SAMPLES.quickQuery },
        { type: 'code', label: '3. 下载视频', code: DOC_SAMPLES.quickDownload },
      ],
    },
    {
      id: 'authentication',
      title: '鉴权',
      blocks: [
        {
          type: 'markdown',
          text: '所有请求都需要在请求头中携带 API 密钥：',
        },
        { type: 'code', label: 'HTTP header', code: DOC_SAMPLES.authHeader },
        {
          type: 'markdown',
          text: `- 请填写完整的密钥，不要省略 \`sk-\` 前缀；
- 密钥只放在服务端，不要写进网页或 App 的前端代码；
- 密钥泄露后，请立即在「API 密钥」页面删除并重新创建。`,
        },
      ],
    },
    {
      id: 'models',
      title: '选择模型',
      blocks: [
        {
          type: 'markdown',
          text: `所有视频模型的**请求参数写法完全相同**，见「创建任务」；官方模型的少量补充见「官方模型补充说明」。

| 模型 | 分辨率 | 时长 | 计费 |
| --- | --- | --- | --- |
| \`seedance-2.0-YH\` | 480p–1080p | 4–15 秒 | 按秒 |
| \`seedance-2.0-fast-YH\` | 480p–720p | 4–15 秒 | 按秒 |
| \`seedance-2.0-mini-YH\` | 480p–720p | 4–15 秒 | 按秒 |
| \`seedance-2.0-fast-deal-YH\` | 720p | 固定 15 秒 | 按条 |
| \`seedance-2.5-YH\` | 480p–1080p | 4–30 秒 | 按秒 |
| \`seedance-2.5-stable-YH\` | 480p–1080p | 4–30 秒 | 按秒 |
| \`seedance-2.5-flash-YH\` | 480p–720p | 4–30 秒 | 按秒 |
| \`seedance-2.5-deal2-YH\` | 480p–4K | 4–30 秒 | 按条（按分辨率定价） |
| \`seedance-2.5-tehui-SJ\` | 480p–4K | 4–30 秒 | 按条（按分辨率定价） |
| \`happywan-YH\` | 480p–1080p | 4–45 秒 | 按秒（含输入视频） |
| \`gemini-omni-1.2-flash-MF\` | 360p–4K | 3–15 秒 | 按条（各分辨率同价） |
| \`gemini-omni-1.2-flash-AM\` | 720p–1080p | 3–15 秒 | 按条（按分辨率定价） |
| \`kling-4.5-MF\` | 480p、1080p | 4–45 秒 | 按秒 |
| \`kling-4.5-mo-MF\` | 480p | 4–45 秒 | 按条 |
| \`magi-2-MF\` | 1080p | 4–30 秒 | 按条 |
| \`muse-video-2-MF\` | 720p | 4–20 秒 | 按条 |
| \`doubao-seedance-2-5-261111\` | 480p–1080p | 4–30 秒 | 按 token |

### 参考素材上限与首尾帧

| 模型 | 参考图 | 参考视频 | 参考音频 | 首尾帧 |
| --- | --- | --- | --- | --- |
| \`seedance-2.0-YH\` | 9 | 3 | 3 | 支持 |
| \`seedance-2.0-fast-YH\` | 9 | 3 | 3 | 支持 |
| \`seedance-2.0-mini-YH\` | 9 | 3 | 3 | 支持 |
| \`seedance-2.0-fast-deal-YH\` | 9 | 不支持 | 不支持 | 不支持 |
| \`seedance-2.5-YH\` | 30 | 10 | 10 | 支持 |
| \`seedance-2.5-stable-YH\` | 30 | 10 | 10 | 支持 |
| \`seedance-2.5-flash-YH\` | 10 | 5 | 5 | 支持 |
| \`seedance-2.5-deal2-YH\` | 30 | 不支持 | 10 | 支持 |
| \`seedance-2.5-tehui-SJ\` | 30 | 不支持 | 10 | 不支持 |
| \`happywan-YH\` | 50 | 10 | 10 | 不支持 |
| \`gemini-omni-1.2-flash-MF\` | 10 | 3 | 不支持 | 不支持 |
| \`gemini-omni-1.2-flash-AM\` | 1–3 张（必传） | 不支持 | 不支持 | 不支持 |
| \`kling-4.5-MF\` | 不支持 | 不支持 | 不支持 | 支持 |
| \`kling-4.5-mo-MF\` | 不支持 | 不支持 | 不支持 | 支持 |
| \`magi-2-MF\` | 10 | 不支持 | 5 | 不支持 |
| \`muse-video-2-MF\` | 20 | 5 | 5 | 不支持 |
| \`doubao-seedance-2-5-261111\` | 30 | 10 | 10 | 支持 |

- \`seedance-2.5-tehui-SJ\` 的参考音频需搭配至少 1 张参考图；
- \`gemini-omni-1.2-flash-AM\` 必须带 1–3 张参考图，不支持纯文字生成；
- 两个 Kling 4.5 模型只接受纯文字、首帧或首尾帧，不接受参考素材；\`kling-4.5-mo-MF\` 只生成 480p，\`kling-4.5-MF\` 不传 \`resolution\` 时生成 480p；
- \`magi-2-MF\`（MAGI-2）生成 1080p 有声视频，可只写提示词，也可带参考图和参考音频（合计最多 15 个），不支持首尾帧；
- \`muse-video-2-MF\`（Muse Video 2）生成 720p 有声视频，可只写提示词，也可带参考图、参考视频和参考音频（合计最多 30 个；每段参考视频 4–20 秒，参考视频合计不超过 20 秒，参考音频合计不超过 20 秒），不支持首尾帧。

### 怎么选

- **要长视频**：\`happywan-YH\` 和两个 Kling 4.5 模型单段最长 45 秒，Seedance 2.5 系列最长 30 秒；
- **按条计费**：\`seedance-2.0-fast-deal-YH\`、\`seedance-2.5-deal2-YH\`、\`seedance-2.5-tehui-SJ\`、\`kling-4.5-mo-MF\`、\`magi-2-MF\`、\`muse-video-2-MF\` 和两个 Gemini Omni 模型每条一个价，时长不影响价格；
- **要 4K**：\`seedance-2.5-deal2-YH\`、\`seedance-2.5-tehui-SJ\`、\`gemini-omni-1.2-flash-MF\`，\`resolution\` 传 \`4k\`；
- **\`happywan-YH\` 带参考视频**：计费秒数 = 参考视频总时长 + 输出时长，按同一个每秒单价计费；
- **要更快、更便宜**：选名字带 \`fast\`、\`mini\`、\`flash\` 的模型；
- **大量参考素材**：\`seedance-2.5-YH\`、\`seedance-2.5-stable-YH\`、\`doubao-seedance-2-5-261111\` 最多 30 张参考图、10 段参考视频、10 段参考音频；
- **官方模型**：\`doubao-seedance-2-5-261111\` 是字节跳动火山引擎线路，可生成有声视频。

### 画面比例

| 模型 | 可选比例 |
| --- | --- |
| \`seedance-2.0-YH\`、\`seedance-2.0-fast-YH\`、\`seedance-2.0-mini-YH\`、\`seedance-2.5-YH\` | \`16:9\`、\`9:16\`、\`1:1\`、\`4:3\`、\`3:4\`、\`21:9\`、\`9:21\` |
| \`seedance-2.0-fast-deal-YH\`、\`seedance-2.5-stable-YH\`、\`seedance-2.5-flash-YH\`、\`seedance-2.5-deal2-YH\`、\`happywan-YH\`、\`kling-4.5-MF\` | \`16:9\`、\`9:16\`、\`1:1\`、\`4:3\`、\`3:4\`、\`21:9\` |
| \`kling-4.5-mo-MF\` | \`16:9\`、\`9:16\`、\`1:1\`、\`4:3\`、\`3:4\`、\`21:9\`、\`auto\`（自动，不传时 \`16:9\`） |
| \`magi-2-MF\` | \`16:9\`、\`9:16\`、\`1:1\`、\`4:3\`、\`3:4\` |
| \`muse-video-2-MF\` | \`16:9\`、\`9:16\`、\`1:1\`、\`4:3\`、\`3:4\`、\`21:9\` |
| \`seedance-2.5-tehui-SJ\`、\`gemini-omni-1.2-flash-MF\`、\`gemini-omni-1.2-flash-AM\` | \`16:9\`、\`9:16\` |
| \`doubao-seedance-2-5-261111\` | \`21:9\`、\`16:9\`、\`4:3\`、\`1:1\`、\`3:4\`、\`9:16\`、\`adaptive\`（自适应） |`,
        },
      ],
    },
    {
      id: 'create',
      title: '创建任务',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/videos\`，请求体为 JSON（\`Content-Type: application/json\`）。下表适用于所有视频模型；官方模型的补充参数见「官方模型补充说明」。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| \`model\` | \`string\` | 是 | 模型名，见「选择模型」 |
| \`prompt\` | \`string\` | 是 | 视频描述，不能为空。长度上限因模型而异：默认 5000 个字符，Seedance 2.0 为 4000，Seedance 2.5 和 2.6 为 15000，HappyWan 和 Wan 3.0 Prime 为 20000。各模型的上限见 \`GET /api/pricing\` 返回的 \`prompt_max_length\` |
| \`seconds\` | \`integer\` | 建议 | 时长（秒），整数，需在模型支持的范围内；官方模型以外不传时为 5 秒（\`seedance-2.0-fast-deal-YH\` 固定 15 秒） |
| \`resolution\` | \`string\` | 建议 | \`360p\`、\`480p\`、\`720p\`、\`1080p\`、\`4k\`，需为模型支持的分辨率；官方模型以外不传时为 720p |
| \`ratio\` | \`string\` | 否 | 画面比例，如 \`16:9\`、\`9:16\`、\`1:1\`，可选值见「选择模型」；官方模型以外不传时为 \`16:9\` |
| \`images\` | \`string[]\` | 否 | 参考图片的公网 URL |
| \`videos\` | \`string[]\` | 否 | 参考视频的公网 URL |
| \`audios\` | \`string[]\` | 否 | 参考音频的公网 URL |
| \`first_image_url\` | \`string\` | 否 | 首帧图片的公网 URL |
| \`last_image_url\` | \`string\` | 否 | 尾帧图片的公网 URL，需与 \`first_image_url\` 一起使用 |

**每个任务生成 1 条视频**，不要传 \`n\`。表中未列出的参数不保证生效。

时长、分辨率超出模型范围或提示词过长时，提交会直接被拒绝，不会扣费。`,
        },
        {
          type: 'code',
          label: '示例：参考图生成竖屏视频',
          code: DOC_SAMPLES.createFull,
        },
        {
          type: 'markdown',
          text: '提交成功后返回任务信息，请保存 `id`，后续查询和下载都要用到：',
        },
        { type: 'code', label: '返回示例', code: DOC_SAMPLES.createResponse },
      ],
    },
    {
      id: 'media',
      title: '参考素材与首尾帧',
      blocks: [
        {
          type: 'markdown',
          text: `除纯文字生成外，有两种用法，**两种用法不能混用**：传了首尾帧就不要再传参考素材。

- **参考素材**：用 \`images\`、\`videos\`、\`audios\` 传入参考图、视频、音频，在提示词里描述它们如何出现在视频中；
- **首尾帧**：用 \`first_image_url\` 指定第一帧，可再用 \`last_image_url\` 指定最后一帧，模型生成中间的过渡。

\`seedance-2.0-fast-deal-YH\`、\`seedance-2.5-tehui-SJ\`、\`happywan-YH\` 和两个 Gemini Omni 模型不支持首尾帧，传了会直接报错（\`no_frames\`）；向不接受参考视频的模型传 \`videos\` 同样会被拒绝（\`no_reference_video\`）。各模型的支持情况见「选择模型」。

**素材要求**：所有素材都必须是公网可直接访问的 HTTP(S) 链接，不能是需要登录的地址或本地文件路径。素材数量上限见「选择模型」。`,
        },
        {
          type: 'code',
          label: '示例：首尾帧生成',
          code: DOC_SAMPLES.firstLastFrame,
        },
        {
          type: 'code',
          label: '示例：参考图 + 参考视频 + 参考音频',
          code: DOC_SAMPLES.referenceMedia,
        },
        {
          type: 'markdown',
          text: `### 提交较慢、繁忙与重发

- **提交较慢**：大多数提交几秒内就会返回。上游较慢时，约 30 秒后会先返回任务 ID，状态为 \`queued\`，任务会继续提交，用这个 ID 查询即可。客户端超时请至少设为 60 秒。
- **繁忙**：某个模型同时等待上游的任务过多时，请求会立即返回 HTTP 503，\`error.code\` 为 \`service_busy\`，并带 \`Retry-After\` 响应头（秒）。此时没有创建任务、没有扣费，按该时间后重新提交即可。
- **安全重发**：在请求头里加 \`Idempotency-Key\`，每个任务用一个唯一值，例如你自己的订单号。24 小时内用同一个 key 和相同请求体再次提交，会返回第一次创建的任务（响应头 \`Idempotent-Replayed: true\`），不会再创建、再扣费。同一个 key 换了请求体会返回 422 \`idempotency_key_reused\`；第一次请求仍在提交中时返回 409 \`idempotency_in_progress\`，并带 \`Retry-After\`。在创建任务之前就失败的请求（例如繁忙）会释放这个 key，可以用它重试。`,
        },
      ],
    },
    {
      id: 'official',
      title: '官方模型补充说明',
      blocks: [
        {
          type: 'markdown',
          text: `官方模型 \`doubao-seedance-2-5-261111\` 和其他模型使用同一套参数（见「创建任务」「参考素材与首尾帧」），另外支持：

| 参数 | 说明 |
| --- | --- |
| \`seconds\` | 除模型支持的时长外，也可传 \`-1\`，由模型自动选择时长；提交时按该模型最长时长预扣，完成后按实际用量结算 |
| \`metadata.generate_audio\` | 是否生成声音，默认生成；传 \`false\` 生成无声视频 |

- 参考音频可以单独使用，不必搭配参考图片或视频；
- 不传 \`resolution\` 时由模型选择，提交时按该模型最高 1080p 预扣，完成后按实际用量结算；
- 方舟（Ark）的其他原生参数可以放进 \`metadata\` 原样透传；\`metadata\` 里的 \`resolution\`、\`ratio\` 优先于顶层参数。`,
        },
        {
          type: 'code',
          label: '示例：1080p 无声视频',
          code: DOC_SAMPLES.officialText,
        },
        {
          type: 'code',
          label: '示例：参考图 + 参考视频 + 参考音频，时长由模型选择',
          code: DOC_SAMPLES.officialReference,
        },
      ],
    },
    {
      id: 'query',
      title: '查询任务',
      blocks: [
        {
          type: 'markdown',
          text: `\`GET /v1/videos/{id}\`，建议每 5 秒查询一次。只能查询自己账号创建的任务。

| 状态 \`status\` | 含义 | 处理 |
| --- | --- | --- |
| \`queued\` | 排队中 | 继续轮询 |
| \`in_progress\` | 生成中，\`progress\` 为进度百分比 | 继续轮询 |
| \`completed\` | 已完成 | 调用下载接口获取视频 |
| \`failed\` | 失败 | 停止轮询，查看 \`error.message\` 中的原因 |

任务也可能在提交时就直接返回 \`failed\`（例如内容未通过审核）。完成后 \`completed_at\` 为完成时间：`,
        },
        {
          type: 'code',
          label: '完成时的返回示例',
          code: DOC_SAMPLES.completedResponse,
        },
        {
          type: 'code',
          label: '失败时的返回示例',
          code: DOC_SAMPLES.failedResponse,
        },
      ],
    },
    {
      id: 'download',
      title: '下载视频',
      blocks: [
        {
          type: 'markdown',
          text: `\`GET /v1/videos/{id}/content\`，状态为 \`completed\` 后再请求，同样需要携带 API 密钥。

- 接口可能直接返回视频文件，也可能重定向到临时存储地址。用 cURL 时请加上 \`-L\` 跟随跳转；
- 不要把 API 密钥转发给临时存储地址（cURL、Python requests、Node.js fetch 跨域跳转时默认不会转发）；
- 临时地址会过期，请下载后自行保存视频文件。

下载较慢时可以用多连接分段下载：接口支持 \`Range\` 请求头，可以把文件分成几段同时下载，再拼回完整文件。建议不超过 8 条连接；如果慢在整条线路上，开多条连接也可能提速不明显。`,
        },
        {
          type: 'code',
          label: '多连接下载（需安装 aria2）',
          code: DOC_SAMPLES.multiConnectionDownload,
        },
      ],
    },
    {
      id: 'examples',
      title: '完整代码示例',
      blocks: [
        {
          type: 'markdown',
          text: '以下示例完成「提交 → 轮询 → 下载」全流程。运行前先设置环境变量 `API_KEY`；换模型只需修改 `model` 和对应的时长、分辨率。',
        },
        {
          type: 'code',
          label: 'Python（需安装 requests）',
          code: DOC_SAMPLES.python,
        },
        { type: 'code', label: 'Node.js', code: DOC_SAMPLES.node },
      ],
    },
    {
      id: 'images',
      title: '图片生成',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/images/generations\`，兼容 OpenAI Images 接口，支持文生图和带参考图的图生图。

| 模型 | 分辨率档位 | 参考图上限 | 说明 |
| --- | --- | --- | --- |
| \`gpt-image-2-MF\` | 1K / 2K / 4K | 9 | 可选 \`quality\`、\`background\` |
| \`gpt-image-2-eco-MF\` | 约 1K（固定） | 9 | 特价版，一口价 |
| \`gpt-image-2.5-flare-MF\` | 1080P / 2K / 4K（默认 2K） | 16 | 各分辨率同价 |
| \`gpt-image-2.5-sunburst-MF\` | 1080P / 2K / 4K（默认 2K） | 16 | 各分辨率同价 |
| \`gpt-image-2.6-MF\` | web / 1K / 2K / 4K | 9 | 可选 \`series\`（\`flare\` / \`sunburst\`）、\`quality\`、\`background\` |
| \`gpt-image-2.6-eco-MF\` | 约 1K（固定） | 9 | 特价版，一口价 |
| \`gpt-image-2.6-max-MF\` | 2K / 4K（默认 2K） | 16 | 固定最高画质，仅 \`16:9\`、\`9:16\`，约 2 分钟 |
| \`nanobanana-3-MF\` | 1K / 2K / 4K | 14 | |
| \`nanobanana-pro-MF\` | 1K / 2K / 4K | 9 | |
| \`nanobanana-2.1-MF\` | 1K / 2K / 4K | 14 | |
| \`nanobanana-2-MF\` | 1K / 2K / 4K | 9 | |
| \`nanobanana-2-official-MF\` | 1K / 2K / 4K | 9 | 各分辨率同价 |
| \`seedream-5.5-MF\` | 2K（固定） | 10 | 仅 \`16:9\`、\`9:16\`、\`21:9\` |
| \`image-2.6-YH\` | 1K / 2K / 4K | 16 | |
| \`banana-pro-YH\` | 1K / 2K / 4K | 14 | |
| \`kling-v4-image-YH\` | 2K / 4K（默认 2K） | 不支持 | 仅文生图 |
| \`qwen-image-2.1-turbo-YH\` | 720P / 1K / 2K（默认 720P） | 4 | |
| \`midjourney-imagine-YH\` | 不分档 | 4 | |
| \`muse-image-YH\` | 不分档 | 9 | |
| \`moss-image-YH\` | 不分档 | 不支持 | 仅文生图，画幅由模型决定 |
| \`dola-seedream-5.5-t2i-YH\` | 1K / 1.5K / 2K | 不支持 | 仅文生图，画幅由模型决定 |

未注明默认值的模型，不传分辨率时取第一档。每个模型可选的画幅见 [模型广场](/pricing) 的模型说明。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| \`model\` | \`string\` | 是 | 模型名，见上表 |
| \`prompt\` | \`string\` | 是 | 图片描述 |
| \`image\` | \`string[]\` | 否 | 参考图的公网 HTTPS 链接；\`-MF\` 模型也可传 Base64 图片 |
| \`size\` | \`string\` | 否 | 分辨率档位，如 \`2K\`；也可写成宽x高（如 \`1024x1024\`），按最接近的档位和画幅出图 |
| \`aspect_ratio\` | \`string\` | 否 | 画幅，如 \`1:1\`、\`16:9\`、\`9:16\` |
| \`quality\` | \`string\` | 否 | 画质：\`low\`、\`medium\`、\`high\`、\`xhigh\`、\`max\`，仅 \`gpt-image-2-MF\`、\`gpt-image-2.5-*-MF\`、\`gpt-image-2.6-MF\` |
| \`series\` | \`string\` | 否 | 仅 \`gpt-image-2.6-MF\`：\`flare\` 或 \`sunburst\`（默认） |
| \`background\` | \`string\` | 否 | \`auto\`、\`opaque\`、\`transparent\`，仅 \`gpt-image-2-MF\`、\`gpt-image-2.6-MF\` 和两个 Eco 模型 |
| \`response_format\` | \`string\` | 否 | 默认返回临时 \`url\`；传 \`b64_json\` 同时返回 base64 图片 |

- **每次请求生成 1 张图片**，需要多张请分多次请求；\`n\` 只能不传或传 1；
- 接口**同步返回**，多数模型单张 15–90 秒；请把客户端超时设为 300 秒以上；
- \`-MF\` 模型还可以用 \`POST /v1/images/edits\`（\`multipart/form-data\`）直接上传参考图文件；
- 临时 \`url\` 会过期，请及时下载保存；
- 按张计费，部分模型按分辨率定价，\`gpt-image-2.6-MF\` 还按系列和画质区分（\`xhigh\`、\`max\` 更贵）；请求失败不扣费；
- 也可以直接用 OpenAI SDK 的 \`images.generate\` 调用，把 \`base_url\` 设为 \`{{BASE_URL}}/v1\` 即可。`,
        },
        { type: 'code', label: 'cURL', code: DOC_SAMPLES.imageCreate },
        { type: 'code', label: '返回示例', code: DOC_SAMPLES.imageResponse },
        {
          type: 'code',
          label: 'Python（保存为 PNG 文件）',
          code: DOC_SAMPLES.imagePython,
        },
      ],
    },
    {
      id: 'chat',
      title: '文本对话',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/chat/completions\`，兼容 OpenAI 对话接口，支持流式输出（\`stream: true\`）。用 OpenAI SDK 时把 \`base_url\` 设为 \`{{BASE_URL}}/v1\` 即可。

| 模型 | 说明 |
| --- | --- |
| \`DeepSeek-Flash\` | DeepSeek V4.1 Flash：速度快、价格低，可选推理，支持图片输入和工具调用，上下文 1M |
| \`MiniMax-M4-Highspeed\` | MiniMax M4 的高速版本，响应更快 |

按 token 计费，输入和输出分别计价。\`DeepSeek-Flash\` 在工作日 9–12 点、14–18 点（北京时间）为高峰价，其余时段半价。`,
        },
        { type: 'code', label: 'cURL', code: DOC_SAMPLES.chatCreate },
      ],
    },
    {
      id: 'billing',
      title: '计费说明',
      blocks: [
        {
          type: 'markdown',
          text: `不同模型的计费方式不同，具体价格以 [模型广场](/pricing) 显示的为准：

| 计费方式 | 计算 | 模型 |
| --- | --- | --- |
| 按秒 | 视频时长（秒）× 该分辨率的每秒单价 | 按秒计费的视频模型；带不带参考素材同价，只有 \`happywan-YH\` 把参考视频时长计入 |
| 按条 | 每条视频一个价，与时长无关，部分模型按分辨率定价 | \`seedance-2.0-fast-deal-YH\`、\`seedance-2.5-deal2-YH\`、\`seedance-2.5-tehui-SJ\`、\`kling-4.5-mo-MF\`、\`magi-2-MF\`、\`muse-video-2-MF\`、Gemini Omni 模型 |
| 按 token（视频） | token 数 × token 单价；token 数 =（输出时长 + 参考视频时长）× 宽 × 高 × 24 ÷ 1024，带参考视频时单价更低 | 官方模型 \`doubao-seedance-2-5-261111\` |
| 按 token（对话） | 输入 token × 输入单价 + 输出 token × 输出单价 | 文本对话模型 |
| 按张 | 实际返回的图片张数 × 单价，部分模型按分辨率、画质定价 | 图片模型 |

- 视频在提交任务时预扣费用；按 token 计费的模型完成后按实际用量结算；
- VIP 用户按 VIP 价格计费，可在模型广场切换查看；
- **视频任务失败会自动退回费用**，图片请求失败不扣费，可在控制台「消费记录」查看扣费与退款；
- 余额不足时提交会被拒绝，请先在「钱包」充值。`,
        },
      ],
    },
    {
      id: 'errors',
      title: '错误与重试',
      blocks: [
        {
          type: 'markdown',
          text: `请求失败时返回 \`error\` 对象：\`error.code\` 是固定的错误代码，适合在程序里判断；\`error.message\` 是可以直接展示给用户的说明，语言跟随账号的语言设置（未设置时按 \`Accept-Language\` 请求头）。`,
        },
        {
          type: 'code',
          label: '错误返回示例',
          code: DOC_SAMPLES.errorResponse,
        },
        {
          type: 'markdown',
          text: `### 常见错误代码

| \`error.code\` | 含义 | 处理 |
| --- | --- | --- |
| \`balance_insufficient\` | 余额不足 | 到「钱包」充值后再提交 |
| \`prompt_required\` | 未填写提示词 | 补充 \`prompt\` |
| \`prompt_too_long\` | 提示词超过该模型的长度上限 | 缩短提示词后重新提交 |
| \`invalid_duration\` | 模型不支持该时长 | 按「选择模型」调整 \`seconds\` |
| \`invalid_resolution\` | 模型不支持该分辨率或尺寸 | 按「选择模型」调整分辨率 |
| \`request_too_large\` | 请求内容过大 | 减少或压缩素材 |
| \`material_unreachable\` | 素材无法访问 | 确认链接有效、可公网访问 |
| \`material_public_url\` | 素材不是公网 http(s) 链接 | 改用公网可访问的链接 |
| \`material_download_timeout\` | 素材下载超时 | 过几分钟重试；素材在其他网站时，先上传到本站 |
| \`ref_image_required\` | 该模型必须带参考图 | 在 \`images\` 里至少传 1 张 |
| \`frames_with_references\` | 首尾帧和参考素材同时传了 | 只保留其中一种 |
| \`no_frames\` | 该模型不支持首尾帧 | 去掉首尾帧或换一个模型 |
| \`no_reference_video\` | 该模型不支持参考视频 | 去掉 \`videos\` 或换一个模型 |
| \`moderation_input\` | 参考素材未通过审核 | 更换素材后重试 |
| \`moderation_real_person\` | 素材疑似含真人人脸 | 更换素材后重试 |
| \`moderation_output\` | 生成的内容未通过审核 | 修改提示词或素材后重试 |
| \`moderation_prompt\` | 提示词未通过审核 | 修改提示词后重试 |
| \`moderation_prompt_terms\` | 提示词未通过审核，提示里写明了命中的词 | 修改这些词后重试 |
| \`model_unavailable\` | 模型暂时不可用，未扣费 | 稍后重试或换一个模型 |
| \`model_paused\` | 模型暂停接单，未扣费 | 换一个模型，或等恢复后再提交 |
| \`model_not_offered\` | 没有这个模型 | 检查 \`model\` 是否与文档中的名字一致 |
| \`service_busy\` | 服务繁忙 | 稍后重试 |
| \`submit_timeout\` | 提交超时，未开始生成，已退款 | 重新提交 |

### 其他情况

| 情况 | 处理建议 |
| --- | --- |
| 401 / 403 | 检查密钥是否完整、是否已删除或过期；不要自动重试 |
| \`task_not_exist\` | 检查任务 ID 是否正确、是否由当前账号创建 |
| 429 / 查询临时失败 | 降低轮询频率，用同一个任务 ID 稍后再查 |
| 提交时超时、断线或 5xx | 任务可能已经创建成功。用同一个 \`Idempotency-Key\` 重发即可拿回该任务，或到控制台「调用记录」确认，**不要不带 key 直接重新提交** |

任务失败时，\`error.message\` 中会给出原因，例如内容未通过审核、素材无法下载等。修改请求后重新提交即可，失败的任务已自动退款。

> 不带 \`Idempotency-Key\` 时，每次 \`POST /v1/videos\` 都会创建一个新的计费任务。丢失任务 ID 时，请用同一个 key 重发或到控制台查找，不要通过重复提交来"找回"任务。`,
        },
      ],
    },
    {
      id: 'faq',
      title: '常见问题',
      blocks: [
        {
          type: 'markdown',
          text: `### 生成一个视频要多久？

取决于模型、时长、分辨率和排队情况，请以轮询到的状态为准，不要设置过短的超时。

### 可以用 OpenAI SDK 调用吗？

图片接口可以直接用 OpenAI SDK 调用。视频接口的路径和返回格式兼容 OpenAI 视频接口，建议直接用 HTTP 请求调用；参数请以本文档为准。

### 上传本地图片怎么办？

接口只接受公网 URL。请先把图片上传到对象存储或图床，再把链接填入参数。

### 生成的视频和图片能保存多久？

下载地址是临时的，请在完成后尽快下载保存。`,
        },
      ],
    },
    {
      id: 'support',
      title: '联系支持',
      blocks: [
        {
          type: 'markdown',
          text: `以下两种方式任选其一，选你方便的即可：

- Telegram：[@APIFinder_Support](https://t.me/APIFinder_Support)
- Discord 官方社区：[discord.gg/4ThRgPbn6Z](https://discord.gg/4ThRgPbn6Z)

反馈问题时请附上任务 ID 和请求时间，便于排查。官方人员不会主动私聊，也不会索要你的账号密码或 API 密钥。`,
        },
      ],
    },
  ],
}
