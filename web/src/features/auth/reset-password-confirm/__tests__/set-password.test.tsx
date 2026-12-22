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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { resetPassword } from '@/features/auth/api'

import { ResetPasswordConfirm, type ResetPasswordSearchParams } from '..'

vi.mock('@/features/auth/api', () => ({ resetPassword: vi.fn() }))
vi.mock('../../auth-layout', () => ({
  AuthLayout: (props: { children: ReactNode }) => props.children,
}))

beforeEach(() => vi.mocked(resetPassword).mockReset())

async function renderPage(link: ResetPasswordSearchParams) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <ResetPasswordConfirm {...link} />,
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 1 })
}

const LINK = { email: 'name@example.com', token: 'one-time-token' }

function submit(password: string, again: string) {
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: password },
  })
  fireEvent.change(screen.getByLabelText('Enter it again'), {
    target: { value: again },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
}

it('saves the password the user typed and leads to sign in', async () => {
  vi.mocked(resetPassword).mockResolvedValue({ success: true, message: '' })
  await renderPage(LINK)
  submit('my new password', 'my new password')

  expect(
    await screen.findByRole('heading', { name: 'New password saved' })
  ).toBeVisible()
  expect(resetPassword).toHaveBeenCalledWith({
    ...LINK,
    password: 'my new password',
  })
  expect(document.body.textContent).not.toContain('my new password')
  expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute(
    'href',
    '/sign-in'
  )
})

it.each([
  ['short', 'short', 'Password must contain between 8 and 128 characters.'],
  ['long enough', 'something else', "Passwords don't match."],
])('refuses %s / %s without using the link', async (password, again, text) => {
  await renderPage(LINK)
  submit(password, again)

  expect(await screen.findByText(text)).toBeVisible()
  expect(resetPassword).not.toHaveBeenCalled()
})

it('offers a new link when the server says this one is used or expired', async () => {
  vi.mocked(resetPassword).mockResolvedValue({
    success: false,
    message: 'Password reset link is invalid or has expired',
  })
  await renderPage(LINK)
  submit('my new password', 'my new password')

  expect(
    await screen.findByRole('link', { name: 'Send a new link' })
  ).toHaveAttribute('href', '/forgot-password')
  await waitFor(() =>
    expect(screen.queryByLabelText('New password')).toBeNull()
  )
})

it('shows no password form without a complete link', async () => {
  await renderPage({ email: 'name@example.com' })
  expect(
    screen.getByRole('heading', { name: 'This link no longer works' })
  ).toBeVisible()
  expect(screen.queryByLabelText('New password')).toBeNull()
})
