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
  Activity,
  AppWindow,
  BadgePercent,
  Banknote,
  Bell,
  BellRing,
  Bot,
  Braces,
  CalendarCheck,
  CalendarSync,
  ChartLine,
  CirclePause,
  CircleQuestionMark,
  Clapperboard,
  CloudCog,
  CloudDownload,
  Coins,
  CreditCard,
  Crown,
  Eraser,
  FingerprintPattern,
  Gauge,
  Gift,
  Globe,
  HandCoins,
  HardDrive,
  HeartPulse,
  Hourglass,
  IdCard,
  Images,
  KeyRound,
  LayoutDashboard,
  Link,
  LogIn,
  Mail,
  Megaphone,
  MessageSquare,
  Network,
  Palette,
  PanelsTopLeft,
  PartyPopper,
  Radar,
  Repeat,
  Rocket,
  Route,
  ScanSearch,
  Server,
  ServerCog,
  ShieldCheck,
  SlidersHorizontal,
  Store,
  Tags,
  Ticket,
  ToggleRight,
  UserPlus,
  WalletCards,
  type LucideIcon,
} from 'lucide-react'

import type { IconBadgeTone } from '@/components/ui/icon-badge'

/**
 * Every settings page of the admin area: what it is called, which group it
 * is in and which words find it. The settings home, the page titles, the
 * page tabs and the command menu all read from here.
 */

export type SettingsTab = {
  /** Path of the settings section, the same as before pages were joined. */
  path: string
  labelKey: string
}

export type SettingsEntry = {
  titleKey: string
  icon: LucideIcon
  /** Icon colour when it differs from the group's. */
  tone?: IconBadgeTone
  descriptionKey: string
  path: string
  /** Sections shown as tabs of one page; the first one is `path`. */
  tabs?: readonly SettingsTab[]
  /** Earlier names and related words that also find the page. */
  aliases?: readonly string[]
  /** The feature is on when any of these options is "true". */
  enabledBy?: readonly string[]
  /** The page this setting used to feed no longer exists. */
  retired?: boolean
}

export type SettingsGroup = {
  id: string
  titleKey: string
  icon: LucideIcon
  tone: IconBadgeTone
  entries: readonly SettingsEntry[]
}

const BASE = '/system-settings'

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {
    id: 'website',
    titleKey: 'Website',
    icon: Globe,
    tone: 'primary',
    entries: [
      {
        titleKey: 'Site information',
        icon: AppWindow,
        descriptionKey: 'Name, logo, address, footer and agreements',
        path: `${BASE}/site/system-info`,
        aliases: ['System Information', 'Site & Branding'],
      },
      {
        titleKey: 'Announcements',
        icon: Megaphone,
        descriptionKey: 'Notices and updates at the top of the console',
        path: `${BASE}/site/notice`,
        tabs: [
          { path: `${BASE}/site/notice`, labelKey: 'Notice' },
          { path: `${BASE}/content/announcements`, labelKey: 'Timeline' },
        ],
        aliases: ['System Notice'],
      },
      {
        titleKey: 'Navigation menu',
        icon: PanelsTopLeft,
        descriptionKey: 'Which entries the top bar and the sidebar show',
        path: `${BASE}/site/header-navigation`,
        tabs: [
          {
            path: `${BASE}/site/header-navigation`,
            labelKey: 'Header navigation',
          },
          {
            path: `${BASE}/site/sidebar-modules`,
            labelKey: 'Sidebar modules',
          },
        ],
      },
      {
        titleKey: 'Homepage videos',
        icon: Clapperboard,
        descriptionKey: 'The opening video and the example videos',
        path: `${BASE}/site/home-videos`,
      },
      {
        titleKey: 'Studio gallery',
        icon: Images,
        descriptionKey: 'Inspiration works in the AI studio',
        path: `${BASE}/site/studio-gallery`,
      },
      {
        titleKey: 'Promotion popup',
        icon: BadgePercent,
        descriptionKey: 'Where it opens and which models it shows',
        path: `${BASE}/site/promo-popup`,
      },
      {
        titleKey: 'Holiday theme',
        icon: PartyPopper,
        descriptionKey: 'Christmas, New Year and other decorations',
        path: `${BASE}/site/holiday-theme`,
      },
      {
        titleKey: 'API Addresses',
        icon: Link,
        descriptionKey: 'Addresses shown on the key and overview pages',
        path: `${BASE}/content/api-info`,
        aliases: ['Console Content'],
      },
    ],
  },
  {
    id: 'payments',
    titleKey: 'Payments and offers',
    icon: WalletCards,
    tone: 'success',
    entries: [
      {
        titleKey: 'Payment channels',
        icon: CreditCard,
        descriptionKey: 'Stripe, USDT and other ways to collect money',
        path: `${BASE}/billing/payment`,
        aliases: ['Payment Gateway', 'Epay', 'Creem', 'Waffo', 'Top-up'],
      },
      {
        titleKey: 'Currency display',
        icon: Coins,
        descriptionKey: 'Exchange rates of CNY, USD and JPY',
        path: `${BASE}/billing/currency`,
        aliases: ['Currency & Display'],
      },
      {
        titleKey: 'Default prices and groups',
        icon: Tags,
        descriptionKey: 'Models without their own price, and user groups',
        path: `${BASE}/billing/model-pricing`,
        tabs: [
          { path: `${BASE}/billing/model-pricing`, labelKey: 'Model Pricing' },
          { path: `${BASE}/billing/group-pricing`, labelKey: 'Group Pricing' },
        ],
      },
      {
        titleKey: 'VIP Membership',
        icon: Crown,
        tone: 'vip',
        descriptionKey: 'Conditions and member benefits',
        path: `${BASE}/billing/membership`,
      },
      {
        titleKey: 'First top-up bonus',
        icon: HandCoins,
        descriptionKey: 'What new users get on their first top-up',
        path: `${BASE}/billing/new-user-bonus`,
        aliases: ['New-user top-up bonus'],
      },
      {
        titleKey: 'Welcome gift',
        icon: Gift,
        descriptionKey: 'Prizes, odds and abuse protection',
        path: `${BASE}/billing/welcome-gift`,
        enabledBy: ['welcome_gift_setting.enabled'],
      },
      {
        titleKey: 'Code shop products',
        icon: Store,
        descriptionKey: 'Amounts customers can pick, each with its shop link',
        path: `${BASE}/billing/code-shop`,
        aliases: ['Buy redemption code', 'Top-Up Link'],
      },
      {
        titleKey: 'Video cards',
        icon: Ticket,
        descriptionKey: 'Who takes part, packs, validity and handing out cards',
        path: `${BASE}/billing/video-cards`,
        aliases: ['Card pool', 'Card packs'],
        enabledBy: ['video_card_setting.enabled'],
      },
      {
        titleKey: 'Credit and referral rewards',
        icon: UserPlus,
        descriptionKey: 'Sign-up credit and referral commission',
        path: `${BASE}/billing/quota`,
        aliases: ['Quota Settings'],
      },
      {
        titleKey: 'Cash withdrawals',
        icon: Banknote,
        descriptionKey: 'Review withdrawal requests from users',
        path: `${BASE}/billing/affiliate-withdrawals`,
      },
    ],
  },
  {
    id: 'security',
    titleKey: 'Login and security',
    icon: ShieldCheck,
    tone: 'warning',
    entries: [
      {
        titleKey: 'Sign-up and sign-in',
        icon: LogIn,
        descriptionKey: 'Open registration and email verification',
        path: `${BASE}/auth/basic-auth`,
        aliases: ['Basic Authentication', 'Authentication', 'Password'],
        enabledBy: ['RegisterEnabled'],
      },
      {
        titleKey: 'Third-party sign-in',
        icon: IdCard,
        descriptionKey: 'Google, GitHub, Telegram and more',
        path: `${BASE}/auth/oauth`,
        tabs: [
          { path: `${BASE}/auth/oauth`, labelKey: 'Built-in methods' },
          { path: `${BASE}/auth/custom-oauth`, labelKey: 'Custom methods' },
        ],
        aliases: [
          'OAuth Integrations',
          'Custom OAuth',
          'OIDC',
          'Discord',
          'WeChat',
          'LinuxDO',
        ],
        enabledBy: [
          'GitHubOAuthEnabled',
          'discord.enabled',
          'oidc.enabled',
          'TelegramOAuthEnabled',
          'LinuxDOOAuthEnabled',
          'WeChatAuthEnabled',
        ],
      },
      {
        titleKey: 'Passkeys',
        icon: FingerprintPattern,
        descriptionKey: 'Sign in with a fingerprint or face',
        path: `${BASE}/auth/passkey`,
        aliases: ['Passkey Authentication'],
        enabledBy: ['passkey.enabled'],
      },
      {
        titleKey: 'Human verification',
        icon: Bot,
        descriptionKey: 'Stops bots at sign-up and sign-in',
        path: `${BASE}/auth/bot-protection`,
        aliases: ['Bot Protection', 'Turnstile'],
        enabledBy: ['TurnstileCheckEnabled'],
      },
      {
        titleKey: 'Request rate limit',
        icon: Gauge,
        descriptionKey: 'Requests per user per minute',
        path: `${BASE}/security/rate-limit`,
        aliases: ['Rate Limiting', 'Security & Limits'],
      },
      {
        titleKey: 'API key limit',
        icon: KeyRound,
        descriptionKey: 'How many keys one user can create',
        path: `${BASE}/security/token-limits`,
        aliases: ['Token Limits'],
      },
      {
        titleKey: 'Private network protection',
        icon: Network,
        descriptionKey: 'Keeps links sent by users off the private network',
        path: `${BASE}/security/ssrf`,
        aliases: ['SSRF Protection'],
      },
    ],
  },
  {
    id: 'requests',
    titleKey: 'Request rules',
    icon: Route,
    tone: 'chart-2',
    entries: [
      {
        titleKey: 'Request checks',
        icon: ScanSearch,
        descriptionKey: 'Checks parameters and sensitive words first',
        path: `${BASE}/request-policies/filtering`,
        aliases: ['Request policies'],
      },
      {
        titleKey: 'Retries and sessions',
        icon: Repeat,
        descriptionKey: 'Retry on another line after a failure',
        path: `${BASE}/request-policies/routing`,
        aliases: ['Sessions and retries'],
      },
      {
        titleKey: 'Channel health',
        icon: HeartPulse,
        descriptionKey: 'Turns off channels that keep failing',
        path: `${BASE}/request-policies/health`,
      },
      {
        titleKey: 'Model auto pause',
        icon: CirclePause,
        descriptionKey: 'Pauses a model after repeated failures',
        path: `${BASE}/operations/model-breaker`,
      },
      {
        titleKey: 'Upstream busy guard',
        icon: Hourglass,
        descriptionKey: 'Holds new requests while upstream is busy',
        path: `${BASE}/operations/task-submit-guard`,
      },
      {
        titleKey: 'Global model rules',
        icon: SlidersHorizontal,
        descriptionKey: 'Rules that apply to every model',
        path: `${BASE}/models/global`,
        aliases: ['Global Model Configuration'],
      },
      {
        titleKey: 'Provider-specific parameters',
        icon: Braces,
        descriptionKey: 'Parameters of Gemini, Claude and Grok',
        path: `${BASE}/models/gemini`,
        tabs: [
          { path: `${BASE}/models/gemini`, labelKey: 'Gemini' },
          { path: `${BASE}/models/claude`, labelKey: 'Claude' },
          { path: `${BASE}/models/grok`, labelKey: 'Grok' },
        ],
      },
    ],
  },
  {
    id: 'alerts',
    titleKey: 'Alerts and email',
    icon: Bell,
    tone: 'chart-7',
    entries: [
      {
        titleKey: 'Feishu alerts',
        icon: BellRing,
        descriptionKey: 'Balance, error, payment and pause notices',
        path: `${BASE}/operations/balance-alert`,
        aliases: [
          'Upstream balance alerts',
          'Task error alerts',
          'Monitoring & Alerts',
          'Send payment notices',
        ],
      },
      {
        titleKey: 'Outgoing email',
        icon: Mail,
        descriptionKey: 'SMTP account and sender',
        path: `${BASE}/operations/email`,
        tabs: [
          { path: `${BASE}/operations/email`, labelKey: 'SMTP account' },
          {
            path: `${BASE}/operations/low-balance-email`,
            labelKey: 'Low balance reminder',
          },
        ],
        aliases: ['SMTP Email', 'Monitoring & Alerts'],
      },
    ],
  },
  {
    id: 'maintenance',
    titleKey: 'Storage and maintenance',
    icon: ServerCog,
    tone: 'chart-8',
    entries: [
      {
        titleKey: 'Media storage',
        icon: HardDrive,
        descriptionKey: 'Where videos and images are kept, and how long',
        path: `${BASE}/operations/media-storage`,
        aliases: ['Watermark', 'R2', 'COS'],
      },
      {
        titleKey: 'Log cleanup',
        icon: Eraser,
        descriptionKey: 'Delete old logs',
        path: `${BASE}/operations/logs`,
        aliases: ['Log Maintenance'],
      },
      {
        titleKey: 'Performance',
        icon: Activity,
        descriptionKey: 'Cache, disk and performance statistics',
        path: `${BASE}/operations/performance`,
        tabs: [
          {
            path: `${BASE}/operations/performance`,
            labelKey: 'Cache and disk',
          },
          {
            path: `${BASE}/operations/alerts`,
            labelKey: 'Performance statistics',
          },
        ],
        aliases: ['Monitoring & Alerts'],
      },
      {
        titleKey: 'System Behavior',
        icon: ToggleRight,
        descriptionKey: 'Switches for the whole site',
        path: `${BASE}/operations/behavior`,
        aliases: ['Operations'],
      },
      {
        titleKey: 'System status',
        icon: Server,
        descriptionKey: 'Server nodes and background tasks',
        path: '/system-info',
        aliases: ['System Info'],
      },
      {
        titleKey: 'Version updates',
        icon: CloudDownload,
        descriptionKey: 'Check for a new version',
        path: `${BASE}/operations/update-checker`,
        aliases: ['System maintenance'],
      },
      {
        titleKey: 'X conversion tracking',
        icon: ChartLine,
        descriptionKey: 'Reports sign-ups and payments to X',
        path: `${BASE}/operations/x-pixel`,
        aliases: ['Twitter'],
      },
    ],
  },
]

/** Folded away on the settings home, still found by search. */
export const RARE_SETTINGS: readonly SettingsEntry[] = [
  {
    titleKey: 'Check-in Rewards',
    icon: CalendarCheck,
    descriptionKey: 'Credit for checking in every day',
    path: `${BASE}/billing/checkin`,
  },
  {
    titleKey: 'Drawing',
    icon: Palette,
    descriptionKey: 'The retired image queue and its callbacks',
    path: `${BASE}/content/drawing`,
    aliases: ['Midjourney'],
  },
  {
    titleKey: 'Subscription plans',
    icon: CalendarSync,
    descriptionKey: 'Plans that users buy by the month',
    path: '/subscriptions',
    aliases: ['Subscription Management', 'Subscriptions'],
  },
  {
    titleKey: 'Chat Presets',
    icon: MessageSquare,
    descriptionKey: 'Links to external chat apps',
    path: `${BASE}/content/chat`,
  },
  {
    titleKey: 'Dashboard',
    icon: LayoutDashboard,
    descriptionKey: 'How often usage data is saved',
    path: `${BASE}/content/dashboard`,
    aliases: ['Data Dashboard'],
  },
  {
    titleKey: 'FAQ',
    icon: CircleQuestionMark,
    descriptionKey: 'Questions on the old overview page',
    path: `${BASE}/content/faq`,
    retired: true,
  },
  {
    titleKey: 'Uptime Kuma',
    icon: Radar,
    descriptionKey: 'Service status on the old overview page',
    path: `${BASE}/content/uptime-kuma`,
    retired: true,
  },
  {
    titleKey: 'Model Deployment',
    icon: Rocket,
    descriptionKey: 'Rent servers from io.net to run models',
    path: `${BASE}/models/model-deployment`,
  },
  {
    titleKey: 'Worker Proxy',
    icon: CloudCog,
    descriptionKey: 'Fetches images through your own proxy',
    path: `${BASE}/operations/worker`,
  },
]

export const SETTINGS_ENTRIES: readonly SettingsEntry[] = [
  ...SETTINGS_GROUPS.flatMap((group) => group.entries),
  ...RARE_SETTINGS,
]

export function findSettingsEntry(path: string): SettingsEntry | undefined {
  return SETTINGS_ENTRIES.find(
    (entry) =>
      entry.path === path || entry.tabs?.some((tab) => tab.path === path)
  )
}

/** The group an entry is listed in; rarely used entries have none. */
export function findSettingsGroup(
  entry: SettingsEntry
): SettingsGroup | undefined {
  return SETTINGS_GROUPS.find((group) => group.entries.includes(entry))
}

/** Everything the search box can match, in the reader's language. */
export function settingsSearchText(
  entry: SettingsEntry,
  t: (key: string) => string
): string {
  return [
    entry.titleKey,
    entry.descriptionKey,
    ...(entry.tabs?.map((tab) => tab.labelKey) ?? []),
    ...(entry.aliases ?? []),
  ]
    .map((key) => t(key))
    .join(' ')
}

/** Entries that contain every word of the query, whatever the letter case. */
export function searchSettings(
  query: string,
  t: (key: string) => string
): SettingsEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return SETTINGS_ENTRIES.filter((entry) => {
    const text = settingsSearchText(entry, t).toLowerCase()
    return words.every((word) => text.includes(word))
  })
}
