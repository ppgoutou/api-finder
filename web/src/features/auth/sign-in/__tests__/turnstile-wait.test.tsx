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
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { login } from '@/features/auth/api'

import { UserAuthForm } from '../components/user-auth-form'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children: ReactNode }) => <a href='#'>{props.children}</a>,
}))
vi.mock('@/features/auth/api', () => ({
  login: vi.fn(),
  wechatLoginByCode: vi.fn(),
}))
vi.mock('@/features/auth/components/oauth-providers', () => ({
  OAuthProviders: () => null,
}))
vi.mock('@/features/auth/hooks/use-auth-redirect', () => ({
  useAuthRedirect: () => ({ handleLoginResult: vi.fn() }),
}))
vi.mock('@/lib/passkey', () => ({
  isPasskeySupported: () => Promise.resolve(false),
}))
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({
    status: { turnstile_check: true, turnstile_site_key: 'site-key' },
  }),
}))
// Stands in for Cloudflare: each mounted widget can be solved once.
vi.mock('@/components/turnstile', () => ({
  Turnstile: (props: { onVerify: (token: string) => void }) => (
    <button type='button' onClick={() => props.onVerify('fresh-token')}>
      solve check
    </button>
  ),
}))

afterEach(() => {
  vi.mocked(login).mockReset()
})

function fillCredentials() {
  fireEvent.change(screen.getByLabelText('Username or Email'), {
    target: { value: 'user1' },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'wrong-password' },
  })
}

it('keeps sign in disabled until the human check hands out a token', () => {
  render(<UserAuthForm />)

  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'solve check' }))

  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
})

it('a failed sign in waits for a new check before the next try', async () => {
  vi.mocked(login).mockResolvedValue({ success: false, message: 'nope' })
  render(<UserAuthForm />)
  fillCredentials()
  fireEvent.click(screen.getByRole('button', { name: 'solve check' }))

  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

  await vi.waitFor(() =>
    expect(login).toHaveBeenCalledWith(
      expect.objectContaining({ turnstile: 'fresh-token' })
    )
  )
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
  )
})
