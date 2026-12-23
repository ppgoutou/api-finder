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
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import i18next from 'i18next'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EN_DOCS } from '../content/en'
import { ZH_DOCS } from '../content/zh'
import { Docs } from '../index'
import { detectCodeLanguage, highlightCode } from '../lib/highlight'
import { outlineSection } from '../lib/outline'

vi.mock('@/components/layout', () => ({
  PublicLayout: (props: { children: ReactNode }) => (
    <main>{props.children}</main>
  ),
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: { server_address: 'https://api.example.com/' } }),
}))

const videoCards = vi.hoisted(() => ({ open: false, pool: [] as unknown[] }))
vi.mock('@/features/video-cards/hooks/use-video-cards', () => ({
  useVideoCards: () => videoCards,
}))
vi.mock('@/features/pricing/hooks/use-pricing-data', () => ({
  usePricingData: () => ({
    allModels: [
      { model_name: 'magi-2-or-MF', display_name: 'MAGI-2' },
      { model_name: 'magi-2-MF', display_name: 'MAGI-2 Flat' },
      { model_name: 'gem-MF', display_name: 'Gemini Omni 1.2 Flash' },
    ],
  }),
}))

afterEach(async () => {
  videoCards.open = false

  vi.restoreAllMocks()
  await i18next.changeLanguage('en')
})

/**
 * Puts the reader part-way down the page: every anchor up to and including
 * `readingId` has passed the reading line, the rest are still below it.
 */
function scrollTo(readingId: string) {
  const anchors = EN_DOCS.sections.flatMap((section) => [
    section.id,
    ...outlineSection(section, '').headings.map((heading) => heading.id),
  ])
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
    20000
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      const passed = anchors.indexOf(this.id) <= anchors.indexOf(readingId)
      return { top: passed ? 0 : 1000 } as DOMRect
    }
  )
  fireEvent.scroll(window)
}

describe('Docs', () => {
  it('keeps the same section anchors in every language', () => {
    expect(ZH_DOCS.sections.map((section) => section.id)).toEqual(
      EN_DOCS.sections.map((section) => section.id)
    )
  })

  it.each([
    ['English', EN_DOCS],
    ['Chinese', ZH_DOCS],
  ])('keeps models no longer sold out of the %s docs', (_language, docs) => {
    expect(JSON.stringify(docs)).not.toMatch(
      /doubao-seedance-2-0|happywan-AM|gpt-image-2\.5-flare-02|gpt-image-2\.6-01/
    )
  })

  it('explains the two products only to accounts in the card pool', () => {
    const { unmount } = render(<Docs />)
    expect(
      screen.queryByText('How the two products are paid for')
    ).not.toBeInTheDocument()
    unmount()

    videoCards.open = true
    videoCards.pool = [{ model: 'magi-2-MF' }, { model: 'gem-MF' }]
    render(<Docs />)
    const row = screen
      .getByText('magi-2-or-MF')
      .closest('tr') as HTMLElement
    expect(within(row).getByText('MAGI-2')).toBeInTheDocument()
    expect(within(row).getByText('magi-2-MF')).toBeInTheDocument()
    const cardsOnly = screen.getByText('gem-MF').closest('tr') as HTMLElement
    expect(within(cardsOnly).getByText('None')).toBeInTheDocument()
  })

  it('shows the English docs with the site address for non-Chinese interfaces', () => {
    render(<Docs />)

    expect(
      screen.getByRole('heading', { level: 1, name: EN_DOCS.title })
    ).toBeInTheDocument()
    expect(document.body.textContent).toContain(
      'curl https://api.example.com/v1/videos'
    )
    expect(document.body.textContent).not.toContain('{{BASE_URL}}')
  })

  it.each([
    ['en', EN_DOCS],
    ['zhCN', ZH_DOCS],
  ])(
    'shows the multi-connection download command for %s in the download section',
    async (language, docs) => {
      await i18next.changeLanguage(language)
      render(<Docs />)

      const downloadTitle = docs.sections.find(
        (section) => section.id === 'download'
      )?.title
      const download = screen.getByRole('region', { name: downloadTitle })
      expect(download.textContent).toContain('Range')
      expect(download.textContent).toContain('aria2c -x 8 -s 8')
      expect(download.textContent).toContain(
        '"https://api.example.com/v1/videos/$TASK_ID/content"'
      )
    }
  )

  it.each([
    ['en', EN_DOCS],
    ['zhCN', ZH_DOCS],
  ])(
    'shows the image generation request for %s in the images section',
    async (language, docs) => {
      await i18next.changeLanguage(language)
      render(<Docs />)

      const imagesTitle = docs.sections.find(
        (section) => section.id === 'images'
      )?.title
      const images = screen.getByRole('region', { name: imagesTitle })
      expect(images.textContent).toContain(
        'curl https://api.example.com/v1/images/generations'
      )
      expect(images.textContent).toContain('"response_format": "b64_json"')
    }
  )

  it.each([
    ['en', EN_DOCS],
    ['zhCN', ZH_DOCS],
  ])(
    'shows the chat completions request for %s in the chat section',
    async (language, docs) => {
      await i18next.changeLanguage(language)
      render(<Docs />)

      const chatTitle = docs.sections.find(
        (section) => section.id === 'chat'
      )?.title
      const chat = screen.getByRole('region', { name: chatTitle })
      expect(chat.textContent).toContain(
        'curl https://api.example.com/v1/chat/completions'
      )
      expect(chat.textContent).toContain('DeepSeek-Flash')
    }
  )

  it.each(['zhCN', 'zhTW'])(
    'shows the Chinese docs for %s',
    async (language) => {
      await i18next.changeLanguage(language)
      render(<Docs />)

      expect(
        screen.getByRole('heading', { level: 1, name: ZH_DOCS.title })
      ).toBeInTheDocument()
    }
  )

  it('links the table of contents to every section', () => {
    render(<Docs />)

    const toc = screen.getByRole('navigation', { name: 'On this page' })
    for (const section of EN_DOCS.sections) {
      expect(
        within(toc).getByRole('link', { name: section.title })
      ).toHaveAttribute('href', `#${section.id}`)
      expect(
        screen.getByRole('region', { name: section.title })
      ).toHaveAttribute('id', section.id)
    }
  })

  it.each([
    ['English', EN_DOCS],
    ['Chinese', ZH_DOCS],
  ])(
    'puts every section in exactly one navigation group in the %s docs',
    (_language, docs) => {
      expect(docs.groups.flatMap((group) => group.sections)).toEqual(
        docs.sections.map((section) => section.id)
      )
    }
  )

  it('gives subheadings the same anchors in every language', () => {
    const anchors = (docs: typeof EN_DOCS) =>
      docs.sections.flatMap((section) =>
        outlineSection(section, '').headings.map((heading) => heading.id)
      )

    expect(anchors(ZH_DOCS)).toEqual(anchors(EN_DOCS))
    expect(anchors(EN_DOCS)).toContain('models-1')
  })

  it('marks the section being read in the table of contents after a scroll', async () => {
    render(<Docs />)
    const toc = screen.getByRole('navigation', { name: 'On this page' })
    const title = (id: string) =>
      EN_DOCS.sections.find((section) => section.id === id)?.title

    scrollTo('create')

    await waitFor(() =>
      expect(
        within(toc).getByRole('link', { name: title('create') })
      ).toHaveAttribute('aria-current', 'location')
    )
    expect(
      within(toc).getByRole('link', { name: title('models') })
    ).not.toHaveAttribute('aria-current')
  })

  it('opens the section being read to its subheadings in the table of contents', async () => {
    render(<Docs />)
    const toc = screen.getByRole('navigation', { name: 'On this page' })
    const models = EN_DOCS.sections[3]
    const headings = outlineSection(models, '').headings

    scrollTo('models-2')

    await waitFor(() =>
      expect(
        within(toc).getByRole('link', { name: models.title })
      ).toHaveAttribute('aria-current', 'location')
    )
    for (const heading of headings) {
      expect(
        within(toc).getByRole('link', { name: heading.title })
      ).toHaveAttribute('href', `#${heading.id}`)
      expect(
        screen.getByRole('heading', { level: 3, name: heading.title })
      ).toHaveAttribute('id', heading.id)
    }
  })

  it('scrolls the sidebar to the section being read when it is out of view there', async () => {
    render(<Docs />)
    const toc = screen.getByRole('navigation', { name: 'On this page' })
    const sidebar = toc.parentElement as HTMLElement
    const faq = EN_DOCS.sections.find((section) => section.id === 'faq')
    vi.spyOn(sidebar, 'clientHeight', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(700)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120)

    scrollTo('faq')

    await waitFor(() =>
      expect(
        within(toc).getByRole('link', { name: faq?.title })
      ).toHaveAttribute('aria-current', 'location')
    )
    expect(sidebar.scrollTop).toBe(420)
  })

  it('sets the endpoint list as a table of methods and paths', () => {
    render(<Docs />)

    const overview = screen.getByRole('region', {
      name: EN_DOCS.sections[0].title,
    })
    const table = within(overview).getByRole('table')
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2)
    expect(
      within(table).getByRole('row', { name: /^POST \/v1\/videos / })
    ).toBeInTheDocument()
    expect(
      within(table).getByRole('row', { name: /^GET \/v1\/videos\/\{id\} / })
    ).toBeInTheDocument()
  })

  it('keeps links out of the page in a new tab', () => {
    render(<Docs />)

    const support = screen.getByRole('region', {
      name: EN_DOCS.sections.at(-1)?.title,
    })
    for (const link of within(support).getAllByRole('link')) {
      if (link.getAttribute('href')?.startsWith('#')) continue
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
  })

  it.each([
    ['curl https://api.example.com/v1/videos \\\n  -H "x: y"', 'bash'],
    ['aria2c -x 8 -s 8 \\', 'bash'],
    ['{\n  "model": "seedance-2.0-YH"\n}', 'json'],
    ['import os\nimport time\n\nimport requests', 'python'],
    ['// Node.js 18+ (built-in fetch)\nconst headers = {}', 'javascript'],
    ['Authorization: Bearer sk-xxxxxxxxxxxxxxxx', undefined],
  ])('names the language of the sample %j as %s', (code, language) => {
    expect(detectCodeLanguage(code)).toBe(language)
  })

  it('colours a sample without changing its text', async () => {
    const code = '{\n  "seconds": 5,\n  "ratio": "16:9"\n}'

    const lines = await highlightCode(code, 'json')

    expect(
      lines
        .map((line) => line.map((token) => token.content).join(''))
        .join('\n')
    ).toBe(code)
    expect(
      new Set(lines.flat().map((token) => token.color)).size
    ).toBeGreaterThan(1)
  })
})
