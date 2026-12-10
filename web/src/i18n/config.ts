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
import i18n, {
  type BackendModule,
  type InitOptions,
  type ResourceLanguage,
} from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import {
  convertDetectedLanguage,
  INTERFACE_LANGUAGE_STORAGE_KEY,
  toIntlLocale,
  type InterfaceLanguageCode,
} from './languages'

type LocaleModule = { default: Record<string, ResourceLanguage> }

// Each locale file is several hundred KB. Bundling all seven into the entry
// chunk made every visitor download ~5 MB of JSON before the first paint, so
// each language is its own chunk and only the active one (plus the `en`
// fallback) is fetched.
const localeLoaders: Record<
  InterfaceLanguageCode,
  () => Promise<LocaleModule>
> = {
  en: () => import(/* webpackChunkName: "locale-en" */ './locales/en.json'),
  zhCN: () => import(/* webpackChunkName: "locale-zh" */ './locales/zh.json'),
  fr: () => import(/* webpackChunkName: "locale-fr" */ './locales/fr.json'),
  ru: () => import(/* webpackChunkName: "locale-ru" */ './locales/ru.json'),
  ja: () => import(/* webpackChunkName: "locale-ja" */ './locales/ja.json'),
  vi: () => import(/* webpackChunkName: "locale-vi" */ './locales/vi.json'),
  zhTW: () =>
    import(/* webpackChunkName: "locale-zh-TW" */ './locales/zh-TW.json'),
}

// i18next awaits a two-argument `read` that returns a promise.
export const localeBackend = {
  type: 'backend',
  init() {},
  async read(language: string, namespace: string) {
    const load = localeLoaders[language as InterfaceLanguageCode]
    if (!load) return {}
    const module = await load()
    return module.default[namespace] ?? {}
  },
} as unknown as BackendModule

// The detector used to cache every detected language under `i18nextLng`, which
// froze a visitor on whatever language their first visit resolved to. Drop that
// cache so the browser language applies again; only explicit picks are stored.
try {
  localStorage.removeItem('i18nextLng')
} catch {
  // Storage blocked: nothing was cached either.
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = toIntlLocale(language) ?? 'en'
})

export const i18nOptions: InitOptions = {
  fallbackLng: 'en',
  supportedLngs: ['en', 'zhCN', 'fr', 'ru', 'ja', 'vi', 'zhTW'],
  load: 'currentOnly',
  nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
  debug: import.meta.env.DEV,
  interpolation: {
    escapeValue: false, // not needed for react as it escapes by default
  },
  detection: {
    // A language the visitor picked wins; otherwise follow the browser's
    // language list, and fall back to English when none is supported.
    order: ['localStorage', 'navigator'],
    lookupLocalStorage: INTERFACE_LANGUAGE_STORAGE_KEY,
    caches: [],
    // Browsers report `zh-CN`/`zh-TW`/`zh`; map them onto our `zhCN`/`zhTW`
    // codes (non-Chinese codes pass through for normal supportedLngs matching).
    convertDetectedLanguage,
  },
}

/** Settles once the active language's translations have loaded (or failed). */
export const i18nReady = i18n
  .use(localeBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init(i18nOptions)
  .catch(() => undefined)

export default i18n
