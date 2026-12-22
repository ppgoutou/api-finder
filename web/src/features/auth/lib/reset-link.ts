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
declare global {
  interface Window {
    /** Set by the first script in index.html. */
    __passwordResetQuery?: string
  }
}

/**
 * The address and one-time token from a password reset link. index.html takes
 * them out of the address bar before any analytics script can read the URL, so
 * they are only available here, until the page is reloaded.
 */
export function readPasswordResetLink(): { email?: string; token?: string } {
  const query = new URLSearchParams(
    window.__passwordResetQuery ?? window.location.search
  )
  return {
    email: query.get('email') || undefined,
    token: query.get('token') || undefined,
  }
}
