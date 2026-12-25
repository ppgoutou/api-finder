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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CodeShopLinks } from '@/features/wallet/components/code-shop-links'
import {
  REDEMPTION_ORDERS_URL,
  WALLET_HEADER_ACTION_CLASS,
} from '@/features/wallet/constants'
import { useRedemption } from '@/features/wallet/hooks'
import type { CodeShopItem } from '@/features/wallet/types'
import { cn } from '@/lib/utils'

/** Pays for cards with a code, which the shop sells for WeChat Pay or Alipay. */
export function VideoCardCodeForm(props: {
  shopUrl: string
  /** The shop's products are linked one by one, not through its home page. */
  direct?: boolean
  /** Products no pack above links to. */
  shopItems?: CodeShopItem[]
}) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const { redeeming, redeemCode } = useRedemption()

  const redeem = async () => {
    if (await redeemCode(code)) setCode('')
  }

  return (
    <form
      className='bg-muted/50 rounded-card flex flex-col gap-3 p-4'
      onSubmit={(event) => {
        event.preventDefault()
        void redeem()
      }}
    >
      {props.direct ? (
        <div className='flex flex-col gap-1'>
          <div className='flex items-center justify-between gap-3'>
            <p className='text-sm font-semibold'>{t('Redeem video cards')}</p>
            <a
              href={REDEMPTION_ORDERS_URL}
              target='_blank'
              rel='noopener noreferrer'
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                WALLET_HEADER_ACTION_CLASS
              )}
            >
              {t('Redemption Records')}
            </a>
          </div>
          <p className='text-muted-foreground text-body-sm'>
            {t(
              'Pay by WeChat or Alipay in the shop, then paste the code here. The cards arrive right away. The shop may add a payment fee. No refunds.'
            )}
          </p>
          <CodeShopLinks items={props.shopItems} className='mt-2' />
        </div>
      ) : (
        <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
          <div className='min-w-0 flex-1 basis-60'>
            <p className='text-sm font-semibold'>
              {t('Pay with WeChat Pay or Alipay')}
            </p>
            <p className='text-muted-foreground text-body-sm'>
              {t(
                'Buy a video card code in the shop, then redeem it here. Video card codes cannot be refunded. A balance code only adds balance.'
              )}
            </p>
          </div>
          <CodeShopLinks shopUrl={props.shopUrl} buttonVariant='outline' />
        </div>
      )}
      <div className='flex flex-wrap gap-2'>
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          aria-label={t('Enter redemption code')}
          placeholder={t('Paste your redemption code')}
          className='bg-background min-w-0 flex-1 basis-40 font-mono'
        />
        <Button type='submit' disabled={redeeming || !code.trim()}>
          {t('Redeem')}
        </Button>
      </div>
    </form>
  )
}
