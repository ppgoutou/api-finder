import type { StudioDraft } from '@/features/video-studio/types'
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
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import type { StudioHandoff } from '@/stores/studio-handoff-store'

/**
 * The first video a new account is offered after its welcome gift: text only,
 * so nothing has to be uploaded, on a model that rarely fails, at a length and
 * resolution the smallest gift credit pays for. If the model is not offered
 * any more, the creation page falls back to another one.
 */
export const FIRST_VIDEO_MODEL = 'seedance-2.5-YH'

// A scene with no people, brands or music, so content review lets it through.
const FIRST_VIDEO_PROMPTS: Record<string, string> = {
  zhCN: '一只毛茸茸的橘色小猫围着红色毛线围巾，坐在窗台上看窗外飘雪，屋里暖黄的小灯串轻轻闪烁。镜头缓慢推近，柔和温暖的光线，电影感。',
  zhTW: '一隻毛茸茸的橘色小貓圍著紅色毛線圍巾，坐在窗台上看窗外飄雪，屋裡暖黃的小燈串輕輕閃爍。鏡頭緩慢推近，柔和溫暖的光線，電影感。',
  en: 'A fluffy orange kitten in a small red knitted scarf sits on a windowsill, watching snow fall outside, while warm fairy lights twinkle in the room. Slow camera push-in, soft warm light, cinematic.',
}

/** The first-video prompt in Chinese for Chinese pages, English for the rest. */
export function firstVideoPrompt(language: string): string {
  return (
    FIRST_VIDEO_PROMPTS[normalizeInterfaceLanguage(language)] ??
    FIRST_VIDEO_PROMPTS.en
  )
}

/** The first video as a full draft, before it is fitted to the models. */
export function firstVideoDraft(language: string): StudioDraft {
  return {
    mode: 'text',
    model: FIRST_VIDEO_MODEL,
    prompt: firstVideoPrompt(language),
    ratio: '16:9',
    resolution: '480p',
    seconds: 5,
    count: 1,
    references: [],
  }
}

/** The first video, as a work handed to the creation page. */
export function firstVideoHandoff(language: string): StudioHandoff {
  return { kind: 'video', firstVideo: true, draft: firstVideoDraft(language) }
}
