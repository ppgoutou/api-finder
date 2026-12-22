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
export type SampleLanguage = 'curl' | 'python' | 'node'

/** What the sample request asks for. */
export interface SampleRequest {
  baseUrl: string
  model: string
  prompt: string
  seconds: number
  resolution: string
  ratio: string
}

/** Where the caller's own key goes in the samples. */
export const SAMPLE_API_KEY = 'YOUR_API_KEY'

export const SAMPLE_LANGUAGES: { id: SampleLanguage; label: string }[] = [
  { id: 'curl', label: 'cURL' },
  { id: 'python', label: 'Python' },
  { id: 'node', label: 'Node.js' },
]

function indentBody(body: string, spaces: number): string {
  return body.replaceAll('\n', `\n${' '.repeat(spaces)}`)
}

/** A request that creates one video, ready to run once the key is filled in. */
export function videoRequestSample(
  language: SampleLanguage,
  request: SampleRequest
): string {
  const url = `${request.baseUrl}/v1/videos`
  const body = JSON.stringify(
    {
      model: request.model,
      prompt: request.prompt,
      seconds: request.seconds,
      resolution: request.resolution,
      ratio: request.ratio,
    },
    null,
    2
  )
  if (language === 'python') {
    return [
      'import requests',
      '',
      'response = requests.post(',
      `    "${url}",`,
      `    headers={"Authorization": "Bearer ${SAMPLE_API_KEY}"},`,
      `    json=${indentBody(body, 4)},`,
      ')',
      'print(response.json())',
    ].join('\n')
  }
  if (language === 'node') {
    return [
      `const response = await fetch("${url}", {`,
      '  method: "POST",',
      '  headers: {',
      `    Authorization: "Bearer ${SAMPLE_API_KEY}",`,
      '    "Content-Type": "application/json",',
      '  },',
      `  body: JSON.stringify(${indentBody(body, 2)}),`,
      '});',
      'console.log(await response.json());',
    ].join('\n')
  }
  return [
    `curl ${url} \\`,
    `  -H "Authorization: Bearer ${SAMPLE_API_KEY}" \\`,
    '  -H "Content-Type: application/json" \\',
    // The shell ends a quoted body at an apostrophe.
    `  -d '${indentBody(body, 2).replaceAll("'", String.raw`'\''`)}'`,
  ].join('\n')
}
