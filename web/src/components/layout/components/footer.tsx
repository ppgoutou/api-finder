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
import { ArrowUp01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { SiteNameMark } from '@/components/site-name-mark'
import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { useTopNavLinks } from '@/hooks/use-top-nav-links'
import { DEFAULT_LOGO } from '@/lib/constants'
import { isLikelyHtml } from '@/lib/content-format'
import { selectLanguageBlock } from '@/lib/language-blocks'
import { parseFooterText } from '@/lib/plain-text-content'
import { cn } from '@/lib/utils'

import { FooterIconLinks } from './footer-text'
import { SiteFooterWordmark } from './footer-wordmark'

interface FooterLink {
  text: string
  href: string
}

interface FooterColumnProps {
  title: string
  links: FooterLink[]
}

interface FooterProps {
  logo?: string
  name?: string
  columns?: FooterColumnProps[]
  copyright?: string
  className?: string
}

const NEW_API_FOOTER_ATTRIBUTION_KEY = [
  'footer',
  'new' + 'api',
  'projectAttributionSuffix',
].join('.')

function FooterLinkItem(props: { link: FooterLink }) {
  const { t } = useTranslation()
  const isExternal = props.link.href.startsWith('http')
  const label = t(props.link.text)

  if (isExternal) {
    return (
      <a
        href={props.link.href}
        target='_blank'
        rel='noopener noreferrer'
        className='text-muted-foreground hover:text-foreground text-sm transition-colors duration-200'
      >
        {label}
      </a>
    )
  }

  return (
    <Link
      to={props.link.href}
      className='text-muted-foreground hover:text-foreground text-sm transition-colors duration-200'
    >
      {label}
    </Link>
  )
}

// User Agreement / Privacy Policy / Refund Policy / the Japanese commercial
// disclosure, each shown when enabled in System Settings → Site.
function useLegalLinks(): FooterLink[] {
  const { status } = useStatus()
  const links: FooterLink[] = []
  if (status?.user_agreement_enabled) {
    links.push({ text: 'User Agreement', href: '/user-agreement' })
  }
  if (status?.privacy_policy_enabled) {
    links.push({ text: 'Privacy Policy', href: '/privacy-policy' })
  }
  if (status?.refund_policy_enabled) {
    links.push({ text: 'Refund Policy', href: '/refund-policy' })
  }
  if (status?.commercial_disclosure_enabled) {
    links.push({
      text: 'Commercial disclosure (Japan)',
      href: '/commercial-disclosure',
    })
  }
  return links
}

function FooterColumn(props: FooterColumnProps) {
  if (props.links.length === 0) {
    return null
  }
  return (
    <div>
      <p className='text-muted-foreground text-eyebrow mb-4 uppercase'>
        {props.title}
      </p>
      <ul className='space-y-3'>
        {props.links.map((link) => (
          <li key={link.href}>
            <FooterLinkItem link={link} />
          </li>
        ))}
      </ul>
    </div>
  )
}

// inline=true returns just the inner span for composition in a parent flex
// row. inline=false wraps in a centered/right-aligned div (default).
function ProjectAttribution(props: { currentYear: number; inline?: boolean }) {
  const { t } = useTranslation()
  const content = (
    <span className='text-muted-foreground'>
      &copy; {props.currentYear}{' '}
      <a
        href='https://github.com/QuantumNous/new-api'
        target='_blank'
        rel='noopener noreferrer'
        className='text-foreground/70 hover:text-foreground font-medium transition-colors'
      >
        {t('New API')}
      </a>
      . {t(NEW_API_FOOTER_ATTRIBUTION_KEY)}
    </span>
  )
  if (props.inline) {
    return content
  }
  return (
    <div className='text-muted-foreground text-center text-xs sm:text-right'>
      {content}
    </div>
  )
}

export function Footer(props: FooterProps) {
  const { t, i18n } = useTranslation()
  const {
    systemName,
    logo: systemLogo,
    footerHtml: configuredFooterHtml,
    demoSiteEnabled,
  } = useSystemConfig()
  const footerHtml = selectLanguageBlock(
    configuredFooterHtml ?? '',
    i18n.resolvedLanguage || i18n.language
  )

  const displayLogo = systemLogo || props.logo || DEFAULT_LOGO
  const displayName = systemName || props.name || 'API-Finder'
  const isDemoSiteMode = Boolean(demoSiteEnabled)
  const currentYear = new Date().getFullYear()

  const fallbackColumns = useMemo<FooterColumnProps[]>(
    () => [
      {
        title: t('footer.columns.about.title'),
        links: [
          {
            text: t('footer.columns.about.links.aboutProject'),
            href: 'https://docs.newapi.pro/wiki/project-introduction/',
          },
          {
            text: t('footer.columns.about.links.contact'),
            href: 'https://docs.newapi.pro/support/community-interaction/',
          },
          {
            text: t('footer.columns.about.links.features'),
            href: 'https://docs.newapi.pro/wiki/features-introduction/',
          },
        ],
      },
      {
        title: t('footer.columns.docs.title'),
        links: [
          {
            text: t('footer.columns.docs.links.quickStart'),
            href: 'https://docs.newapi.pro/getting-started/',
          },
          {
            text: t('footer.columns.docs.links.installation'),
            href: 'https://docs.newapi.pro/installation/',
          },
          {
            text: t('footer.columns.docs.links.apiDocs'),
            href: 'https://docs.newapi.pro/api/',
          },
        ],
      },
      {
        title: t('footer.columns.related.title'),
        links: [
          {
            text: t('footer.columns.related.links.oneApi'),
            href: 'https://github.com/songquanpeng/one-api',
          },
          {
            text: t('footer.columns.related.links.midjourney'),
            href: 'https://github.com/novicezk/midjourney-proxy',
          },
          {
            text: t('footer.columns.related.links.newApiKeyTool'),
            href: 'https://github.com/Calcium-Ion/new-api-key-tool',
          },
        ],
      },
    ],
    [t]
  )

  const navLinks = useTopNavLinks({ includeAbout: true })
  const legalLinks = useLegalLinks()

  // Admin footer text: plain lines become the copyright row, links sit under
  // the brand (partners), and known services become icon buttons.
  const footerItems =
    footerHtml && !isLikelyHtml(footerHtml) ? parseFooterText(footerHtml) : []
  const copyrightLines = footerItems.filter((item) => item.kind === 'text')
  const brandLinks = footerItems.filter((item) => item.kind === 'link')
  const iconLinks = footerItems.filter((item) => item.kind === 'icon')

  const siteColumns: FooterColumnProps[] = [
    {
      title: t('Product'),
      links: navLinks
        .filter((link) => link.href !== '/')
        .map((link) => ({ text: link.title, href: link.href })),
    },
    { title: t('Legal'), links: legalLinks },
  ]
  const displayColumns = isDemoSiteMode
    ? (props.columns ?? fallbackColumns)
    : (props.columns ?? siteColumns)

  return (
    <footer
      className={cn(
        'border-border/40 relative z-10 overflow-hidden border-t',
        props.className
      )}
    >
      <div
        aria-hidden='true'
        className='footer-beam absolute inset-x-0 -top-px h-px'
      />
      <div className='mx-auto max-w-6xl px-6 pt-14 md:pt-20'>
        <div className='flex flex-col gap-10 md:flex-row md:gap-16'>
          <div className='min-w-0 md:flex-[1.4]'>
            <Link to='/' className='inline-flex items-center gap-2.5'>
              <img
                src={displayLogo}
                alt=''
                className='rounded-control size-8 object-contain'
              />
              <span className='text-body-lg font-semibold tracking-tight'>
                <SiteNameMark name={displayName} className='h-[17px]' />
              </span>
            </Link>
            <p className='text-muted-foreground mt-4 max-w-xs text-sm leading-relaxed'>
              {t(
                'AI video from a prompt, an image or a reference clip, billed by the second.'
              )}
            </p>
            {footerHtml && isLikelyHtml(footerHtml) && (
              // Saved before the footer became plain text; shown as is until
              // an admin saves it again from System Settings.
              <div
                className='custom-footer text-muted-foreground mt-4 text-sm'
                dangerouslySetInnerHTML={{ __html: footerHtml }}
              />
            )}
            {brandLinks.length > 0 && (
              <ul className='mt-4 space-y-1.5 text-sm'>
                {brandLinks.map((item) => (
                  <li key={item.href}>
                    <a
                      href={item.href}
                      target='_blank'
                      rel='noopener noreferrer'
                      className='text-foreground/80 hover:text-foreground transition-colors'
                    >
                      {item.text}
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {iconLinks.length > 0 && (
              <div className='mt-6'>
                <FooterIconLinks items={iconLinks} />
              </div>
            )}
          </div>
          <div className='grid grid-cols-2 gap-8 md:flex md:flex-[2] md:gap-16 [&>*]:md:flex-1'>
            {displayColumns.map((column) => (
              <FooterColumn
                key={column.title}
                title={t(column.title)}
                links={column.links}
              />
            ))}
          </div>
        </div>

        <SiteFooterWordmark name={displayName} />

        <div className='border-border/30 flex flex-col items-center justify-between gap-3 border-t py-6 text-xs sm:flex-row'>
          <p className='text-muted-foreground text-center sm:text-left'>
            {copyrightLines.length > 0
              ? copyrightLines.map((item) => item.text).join(' · ')
              : `© ${currentYear} ${displayName}. ${props.copyright ?? t('footer.defaultCopyright')}`}
          </p>
          <div className='flex flex-wrap items-center justify-center gap-x-4 gap-y-2'>
            <ProjectAttribution currentYear={currentYear} inline />
            <Button
              variant='ghost'
              size='xs'
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              {t('Back to top')}
              <HugeiconsIcon
                icon={ArrowUp01Icon}
                aria-hidden
                data-icon='inline-end'
              />
            </Button>
          </div>
        </div>
      </div>
    </footer>
  )
}
