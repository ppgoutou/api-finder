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
import { useTranslation } from 'react-i18next'

/** Writes a length of time in words, such as "2m 10s". */
export function useElapsedText(): (seconds: number) => string {
  const { t } = useTranslation()
  return (seconds) => {
    const whole = Math.max(0, Math.floor(seconds))
    if (whole < 60) return t('{{seconds}}s', { seconds: whole })
    return t('{{minutes}}m {{seconds}}s', {
      minutes: Math.floor(whole / 60),
      seconds: whole % 60,
    })
  }
}
