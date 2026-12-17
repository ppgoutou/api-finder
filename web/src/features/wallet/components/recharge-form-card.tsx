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
import { Check, Loader2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { TitledCard } from '@/components/ui/titled-card'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { getVipSavingPercent, type MembershipInfo } from '@/features/membership'
import { formatLocalCurrencyAmount, getCurrencyDisplay } from '@/lib/currency'
import { formatTimestampToDate } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  PAYMENT_TYPES,
  WALLET_CARD_HEADER_CLASS,
  WALLET_HEADER_ACTION_CLASS,
  WALLET_SURFACE_CLASS,
} from '../constants'
import {
  getDiscountLabel,
  getPaymentIcon,
  getMinTopupAmount,
  getUsdtBonusForAmount,
  getUsdtBonusTiers,
  isUSDTPayment,
} from '../lib'
import { newUserBonusAmount } from '../lib/new-user-bonus'
import type {
  PaymentMethod,
  PresetAmount,
  TopupInfo,
  CreemProduct,
  WaffoPayMethod,
} from '../types'
import { CreemProductsSection } from './creem-products-section'
import { NewUserBonusOffer } from './new-user-bonus-offer'
import { NewUserBonusPill } from './new-user-bonus-pill'
import { StripeAcceptedMethods } from './stripe-accepted-methods'
import { UsdtTopupOffer } from './usdt-topup-offer'

interface RechargeFormCardProps {
  topupInfo: TopupInfo | null
  presetAmounts: PresetAmount[]
  selectedPreset: number | null
  onSelectPreset: (preset: PresetAmount) => void
  topupAmount: number
  onTopupAmountChange: (amount: number) => void
  onPaymentMethodSelect: (method: PaymentMethod) => void
  paymentLoading: string | null
  loading?: boolean
  /** Converts an entered amount to the displayed credit; 1 for yuan amounts. */
  usdExchangeRate?: number
  /** Currency of entered amounts; undefined when quota is shown as tokens. */
  amountUnit?: 'USD' | 'CNY'
  /** A line under each preset, such as what it buys. */
  amountNote?: (amount: number) => string | undefined
  /** The USD an entered amount buys, which is about the USDT it costs. */
  toUSD?: (amount: number) => number
  /** The viewer's VIP status, to show what a large USDT top-up unlocks. */
  membership?: MembershipInfo
  onOpenBilling?: () => void
  creemProducts?: CreemProduct[]
  enableCreemTopup?: boolean
  onCreemProductSelect?: (product: CreemProduct) => void
  enableWaffoTopup?: boolean
  waffoPayMethods?: WaffoPayMethod[]
  onWaffoMethodSelect?: (method: WaffoPayMethod, index: number) => void
  enableWaffoPancakeTopup?: boolean
  /** Renders the form alone, for the purchase card that holds it. */
  embedded?: boolean
}

export function RechargeFormCard({
  topupInfo,
  presetAmounts,
  selectedPreset,
  onSelectPreset,
  topupAmount,
  onTopupAmountChange,
  onPaymentMethodSelect,
  paymentLoading,
  loading,
  usdExchangeRate = 1,
  amountUnit,
  amountNote,
  toUSD = (amount) => amount,
  membership,
  onOpenBilling,
  creemProducts,
  enableCreemTopup,
  onCreemProductSelect,
  enableWaffoTopup,
  waffoPayMethods,
  onWaffoMethodSelect,
  enableWaffoPancakeTopup,
  embedded,
}: RechargeFormCardProps) {
  const { t } = useTranslation()
  const [localAmount, setLocalAmount] = useState(topupAmount.toString())

  useEffect(() => {
    // Empty string must survive, otherwise the field can never be cleared
    setLocalAmount((prev) =>
      prev === '' && topupAmount === 0 ? prev : topupAmount.toString()
    )
  }, [topupAmount])

  // Top-up amounts are whole units: keep the leading digits only, so a pasted
  // "12.5" becomes 12 and signs or exponents never reach the amount.
  const handleAmountChange = (value: string) => {
    const digits = /^\d*/.exec(value)?.[0] ?? ''
    setLocalAmount(digits)
    onTopupAmountChange(Number.parseInt(digits, 10) || 0)
  }

  const hasStandardPaymentMethods =
    Array.isArray(topupInfo?.pay_methods) && topupInfo.pay_methods.length > 0
  // A paused method alone still shows the amounts and its disabled button.
  const hasConfigurableTopup =
    hasStandardPaymentMethods ||
    topupInfo?.enable_online_topup ||
    topupInfo?.enable_stripe_topup ||
    topupInfo?.enable_usdt_topup ||
    enableWaffoTopup ||
    enableWaffoPancakeTopup
  const hasAnyTopup = hasConfigurableTopup || enableCreemTopup
  const usdtBonusTiers = getUsdtBonusTiers(topupInfo)
  const topUsdtBonusPercent = usdtBonusTiers.at(-1)?.percent
  const usdtBonusEndsAt = topupInfo?.usdt_bonus?.ends_at ?? 0
  // Sent only while the viewer's new-user bonus runs.
  const newUserBonusRunning = !!topupInfo?.new_user_bonus
  const showUsdtBonus =
    usdtBonusTiers.length > 0 &&
    !!topupInfo?.pay_methods?.some(
      (method) => isUSDTPayment(method.type) && !method.paused
    )
  // USDT payments this large make a standard member VIP at once; 0 when the
  // viewer is VIP already or no single top-up rule is set.
  const vipThresholdUsd =
    membership?.enabled &&
    membership.signed_in &&
    !membership.is_vip &&
    membership.single_threshold_quota > 0 &&
    getVipSavingPercent(membership) > 0
      ? membership.single_threshold_quota /
        getCurrencyDisplay().config.quotaPerUnit
      : 0
  const upgradesToVip = (usd: number) =>
    vipThresholdUsd > 0 && usd >= vipThresholdUsd
  const selectedBonus = getUsdtBonusForAmount(
    usdtBonusTiers,
    toUSD(topupAmount)
  ).reached
  const selectedBonusPercent = selectedBonus?.percent ?? 0
  const visiblePresets = presetAmounts.slice(0, 6)
  // Read once per render; the offer only appears or ends with a reload.
  const [bonusNow] = useState(() => Math.floor(Date.now() / 1000))
  const primaryMethod = topupInfo?.pay_methods?.find((item) => !item.paused)
  const stripeMethodIndex =
    topupInfo?.pay_methods?.findIndex(
      (item) => item.type === PAYMENT_TYPES.STRIPE && !item.paused
    ) ?? -1
  // With exactly two methods each button is one column, so the logos can sit
  // under the Stripe button on wide screens.
  const stripeHasOwnColumn = topupInfo?.pay_methods?.length === 2
  const hasWaffoPaymentMethods =
    Array.isArray(waffoPayMethods) && waffoPayMethods.length > 0
  const minTopup = getMinTopupAmount(topupInfo)
  const belowMinTopup = localAmount !== '' && topupAmount < minTopup
  const formatCredit = (amount: number) =>
    formatLocalCurrencyAmount(amount * usdExchangeRate, {
      digitsLarge: 2,
      digitsSmall: 2,
      abbreviate: false,
    })
  let customAmountLabel = t('Custom Amount')
  if (amountUnit === 'USD') customAmountLabel = t('Custom amount (USD)')
  if (amountUnit === 'CNY') customAmountLabel = t('Custom amount (CNY)')

  if (loading) {
    return (
      <Card
        data-card-hover='false'
        className={cn('gap-0 overflow-hidden py-0', WALLET_SURFACE_CLASS)}
      >
        <CardHeader className={WALLET_CARD_HEADER_CLASS}>
          <Skeleton className='h-6 w-32' />
          <Skeleton className='mt-2 h-4 w-48' />
        </CardHeader>
        <CardContent className='space-y-4 p-4 sm:space-y-6 sm:p-6'>
          <div className='space-y-4 sm:space-y-6'>
            {/* Preset Amounts Skeleton */}
            <div className='space-y-3'>
              <Skeleton className='h-3 w-16' />
              <div className='grid grid-cols-2 gap-3 sm:grid-cols-4'>
                {Array.from({ length: 8 }, (_, index) => `preset-${index}`).map(
                  (key) => (
                    <Skeleton key={key} className='h-[72px] rounded-lg' />
                  )
                )}
              </div>
            </div>

            {/* Custom Amount Input Skeleton */}
            <div className='space-y-3'>
              <Skeleton className='h-3 w-28' />
              <Skeleton className='h-[42px] w-full' />
            </div>

            {/* Payment Methods Skeleton */}
            <div className='space-y-3'>
              <Skeleton className='h-3 w-32' />
              <div className='flex flex-wrap gap-3'>
                {['primary', 'secondary', 'tertiary'].map((key) => (
                  <Skeleton key={key} className='h-10 w-24 rounded-lg' />
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  const body = (
    <>
      {/* Online Topup Section */}
      {hasAnyTopup ? (
        <div className='flex flex-1 flex-col gap-4 sm:gap-6'>
          {hasConfigurableTopup && (
            <>
              <div className='flex flex-1 flex-col gap-2.5 sm:gap-3'>
                <NewUserBonusOffer offer={topupInfo?.new_user_bonus} />
                {/* The new-user bonus beats the USDT tiers for small top-ups,
                    so its banner stands alone while it runs. */}
                {showUsdtBonus && !newUserBonusRunning && (
                  <div className='border-success/30 bg-success/10 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border px-3 py-2 text-sm'>
                    <span className='text-success font-semibold'>
                      {t('USDT top-up bonus')}
                    </span>
                    <span className='text-foreground'>
                      {usdtBonusTiers
                        .map((tier) =>
                          upgradesToVip(tier.minUsdt)
                            ? t('{{min}} USDT or more: +{{percent}}% and VIP', {
                                min: tier.minUsdt,
                                percent: tier.percent,
                              })
                            : t('{{min}} USDT or more: +{{percent}}%', {
                                min: tier.minUsdt,
                                percent: tier.percent,
                              })
                        )
                        .join(' · ')}
                    </span>
                    {usdtBonusEndsAt > 0 && (
                      <span className='text-muted-foreground text-xs'>
                        {t('Ends {{time}}', {
                          time: formatTimestampToDate(usdtBonusEndsAt).slice(
                            0,
                            16
                          ),
                        })}
                      </span>
                    )}
                  </div>
                )}
                <div
                  className={cn(
                    'grid flex-1 auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5',
                    // Room for the bonus tags that sit on the tiles' top border.
                    showUsdtBonus && 'gap-y-4 pt-1.5 sm:gap-y-4'
                  )}
                >
                  {/* Up to six presets; the custom amount fills the last row. */}
                  {visiblePresets.map((preset) => {
                    const discount =
                      preset.discount ||
                      topupInfo?.discount?.[preset.value] ||
                      1.0
                    const hasDiscount = discount < 1
                    const presetUsd = toUSD(preset.value)
                    const newUserBonus = newUserBonusAmount(
                      topupInfo?.new_user_bonus,
                      preset.value,
                      presetUsd,
                      bonusNow
                    )
                    const usdtBonus = showUsdtBonus
                      ? getUsdtBonusForAmount(usdtBonusTiers, presetUsd).reached
                      : undefined
                    return (
                      <div key={preset.value} className='relative'>
                        {usdtBonus && (
                          // Sits on the top border, clear of the price and the
                          // selected check.
                          <span
                            className={cn(
                              'text-caption pointer-events-none absolute -top-2.5 left-3 z-10 rounded-full px-2 leading-5 font-semibold text-white shadow-xs',
                              upgradesToVip(presetUsd) ? 'bg-vip' : 'bg-success'
                            )}
                          >
                            {upgradesToVip(presetUsd)
                              ? t('USDT +{{percent}}% · VIP', {
                                  percent: usdtBonus.percent,
                                })
                              : t('USDT +{{percent}}%', {
                                  percent: usdtBonus.percent,
                                })}
                          </span>
                        )}
                        <Button
                          variant='ghost'
                          aria-pressed={selectedPreset === preset.value}
                          className={cn(
                            'relative flex h-full w-full min-h-12 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border px-3 py-2 text-center whitespace-normal sm:min-h-[52px]',
                            selectedPreset === preset.value
                              ? 'border-brand bg-brand/10 text-brand-hover hover:bg-brand/15 hover:text-brand-hover dark:text-brand-on-dark dark:hover:text-brand-on-dark border-2'
                              : 'border-foreground/25 bg-background hover:border-foreground/40 hover:bg-muted/50'
                          )}
                          onClick={() => onSelectPreset(preset)}
                        >
                          {selectedPreset === preset.value && (
                            <span
                              aria-hidden='true'
                              className='bg-brand absolute top-0 right-0 flex size-5 items-center justify-center rounded-bl-lg text-white'
                            >
                              <Check className='size-3.5' strokeWidth={3} />
                            </span>
                          )}
                          <div className='flex w-full items-center justify-center gap-2'>
                            <div className='text-lg font-semibold tabular-nums sm:text-xl'>
                              {formatCredit(preset.value)}
                            </div>
                            {newUserBonus > 0 && (
                              <NewUserBonusPill
                                amount={formatCredit(newUserBonus)}
                                label={t('New-user bonus {{amount}}', {
                                  amount: formatCredit(newUserBonus),
                                })}
                              />
                            )}
                            {hasDiscount && (
                              <div className='text-success text-xs font-medium'>
                                {getDiscountLabel(discount, t)}
                              </div>
                            )}
                          </div>
                          {amountNote?.(preset.value) && (
                            <span className='text-muted-foreground text-caption w-full font-normal'>
                              {amountNote(preset.value)}
                            </span>
                          )}
                        </Button>
                      </div>
                    )
                  })}
                  <Input
                    id='topup-amount'
                    type='number'
                    aria-label={customAmountLabel}
                    value={selectedPreset === null ? localAmount : ''}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (['.', ',', 'e', 'E', '-', '+'].includes(e.key)) {
                        e.preventDefault()
                      }
                    }}
                    min={minTopup}
                    step={1}
                    inputMode='numeric'
                    aria-invalid={belowMinTopup}
                    aria-describedby={
                      belowMinTopup ? 'topup-amount-error' : undefined
                    }
                    placeholder={t('Custom Amount')}
                    className={cn(
                      // Fill the rest of the last row when the presets do.
                      visiblePresets.length % 2 === 0 && 'col-span-2',
                      visiblePresets.length % 3 === 0
                        ? 'sm:col-span-3'
                        : 'sm:col-span-1',
                      'h-full min-h-12 rounded-xl border border-dashed px-3 text-center text-base font-semibold sm:min-h-[52px]',
                      selectedPreset === null && topupAmount > 0
                        ? 'border-brand bg-brand/10 text-brand-hover dark:bg-brand/10 dark:text-brand-on-dark border-2 border-solid'
                        : 'border-foreground/30 bg-background dark:bg-background'
                    )}
                  />
                </div>
                {showUsdtBonus && !belowMinTopup && (
                  <UsdtTopupOffer
                    amount={formatCredit(topupAmount)}
                    bonusPercent={selectedBonusPercent}
                    bonus={formatCredit(
                      (topupAmount * selectedBonusPercent) / 100
                    )}
                    credited={formatCredit(
                      topupAmount * (1 + selectedBonusPercent / 100)
                    )}
                    vipUpgrade={
                      upgradesToVip(toUSD(topupAmount)) ? membership : undefined
                    }
                  />
                )}
                {belowMinTopup && (
                  <p
                    id='topup-amount-error'
                    role='alert'
                    className='text-destructive text-xs'
                  >
                    {t('Minimum topup amount: {{amount}}', {
                      amount: minTopup,
                    })}
                  </p>
                )}
              </div>

              <div className='space-y-2.5 sm:space-y-3'>
                {hasStandardPaymentMethods ? (
                  <div
                    className={cn(
                      'grid gap-2 sm:gap-2.5',
                      (topupInfo?.pay_methods?.length ?? 0) > 1 && 'grid-cols-2'
                    )}
                  >
                    {topupInfo?.pay_methods?.map((method) => {
                      const isPrimary = method === primaryMethod
                      const belowMethodMin = minTopup > topupAmount
                      const disabled = method.paused || belowMethodMin
                      const payLabel =
                        topupAmount > 0 && !method.paused
                          ? t('Pay {{amount}} with {{method}}', {
                              amount: formatCredit(topupAmount),
                              method: method.name,
                            })
                          : method.name
                      let disabledReason: string | undefined
                      let disabledLabel: string | undefined
                      if (method.paused) {
                        disabledReason = t('Temporarily unavailable')
                        disabledLabel = disabledReason
                      } else if (belowMethodMin) {
                        disabledReason = t('Minimum topup amount: {{amount}}', {
                          amount: minTopup,
                        })
                        disabledLabel = `${t('Minimum:')} ${minTopup}`
                      }

                      const button = (
                        <Button
                          key={method.type}
                          variant={isPrimary ? 'default' : 'secondary'}
                          onClick={() => onPaymentMethodSelect(method)}
                          disabled={disabled || !!paymentLoading}
                          title={disabledReason}
                          aria-label={
                            disabledReason
                              ? `${payLabel}. ${disabledReason}`
                              : payLabel
                          }
                          className={cn(
                            'min-h-13 min-w-0 gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold sm:gap-2 sm:px-3 sm:text-base',
                            isPrimary
                              ? 'bg-brand hover:bg-brand-hover text-white'
                              : 'text-foreground'
                          )}
                        >
                          {paymentLoading === method.type && (
                            <Loader2 className='h-4 w-4 animate-spin' />
                          )}
                          {paymentLoading !== method.type &&
                            getPaymentIcon(
                              method.type,
                              'h-4 w-4',
                              method.icon,
                              method.name,
                              isPrimary
                            )}
                          <span className='flex min-w-0 flex-col items-center gap-0.5'>
                            <span className='max-w-full truncate'>
                              {method.name}
                            </span>
                            {disabledLabel && (
                              <span className='text-caption max-w-full truncate leading-4 font-normal opacity-80'>
                                {disabledLabel}
                              </span>
                            )}
                            {!disabledLabel &&
                              isUSDTPayment(method.type) &&
                              topUsdtBonusPercent && (
                                <span className='text-caption max-w-full truncate leading-4 font-normal opacity-80'>
                                  {upgradesToVip(
                                    usdtBonusTiers.at(-1)?.minUsdt ?? 0
                                  )
                                    ? t('Up to {{percent}}% bonus + VIP', {
                                        percent: topUsdtBonusPercent,
                                      })
                                    : t('Up to {{percent}}% bonus', {
                                        percent: topUsdtBonusPercent,
                                      })}
                                </span>
                              )}
                          </span>
                        </Button>
                      )

                      return disabled ? (
                        <TooltipProvider key={method.type}>
                          <Tooltip>
                            <TooltipTrigger render={button} />
                            <TooltipContent>{disabledReason}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      ) : (
                        button
                      )
                    })}
                  </div>
                ) : null}
                {stripeMethodIndex >= 0 && (
                  <div
                    className={cn(
                      'grid',
                      stripeHasOwnColumn && 'sm:grid-cols-2 sm:gap-2.5'
                    )}
                  >
                    <StripeAcceptedMethods
                      className={cn(
                        stripeHasOwnColumn &&
                          stripeMethodIndex === 1 &&
                          'sm:col-start-2'
                      )}
                      labelClassName={
                        stripeHasOwnColumn ? 'sm:hidden' : undefined
                      }
                    />
                  </div>
                )}
                {!hasStandardPaymentMethods && !hasWaffoPaymentMethods && (
                  <Alert>
                    <AlertDescription>
                      {t(
                        'No payment methods available. Please contact administrator.'
                      )}
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              {enableWaffoTopup &&
                hasWaffoPaymentMethods &&
                onWaffoMethodSelect && (
                  <div className='space-y-2.5 sm:space-y-3'>
                    <Label className='text-muted-foreground text-caption font-medium'>
                      {t('Waffo Payment')}
                    </Label>
                    <div className='grid grid-cols-2 gap-1.5 sm:gap-3 lg:grid-cols-3'>
                      {waffoPayMethods?.map((method, index) => {
                        const loadingKey = `waffo-${index}`
                        const methodKey = `${method.payMethodType ?? 'unknown'}-${method.payMethodName ?? method.name}`
                        const belowMin = minTopup > topupAmount
                        const disabledReason = belowMin
                          ? t('Minimum topup amount: {{amount}}', {
                              amount: minTopup,
                            })
                          : undefined
                        const disabledLabel = belowMin
                          ? `${t('Minimum:')} ${minTopup}`
                          : undefined

                        let methodIcon = getPaymentIcon('waffo')
                        if (paymentLoading === loadingKey) {
                          methodIcon = (
                            <Loader2 className='h-4 w-4 animate-spin' />
                          )
                        } else if (method.icon) {
                          methodIcon = (
                            <img
                              src={method.icon}
                              alt={method.name}
                              className='h-4 w-4 object-contain'
                            />
                          )
                        }

                        const button = (
                          <Button
                            key={methodKey}
                            variant='outline'
                            onClick={() => onWaffoMethodSelect(method, index)}
                            disabled={belowMin || !!paymentLoading}
                            title={disabledReason}
                            aria-label={
                              disabledReason
                                ? `${method.name}. ${disabledReason}`
                                : method.name
                            }
                            className='min-h-14 min-w-0 justify-start gap-2 rounded-lg px-3 py-2 text-left'
                          >
                            {methodIcon}
                            <span className='flex min-w-0 flex-col items-start gap-0.5'>
                              <span className='max-w-full truncate'>
                                {method.name}
                              </span>
                              {disabledLabel && (
                                <span className='text-muted-foreground text-caption max-w-full truncate leading-4 font-normal'>
                                  {disabledLabel}
                                </span>
                              )}
                            </span>
                          </Button>
                        )

                        return belowMin ? (
                          <TooltipProvider key={methodKey}>
                            <Tooltip>
                              <TooltipTrigger render={button} />
                              <TooltipContent>{disabledReason}</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        ) : (
                          button
                        )
                      })}
                    </div>
                  </div>
                )}
            </>
          )}
        </div>
      ) : (
        <Alert>
          <AlertDescription>
            {t(
              'Online topup is not enabled. Please use redemption code or contact administrator.'
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Creem Products Section */}
      {enableCreemTopup &&
        Array.isArray(creemProducts) &&
        creemProducts.length > 0 &&
        onCreemProductSelect && (
          <div className='space-y-2.5 border-t pt-4 sm:space-y-3 sm:pt-6'>
            <Label className='text-muted-foreground text-caption font-medium'>
              {t('Creem Payment')}
            </Label>
            <CreemProductsSection
              products={creemProducts}
              onProductSelect={onCreemProductSelect}
            />
          </div>
        )}
    </>
  )

  if (embedded) {
    return <div className='flex flex-col gap-4 sm:gap-5'>{body}</div>
  }

  return (
    <TitledCard
      title={t('Online Top-up')}
      description={t('Pay online and the credit arrives right away')}
      disableHoverEffect
      className={cn('h-full', WALLET_SURFACE_CLASS)}
      headerClassName={WALLET_CARD_HEADER_CLASS}
      inlineAction
      action={
        onOpenBilling ? (
          <Button
            variant='ghost'
            size='sm'
            onClick={onOpenBilling}
            className={WALLET_HEADER_ACTION_CLASS}
          >
            {t('Order History')}
          </Button>
        ) : null
      }
      contentClassName='flex flex-1 flex-col gap-4 p-4 sm:gap-5 sm:p-6'
    >
      {body}
    </TitledCard>
  )
}
