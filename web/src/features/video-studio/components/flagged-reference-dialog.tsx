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
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'

type FlaggedReferenceDialogProps = {
  open: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Asks whether to submit again a request whose reference asset failed the
 * content review within 24 hours; the server held it back without charging.
 */
export function FlaggedReferenceDialog(props: FlaggedReferenceDialogProps) {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onCancel()
      }}
      title={t('This asset recently failed the content review')}
      desc={t(
        'A reference asset in this request did not pass the content review in the last 24 hours. Submitting it again will most likely fail the same way. Submit anyway?'
      )}
      confirmText={t('Submit anyway')}
      handleConfirm={props.onConfirm}
    />
  )
}
