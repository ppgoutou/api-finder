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
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  formatQuota,
  parseQuotaFromDollars,
  quotaUnitsToDollars,
} from '@/lib/format'

import { useCreateAffiliateWithdrawal } from '../../hooks'
import {
  AFFILIATE_WITHDRAWAL_ACCOUNT_HINTS,
  AFFILIATE_WITHDRAWAL_METHOD_LABELS,
} from '../../lib'
import type { AffiliateWithdrawalMethod } from '../../types'

interface WithdrawDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Commission balance that can be withdrawn */
  availableQuota: number
  /** Smallest withdrawal, in quota units */
  minimumQuota: number
  methods: AffiliateWithdrawalMethod[]
}

export function WithdrawDialog(props: WithdrawDialogProps) {
  const { t } = useTranslation()
  const withdraw = useCreateAffiliateWithdrawal()
  const defaultMethod = props.methods[0] ?? 'alipay'
  const minimumAmount = quotaUnitsToDollars(props.minimumQuota)
  const [amount, setAmount] = useState(minimumAmount)
  const [method, setMethod] = useState<AffiliateWithdrawalMethod>(defaultMethod)
  const [account, setAccount] = useState('')
  const [accountName, setAccountName] = useState('')
  const quota = parseQuotaFromDollars(amount)
  const amountValid =
    Number.isFinite(amount) &&
    quota >= props.minimumQuota &&
    quota <= props.availableQuota
  const canSubmit = amountValid && account.trim() !== ''

  useEffect(() => {
    if (props.open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAmount(quotaUnitsToDollars(props.availableQuota))
      setMethod(defaultMethod)
    }
  }, [defaultMethod, props.availableQuota, props.open])

  const handleSubmit = () => {
    if (!canSubmit) return
    withdraw.mutate(
      {
        quota,
        method,
        account: account.trim(),
        account_name: accountName.trim(),
      },
      { onSuccess: () => props.onOpenChange(false) }
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Withdraw cash')}
      description={t(
        'Withdrawals are paid by hand. The amount leaves your commission balance now and comes back if it cannot be paid.'
      )}
      contentClassName='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'
      titleClassName='text-xl font-semibold'
      footerClassName='grid grid-cols-2 gap-2 sm:flex'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={withdraw.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={withdraw.isPending || !canSubmit}
          >
            {withdraw.isPending && (
              <Loader2 className='mr-2 h-4 w-4 animate-spin' />
            )}
            {t('Request withdrawal')}
          </Button>
        </>
      }
    >
      <div className='space-y-4 py-3'>
        <div className='space-y-1'>
          <div className='text-muted-foreground text-caption font-medium'>
            {t('Commission balance')}
          </div>
          <div className='text-2xl font-semibold tabular-nums'>
            {formatQuota(props.availableQuota)}
          </div>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='withdraw-amount'>{t('Withdrawal amount')}</Label>
          <Input
            id='withdraw-amount'
            type='number'
            value={amount}
            onChange={(event) => setAmount(Number(event.target.value))}
            min={minimumAmount}
            max={quotaUnitsToDollars(props.availableQuota)}
            aria-invalid={!amountValid}
            className='font-mono text-lg'
          />
          <p className='text-muted-foreground text-xs'>
            {t('Minimum:')} {formatQuota(props.minimumQuota)}
          </p>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='withdraw-method'>{t('Payout method')}</Label>
          <Select
            items={props.methods.map((value) => ({
              value,
              label: t(AFFILIATE_WITHDRAWAL_METHOD_LABELS[value]),
            }))}
            value={method}
            onValueChange={(value) =>
              value !== null && setMethod(value as AffiliateWithdrawalMethod)
            }
          >
            <SelectTrigger id='withdraw-method' className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {props.methods.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(AFFILIATE_WITHDRAWAL_METHOD_LABELS[value])}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='withdraw-account'>{t('Payout account')}</Label>
          <Input
            id='withdraw-account'
            maxLength={128}
            value={account}
            placeholder={t(AFFILIATE_WITHDRAWAL_ACCOUNT_HINTS[method])}
            onChange={(event) => setAccount(event.target.value)}
          />
        </div>

        <div className='space-y-2'>
          <Label htmlFor='withdraw-account-name'>
            {t('Account holder name (optional)')}
          </Label>
          <Input
            id='withdraw-account-name'
            maxLength={64}
            value={accountName}
            onChange={(event) => setAccountName(event.target.value)}
          />
        </div>
      </div>
    </Dialog>
  )
}
