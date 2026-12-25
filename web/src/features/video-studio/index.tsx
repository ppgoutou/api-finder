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
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Main } from '@/components/layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { VideoCardReturnNotice } from '@/features/video-cards/components/video-card-return-notice'
import { QuickTopupDialog } from '@/features/wallet/components/quick-topup-dialog'
import { TopupReturnNotice } from '@/features/wallet/components/topup-return-notice'
import { FirstVideoCard } from '@/features/welcome-gift'
import { PX_SHOW_LINKS_ENABLED, pxShowUrl } from '@/lib/partner-links'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { useStudioHandoff } from '@/stores/studio-handoff-store'

import { Composer } from './components/composer'
import { GalleryList } from './components/gallery-list'
import { ImageComposer } from './components/image-composer'
import { ImageWorksList } from './components/image-works-list'
import { NextOrderOffer } from './components/next-order-offer'
import { NotifyOffer } from './components/notify-offer'
import { StudioChat } from './components/studio-chat'
import { StudioRules } from './components/studio-rules'
import { WorksList } from './components/works-list'
import { keepDraftAside, wouldLoseDraft } from './lib/draft-storage'
import type { StudioDraft, StudioKind, StudioTab } from './types'

type WorksTab = 'mine' | 'gallery'

/** A past work loaded back into the composer of its kind. */
interface EditedWork {
  kind: StudioKind
  draft: Partial<StudioDraft>
  size?: string
  pickModel?: boolean
  /** A first video filled in for a new account, until it is submitted. */
  firstVideo?: boolean
  /** Changes on every load, so the composer starts over from the work. */
  key: number
}

/** Creation page: a prompt canvas for videos or images over the latest works. */
export function VideoStudio() {
  const { t } = useTranslation()
  const search = useSearch({ from: '/_authenticated/video-studio/' })
  const navigate = useNavigate({ from: '/video-studio/' })
  const tab: StudioTab = search.kind ?? 'video'
  const isChat = tab === 'chat'
  // The works under a conversation are not shown; drafts stay video ones.
  const kind: StudioKind = tab === 'chat' ? 'video' : tab
  const userId = useAuthStore((state) => state.auth.user?.id)
  const handoff = useStudioHandoff((state) => state.handoff)
  const setHandoff = useStudioHandoff((state) => state.set)
  // A work another page sent here for editing; that page already asked.
  const [edited, setEdited] = useState<EditedWork | null>(() => {
    if (!handoff) return null
    // Before the composer saves the work over it, the draft goes aside.
    if (wouldLoseDraft(handoff.kind, userId, handoff.draft.prompt)) {
      keepDraftAside(handoff.kind, userId)
    }
    return { ...handoff, key: 1 }
  })
  const [replacing, setReplacing] = useState<Omit<EditedWork, 'key'> | null>(
    null
  )
  // Someone who has never been charged has no videos to look at yet, so the
  // gallery's examples come first.
  const neverCharged = useAuthStore(
    (state) => state.auth.user?.used_quota === 0
  )
  const [worksTab, setWorksTab] = useState<WorksTab>(
    neverCharged || search.works === 'gallery' ? 'gallery' : 'mine'
  )
  const [topupOpen, setTopupOpen] = useState(false)
  const composerRef = useRef<HTMLElement>(null)
  const worksRef = useRef<HTMLElement>(null)
  // The work the page opened with is already loaded above.
  const openedWith = useRef(handoff)

  const loadWork = (work: Omit<EditedWork, 'key'>) => {
    setEdited((current) => ({ ...work, key: (current?.key ?? 0) + 1 }))
    composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // A work sent while the page is open, such as the welcome gift's first
  // video, is loaded like one the page opened with.
  useEffect(() => {
    if (!handoff) return
    setHandoff(null)
    if (handoff === openedWith.current) return
    if (handoff.kind !== tab) {
      navigate({ search: { kind: handoff.kind }, replace: true })
    }
    if (wouldLoseDraft(handoff.kind, userId, handoff.draft.prompt)) {
      setReplacing(handoff)
    } else {
      loadWork(handoff)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs once per handoff
  }, [handoff])
  const editWork = (
    draft: Partial<StudioDraft>,
    size?: string,
    pickModel?: boolean
  ) => {
    const work = { kind, draft, size, pickModel }
    if (wouldLoseDraft(kind, userId, draft.prompt)) setReplacing(work)
    else loadWork(work)
  }
  const showSubmitted = () => {
    setWorksTab('mine')
    setEdited((current) =>
      current?.firstVideo ? { ...current, firstVideo: false } : current
    )
    // After the new cards are drawn.
    requestAnimationFrame(() =>
      worksRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      })
    )
  }
  // A reply becomes the video composer's prompt, like a past work would.
  const filmReply = (prompt: string) => {
    const work = { kind: 'video' as const, draft: { prompt } }
    navigate({ search: { kind: 'video' }, replace: true })
    if (wouldLoseDraft('video', userId, prompt)) setReplacing(work)
    else loadWork(work)
  }
  const editedDraft = edited?.kind === kind ? edited : null
  let heading = t('Create a video, bring your ideas to life')
  if (tab === 'image') heading = t('Create an image, bring your ideas to life')
  if (isChat) heading = t('Chat with a model before you build with it')

  return (
    <Main>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <div className='mx-auto flex w-full max-w-[1800px] flex-col gap-10 px-3 pt-6 pb-32 sm:px-4 md:py-10'>
          <section
            ref={composerRef}
            className='flex scroll-mt-4 flex-col items-center gap-5'
          >
            <h1 className='text-page-title text-center md:text-2xl'>
              {heading}
            </h1>
            {isChat && (
              <p className='text-muted-foreground -mt-2 text-center text-sm'>
                {t('The same models and prices as the API.')}
              </p>
            )}
            {PX_SHOW_LINKS_ENABLED && !isChat && (
              <a
                href={pxShowUrl('studio')}
                target='_blank'
                rel='noopener noreferrer'
                className='text-muted-foreground hover:text-foreground -mt-2 inline-flex items-center gap-1 text-center text-sm transition-colors'
              >
                {t('Making a multi-shot short drama? Try our partner PX Show')}
                <ArrowUpRight className='size-3.5 shrink-0' aria-hidden />
              </a>
            )}
            {search.topup && (
              <div className='w-full max-w-5xl'>
                <TopupReturnNotice
                  status={search.topup}
                  keptNote={t('Your draft is still here.')}
                  onRetry={() => setTopupOpen(true)}
                  onDismiss={() =>
                    navigate({
                      search: (previous) => ({ ...previous, topup: undefined }),
                      replace: true,
                    })
                  }
                />
              </div>
            )}
            {search.cards && (
              <div className='w-full max-w-5xl'>
                <VideoCardReturnNotice
                  status={search.cards}
                  keptNote={t('Your draft is still here.')}
                  onRetry={() =>
                    void navigate({ to: '/wallet', search: { buy: 'cards' } })
                  }
                  onDismiss={() =>
                    navigate({
                      search: (previous) => ({ ...previous, cards: undefined }),
                      replace: true,
                    })
                  }
                />
              </div>
            )}
            {topupOpen && (
              <QuickTopupDialog
                open
                onOpenChange={setTopupOpen}
                returnPage='studio'
              />
            )}
            <Tabs
              value={tab}
              onValueChange={(value) => {
                setEdited(null)
                navigate({
                  search: { kind: value as StudioTab },
                  replace: true,
                })
              }}
            >
              <TabsList>
                <TabsTrigger value='video'>{t('Video')}</TabsTrigger>
                <TabsTrigger value='image'>{t('Image')}</TabsTrigger>
                <TabsTrigger value='chat'>{t('Text chat')}</TabsTrigger>
              </TabsList>
            </Tabs>
            {tab === 'video' && !editedDraft?.firstVideo && (
              <FirstVideoCard onSubmitted={showSubmitted} />
            )}
            {tab === 'video' && editedDraft?.firstVideo && (
              <Alert variant='info' className='w-full max-w-5xl'>
                <AlertDescription>
                  {t(
                    'Your first video is filled in. Change anything you like, then tap Generate video.'
                  )}
                </AlertDescription>
              </Alert>
            )}
            <div className={cn('w-full', isChat ? 'max-w-4xl' : 'max-w-5xl')}>
              {isChat && (
                <StudioChat
                  initialModel={search.model}
                  onUseAsVideoPrompt={filmReply}
                />
              )}
              {tab === 'image' && (
                <ImageComposer
                  key={editedDraft?.key}
                  initialModel={search.model}
                  initialDraft={editedDraft?.draft}
                  initialSize={editedDraft?.size}
                  onSubmitted={showSubmitted}
                />
              )}
              {tab === 'video' && (
                <Composer
                  key={editedDraft?.key}
                  initialModel={search.model}
                  initialDraft={editedDraft?.draft}
                  pickModel={editedDraft?.pickModel}
                  onSubmitted={showSubmitted}
                />
              )}
            </div>
            {tab === 'video' && neverCharged && <StudioRules />}
          </section>
          {!isChat && (
            <section ref={worksRef} className='flex scroll-mt-4 flex-col gap-4'>
              <NextOrderOffer />
              <NotifyOffer />
              {kind === 'image' ? (
                <>
                  <h2 className='text-section-title'>{t('My images')}</h2>
                  <ImageWorksList onEdit={editWork} />
                </>
              ) : (
                <Tabs
                  value={worksTab}
                  onValueChange={(value) => setWorksTab(value as WorksTab)}
                  className='gap-4'
                >
                  <TabsList aria-label={t('Works sections')}>
                    <TabsTrigger value='mine'>{t('My videos')}</TabsTrigger>
                    <TabsTrigger value='gallery'>{t('Gallery')}</TabsTrigger>
                  </TabsList>
                  <TabsContent value='mine' className='flex flex-col gap-4'>
                    <WorksList
                      onEdit={(draft, pickModel) =>
                        editWork(draft, undefined, pickModel)
                      }
                      onBrowseGallery={() => setWorksTab('gallery')}
                    />
                  </TabsContent>
                  <TabsContent value='gallery' className='flex flex-col gap-4'>
                    <GalleryList onReuse={(draft) => editWork(draft)} />
                  </TabsContent>
                </Tabs>
              )}
            </section>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={replacing !== null}
        onOpenChange={(open) => {
          if (!open) setReplacing(null)
        }}
        title={t('Replace what you are writing?')}
        desc={t(
          'The current prompt has not been submitted. It is kept in Recent drafts, so you can bring it back.'
        )}
        cancelBtnText={t('Keep writing')}
        confirmText={t('Replace')}
        handleConfirm={() => {
          if (replacing) {
            keepDraftAside(replacing.kind, userId)
            loadWork(replacing)
          }
          setReplacing(null)
        }}
      />
    </Main>
  )
}
