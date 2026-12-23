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
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useRedemption } from '@/features/wallet/hooks'

/** Pays for cards with a code, which the shop sells for WeChat Pay or Alipay. */
export function VideoCardCodeForm(props: { shopUrl: string }) {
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
        {props.shopUrl && (
          <a
            href={props.shopUrl}
            target='_blank'
            rel='noopener noreferrer'
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('Buy redemption code')}
            <ExternalLink aria-hidden='true' />
          </a>
        )}
      </div>
      <div className='flex gap-2'>
        <Input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          aria-label={t('Enter redemption code')}
          placeholder={t('Paste your redemption code')}
          className='bg-background min-w-0 flex-1 font-mono'
        />
        <Button type='submit' disabled={redeeming || !code.trim()}>
          {t('Redeem')}
        </Button>
      </div>
    </form>
  )
}
