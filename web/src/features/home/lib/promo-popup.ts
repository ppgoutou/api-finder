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

/**
 * Home page promotion popup settings stored in the `PromoPopup` option as
 * JSON. Prices are display text, written by the admin or read from the model
 * when a line follows it; nothing here affects what a request is billed.
 */
import { normalizeInterfaceLanguage } from '@/i18n/languages'

export const PROMO_POPUP_OPTION_KEY = 'PromoPopup'
export const PROMO_POPUP_MAX_CARDS = 6
export const PROMO_POPUP_MAX_TIERS = 3
export const PROMO_POPUP_MAX_DEALS = 4
export const PROMO_POPUP_DEFAULT_DAILY_LIMIT = 1
export const PROMO_POPUP_MAX_DAILY_LIMIT = 20
/**
 * The popup waits this long, or until the visitor scrolls past the first
 * screen, so it never covers the page before they have seen it.
 */
export const PROMO_POPUP_DELAY_MS = 6000

export const PROMO_CARD_KINDS = [
  'model',
  'recharge',
  'list',
  'vip',
  'affiliate',
  'video_cards',
] as const
export type PromoCardKind = (typeof PROMO_CARD_KINDS)[number]

export type PromoTier = { pay: string; bonus: string }

/** A model price shown on a card. */
export type PromoPriceLine = {
  modelName: string
  salePrice: string
  originalPrice: string
  unit: string
  /** Show the model's current selling price over the stored one. */
  autoPrice: boolean
  /** Which of the model's prices to follow, such as `720p`. */
  priceOption: string
}

export type PromoDeal = PromoPriceLine & {
  /** Lobe icon name, usually copied from the model. */
  icon: string
}

export type PromoCard = PromoPriceLine & {
  kind: PromoCardKind
  title: string
  titleZh: string
  description: string
  descriptionZh: string
  /** Last day of the offer as YYYY-MM-DD; empty never expires. */
  endsAt: string
  /** Same-site path or https link; empty uses the card kind's default page. */
  href: string
  /** Lobe icon name, usually copied from the model. */
  icon: string
  tiers: PromoTier[]
  deals: PromoDeal[]
}

/** One message of the announcement bar. */
export type PromoAnnouncementMessage = {
  text: string
  textZh: string
  /** Same-site path or https link; empty shows the text without a link. */
  href: string
}

/**
 * The bar above the home page header: the first message, plus more messages
 * that take turns with it.
 */
export type PromoAnnouncement = PromoAnnouncementMessage & {
  enabled: boolean
  more: PromoAnnouncementMessage[]
}

export type PromoPopupSettings = {
  enabled: boolean
  /** How many times one browser can see the popup per day. */
  dailyLimit: number
  cards: PromoCard[]
  announcement: PromoAnnouncement
}

export const PROMO_DEFAULT_HREF: Record<PromoCardKind, string> = {
  model: '/video-studio',
  recharge: '/wallet',
  list: '/pricing',
  vip: '/vip',
  affiliate: '/affiliate',
  video_cards: '/video-cards',
}

export const PROMO_ANNOUNCEMENT_MAX_LENGTH = 80
/** Messages besides the first one. */
export const PROMO_ANNOUNCEMENT_MAX_MORE = 4

export const EMPTY_PROMO_ANNOUNCEMENT: PromoAnnouncement = {
  enabled: false,
  text: '',
  textZh: '',
  href: '',
  more: [],
}

export const EMPTY_PROMO_POPUP: PromoPopupSettings = {
  enabled: false,
  dailyLimit: PROMO_POPUP_DEFAULT_DAILY_LIMIT,
  cards: [],
  announcement: EMPTY_PROMO_ANNOUNCEMENT,
}

export function emptyPromoCard(kind: PromoCardKind = 'model'): PromoCard {
  return {
    kind,
    title: '',
    titleZh: '',
    description: '',
    descriptionZh: '',
    endsAt: '',
    href: '',
    modelName: '',
    salePrice: '',
    originalPrice: '',
    unit: '',
    autoPrice: false,
    priceOption: '',
    icon: '',
    tiers: [{ pay: '', bonus: '' }],
    deals: [
      {
        modelName: '',
        salePrice: '',
        originalPrice: '',
        unit: '',
        autoPrice: false,
        priceOption: '',
        icon: '',
      },
    ],
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readText(source: Record<string, unknown>, key: string): string {
  const value = source[key]
  return typeof value === 'string' ? value : ''
}

function readCard(value: unknown): PromoCard | null {
  const source = asRecord(value)
  const kind = PROMO_CARD_KINDS.find((item) => item === source.kind)
  if (!kind) return null
  const tiers = Array.isArray(source.tiers) ? source.tiers : []
  const deals = Array.isArray(source.deals) ? source.deals : []
  return {
    kind,
    title: readText(source, 'title'),
    titleZh: readText(source, 'title_zh'),
    description: readText(source, 'description'),
    descriptionZh: readText(source, 'description_zh'),
    endsAt: readText(source, 'ends_at'),
    href: readText(source, 'href'),
    modelName: readText(source, 'model_name'),
    salePrice: readText(source, 'sale_price'),
    originalPrice: readText(source, 'original_price'),
    unit: readText(source, 'unit'),
    autoPrice: source.auto_price === true,
    priceOption: readText(source, 'price_option'),
    icon: readText(source, 'icon'),
    tiers: tiers.map((tier) => {
      const row = asRecord(tier)
      return { pay: readText(row, 'pay'), bonus: readText(row, 'bonus') }
    }),
    deals: deals.map((deal) => {
      const row = asRecord(deal)
      return {
        modelName: readText(row, 'model_name'),
        salePrice: readText(row, 'sale_price'),
        originalPrice: readText(row, 'original_price'),
        unit: readText(row, 'unit'),
        autoPrice: row.auto_price === true,
        priceOption: readText(row, 'price_option'),
        icon: readText(row, 'icon'),
      }
    }),
  }
}

function readDailyLimit(value: unknown): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= PROMO_POPUP_MAX_DAILY_LIMIT
    ? value
    : PROMO_POPUP_DEFAULT_DAILY_LIMIT
}

export function parsePromoPopup(
  raw: string | null | undefined
): PromoPopupSettings {
  if (!raw?.trim()) return EMPTY_PROMO_POPUP
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return EMPTY_PROMO_POPUP
  }
  const source = asRecord(parsed)
  const cards = Array.isArray(source.cards) ? source.cards : []
  const announcement = asRecord(source.announcement)
  const more = Array.isArray(announcement.more) ? announcement.more : []
  return {
    enabled: source.enabled === true,
    dailyLimit: readDailyLimit(source.daily_limit),
    cards: cards
      .map(readCard)
      .filter((card): card is PromoCard => card !== null),
    announcement: {
      enabled: announcement.enabled === true,
      text: readText(announcement, 'text'),
      textZh: readText(announcement, 'text_zh'),
      href: readText(announcement, 'href'),
      more: more.map((message) => {
        const row = asRecord(message)
        return {
          text: readText(row, 'text'),
          textZh: readText(row, 'text_zh'),
          href: readText(row, 'href'),
        }
      }),
    },
  }
}

/** Stores only the fields the card's kind shows. */
export function serializePromoPopup(settings: PromoPopupSettings): string {
  const announcement = settings.announcement
  const hasAnnouncement =
    announcement.enabled ||
    announcement.more.length > 0 ||
    Boolean(announcement.text || announcement.textZh || announcement.href)
  if (
    !settings.enabled &&
    settings.cards.length === 0 &&
    settings.dailyLimit === PROMO_POPUP_DEFAULT_DAILY_LIMIT &&
    !hasAnnouncement
  ) {
    return ''
  }
  return JSON.stringify({
    enabled: settings.enabled,
    daily_limit: settings.dailyLimit,
    cards: settings.cards.map((card) => ({
      kind: card.kind,
      title: card.title,
      title_zh: card.titleZh,
      description: card.description,
      description_zh: card.descriptionZh,
      ends_at: card.endsAt,
      href: card.href,
      ...(card.kind === 'model' && {
        model_name: card.modelName,
        sale_price: card.salePrice,
        original_price: card.originalPrice,
        unit: card.unit,
        auto_price: card.autoPrice,
        price_option: card.priceOption,
        icon: card.icon,
      }),
      ...(card.kind === 'recharge' && { tiers: card.tiers }),
      ...(card.kind === 'list' && {
        deals: card.deals.map((deal) => ({
          model_name: deal.modelName,
          sale_price: deal.salePrice,
          original_price: deal.originalPrice,
          unit: deal.unit,
          auto_price: deal.autoPrice,
          price_option: deal.priceOption,
          icon: deal.icon,
        })),
      }),
    })),
    ...(hasAnnouncement && {
      announcement: {
        enabled: announcement.enabled,
        text: announcement.text,
        text_zh: announcement.textZh,
        href: announcement.href,
        ...(announcement.more.length > 0 && {
          more: announcement.more.map((message) => ({
            text: message.text,
            text_zh: message.textZh,
            href: message.href,
          })),
        }),
      },
    }),
  })
}

/** Whether a card has the content its layout needs. */
export function isPromoCardComplete(card: PromoCard): boolean {
  // VIP, referral and video card cards take their content from those programs.
  if (
    card.kind === 'vip' ||
    card.kind === 'affiliate' ||
    card.kind === 'video_cards'
  ) {
    return true
  }
  if (card.kind === 'model') {
    return Boolean(card.modelName.trim() && card.salePrice.trim())
  }
  if (card.kind === 'recharge') {
    return card.tiers.some((tier) => tier.pay.trim() && tier.bonus.trim())
  }
  return card.deals.some(
    (deal) => deal.modelName.trim() && deal.salePrice.trim()
  )
}

/** Local calendar day as YYYY-MM-DD. */
export function toPromoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Cards to show on `today`, in the interface language. */
export function selectPromoCards(
  settings: PromoPopupSettings,
  language: string,
  today: string
): PromoCard[] {
  if (!settings.enabled) return []
  const interfaceLanguage = normalizeInterfaceLanguage(language)
  const chinese = interfaceLanguage === 'zhCN' || interfaceLanguage === 'zhTW'
  return settings.cards
    .filter(
      (card) =>
        isPromoCardComplete(card) && (!card.endsAt || card.endsAt >= today)
    )
    .map((card) => ({
      ...card,
      title: (chinese && card.titleZh.trim()) || card.title,
      description: (chinese && card.descriptionZh.trim()) || card.description,
      tiers: card.tiers.filter((tier) => tier.pay.trim() && tier.bonus.trim()),
      deals: card.deals.filter(
        (deal) => deal.modelName.trim() && deal.salePrice.trim()
      ),
    }))
}

/**
 * The announcement bar's messages in the interface language with their
 * links, in turn order; empty while the bar is off. A message with no text
 * for this language is left out.
 */
export function selectPromoAnnouncements(
  announcement: PromoAnnouncement,
  language: string
): { text: string; href: string }[] {
  if (!announcement.enabled) return []
  const interfaceLanguage = normalizeInterfaceLanguage(language)
  const chinese = interfaceLanguage === 'zhCN' || interfaceLanguage === 'zhTW'
  return [announcement, ...announcement.more]
    .map((message) => ({
      text: ((chinese && message.textZh.trim()) || message.text).trim(),
      href: message.href.trim(),
    }))
    .filter((message) => message.text)
}

/** Reads the number out of display text such as `¥0.12` or `$1,200`. */
export function readPromoAmount(text: string): number | null {
  const match = text.replaceAll(',', '').match(/\d+(?:\.\d+)?/)
  if (!match) return null
  const amount = Number(match[0])
  return amount > 0 ? amount : null
}

/** The currency mark written before the number, such as `¥` in `¥0.12`. */
export function readPromoCurrencyMark(text: string): string {
  return (text.split(/\d/, 1)[0] ?? '').trim()
}

/**
 * Sale price as a share of the original; null when it is not a real saving
 * or the two prices are written in different currencies.
 */
export function getPromoPriceRatio(
  salePrice: string,
  originalPrice: string
): number | null {
  const saleMark = readPromoCurrencyMark(salePrice)
  const originalMark = readPromoCurrencyMark(originalPrice)
  if (saleMark && originalMark && saleMark !== originalMark) return null
  const sale = readPromoAmount(salePrice)
  const original = readPromoAmount(originalPrice)
  if (sale === null || original === null || sale >= original) return null
  return sale / original
}

/** One price option of a deals card that sells a single model. */
export type PromoOptionTile = {
  /** The price option, such as `720p`; empty when the deal names none. */
  label: string
  salePrice: string
  originalPrice: string
  /** The unit without the option, such as `/second`. */
  unit: string
  /** The cheapest option, marked when the options are priced differently. */
  lowest: boolean
}

export type PromoSingleModel = {
  modelName: string
  icon: string
  tiles: PromoOptionTile[]
}

/**
 * The deals of a card grouped by model, in the order the models first
 * appear, with one tile per price option, so each model is named once; null
 * when no model has more than one deal.
 */
export function getPromoModelGroups(
  card: PromoCard
): PromoSingleModel[] | null {
  const groups: PromoSingleModel[] = []
  for (const deal of card.deals) {
    if (!deal.modelName) return null
    // A followed unit reads `/second · 720p`; the option moves into the label.
    const separator = deal.unit.indexOf(' · ')
    const tile: PromoOptionTile = {
      label:
        deal.priceOption ||
        (separator < 0 ? '' : deal.unit.slice(separator + 3)),
      salePrice: deal.salePrice,
      originalPrice: deal.originalPrice,
      unit: separator < 0 ? deal.unit : deal.unit.slice(0, separator),
      lowest: false,
    }
    const group = groups.find((item) => item.modelName === deal.modelName)
    if (group) {
      group.tiles.push(tile)
      if (!group.icon) group.icon = deal.icon
    } else {
      groups.push({ modelName: deal.modelName, icon: deal.icon, tiles: [tile] })
    }
  }
  if (groups.length === card.deals.length) return null
  for (const group of groups) {
    const amounts = group.tiles.map((tile) => readPromoAmount(tile.salePrice))
    const known = amounts.filter((amount) => amount !== null)
    if (known.length === amounts.length && new Set(known).size > 1) {
      group.tiles[amounts.indexOf(Math.min(...known))].lowest = true
    }
  }
  return groups
}

/**
 * The model of a deals card whose deals all sell the same model; null when
 * the card has fewer than two deals or sells more than one model.
 */
export function getPromoSingleModel(card: PromoCard): PromoSingleModel | null {
  const groups = getPromoModelGroups(card)
  return groups?.length === 1 ? groups[0] : null
}

/** Bonus as a share of pay plus bonus; null when the text has no numbers. */
export function getPromoBonusShare(tier: PromoTier): number | null {
  const pay = readPromoAmount(tier.pay)
  const bonus = readPromoAmount(tier.bonus)
  if (pay === null || bonus === null) return null
  return bonus / (pay + bonus)
}

/**
 * The animated cover of a card's model, taken from the model square: the
 * model of a model card, or the first deal with a cover on a deals card.
 * Other cards, and models without a cover, get none.
 */
export function getPromoCardCover(
  card: PromoCard,
  covers: Map<string, string>
): string | undefined {
  if (card.kind === 'model') return covers.get(card.modelName)
  if (card.kind !== 'list') return undefined
  for (const deal of card.deals) {
    const cover = covers.get(deal.modelName)
    if (cover) return cover
  }
  return undefined
}

// Sign-in, sign-up, password, OAuth and error pages, and the setup wizard,
// are mid-task; the popup waits for the visitor's next page.
const PROMO_QUIET_PATHS = [
  '/sign-in',
  '/sign-up',
  '/register',
  '/forgot-password',
  '/reset',
  '/otp',
  '/oauth',
  '/user/reset',
  '/setup',
  '/system-settings',
  '/401',
  '/403',
  '/404',
  '/500',
  '/503',
]

/** Whether the popup may open on the page at `pathname`. */
export function isPromoPopupPage(pathname: string): boolean {
  return !PROMO_QUIET_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )
}

const DISMISSED_DAY_KEY = 'promo-popup-dismissed-day'
const VIEWS_KEY = 'promo-popup-views'

/** How many times this browser has shown the popup on `today`. */
function readViewCount(today: string): number {
  const raw = localStorage.getItem(VIEWS_KEY)
  if (!raw) return 0
  try {
    const views = asRecord(JSON.parse(raw))
    return views.day === today && typeof views.count === 'number'
      ? views.count
      : 0
  } catch {
    return 0
  }
}

/**
 * Whether the popup should stay closed: this browser turned it off for today
 * or has reached the daily limit. Blocked storage counts as neither.
 */
export function isPromoPopupSuppressed(
  today: string,
  dailyLimit: number
): boolean {
  try {
    return (
      localStorage.getItem(DISMISSED_DAY_KEY) === today ||
      readViewCount(today) >= dailyLimit
    )
  } catch {
    return false
  }
}

export function recordPromoPopupView(today: string): void {
  try {
    localStorage.setItem(
      VIEWS_KEY,
      JSON.stringify({ day: today, count: readViewCount(today) + 1 })
    )
  } catch {
    // Without storage the popup simply shows again next time.
  }
}

export function dismissPromoPopupForDay(today: string): void {
  try {
    localStorage.setItem(DISMISSED_DAY_KEY, today)
  } catch {
    // Without storage the popup simply shows again next time.
  }
}

export type PromoTextSize = 'large' | 'medium' | 'small'

/**
 * Picks the type size of a card's description so short copy fills the card
 * and long copy still fits. A CJK character counts as a full width, other
 * characters as about half, and each line break as a short line.
 */
export function getPromoDescriptionSize(text: string): PromoTextSize {
  let width = 0
  for (const char of text) {
    if (char === '\n') width += 12
    else width += (char.codePointAt(0) ?? 0) >= 0x2e80 ? 1 : 0.55
  }
  if (width <= 80) return 'large'
  if (width <= 140) return 'medium'
  return 'small'
}
