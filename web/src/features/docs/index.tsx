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
import { ChevronDown, TextAlignStart } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { useVideoCards } from '@/features/video-cards/hooks/use-video-cards'
import { useStatus } from '@/hooks/use-status'
import { normalizeInterfaceLanguage } from '@/i18n/languages'

import { CodeSample } from './components/code-sample'
import { DocNav } from './components/doc-nav'
import { DocProse } from './components/doc-prose'
import { EN_DOCS } from './content/en'
import { ZH_DOCS } from './content/zh'
import { useActiveAnchor } from './hooks/use-active-anchor'
import { withProductsChapter } from './lib/card-products'
import { outlineSection } from './lib/outline'

/**
 * Developer documentation for the API. Chinese interfaces read the Chinese
 * version; every other language reads the English one.
 */
export function Docs() {
  const { t, i18n } = useTranslation()
  const { status } = useStatus()
  const [menuOpen, setMenuOpen] = useState(false)
  const sidebar = useRef<HTMLDivElement>(null)
  const language = normalizeInterfaceLanguage(
    i18n.resolvedLanguage || i18n.language
  )
  const videoCards = useVideoCards()
  const { allModels } = usePricingData(videoCards.open, false, true)
  const base = language === 'zhCN' || language === 'zhTW' ? ZH_DOCS : EN_DOCS
  const content = useMemo(
    () =>
      videoCards.open
        ? withProductsChapter(base, videoCards.pool, allModels)
        : base,
    [base, videoCards.open, videoCards.pool, allModels]
  )
  const baseUrl = (
    (status?.server_address as string | undefined) || window.location.origin
  ).replace(/\/+$/, '')

  const sections = useMemo(
    () => content.sections.map((section) => outlineSection(section, baseUrl)),
    [content, baseUrl]
  )
  const anchors = useMemo(
    () =>
      sections.flatMap((section) => [
        section.id,
        ...section.headings.map((heading) => heading.id),
      ]),
    [sections]
  )
  const activeId = useActiveAnchor(anchors)
  const activeSection = sections.find(
    (section) =>
      section.id === activeId ||
      section.headings.some((heading) => heading.id === activeId)
  )

  // The sidebar scrolls on its own when it is taller than the window; keep
  // the section being read, with its subheadings, in view there.
  useEffect(() => {
    const box = sidebar.current
    const item = box?.querySelector('[aria-current="location"]')?.parentElement
    if (!box || !item) return
    const top = item.offsetTop
    const bottom = top + item.offsetHeight
    if (top < box.scrollTop) {
      box.scrollTop = top
    } else if (bottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = bottom - box.clientHeight
    }
  }, [activeId])

  // A section left out of every group still gets a place in the navigation.
  const grouped = new Set(content.groups.flatMap((group) => group.sections))
  const navGroups = content.groups.map((group) => ({
    title: group.title,
    sections: sections.filter((section) => group.sections.includes(section.id)),
  }))
  const ungrouped = sections.filter((section) => !grouped.has(section.id))
  if (ungrouped.length > 0) {
    navGroups.push({ title: t('On this page'), sections: ungrouped })
  }

  return (
    <PublicLayout showMainContainer={false}>
      <main className='bg-background min-h-svh pt-16 lg:pt-20'>
        <div className='bg-background/90 border-border sticky top-16 z-20 border-b px-4 py-2 backdrop-blur lg:hidden'>
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger
              render={
                <Button
                  variant='outline'
                  className='w-full justify-between font-normal'
                />
              }
            >
              <span className='flex min-w-0 items-center gap-2'>
                <TextAlignStart aria-hidden='true' />
                <span className='text-muted-foreground shrink-0'>
                  {t('On this page')}
                </span>
                <span className='truncate font-medium'>
                  {activeSection?.title}
                </span>
              </span>
              <ChevronDown aria-hidden='true' />
            </SheetTrigger>
            <SheetContent side='left' className='w-72 overflow-y-auto'>
              <SheetHeader>
                <SheetTitle>{content.title}</SheetTitle>
              </SheetHeader>
              <div className='px-3 pb-6'>
                <DocNav
                  label={t('On this page')}
                  groups={navGroups}
                  activeId={activeId}
                  onNavigate={() => setMenuOpen(false)}
                />
              </div>
            </SheetContent>
          </Sheet>
        </div>

        <div className='mx-auto flex w-full max-w-[76rem] gap-12 px-4 pt-8 pb-24 md:px-8 lg:pt-10'>
          <aside className='hidden w-56 shrink-0 lg:block'>
            <div
              ref={sidebar}
              className='sticky top-24 -ml-3 max-h-[calc(100svh-7rem)] overflow-y-auto pb-6'
            >
              <DocNav
                label={t('On this page')}
                groups={navGroups}
                activeId={activeId}
              />
            </div>
          </aside>

          <article className='max-w-[52rem] min-w-0 flex-1'>
            <header className='border-border mb-10 border-b pb-8'>
              <h1 className='text-heading-2 tracking-tight'>{content.title}</h1>
              <p className='text-muted-foreground text-body-lg mt-4 max-w-[44rem]'>
                {content.intro}
              </p>
            </header>

            {sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                aria-labelledby={`${section.id}-title`}
                className='border-border/70 mt-12 scroll-mt-24 border-t pt-12 first-of-type:mt-0 first-of-type:border-t-0 first-of-type:pt-0 lg:scroll-mt-14'
              >
                <h2
                  id={`${section.id}-title`}
                  className='mb-5 text-2xl font-semibold tracking-tight'
                >
                  <a href={`#${section.id}`} className='group'>
                    {section.title}
                    <span
                      aria-hidden='true'
                      className='text-muted-foreground/60 ml-2 font-normal opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100'
                    >
                      #
                    </span>
                  </a>
                </h2>
                {section.blocks.map((block) =>
                  block.type === 'code' ? (
                    <CodeSample
                      key={block.key}
                      label={block.label}
                      code={block.code}
                    />
                  ) : (
                    <DocProse key={block.key} entries={block.entries} />
                  )
                )}
              </section>
            ))}
          </article>
        </div>
      </main>
    </PublicLayout>
  )
}
