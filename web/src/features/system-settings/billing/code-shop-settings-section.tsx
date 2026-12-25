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
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

import { FormNavigationGuard } from '../components/form-navigation-guard'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'
import {
  type CodeShopRow,
  fromCodeShopDraft,
  toCodeShopDraft,
} from './code-shop-items'

const EMPTY_ROW: CodeShopRow = { price: '', cards: '', url: '' }

/** The products of one kind: a price and a shop link each. */
function ProductList(props: {
  title: string
  rows: CodeShopRow[]
  /** Card codes also say how many cards they bring. */
  withCards?: boolean
  onChange: (rows: CodeShopRow[]) => void
}) {
  const { t } = useTranslation()
  const labels = {
    price: t('Price (yuan)'),
    cards: t('Number of cards'),
    url: t('Product link'),
  }
  const nameOf = (field: string, index: number) =>
    t('{{field}}, {{list}} {{number}}', {
      field,
      list: props.title,
      number: index + 1,
    })
  const input = (index: number, key: keyof CodeShopRow, className: string) => (
    <Input
      className={className}
      inputMode={
        { price: 'decimal', cards: 'numeric', url: 'url' }[key] as
          | 'decimal'
          | 'numeric'
          | 'url'
      }
      placeholder={key === 'url' ? 'https://wzyp.cn/item/…' : undefined}
      aria-label={nameOf(labels[key], index)}
      value={props.rows[index][key]}
      onChange={(event) =>
        props.onChange(
          props.rows.map((row, at) =>
            at === index ? { ...row, [key]: event.target.value } : row
          )
        )
      }
    />
  )

  return (
    <div className='flex flex-col gap-3'>
      <h4 className='text-sm font-semibold'>{props.title}</h4>
      {props.rows.length > 0 && (
        <div className='rounded-card overflow-x-auto border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{labels.price}</TableHead>
                {props.withCards && <TableHead>{labels.cards}</TableHead>}
                <TableHead className='w-full'>{labels.url}</TableHead>
                <TableHead>
                  <span className='sr-only'>{t('Remove')}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {props.rows.map((_, index) => (
                // Rows have no identity of their own until they are saved.
                // eslint-disable-next-line react/no-array-index-key
                <TableRow key={index}>
                  <TableCell>{input(index, 'price', 'w-24')}</TableCell>
                  {props.withCards && (
                    <TableCell>{input(index, 'cards', 'w-24')}</TableCell>
                  )}
                  <TableCell>{input(index, 'url', 'min-w-56')}</TableCell>
                  <TableCell>
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      aria-label={nameOf(t('Remove'), index)}
                      onClick={() =>
                        props.onChange(
                          props.rows.filter((_, at) => at !== index)
                        )
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='self-start'
        aria-label={`${t('Add a product')}: ${props.title}`}
        onClick={() => props.onChange([...props.rows, EMPTY_ROW])}
      >
        <Plus aria-hidden />
        {t('Add a product')}
      </Button>
    </div>
  )
}

/** The code shop's products, so the wallet can link straight to each one. */
export function CodeShopSettingsSection(props: { stored: string }) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [saved, setSaved] = useState(() => toCodeShopDraft(props.stored))
  const [draft, setDraft] = useState(saved)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)

  const save = async () => {
    const result = fromCodeShopDraft(draft)
    if ('error' in result) {
      toast.error(t(result.error))
      return
    }
    try {
      await updateOption.mutateAsync({
        key: 'code_shop_setting.items',
        value: result.value,
      })
    } catch {
      // The mutation has already shown why.
      return
    }
    const next = toCodeShopDraft(result.value)
    setSaved(next)
    setDraft(next)
  }

  return (
    <SettingsSection title={t('Code shop products')}>
      <FormNavigationGuard when={dirty} />
      <SettingsPageFormActions
        onSave={() => void save()}
        isSaving={updateOption.isPending}
        isSaveDisabled={!dirty}
      />
      <p className='text-muted-foreground text-sm'>
        {t(
          'Customers pick an amount in the wallet and go straight to that product in the shop. While a list is empty, the wallet shows the top-up link instead.'
        )}
      </p>
      <ProductList
        title={t('Balance codes')}
        rows={draft.balance}
        onChange={(balance) => setDraft({ ...draft, balance })}
      />
      <ProductList
        title={t('Video card codes')}
        withCards
        rows={draft.cards}
        onChange={(cards) => setDraft({ ...draft, cards })}
      />
    </SettingsSection>
  )
}
