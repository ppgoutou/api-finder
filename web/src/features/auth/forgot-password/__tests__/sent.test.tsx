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
import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

import { sendPasswordResetEmail } from '@/features/auth/api'

import { ForgotPassword } from '..'

vi.mock('@/features/auth/api', () => ({ sendPasswordResetEmail: vi.fn() }))
vi.mock('@/hooks/use-status', () => ({ useStatus: () => ({ status: {} }) }))
vi.mock('../../auth-layout', () => ({
  AuthLayout: (props: { children: ReactNode }) => props.children,
}))

beforeEach(() => vi.mocked(sendPasswordResetEmail).mockReset())

async function renderPage() {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <ForgotPassword /> }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)
  await screen.findByRole('heading', { level: 1 })
}

it('says a mail may arrive, then lets the user change the address', async () => {
  vi.mocked(sendPasswordResetEmail).mockResolvedValue({
    success: true,
    message: '',
  })
  await renderPage()
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'name@example.com' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send reset email' }))

  expect(
    await screen.findByRole('heading', { name: 'Check your inbox' })
  ).toBeVisible()
  expect(screen.getByText(/^If this email has an account/)).toBeVisible()
  expect(screen.getByRole('button', { name: /^Resend/ })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Use another email' }))
  expect(screen.getByLabelText('Email')).toHaveValue('name@example.com')
})

it('stays on the form when the request fails', async () => {
  vi.mocked(sendPasswordResetEmail).mockResolvedValue({
    success: false,
    message: 'Invalid parameters',
  })
  await renderPage()
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'name@example.com' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Send reset email' }))

  await vi.waitFor(() => expect(sendPasswordResetEmail).toHaveBeenCalled())
  expect(screen.queryByRole('heading', { name: 'Check your inbox' })).toBeNull()
})
