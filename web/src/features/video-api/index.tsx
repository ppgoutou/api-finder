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
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { PublicLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { buttonVariants } from '@/components/ui/button'
import { CodeSample } from '@/features/docs/components/code-sample'
import { NotFoundError } from '@/features/errors/not-found-error'
import { ModelCardGrid } from '@/features/pricing/components'
import { useCardPerformance, usePricingData } from '@/features/pricing/hooks'
import { useVipPriceContext } from '@/features/pricing/hooks/use-vip-price-context'
import { modelCoversByName } from '@/features/pricing/lib/card-covers'
import { seriesLatencyByModel } from '@/features/pricing/lib/card-performance'
import type { StudioTab } from '@/features/video-studio/types'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getLandingHub, getLandingPage } from './api'
import type { LandingKind, LandingLang, LandingPage } from './types'

/** The model cards of one family, with live prices from /api/pricing. */
function FamilyModels(props: { page: LandingPage }) {
  const navigate = useNavigate()
  const vip = useVipPriceContext()
  const pricing = usePricingData(true, false, true)
  const ids = useMemo(
    () => new Set(props.page.models.map((m) => m.id)),
    [props.page.models]
  )
  const models = useMemo(
    () => pricing.models.filter((m) => ids.has(m.model_name || '')),
    [pricing.models, ids]
  )
  const modelNames = useMemo(
    () => models.map((model) => model.model_name || ''),
    [models]
  )
  const performance = useCardPerformance(modelNames)
  const covers = useMemo(
    () => modelCoversByName(pricing.categories),
    [pricing.categories]
  )
  // The page lists one family, so its models are one series.
  const seriesLatency = useMemo(
    () =>
      seriesLatencyByModel(
        [modelNames],
        new Map(
          [...performance].map(([name, item]) => [name, item.avgLatencyMs])
        )
      ),
    [modelNames, performance]
  )
  const openModel = useCallback(
    (modelName: string) =>
      navigate({ to: '/pricing/$modelId', params: { modelId: modelName } }),
    [navigate]
  )
  const tryModel = useCallback(
    (modelName: string, kind: StudioTab) =>
      navigate({ to: '/video-studio', search: { model: modelName, kind } }),
    [navigate]
  )

  if (models.length === 0) {
    // Prices are still loading or hidden: link the pricing pages instead.
    return (
      <ul className='list-disc space-y-1 pl-5'>
        {props.page.models.map((m) => (
          <li key={m.id}>
            <Link
              to='/pricing/$modelId'
              params={{ modelId: m.id }}
              className='text-brand dark:text-brand-on-dark hover:underline'
            >
              {m.name}
            </Link>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <ModelCardGrid
      models={models}
      onModelClick={openModel}
      onModelTry={tryModel}
      priceRate={pricing.priceRate}
      usdExchangeRate={pricing.usdExchangeRate}
      vip={vip}
      performance={performance}
      seriesLatency={seriesLatency}
      covers={covers}
    />
  )
}

/**
 * The translator for a landing page: a Japanese page reads in Japanese
 * whatever the interface language, since its copy comes from the server in
 * Japanese.
 */
function useLandingT(lang: LandingLang) {
  const { t, i18n } = useTranslation()
  return useMemo(
    () => (lang === 'ja' ? i18n.getFixedT('ja') : t),
    [lang, i18n, t]
  )
}

/** The index of a landing page kind in lang, for links to it. */
function hubPath(kind: LandingKind, lang: LandingLang) {
  if (kind === 'image') {
    return lang === 'ja' ? '/ja/image-api' : '/image-api'
  }
  return lang === 'ja' ? '/ja/video-api' : '/video-api'
}

/** A link to the same page in the other language. */
function LanguageLink(props: { href?: string; lang: LandingLang }) {
  if (!props.href) return null
  const target = props.lang === 'ja' ? 'en' : 'ja'
  return (
    <a
      href={props.href}
      hrefLang={target}
      lang={target}
      className='text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline'
    >
      {target === 'ja' ? '日本語' : 'English'}
    </a>
  )
}

function Section(props: { title: string; children: React.ReactNode }) {
  return (
    <section className='border-border/50 border-t py-8'>
      <h2 className='mb-4 text-2xl font-semibold tracking-tight'>
        {props.title}
      </h2>
      {props.children}
    </section>
  )
}

/**
 * A model family landing page, such as /video-api/seedance-2-0 or
 * /image-api/nano-banana, or its Japanese version under /ja.
 */
export function VideoApiLanding(props: {
  slug: string
  lang?: LandingLang
  kind?: LandingKind
}) {
  const lang = props.lang ?? 'en'
  const kind = props.kind ?? 'video'
  const t = useLandingT(lang)
  const query = useQuery({
    queryKey: ['seo-landing', kind, props.slug, lang],
    queryFn: async () =>
      requireServerSuccess(await getLandingPage(kind, props.slug, lang)).data,
    meta: { errorToast: false },
    retry: false,
  })

  if (query.isError) {
    return <NotFoundError />
  }
  const page = query.data
  return (
    <PublicLayout>
      <article lang={lang} className='mx-auto max-w-5xl px-4 py-12 md:px-6'>
        {page ? (
          <>
            <header className='mb-8'>
              <div className='mb-2 flex items-center justify-between gap-4'>
                <p className='text-muted-foreground text-eyebrow uppercase'>
                  <Link
                    to={hubPath(kind, lang)}
                    className='hover:text-foreground'
                  >
                    {kind === 'image' ? t('Image APIs') : t('Video APIs')}
                  </Link>
                </p>
                <LanguageLink href={page.alternate} lang={lang} />
              </div>
              <h1 className='font-display text-heading-1'>
                {t('{{name}} API', { name: page.name })}
              </h1>
              <p className='text-muted-foreground mt-3 max-w-3xl leading-relaxed'>
                {page.intro}
              </p>
              <ul className='mt-5 list-disc space-y-1 pl-5'>
                {page.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
              <div className='mt-6 flex flex-wrap gap-3'>
                <Link to='/sign-up' className={buttonVariants()}>
                  {t('Sign up free and start creating')}
                </Link>
                <Link
                  to='/docs'
                  className={buttonVariants({ variant: 'outline' })}
                >
                  {t('Read the API docs')}
                </Link>
              </div>
            </header>

            <Section
              title={t('{{name}} models and prices', { name: page.name })}
            >
              <FamilyModels page={page} />
            </Section>

            {page.sections.map((s) => (
              <Section key={s.heading} title={s.heading}>
                <p className='leading-relaxed'>{s.body}</p>
              </Section>
            ))}

            <Section title={t('Quick start')}>
              <CodeSample label='curl' code={page.sample} />
            </Section>

            <Section title={t('Frequently asked questions')}>
              <dl className='space-y-5'>
                {page.faq.map((q) => (
                  <div key={q.question}>
                    <dt className='font-semibold'>{q.question}</dt>
                    <dd className='text-muted-foreground mt-1 leading-relaxed'>
                      {q.answer}
                    </dd>
                  </div>
                ))}
              </dl>
            </Section>

            {page.related.length > 0 && (
              <Section
                title={
                  kind === 'image'
                    ? t('Other image APIs')
                    : t('Other video APIs')
                }
              >
                <ul className='flex flex-wrap gap-2'>
                  {page.related.map((r) => (
                    <li key={r.href}>
                      <a
                        href={r.href}
                        className={cn(buttonVariants({ variant: 'outline' }))}
                      >
                        {r.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </>
        ) : (
          <LoadingState />
        )}
      </article>
    </PublicLayout>
  )
}

/**
 * The /video-api or /image-api index: one card per model family, in English
 * or Japanese.
 */
export function VideoApiHub(props: { lang?: LandingLang; kind?: LandingKind }) {
  const lang = props.lang ?? 'en'
  const kind = props.kind ?? 'video'
  const t = useLandingT(lang)
  const query = useQuery({
    queryKey: ['seo-landing-hub', kind, lang],
    queryFn: async () =>
      requireServerSuccess(await getLandingHub(kind, lang)).data,
    meta: { errorToast: false },
    retry: false,
  })

  if (query.isError) {
    return <NotFoundError />
  }
  return (
    <PublicLayout>
      <div lang={lang} className='mx-auto max-w-5xl px-4 py-12 md:px-6'>
        <div className='flex items-start justify-between gap-4'>
          <h1 className='font-display text-heading-1'>
            {kind === 'image'
              ? t('AI image generation APIs')
              : t('AI video generation APIs')}
          </h1>
          <LanguageLink href={query.data?.alternate} lang={lang} />
        </div>
        {query.data ? (
          <>
            <p className='text-muted-foreground mt-3 max-w-3xl leading-relaxed'>
              {query.data.description}
            </p>
            <ul className='mt-8 grid gap-4 md:grid-cols-2'>
              {query.data.pages.map((p) => (
                <li key={p.slug}>
                  <Link
                    to={`${hubPath(kind, lang)}/$slug`}
                    params={{ slug: p.slug }}
                    className='border-border/60 bg-card hover:border-brand block h-full rounded-2xl border p-5 transition-colors'
                  >
                    <h2 className='text-lg font-semibold'>
                      {t('{{name}} API', { name: p.name })}
                    </h2>
                    <p className='text-muted-foreground mt-2 text-sm leading-relaxed'>
                      {p.description}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <LoadingState />
        )}
      </div>
    </PublicLayout>
  )
}
