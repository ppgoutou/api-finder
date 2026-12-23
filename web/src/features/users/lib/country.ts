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

/**
 * Names the country Cloudflare placed a user in at sign-up, in the interface
 * language. `locale` must already be an Intl locale (see toIntlLocale).
 * Cloudflare reports Tor exits as T1, which is not a region Intl knows.
 */
export function formatRegisterCountry(
  code: string | undefined,
  locale: string | undefined
): string {
  const country = (code ?? '').trim().toUpperCase()
  if (!country) return ''
  if (country === 'T1') return 'Tor'
  try {
    const name = new Intl.DisplayNames(locale ? [locale] : undefined, {
      type: 'region',
      fallback: 'code',
    }).of(country)
    return name ?? country
  } catch {
    return country
  }
}

/**
 * Flag emoji for a sign-up country, or '' when there is no country to show:
 * nothing recorded, or Cloudflare's XX (unknown) and T1 (Tor).
 */
export function registerCountryFlag(code: string | undefined): string {
  const country = (code ?? '').trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(country) || country === 'XX') return ''
  return String.fromCodePoint(
    ...Array.from(country, (letter) => 0x1f1e6 + letter.charCodeAt(0) - 65)
  )
}
