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
import { useQueryClient } from '@tanstack/react-query'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { CardStaggerContainer } from '@/components/page-transition'
import { Card } from '@/components/ui/card'
import {
  MEMBERSHIP_QUERY_KEY,
  MembershipCard,
  useMembership,
} from '@/features/membership'
import { getSelf } from '@/lib/api'
import { cn } from '@/lib/utils'

import { AffiliateInviteesCard } from './components/affiliate-invitees-card'
import { AffiliateRebatesCard } from './components/affiliate-rebates-card'
import { AffiliateRewardsCard } from './components/affiliate-rewards-card'
import { AffiliateWithdrawalsCard } from './components/affiliate-withdrawals-card'
import { BillingHistoryDialog } from './components/dialogs/billing-history-dialog'
import { CreemConfirmDialog } from './components/dialogs/creem-confirm-dialog'
import { PaymentConfirmDialog } from './components/dialogs/payment-confirm-dialog'
import { TransferDialog } from './components/dialogs/transfer-dialog'
import { WithdrawDialog } from './components/dialogs/withdraw-dialog'
import { RechargeFormCard } from './components/recharge-form-card'
import { RedemptionCard } from './components/redemption-card'
import { SubscriptionPlansCard } from './components/subscription-plans-card'
import { TopupReturnNotice } from './components/topup-return-notice'
import { WalletStatsCard } from './components/wallet-stats-card'
import { WalletTiltCard } from './components/wallet-tilt-card'
import {
  DEFAULT_DISCOUNT_RATE,
  PAYMENT_TYPES,
  WALLET_SURFACE_CLASS,
} from './constants'
import {
  useTopupInfo,
  usePayment,
  useAffiliate,
  useAffiliateSummary,
  useRedemption,
  useCreemPayment,
  useWaffoPayment,
  useWaffoPancakePayment,
} from './hooks'
import { useTopupAmountNote } from './hooks/use-topup-amount-note'
import { useTopupUnits } from './hooks/use-topup-units'
import {
  getMinTopupAmount,
  getUsdtBonusTiers,
  dispatchSelectedPayment,
  hasOnlineTopup,
} from './lib'
import type {
  UserWalletData,
  PaymentMethod,
  PresetAmount,
  CreemProduct,
  WaffoPayMethod,
} from './types'

interface WalletProps {
  initialShowHistory?: boolean
  /** Set when the user comes back from paying. */
  topupReturn?: 'success' | 'cancelled'
}

export function Wallet(props: WalletProps) {
  const { t } = useTranslation()
  const [user, setUser] = useState<UserWalletData | null>(null)
  const [userLoading, setUserLoading] = useState(true)
  const [topupAmount, setTopupAmount] = useState(0)
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null)
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PaymentMethod>()
  const [selectedWaffoMethodIndex, setSelectedWaffoMethodIndex] = useState<
    number | null
  >(null)
  const [paymentLoading, setPaymentLoading] = useState<string | null>(null)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false)
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false)
  const [billingDialogOpen, setBillingDialogOpen] = useState(false)
  const [redemptionCode, setRedemptionCode] = useState('')
  const [creemDialogOpen, setCreemDialogOpen] = useState(false)
  const [selectedCreemProduct, setSelectedCreemProduct] =
    useState<CreemProduct | null>(null)

  const queryClient = useQueryClient()
  const { data: membership } = useMembership()
  const { topupInfo, presetAmounts, loading: topupLoading } = useTopupInfo()
  const usdtBonusTiers = useMemo(
    () => getUsdtBonusTiers(topupInfo),
    [topupInfo]
  )

  const units = useTopupUnits()
  const { creditExchangeRate, amountUnit } = units
  const amountNote = useTopupAmountNote(units)
  const {
    amount: paymentAmount,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
    usdtActiveOrderExpiresAt,
  } = usePayment()
  const {
    affiliateCode,
    affiliateLink,
    loading: affiliateLoading,
    transferQuota,
    transferring,
  } = useAffiliate()
  const { data: affiliateSummary } = useAffiliateSummary()
  const { redeeming, redeemCode } = useRedemption()
  const { processing: creemProcessing, processCreemPayment } = useCreemPayment()
  const { processing: waffoProcessing, processWaffoPayment } = useWaffoPayment()
  const { processing: pancakeProcessing, processWaffoPancakePayment } =
    useWaffoPancakePayment()

  // Fetch and refresh user data
  const fetchUser = useCallback(async () => {
    try {
      setUserLoading(true)
      const response = await getSelf()
      if (response.success && response.data) {
        setUser(response.data as UserWalletData)
      }
      // A top-up or redeemed code may have made the user VIP.
      queryClient.invalidateQueries({ queryKey: MEMBERSHIP_QUERY_KEY })
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch user data:', error)
    } finally {
      setUserLoading(false)
    }
  }, [queryClient])

  useEffect(() => {
    fetchUser()
  }, [fetchUser])

  useEffect(() => {
    if (props.initialShowHistory) {
      setBillingDialogOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [props.initialShowHistory])

  // Initialize topup amount when topup info is loaded
  const topupAmountInitializedRef = useRef(false)
  useEffect(() => {
    if (topupInfo && !topupAmountInitializedRef.current) {
      topupAmountInitializedRef.current = true
      // Start on the first preset; the custom tile stays empty until typed in.
      const firstPreset = presetAmounts[0]?.value
      if (firstPreset) {
        setTopupAmount(firstPreset)
        setSelectedPreset(firstPreset)
        return
      }
      setTopupAmount(getMinTopupAmount(topupInfo))
    }
  }, [topupInfo, presetAmounts])

  // Handle preset selection
  const handleSelectPreset = (preset: PresetAmount) => {
    setTopupAmount(preset.value)
    setSelectedPreset(preset.value)
  }

  // Handle topup amount change
  const handleTopupAmountChange = (amount: number) => {
    setTopupAmount(amount)
    setSelectedPreset(null)
  }

  // Handle payment method selection
  const handlePaymentMethodSelect = async (method: PaymentMethod) => {
    setSelectedPaymentMethod(method)
    setSelectedWaffoMethodIndex(null)
    setPaymentLoading(method.type)

    try {
      // Validate minimum topup
      const minTopup = getMinTopupAmount(topupInfo)
      if (topupAmount < minTopup) {
        return
      }

      // Calculate payment amount; a failed calculation was already reported
      const payable = await calculatePaymentAmount(topupAmount, method.type)
      if (payable > 0) setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  // Handle payment confirmation
  const handlePaymentConfirm = async () => {
    if (!selectedPaymentMethod) return

    const success = await dispatchSelectedPayment(
      selectedPaymentMethod,
      topupAmount,
      selectedWaffoMethodIndex,
      {
        regular: processPayment,
        waffo: processWaffoPayment,
        waffoPancake: processWaffoPancakePayment,
      }
    )

    if (success) {
      setConfirmDialogOpen(false)
      await fetchUser()
    }
  }

  // Handle redemption
  const handleRedeem = async () => {
    if (!redemptionCode) return

    const success = await redeemCode(redemptionCode)
    if (success) {
      setRedemptionCode('')
      await fetchUser()
    }
  }

  // Handle transfer
  const handleTransfer = async (amount: number) => {
    const success = await transferQuota(amount)
    if (success) {
      void queryClient.invalidateQueries({
        queryKey: ['wallet', 'affiliate-summary'],
      })
      await fetchUser()
    }
    return success
  }

  // Handle Creem product selection
  const handleCreemProductSelect = (product: CreemProduct) => {
    setSelectedCreemProduct(product)
    setCreemDialogOpen(true)
  }

  // Handle Creem payment confirmation
  const handleCreemConfirm = async () => {
    if (!selectedCreemProduct) return

    const success = await processCreemPayment(selectedCreemProduct.productId)
    if (success) {
      setCreemDialogOpen(false)
      setSelectedCreemProduct(null)
      await fetchUser()
    }
  }

  const handleWaffoMethodSelect = async (
    method: WaffoPayMethod,
    index: number
  ) => {
    const loadingKey = `waffo-${index}`
    setSelectedPaymentMethod({
      name: method.name,
      type: PAYMENT_TYPES.WAFFO,
      icon: method.icon,
    })
    setSelectedWaffoMethodIndex(index)
    setPaymentLoading(loadingKey)

    try {
      const payable = await calculatePaymentAmount(
        topupAmount,
        PAYMENT_TYPES.WAFFO
      )
      if (payable > 0) setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  // Get discount rate for current topup amount
  const getDiscountRate = useCallback(() => {
    return topupInfo?.discount?.[topupAmount] || DEFAULT_DISCOUNT_RATE
  }, [topupInfo, topupAmount])

  // With every gateway off the online card has nothing to offer; a failed
  // top-up info request keeps it, since its notice is then the only feedback.
  const showRechargeCard = !topupInfo || hasOnlineTopup(topupInfo)

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Wallet')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <CardStaggerContainer className='mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
            {props.topupReturn && (
              <TopupReturnNotice
                status={props.topupReturn}
                onArrived={fetchUser}
                onRetry={() =>
                  document
                    .querySelector('#wallet-add-funds')
                    ?.scrollIntoView({ behavior: 'smooth' })
                }
                onDismiss={() =>
                  window.history.replaceState({}, '', window.location.pathname)
                }
              />
            )}
            {/* On phones the top-up comes right after the balance. */}
            <div className='md:order-first'>
              <WalletStatsCard user={user} loading={userLoading} />
            </div>

            <div
              className={cn(
                'grid items-stretch gap-4',
                showRechargeCard && 'lg:grid-cols-2'
              )}
            >
              {showRechargeCard && (
                <WalletTiltCard>
                  <div id='wallet-add-funds' className='h-full scroll-mt-4'>
                    <RechargeFormCard
                      topupInfo={topupInfo}
                      presetAmounts={presetAmounts}
                      selectedPreset={selectedPreset}
                      onSelectPreset={handleSelectPreset}
                      topupAmount={topupAmount}
                      onTopupAmountChange={handleTopupAmountChange}
                      onPaymentMethodSelect={handlePaymentMethodSelect}
                      paymentLoading={paymentLoading}
                      loading={topupLoading}
                      usdExchangeRate={creditExchangeRate}
                      amountUnit={amountUnit}
                      amountNote={amountNote}
                      toUSD={units.toUSD}
                      membership={membership}
                      onOpenBilling={() => setBillingDialogOpen(true)}
                      creemProducts={topupInfo?.creem_products}
                      enableCreemTopup={topupInfo?.enable_creem_topup}
                      onCreemProductSelect={handleCreemProductSelect}
                      enableWaffoTopup={topupInfo?.enable_waffo_topup}
                      waffoPayMethods={topupInfo?.waffo_pay_methods}
                      onWaffoMethodSelect={handleWaffoMethodSelect}
                      enableWaffoPancakeTopup={
                        topupInfo?.enable_waffo_pancake_topup
                      }
                    />
                  </div>
                </WalletTiltCard>
              )}

              <WalletTiltCard>
                <RedemptionCard
                  onOpenBilling={
                    showRechargeCard
                      ? undefined
                      : () => setBillingDialogOpen(true)
                  }
                  topupLink={topupInfo?.topup_link}
                  redemptionEnabled={topupInfo?.enable_redemption !== false}
                  redemptionCode={redemptionCode}
                  onRedemptionCodeChange={setRedemptionCode}
                  onRedeem={handleRedeem}
                  redeeming={redeeming}
                  loading={topupLoading}
                />
              </WalletTiltCard>
            </div>

            {membership?.enabled && membership.signed_in && (
              <WalletTiltCard className='md:order-first'>
                <MembershipCard
                  info={membership}
                  className={WALLET_SURFACE_CLASS}
                  onTopUp={
                    showRechargeCard
                      ? () =>
                          document
                            .querySelector('#wallet-add-funds')
                            ?.scrollIntoView({ behavior: 'smooth' })
                      : undefined
                  }
                />
              </WalletTiltCard>
            )}

            <SubscriptionPlansCard
              topupInfo={topupInfo}
              userQuota={user?.quota}
              onPurchaseSuccess={fetchUser}
            />

            <WalletTiltCard>
              <AffiliateRewardsCard
                user={user}
                affiliateCode={affiliateCode}
                affiliateLink={affiliateLink}
                summary={affiliateSummary}
                onTransfer={() => setTransferDialogOpen(true)}
                onWithdraw={() => setWithdrawDialogOpen(true)}
                complianceConfirmed={
                  topupInfo?.payment_compliance_confirmed !== false
                }
                loading={affiliateLoading}
              />
            </WalletTiltCard>

            <WalletTiltCard>
              <Card
                data-card-hover='false'
                className={cn(
                  'divide-border/60 grid gap-0 divide-y py-0 lg:grid-cols-2 lg:divide-x lg:divide-y-0',
                  WALLET_SURFACE_CLASS
                )}
              >
                <AffiliateInviteesCard />
                <AffiliateRebatesCard holdDays={affiliateSummary?.hold_days} />
              </Card>
            </WalletTiltCard>

            {affiliateSummary?.withdraw_enabled ? (
              <WalletTiltCard>
                <Card
                  data-card-hover='false'
                  className={cn('py-0', WALLET_SURFACE_CLASS)}
                >
                  <AffiliateWithdrawalsCard />
                </Card>
              </WalletTiltCard>
            ) : null}
          </CardStaggerContainer>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <PaymentConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        onConfirm={handlePaymentConfirm}
        topupAmount={topupAmount}
        paymentAmount={paymentAmount}
        paymentMethod={selectedPaymentMethod}
        calculating={calculating}
        processing={processing || waffoProcessing || pancakeProcessing}
        discountRate={getDiscountRate()}
        usdExchangeRate={creditExchangeRate}
        usdtActiveOrderExpiresAt={usdtActiveOrderExpiresAt}
        usdtBonusTiers={usdtBonusTiers}
        newUserBonus={topupInfo?.new_user_bonus}
        toUSD={units.toUSD}
      />

      <TransferDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        onConfirm={handleTransfer}
        availableQuota={
          affiliateSummary?.commission_quota ?? user?.aff_quota ?? 0
        }
        transferring={transferring}
      />

      <WithdrawDialog
        open={withdrawDialogOpen}
        onOpenChange={setWithdrawDialogOpen}
        availableQuota={affiliateSummary?.commission_quota ?? 0}
        minimumQuota={Math.max(affiliateSummary?.withdraw_min_quota ?? 1, 1)}
        methods={affiliateSummary?.withdraw_methods ?? []}
      />

      <BillingHistoryDialog
        open={billingDialogOpen}
        onOpenChange={setBillingDialogOpen}
      />

      <CreemConfirmDialog
        open={creemDialogOpen}
        onOpenChange={setCreemDialogOpen}
        onConfirm={handleCreemConfirm}
        product={selectedCreemProduct}
        processing={creemProcessing}
      />
    </>
  )
}
