import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import type { TopNavLink } from '../../types'
import { TopNav } from '../top-nav'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    disabled: _disabled,
    children,
    ...rest
  }: ComponentProps<'a'> & {
    to: string
    disabled?: boolean
    children?: ReactNode
  }) => (
    <a {...rest} href={to}>
      {children}
    </a>
  ),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

const links: TopNavLink[] = [
  { title: 'Home', href: '/' },
  { title: 'Video cards', href: '/video-cards', badge: 'Beta' },
  { title: 'Docs', href: 'https://example.com/docs', external: true },
  { title: 'Invite', href: '/affiliate' },
]

/**
 * Lays the row out as a browser would: links are 100 wide, `room` is what the
 * header leaves for them and the menu, and `count` links stay on the first line.
 */
function layOut(room: number, count: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(
    function offsetTop(this: HTMLElement) {
      const index = [...(this.parentElement?.children ?? [])].indexOf(this)
      return index < count ? 0 : 32
    }
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function rect(this: HTMLElement) {
      return new DOMRect(0, 0, this.tagName === 'NAV' ? room : 100, 32)
    }
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

it('shows every link and no menu while they all fit', () => {
  layOut(400, 4)
  render(<TopNav links={links} />)

  expect(screen.getAllByRole('link')).toHaveLength(links.length)
  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
})

it('drops the menu again once the links fit in the room it takes', () => {
  layOut(420, 3)
  render(<TopNav links={links} />)

  expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
  expect(screen.getByRole('link', { name: 'Invite' })).toBeInTheDocument()
})

it('moves the links that do not fit into the More menu', async () => {
  layOut(280, 2)
  render(<TopNav links={links} />)

  expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass(
    'invisible'
  )
  expect(screen.getByText('Docs')).toHaveClass('invisible')
  expect(screen.getByText('Invite')).toHaveClass('invisible')

  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  const items = await screen.findAllByRole('menuitem')
  expect(items.map((item) => item.textContent)).toEqual(['Docs', 'Invite'])
  expect(items[0]).toHaveAttribute('target', '_blank')
  expect(items[1]).toHaveAttribute('href', '/affiliate')
})

it('reports a click on a link in the More menu, so a page can ask for sign-in', async () => {
  layOut(380, 3)
  const onLinkClick = vi.fn((event: { preventDefault: () => void }) =>
    event.preventDefault()
  )
  render(<TopNav links={links} onLinkClick={onLinkClick} />)

  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Invite' }))
  expect(onLinkClick).toHaveBeenCalledWith(expect.anything(), links[3])
})
