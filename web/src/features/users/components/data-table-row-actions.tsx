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
import type { Row } from '@tanstack/react-table'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

import { isUserDeleted } from '../constants'
import type { User } from '../types'
import { useUsers } from './users-provider'

export function DataTableRowActions(props: { row: Row<User> }) {
  const { t } = useTranslation()
  const { setOpen, setCurrentRow, setDetailUser } = useUsers()
  const user = props.row.original

  if (isUserDeleted(user)) {
    return null
  }

  return (
    <div className='flex items-center gap-1'>
      <Button
        variant='link'
        size='sm'
        className='px-1.5'
        onClick={() => {
          setCurrentRow(user)
          setOpen('quota')
        }}
      >
        {t('Add balance')}
      </Button>
      <Button
        variant='link'
        size='sm'
        className='px-1.5'
        onClick={() => setDetailUser(user)}
      >
        {t('Details')}
      </Button>
    </div>
  )
}
