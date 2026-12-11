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
import { api } from '@/lib/api'

import type { LandingHub, LandingKind, LandingLang, LandingPage } from './types'

interface Envelope<T> {
  success: boolean
  message?: string
  data: T
}

export async function getLandingHub(
  kind: LandingKind,
  lang: LandingLang
): Promise<Envelope<LandingHub>> {
  const res = await api.get(`/api/seo/${kind}-api`, {
    params: lang === 'ja' ? { lang } : undefined,
    anonymousFallback: true,
  })
  return res.data
}

export async function getLandingPage(
  kind: LandingKind,
  slug: string,
  lang: LandingLang
): Promise<Envelope<LandingPage>> {
  const res = await api.get(
    `/api/seo/${kind}-api/${encodeURIComponent(slug)}`,
    {
      params: lang === 'ja' ? { lang } : undefined,
      anonymousFallback: true,
    }
  )
  return res.data
}
