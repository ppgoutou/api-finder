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
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'

import type { ClearableKind } from '../lib/hidden-works'

/** Clears every expired work of a kind, after a confirmation. */
export function ClearExpiredButton(props: {
  kind: ClearableKind
  onClear: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [confirming, setConfirming] = useState(false)
  const isImage = props.kind === 'image'

  return (
    <>
      <Button
        variant='outline'
        className={props.className}
        onClick={() => setConfirming(true)}
      >
        <Trash2 aria-hidden />
        {t('Clear expired')}
      </Button>
      <ConfirmDialog
        destructive
        open={confirming}
        onOpenChange={setConfirming}
        title={
          isImage
            ? t('Clear all expired images?')
            : t('Clear all expired videos?')
        }
        desc={t(
          'All expired works here, including ones not loaded yet, are removed from your works in this browser. This cannot be undone. Works that have not expired are not affected. Usage records, and any prompts kept on our servers, stay.'
        )}
        confirmText={t('Clear expired')}
        handleConfirm={() => {
          props.onClear()
          setConfirming(false)
          toast.success(t('Expired works cleared'))
        }}
      />
    </>
  )
}
