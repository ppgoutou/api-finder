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

export type NewYearCountdown =
  | {
      phase: 'counting'
      /** The year that starts at the end of the count. */
      year: number
      days: number
      hours: number
      minutes: number
      seconds: number
    }
  | { phase: 'celebrating'; year: number }

/**
 * Time left until 1 January in the visitor's own time zone. In January the
 * new year has begun, so it is a celebration instead of a count.
 */
export function newYearCountdown(now: Date): NewYearCountdown {
  if (now.getMonth() === 0) {
    return { phase: 'celebrating', year: now.getFullYear() }
  }
  const year = now.getFullYear() + 1
  const left = Math.max(
    0,
    Math.floor((new Date(year, 0, 1).getTime() - now.getTime()) / 1000)
  )
  return {
    phase: 'counting',
    year,
    days: Math.floor(left / 86400),
    hours: Math.floor(left / 3600) % 24,
    minutes: Math.floor(left / 60) % 60,
    seconds: left % 60,
  }
}
