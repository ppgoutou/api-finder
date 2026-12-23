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
import type { PricingModel } from '../types'

export type VideoSampleLang = 'curl' | 'python' | 'javascript'

export type VideoSampleContext = {
  baseUrl: string
  apiKeyEnv: string
}

const SAMPLE_PROMPT =
  'A red sports car drifts through a rainy neon street at night'
const SAMPLE_IMAGE_URL = 'https://example.com/reference.jpg'

/**
 * The body of a request the model accepts as it stands: a duration, resolution
 * and aspect ratio from what its task plugin declares, plus a reference image
 * or first frame when the model does not generate from text alone.
 */
export function videoSampleRequest(
  model: PricingModel
): Record<string, unknown> {
  const limits = model.model_limits ?? {}

  let seconds = Math.max(5, limits.minDuration ?? 5)
  seconds = Math.min(seconds, limits.maxDuration ?? seconds)
  const durations = limits.durations ?? []
  if (durations.length > 0 && !durations.includes(seconds)) {
    seconds = durations[0]
  }

  const body: Record<string, unknown> = {
    model: model.model_name ?? '',
    prompt: SAMPLE_PROMPT,
    seconds,
  }

  const resolutions = model.billing_usage_schema?.resolution?.enum ?? []
  if (resolutions.length > 0) {
    body.resolution = resolutions.includes('720p') ? '720p' : resolutions[0]
  }

  const ratios = limits.ratios ?? []
  if (ratios.length > 0) {
    body.ratio = ratios.includes('16:9') ? '16:9' : ratios[0]
  }

  const modes = limits.modes ?? []
  if (modes.length === 0 || modes.includes('text')) return body
  if (modes.includes('reference')) {
    body.images = [SAMPLE_IMAGE_URL]
    return body
  }
  body.first_image_url = SAMPLE_IMAGE_URL
  if (!modes.includes('first_frame')) body.last_image_url = SAMPLE_IMAGE_URL
  return body
}

/**
 * The whole create, poll and download flow of the video task API for one
 * model, as the API docs describe it.
 */
export function buildVideoSample(
  lang: VideoSampleLang,
  model: PricingModel,
  ctx: VideoSampleContext
): string {
  const json = JSON.stringify(videoSampleRequest(model), null, 2)

  if (lang === 'curl') {
    return [
      '# 1. Create the task (one POST = one billable task)',
      `curl ${ctx.baseUrl}/v1/videos \\`,
      `  -H "Authorization: Bearer $${ctx.apiKeyEnv}" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '${json.replaceAll('\n', '\n     ')}'`,
      '',
      '# 2. Check it every 5 seconds until status is completed or failed',
      `curl ${ctx.baseUrl}/v1/videos/$TASK_ID \\`,
      `  -H "Authorization: Bearer $${ctx.apiKeyEnv}"`,
      '',
      '# 3. Download the video',
      `curl -L ${ctx.baseUrl}/v1/videos/$TASK_ID/content \\`,
      `  -H "Authorization: Bearer $${ctx.apiKeyEnv}" \\`,
      '  -o video.mp4',
    ].join('\n')
  }

  if (lang === 'python') {
    return [
      'import os',
      'import time',
      '',
      'import requests',
      '',
      `BASE_URL = "${ctx.baseUrl}"`,
      `HEADERS = {"Authorization": f"Bearer {os.environ['${ctx.apiKeyEnv}']}"}`,
      '',
      '# 1. Create the task (one POST = one billable task; do not retry it blindly)',
      'task = requests.post(',
      '    f"{BASE_URL}/v1/videos",',
      '    headers=HEADERS,',
      `    json=${json.replaceAll('\n', '\n    ')},`,
      '    timeout=60,',
      ').json()',
      'task_id = task["id"]',
      '',
      '# 2. Poll every 5 seconds until the task finishes',
      'while task["status"] not in ("completed", "failed"):',
      '    time.sleep(5)',
      '    task = requests.get(',
      '        f"{BASE_URL}/v1/videos/{task_id}", headers=HEADERS, timeout=30',
      '    ).json()',
      '',
      'if task["status"] == "failed":',
      '    raise SystemExit(f"failed: {task.get(\'error\')}")',
      '',
      '# 3. Download the video (follows the redirect to temporary storage)',
      'video = requests.get(',
      '    f"{BASE_URL}/v1/videos/{task_id}/content", headers=HEADERS, timeout=300',
      ')',
      'video.raise_for_status()',
      'with open("video.mp4", "wb") as f:',
      '    f.write(video.content)',
    ].join('\n')
  }

  return [
    '// Node.js 18+ (built-in fetch)',
    `import { writeFile } from 'node:fs/promises'`,
    '',
    `const BASE_URL = '${ctx.baseUrl}'`,
    `const headers = { Authorization: \`Bearer \${process.env.${ctx.apiKeyEnv}}\` }`,
    'const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))',
    '',
    '// 1. Create the task (one POST = one billable task; do not retry it blindly)',
    'let task = await fetch(`${BASE_URL}/v1/videos`, {',
    `  method: 'POST',`,
    `  headers: { ...headers, 'Content-Type': 'application/json' },`,
    `  body: JSON.stringify(${json.replaceAll('\n', '\n  ')}),`,
    '}).then((res) => res.json())',
    'const taskId = task.id',
    '',
    '// 2. Poll every 5 seconds until the task finishes',
    `while (task.status !== 'completed' && task.status !== 'failed') {`,
    '  await sleep(5000)',
    '  task = await fetch(`${BASE_URL}/v1/videos/${taskId}`, { headers }).then(',
    '    (res) => res.json()',
    '  )',
    '}',
    `if (task.status === 'failed') throw new Error(JSON.stringify(task.error))`,
    '',
    '// 3. Download the video (fetch follows the redirect to temporary storage)',
    'const video = await fetch(`${BASE_URL}/v1/videos/${taskId}/content`, {',
    '  headers,',
    '})',
    'if (!video.ok) throw new Error(`download failed: ${video.status}`)',
    `await writeFile('video.mp4', Buffer.from(await video.arrayBuffer()))`,
  ].join('\n')
}
