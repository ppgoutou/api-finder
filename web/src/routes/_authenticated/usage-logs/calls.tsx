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
import { createFileRoute } from '@tanstack/react-router'
import z from 'zod'

import { CallRecords } from '@/features/call-records'
import { CALL_KINDS, CALL_STATUSES } from '@/features/call-records/types'

const text = z.coerce.string().optional().catch(undefined)

const callSearchSchema = z.object({
  page: z.number().int().min(1).optional().catch(undefined),
  status: z.enum(CALL_STATUSES).optional().catch(undefined),
  kind: z.enum(CALL_KINDS).optional().catch(undefined),
  model: text,
  token: text,
  studio: z.boolean().optional().catch(undefined),
  id: text,
  startTime: z.number().optional().catch(undefined),
  endTime: z.number().optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/usage-logs/calls')({
  validateSearch: callSearchSchema,
  component: CallRecords,
})
