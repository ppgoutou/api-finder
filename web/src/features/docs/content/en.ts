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

export const EN_DOCS: DocContent = {
  title: 'API documentation',
  intro:
    'Call Seedance, HappyWan and Gemini Omni video models, GPT Image, Nano Banana, Seedream and other image models, and chat models through OpenAI-compatible APIs: a video takes three endpoints (create a task, check its progress, download it), while an image or a chat reply comes back from a single request.',
  groups: [
    {
      title: 'Get started',
      sections: ['overview', 'quickstart', 'authentication'],
    },
    {
      title: 'Video generation',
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
    { title: 'Images and chat', sections: ['images', 'chat'] },
    { title: 'Reference', sections: ['billing', 'errors', 'faq', 'support'] },
  ],
  productsChapter: {
    none: 'None',
    square: ['Model square', 'Standard models page'],
    section: {
      id: 'products',
      title: 'How the two products are paid for',
      blocks: [
        {
          type: 'markdown',
          text: `One API key covers both. The \`model\` in the request decides whether your balance or your video cards pay; everything else in the request is the same.

| Product | What pays | When there is not enough |
| --- | --- | --- |
| [Standard models](/pricing) | Your balance, by usage | The request is rejected, video cards are never used instead |
| [Fun video cards](/video-cards) | Video cards, by resolution whatever the length | The request is rejected, your balance is never used instead |

### Names of models sold both ways

The same model may be sold both ways; \`model\` tells them apart. The models for fun video cards change, these are on offer now:

| Model | Standard model (balance) | Fun video cards (cards) |
| --- | --- | --- |
{{CARD_MODEL_NAMES}}`,
        },
        {
          type: 'code',
          label: 'Response without enough video cards (HTTP 403)',
          code: DOC_SAMPLES.cardsErrorResponse,
        },
        {
          type: 'markdown',
          text: `- Cards you bought, got as a bonus or redeemed work through the API; gifted cards marked for the site only do not;
- While you hold no card that works through the API, \`GET /v1/models\` leaves out the models for fun video cards;
- A failed task gives its video cards back.`,
        },
      ],
    },
  },
  sections: [
    {
      id: 'overview',
      title: 'Overview',
      blocks: [
        {
          type: 'markdown',
          text: `**Base URL**: \`{{BASE_URL}}\`

| Endpoint | Purpose |
| --- | --- |
| \`POST /v1/videos\` | Create a video generation task |
| \`GET /v1/videos/{id}\` | Check a video task |
| \`GET /v1/videos/{id}/content\` | Download the video |
| \`POST /v1/images/generations\` | Generate an image (synchronous) |
| \`POST /v1/images/edits\` | Generate an image from uploaded reference files (some models) |
| \`POST /v1/chat/completions\` | Chat |

Video generation is asynchronous: create a task to get a task ID, poll its status, then download the video once it completes. Image generation and chat are synchronous: one request returns the result.

Models differ in resolution, duration and billing, see Choosing a model, Image generation and Chat below. The model descriptions in the [Model square](/pricing) always show the latest specs and live prices.`,
        },
      ],
    },
    {
      id: 'quickstart',
      title: 'Quick start',
      blocks: [
        {
          type: 'markdown',
          text: `1. [Sign up](/sign-up) and sign in;
2. Top up on the Wallet page of the console;
3. Create an API key (starting with \`sk-\`) on the API keys page;
4. Call the three endpoints below in order: create a task → check its status → download the video.`,
        },
        {
          type: 'code',
          label: '1. Create a task',
          code: DOC_SAMPLES.quickCreate,
        },
        {
          type: 'code',
          label: '2. Check the status',
          code: DOC_SAMPLES.quickQuery,
        },
        {
          type: 'code',
          label: '3. Download the video',
          code: DOC_SAMPLES.quickDownload,
        },
      ],
    },
    {
      id: 'authentication',
      title: 'Authentication',
      blocks: [
        {
          type: 'markdown',
          text: 'Every request carries your API key in a header:',
        },
        { type: 'code', label: 'HTTP header', code: DOC_SAMPLES.authHeader },
        {
          type: 'markdown',
          text: `- Send the full key, including the \`sk-\` prefix;
- Keep the key on your server, never in web page or app front-end code;
- If a key leaks, delete it on the API keys page right away and create a new one.`,
        },
      ],
    },
    {
      id: 'models',
      title: 'Choosing a model',
      blocks: [
        {
          type: 'markdown',
          text: `**All video models take the same request parameters**, see Creating a task; the few extras of the official model are in Official model notes.

| Model | Resolution | Duration | Billing |
| --- | --- | --- | --- |
| \`seedance-2.0-YH\` | 480p–1080p | 4–15 s | Per second |
| \`seedance-2.0-fast-YH\` | 480p–720p | 4–15 s | Per second |
| \`seedance-2.0-mini-YH\` | 480p–720p | 4–15 s | Per second |
| \`seedance-2.0-fast-deal-YH\` | 720p | Fixed 15 s | Per video |
| \`seedance-2.5-YH\` | 480p–1080p | 4–30 s | Per second |
| \`seedance-2.5-stable-YH\` | 480p–1080p | 4–30 s | Per second |
| \`seedance-2.5-flash-YH\` | 480p–720p | 4–30 s | Per second |
| \`seedance-2.5-deal2-YH\` | 480p–4K | 4–30 s | Per video, priced by resolution |
| \`seedance-2.5-tehui-SJ\` | 480p–4K | 4–30 s | Per video, priced by resolution |
| \`happywan-YH\` | 480p–1080p | 4–45 s | Per second, input video included |
| \`gemini-omni-1.2-flash-MF\` | 360p–4K | 3–15 s | Per video, same price at every resolution |
| \`gemini-omni-1.2-flash-AM\` | 720p–1080p | 3–15 s | Per video, priced by resolution |
| \`kling-4.5-MF\` | 480p, 1080p | 4–45 s | Per second |
| \`kling-4.5-mo-MF\` | 480p | 4–45 s | Per video |
| \`magi-2-MF\` | 1080p | 4–30 s | Per video |
| \`muse-video-2-MF\` | 720p | 4–20 s | Per video |
| \`doubao-seedance-2-5-261111\` | 480p–1080p | 4–30 s | Per token |

### Reference limits and first/last frames

| Model | Images | Videos | Audios | First/last frames |
| --- | --- | --- | --- | --- |
| \`seedance-2.0-YH\` | 9 | 3 | 3 | Yes |
| \`seedance-2.0-fast-YH\` | 9 | 3 | 3 | Yes |
| \`seedance-2.0-mini-YH\` | 9 | 3 | 3 | Yes |
| \`seedance-2.0-fast-deal-YH\` | 9 | No | No | No |
| \`seedance-2.5-YH\` | 30 | 10 | 10 | Yes |
| \`seedance-2.5-stable-YH\` | 30 | 10 | 10 | Yes |
| \`seedance-2.5-flash-YH\` | 10 | 5 | 5 | Yes |
| \`seedance-2.5-deal2-YH\` | 30 | No | 10 | Yes |
| \`seedance-2.5-tehui-SJ\` | 30 | No | 10 | No |
| \`happywan-YH\` | 50 | 10 | 10 | No |
| \`gemini-omni-1.2-flash-MF\` | 10 | 3 | No | No |
| \`gemini-omni-1.2-flash-AM\` | 1–3 (required) | No | No | No |
| \`kling-4.5-MF\` | No | No | No | Yes |
| \`kling-4.5-mo-MF\` | No | No | No | Yes |
| \`magi-2-MF\` | 10 | No | 5 | No |
| \`muse-video-2-MF\` | 20 | 5 | 5 | No |
| \`doubao-seedance-2-5-261111\` | 30 | 10 | 10 | Yes |

- On \`seedance-2.5-tehui-SJ\` a reference audio needs at least one reference image.
- \`gemini-omni-1.2-flash-AM\` requires 1–3 reference images and has no text-only generation.
- The two Kling 4.5 models take a prompt alone, a first frame, or a first and last frame, and no reference media; \`kling-4.5-mo-MF\` generates 480p only, and \`kling-4.5-MF\` generates 480p without \`resolution\`.
- \`magi-2-MF\` (MAGI-2) generates 1080p video with sound from a prompt alone or with reference images and audios (15 references in all), and takes no first or last frame.
- \`muse-video-2-MF\` (Muse Video 2) generates 720p video with sound from a prompt alone or with reference images, videos and audios (30 references in all; each reference video 4–20 s, reference videos 20 s in all and reference audios 20 s in all), and takes no first or last frame.

### Which one to pick

- **Long videos**: \`happywan-YH\` and the two Kling 4.5 models go up to 45 seconds per clip, the Seedance 2.5 models up to 30 seconds;
- **Per-video price**: \`seedance-2.0-fast-deal-YH\`, \`seedance-2.5-deal2-YH\`, \`seedance-2.5-tehui-SJ\`, \`kling-4.5-mo-MF\`, \`magi-2-MF\`, \`muse-video-2-MF\` and the two Gemini Omni models charge one price per video whatever the duration;
- **4K**: \`seedance-2.5-deal2-YH\`, \`seedance-2.5-tehui-SJ\` and \`gemini-omni-1.2-flash-MF\`; send \`4k\` as \`resolution\`;
- **Reference videos on \`happywan-YH\`**: billed seconds = total length of the reference videos + output seconds, at the same per-second price;
- **Faster and cheaper**: models with \`fast\`, \`mini\` or \`flash\` in the name;
- **Many references**: \`seedance-2.5-YH\`, \`seedance-2.5-stable-YH\` and \`doubao-seedance-2-5-261111\` take up to 30 reference images, 10 reference videos and 10 reference audios;
- **Official model**: \`doubao-seedance-2-5-261111\` runs on ByteDance Volcano Engine and can generate sound.

### Aspect ratios

| Models | Ratios |
| --- | --- |
| \`seedance-2.0-YH\`, \`seedance-2.0-fast-YH\`, \`seedance-2.0-mini-YH\`, \`seedance-2.5-YH\` | \`16:9\`, \`9:16\`, \`1:1\`, \`4:3\`, \`3:4\`, \`21:9\`, \`9:21\` |
| \`seedance-2.0-fast-deal-YH\`, \`seedance-2.5-stable-YH\`, \`seedance-2.5-flash-YH\`, \`seedance-2.5-deal2-YH\`, \`happywan-YH\`, \`kling-4.5-MF\` | \`16:9\`, \`9:16\`, \`1:1\`, \`4:3\`, \`3:4\`, \`21:9\` |
| \`kling-4.5-mo-MF\` | \`16:9\`, \`9:16\`, \`1:1\`, \`4:3\`, \`3:4\`, \`21:9\`, \`auto\` (default \`16:9\`) |
| \`magi-2-MF\` | \`16:9\`, \`9:16\`, \`1:1\`, \`4:3\`, \`3:4\` |
| \`muse-video-2-MF\` | \`16:9\`, \`9:16\`, \`1:1\`, \`4:3\`, \`3:4\`, \`21:9\` |
| \`seedance-2.5-tehui-SJ\`, \`gemini-omni-1.2-flash-MF\`, \`gemini-omni-1.2-flash-AM\` | \`16:9\`, \`9:16\` |
| \`doubao-seedance-2-5-261111\` | \`21:9\`, \`16:9\`, \`4:3\`, \`1:1\`, \`3:4\`, \`9:16\`, \`adaptive\` |`,
        },
      ],
    },
    {
      id: 'create',
      title: 'Creating a task',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/videos\` with a JSON body (\`Content-Type: application/json\`). The table applies to every video model; the extras of the official model are in Official model notes.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| \`model\` | \`string\` | Yes | Model name, see Choosing a model |
| \`prompt\` | \`string\` | Yes | Video description, not empty. The longest prompt depends on the model: 5000 characters by default, 4000 for Seedance 2.0, 15000 for Seedance 2.5 and 2.6, 20000 for HappyWan and Wan 3.0 Prime. \`GET /api/pricing\` returns each model's limit as \`prompt_max_length\` |
| \`seconds\` | \`integer\` | Recommended | Duration in whole seconds, within the model's range; models other than the official one default to 5 s (\`seedance-2.0-fast-deal-YH\` is always 15 s) |
| \`resolution\` | \`string\` | Recommended | \`360p\`, \`480p\`, \`720p\`, \`1080p\` or \`4k\`, one the model supports; models other than the official one default to 720p |
| \`ratio\` | \`string\` | No | Aspect ratio such as \`16:9\`, \`9:16\` or \`1:1\`, see Choosing a model; models other than the official one default to \`16:9\` |
| \`images\` | \`string[]\` | No | Public URLs of reference images |
| \`videos\` | \`string[]\` | No | Public URLs of reference videos |
| \`audios\` | \`string[]\` | No | Public URLs of reference audios |
| \`first_image_url\` | \`string\` | No | Public URL of the first frame |
| \`last_image_url\` | \`string\` | No | Public URL of the last frame, used together with \`first_image_url\` |

**Each task produces one video**, so do not send \`n\`. Parameters not listed here are not guaranteed to take effect.

A duration or resolution outside the model's range, or a prompt that is too long, is rejected at submission, and nothing is charged.`,
        },
        {
          type: 'code',
          label: 'Example: portrait video from a reference image',
          code: DOC_SAMPLES.createFull,
        },
        {
          type: 'markdown',
          text: 'A successful submission returns the task. Keep its `id` for checking and downloading:',
        },
        {
          type: 'code',
          label: 'Response',
          code: DOC_SAMPLES.createResponse,
        },
      ],
    },
    {
      id: 'media',
      title: 'Reference media and first/last frames',
      blocks: [
        {
          type: 'markdown',
          text: `Besides text-only generation there are two modes, and **they cannot be combined**: if you send first/last frames, send no reference media.

- **Reference media**: pass reference images, videos and audios in \`images\`, \`videos\` and \`audios\`, and describe in the prompt how they appear in the video;
- **First/last frames**: set the first frame with \`first_image_url\`, optionally the last with \`last_image_url\`, and the model generates the motion in between.

\`seedance-2.0-fast-deal-YH\`, \`seedance-2.5-tehui-SJ\`, \`happywan-YH\` and the two Gemini Omni models do not take first/last frames; a request with frames is refused (\`no_frames\`). Sending \`videos\` to a model that takes no reference video is refused as well (\`no_reference_video\`). Choosing a model lists what each model supports.

**Media requirements**: every file must be a public HTTP(S) link that can be fetched directly, not an address behind a login or a local path. See Choosing a model for the count limits.`,
        },
        {
          type: 'code',
          label: 'Example: first and last frames',
          code: DOC_SAMPLES.firstLastFrame,
        },
        {
          type: 'code',
          label: 'Example: reference image + reference video + reference audio',
          code: DOC_SAMPLES.referenceMedia,
        },
        {
          type: 'markdown',
          text: `### Slow submissions, busy answers and resending

- **Slow submission**: most submissions answer within seconds. When the upstream is slow, after about 30 seconds you get the task ID with status \`queued\`; the task keeps being submitted, so check it with that ID. Give your client a timeout of at least 60 seconds.
- **Busy**: when too many tasks of a model are waiting on the upstream, the request is answered at once with HTTP 503, \`error.code\` \`service_busy\` and a \`Retry-After\` header (seconds). Nothing was created or charged; submit again after that time.
- **Resending safely**: send an \`Idempotency-Key\` header with a unique value per task, such as your own order ID. Sending the same key with the same body again within 24 hours answers with the task the first request created (header \`Idempotent-Replayed: true\`) instead of creating and charging a new one. The same key with a different body gets 422 \`idempotency_key_reused\`; while the first request is still being submitted you get 409 \`idempotency_in_progress\` with \`Retry-After\`. A request that failed before a task was created, such as a busy answer, frees its key.`,
        },
      ],
    },
    {
      id: 'official',
      title: 'Official model notes',
      blocks: [
        {
          type: 'markdown',
          text: `The official model \`doubao-seedance-2-5-261111\` takes the same parameters as the other models (see Creating a task and Reference media and first/last frames), plus:

| Parameter | Description |
| --- | --- |
| \`seconds\` | Besides the model's durations, also takes \`-1\` to let the model choose; the submission reserves the model's longest duration, and completion settles the actual usage |
| \`metadata.generate_audio\` | Whether to generate sound, on by default; \`false\` makes a silent video |

- A reference audio can be used alone, without a reference image or video;
- Without \`resolution\` the model chooses; the submission reserves the model's highest tier up to 1080p, and completion settles the actual usage;
- Other native Ark parameters can be passed through as is in \`metadata\`; \`resolution\` and \`ratio\` in \`metadata\` take precedence over the top-level ones.`,
        },
        {
          type: 'code',
          label: 'Example: silent 1080p video',
          code: DOC_SAMPLES.officialText,
        },
        {
          type: 'code',
          label:
            'Example: reference image, video and audio, length chosen by the model',
          code: DOC_SAMPLES.officialReference,
        },
      ],
    },
    {
      id: 'query',
      title: 'Checking a task',
      blocks: [
        {
          type: 'markdown',
          text: `\`GET /v1/videos/{id}\`. Poll about every 5 seconds. You can only check tasks your own account created.

| \`status\` | Meaning | What to do |
| --- | --- | --- |
| \`queued\` | Waiting in the queue | Keep polling |
| \`in_progress\` | Generating; \`progress\` is the percentage | Keep polling |
| \`completed\` | Done | Download the video |
| \`failed\` | Failed | Stop polling and read \`error.message\` |

A task can also come back \`failed\` right at submission, for example when moderation rejects the content. Once done, \`completed_at\` holds the completion time:`,
        },
        {
          type: 'code',
          label: 'Completed response',
          code: DOC_SAMPLES.completedResponse,
        },
        {
          type: 'code',
          label: 'Failed response',
          code: DOC_SAMPLES.failedResponse,
        },
      ],
    },
    {
      id: 'download',
      title: 'Downloading the video',
      blocks: [
        {
          type: 'markdown',
          text: `\`GET /v1/videos/{id}/content\`, once the status is \`completed\`, with your API key as usual.

- The endpoint may return the file directly or redirect to temporary storage. With cURL, add \`-L\` to follow the redirect;
- Do not forward your API key to the storage address (cURL, Python requests and Node.js fetch drop it on cross-origin redirects by default);
- The temporary address expires, so save the file after downloading.

If the download is slow, download it over several connections: the endpoint supports the \`Range\` header, so you can fetch the file in parts at once and join them. Use at most 8 connections; if the whole route is slow, more connections may not help much.`,
        },
        {
          type: 'code',
          label: 'Multi-connection download (requires aria2)',
          code: DOC_SAMPLES.multiConnectionDownload,
        },
      ],
    },
    {
      id: 'examples',
      title: 'Full code examples',
      blocks: [
        {
          type: 'markdown',
          text: 'These examples run the whole create → poll → download flow. Set the `API_KEY` environment variable first. To switch models, change `model` and its duration and resolution.',
        },
        {
          type: 'code',
          label: 'Python (requires requests)',
          code: DOC_SAMPLES.python,
        },
        { type: 'code', label: 'Node.js', code: DOC_SAMPLES.node },
      ],
    },
    {
      id: 'images',
      title: 'Image generation',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/images/generations\`, compatible with the OpenAI Images API, generates an image from a text prompt, with or without reference images.

| Model | Resolution tiers | Reference images | Notes |
| --- | --- | --- | --- |
| \`gpt-image-2-MF\` | 1K / 2K / 4K | 9 | Takes \`quality\` and \`background\` |
| \`gpt-image-2-eco-MF\` | About 1K (fixed) | 9 | Budget version, one flat price |
| \`gpt-image-2.5-flare-MF\` | 1080P / 2K / 4K (default 2K) | 16 | Same price at every resolution |
| \`gpt-image-2.5-sunburst-MF\` | 1080P / 2K / 4K (default 2K) | 16 | Same price at every resolution |
| \`gpt-image-2.6-MF\` | web / 1K / 2K / 4K | 9 | Takes \`series\` (\`flare\` / \`sunburst\`), \`quality\` and \`background\` |
| \`gpt-image-2.6-eco-MF\` | About 1K (fixed) | 9 | Budget version, one flat price |
| \`gpt-image-2.6-max-MF\` | 2K / 4K (default 2K) | 16 | Always the highest quality, \`16:9\` and \`9:16\` only, about 2 minutes |
| \`nanobanana-3-MF\` | 1K / 2K / 4K | 14 | |
| \`nanobanana-pro-MF\` | 1K / 2K / 4K | 9 | |
| \`nanobanana-2.1-MF\` | 1K / 2K / 4K | 14 | |
| \`nanobanana-2-MF\` | 1K / 2K / 4K | 9 | |
| \`nanobanana-2-official-MF\` | 1K / 2K / 4K | 9 | Same price at every resolution |
| \`seedream-5.5-MF\` | 2K (fixed) | 10 | \`16:9\`, \`9:16\` and \`21:9\` only |
| \`image-2.6-YH\` | 1K / 2K / 4K | 16 | |
| \`banana-pro-YH\` | 1K / 2K / 4K | 14 | |
| \`kling-v4-image-YH\` | 2K / 4K (default 2K) | None | Text to image only |
| \`qwen-image-2.1-turbo-YH\` | 720P / 1K / 2K (default 720P) | 4 | |
| \`midjourney-imagine-YH\` | No tiers | 4 | |
| \`muse-image-YH\` | No tiers | 9 | |
| \`moss-image-YH\` | No tiers | None | Text to image only, the model picks the shape |
| \`dola-seedream-5.5-t2i-YH\` | 1K / 1.5K / 2K | None | Text to image only, the model picks the shape |

Where no default is given, a request without a resolution gets the first tier. The model descriptions in the [Model square](/pricing) list the aspect ratios of each model.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| \`model\` | \`string\` | Yes | Model name, see the table above |
| \`prompt\` | \`string\` | Yes | Image description |
| \`image\` | \`string[]\` | No | Public HTTPS links of reference images; the \`-MF\` models also take Base64 images |
| \`size\` | \`string\` | No | Resolution tier such as \`2K\`, or width x height (such as \`1024x1024\`), which maps to the nearest tier and aspect ratio |
| \`aspect_ratio\` | \`string\` | No | Aspect ratio such as \`1:1\`, \`16:9\` or \`9:16\` |
| \`quality\` | \`string\` | No | \`low\`, \`medium\`, \`high\`, \`xhigh\` or \`max\`; only \`gpt-image-2-MF\`, \`gpt-image-2.5-*-MF\` and \`gpt-image-2.6-MF\` |
| \`series\` | \`string\` | No | Only \`gpt-image-2.6-MF\`: \`flare\` or \`sunburst\` (default) |
| \`background\` | \`string\` | No | \`auto\`, \`opaque\` or \`transparent\`; only \`gpt-image-2-MF\`, \`gpt-image-2.6-MF\` and the two Eco models |
| \`response_format\` | \`string\` | No | A temporary \`url\` by default; \`b64_json\` also returns the image as base64 |

- **Each request generates one image**; send several requests for more. Leave \`n\` out or send 1;
- The API **responds synchronously**, in 15–90 seconds per image for most models; set the client timeout to 300 seconds or more;
- The \`-MF\` models also take \`POST /v1/images/edits\` (\`multipart/form-data\`) to upload reference image files directly;
- The temporary \`url\` expires, so save the image promptly;
- Billed per image; some models are priced by resolution, and \`gpt-image-2.6-MF\` also by series and quality (\`xhigh\` and \`max\` cost more). Failed requests are not charged;
- The OpenAI SDK's \`images.generate\` works too: set \`base_url\` to \`{{BASE_URL}}/v1\`.`,
        },
        { type: 'code', label: 'cURL', code: DOC_SAMPLES.imageCreate },
        { type: 'code', label: 'Response', code: DOC_SAMPLES.imageResponse },
        {
          type: 'code',
          label: 'Python (saves PNG files)',
          code: DOC_SAMPLES.imagePython,
        },
      ],
    },
    {
      id: 'chat',
      title: 'Chat',
      blocks: [
        {
          type: 'markdown',
          text: `\`POST /v1/chat/completions\`, compatible with the OpenAI Chat Completions API, including streaming (\`stream: true\`). With the OpenAI SDK, set \`base_url\` to \`{{BASE_URL}}/v1\`.

| Model | Description |
| --- | --- |
| \`DeepSeek-Flash\` | DeepSeek V4.1 Flash: fast and low-priced, optional reasoning, image input and tool calls, 1M context |
| \`MiniMax-M4-Highspeed\` | The high-speed version of MiniMax M4, with faster responses |

Billed per token, with separate input and output prices. \`DeepSeek-Flash\` charges the peak price on weekdays 9:00–12:00 and 14:00–18:00 (Beijing time) and half of it at other times.`,
        },
        { type: 'code', label: 'cURL', code: DOC_SAMPLES.chatCreate },
      ],
    },
    {
      id: 'billing',
      title: 'Billing',
      blocks: [
        {
          type: 'markdown',
          text: `Models are billed in different ways. The [Model square](/pricing) shows the actual prices:

| Billing | Calculation | Models |
| --- | --- | --- |
| Per second | Video length in seconds × the per-second price of the resolution | Per-second video models; same price with or without reference media, except \`happywan-YH\`, which adds the reference video seconds |
| Per video | One price per video whatever the duration, on some models by resolution | \`seedance-2.0-fast-deal-YH\`, \`seedance-2.5-deal2-YH\`, \`seedance-2.5-tehui-SJ\`, \`kling-4.5-mo-MF\`, \`magi-2-MF\`, \`muse-video-2-MF\`, Gemini Omni models |
| Per token (video) | Tokens × token price; tokens = (output seconds + reference video seconds) × width × height × 24 ÷ 1024, at a lower price with a reference video | Official model \`doubao-seedance-2-5-261111\` |
| Per token (chat) | Input tokens × input price + output tokens × output price | Chat models |
| Per image | Images returned × price per image, on some models by resolution or quality | Image models |

- A video is charged when the task is created; per-token models settle the actual usage on completion;
- VIP users pay VIP prices; switch to them on the Model square to compare;
- **A failed video task is refunded automatically**, and a failed image request is not charged. See charges and refunds on the Billing Records page of the console;
- A submission is rejected when the balance is too low; top up on the Wallet page first.`,
        },
      ],
    },
    {
      id: 'errors',
      title: 'Errors and retries',
      blocks: [
        {
          type: 'markdown',
          text: `A failed request returns an \`error\` object: \`error.code\` is a fixed code for your program to check, and \`error.message\` is a sentence you can show your users. Its language follows your account's language setting, or the \`Accept-Language\` header when none is set.`,
        },
        {
          type: 'code',
          label: 'Error response',
          code: DOC_SAMPLES.errorResponse,
        },
        {
          type: 'markdown',
          text: `### Common error codes

| \`error.code\` | Meaning | What to do |
| --- | --- | --- |
| \`balance_insufficient\` | Balance too low | Top up on the Wallet page, then submit again |
| \`prompt_required\` | No prompt | Send a \`prompt\` |
| \`prompt_too_long\` | Prompt over the model's length limit | Shorten the prompt and submit again |
| \`invalid_duration\` | Duration not supported by the model | Adjust \`seconds\` per Choosing a model |
| \`invalid_resolution\` | Resolution or size not supported | Adjust the resolution per Choosing a model |
| \`request_too_large\` | Request too large | Send fewer or smaller files |
| \`material_unreachable\` | A media file could not be fetched | Check that the link works publicly |
| \`material_public_url\` | A media link is not a public http(s) URL | Use a publicly accessible link |
| \`material_download_timeout\` | A media file took too long to download | Retry in a few minutes; if the file is hosted elsewhere, upload it on this site first |
| \`ref_image_required\` | The model needs a reference image | Send at least one in \`images\` |
| \`frames_with_references\` | First/last frames and reference media were both sent | Keep only one of the two |
| \`no_frames\` | The model does not take first/last frames | Remove the frames or use another model |
| \`no_reference_video\` | The model does not take reference videos | Remove \`videos\` or use another model |
| \`moderation_input\` | A reference file failed moderation | Replace the file and retry |
| \`moderation_real_person\` | A file may show a real person's face | Replace the file and retry |
| \`moderation_output\` | The generated content failed moderation | Change the prompt or media and retry |
| \`moderation_prompt\` | The prompt failed moderation | Change the prompt and retry |
| \`moderation_prompt_terms\` | The prompt failed moderation; the message names the flagged words | Change those words and retry |
| \`model_unavailable\` | Model temporarily unavailable, not charged | Retry later or use another model |
| \`model_paused\` | The model is paused, not charged | Use another model, or submit again once it is back |
| \`model_not_offered\` | No such model | Check that \`model\` matches a name in this document |
| \`service_busy\` | The service is busy | Retry later |
| \`submit_timeout\` | Submission timed out before generation, refunded | Submit again |

### Other cases

| Case | What to do |
| --- | --- |
| 401 / 403 | Check that the key is complete and not deleted or expired; do not retry automatically |
| \`task_not_exist\` | Check the task ID and that your account created it |
| 429 / temporary query failure | Poll less often and query the same task ID again later |
| Timeout, disconnect or 5xx when creating | The task may have been created. Resend with the same \`Idempotency-Key\` to get it back, or check Call records in the console — **do not just submit again without the key** |

When a task fails, \`error.message\` gives the reason, such as content rejected by moderation or a media file that could not be fetched. Fix the request and submit again; the failed task has already been refunded.

> Every \`POST /v1/videos\` without an \`Idempotency-Key\` creates a new billable task. If you lose a task ID, resend with the same key or find it in the console instead of submitting again.`,
        },
      ],
    },
    {
      id: 'faq',
      title: 'FAQ',
      blocks: [
        {
          type: 'markdown',
          text: `### How long does a video take?

It depends on the model, duration, resolution and queue length. Rely on the polled status and avoid short client timeouts.

### Can I use the OpenAI SDK?

For images, yes. The video paths and responses follow the OpenAI video API, and plain HTTP requests work best there. Use the parameters in this document.

### How do I use a local image?

The API only takes public URLs. Upload the image to object storage or an image host first, then pass its link.

### How long are videos and images kept?

Download links are temporary. Download and save the files soon after they are ready.`,
        },
      ],
    },
    {
      id: 'support',
      title: 'Support',
      blocks: [
        {
          type: 'markdown',
          text: `Reach us on whichever app is convenient for you:

- Telegram: [@APIFinder_Support](https://t.me/APIFinder_Support)
- Discord community: [discord.gg/4ThRgPbn6Z](https://discord.gg/4ThRgPbn6Z)

Include the task ID and request time when you report a problem. Our staff never message you first and never ask for your password or API key.`,
        },
      ],
    },
  ],
}
