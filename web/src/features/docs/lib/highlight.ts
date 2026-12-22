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
import type { HighlighterCore, ThemedToken } from 'shiki'

export type CodeLanguage = 'bash' | 'json' | 'python' | 'javascript'

const CODE_THEME = 'github-dark-default'

/**
 * Names the language of a docs sample from how it starts. Samples in a
 * language not listed here stay plain text.
 */
export function detectCodeLanguage(code: string): CodeLanguage | undefined {
  const start = code.trimStart()
  if (/^(curl|aria2c)\s/.test(start)) return 'bash'
  if (/^[{[]/.test(start)) return 'json'
  if (/^(\/\/|const\s|let\s|import\s[^\n]*\sfrom\s)/.test(start)) {
    return 'javascript'
  }
  if (/^(import|from)\s+[\w.]+/.test(start)) return 'python'
  return undefined
}

let highlighter: Promise<HighlighterCore> | undefined

/**
 * Colours a sample line by line. The highlighter and its four grammars load
 * on first use, in their own chunks, and are shared by every sample.
 */
export async function highlightCode(
  code: string,
  language: CodeLanguage
): Promise<ThemedToken[][]> {
  highlighter ??= Promise.all([
    import('shiki/core'),
    import('shiki/engine/javascript'),
    import('shiki/themes/github-dark-default.mjs'),
    import('shiki/langs/bash.mjs'),
    import('shiki/langs/json.mjs'),
    import('shiki/langs/python.mjs'),
    import('shiki/langs/javascript.mjs'),
  ]).then(([core, engine, theme, ...languages]) =>
    core.createHighlighterCore({
      engine: engine.createJavaScriptRegexEngine(),
      themes: [theme.default],
      langs: languages.map((module) => module.default),
    })
  )
  return (await highlighter).codeToTokensBase(code, {
    lang: language,
    theme: CODE_THEME,
  })
}
