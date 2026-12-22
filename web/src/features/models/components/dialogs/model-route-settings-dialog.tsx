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

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import { ROUTE_MODES } from '../../lib/route-modes'
import type {
  ModelRoute,
  ModelRouteGroup,
  ModelRouteLine,
  ModelRouteMode,
} from '../../types'

/** The select value of the default mode, which the route stores as ''. */
const DEFAULT_MODE = 'default'

/** The select value of a group that follows the model's route. */
const FOLLOW_ROUTE = 'follow'

type RouteSettingsDraft = Pick<
  ModelRoute,
  'mode' | 'min_margin_percent' | 'group_routes'
>

/**
 * One model's route settings: its mode, its own margin floor, and each user
 * group's own mode and lines. Saving keeps the lines as the route row has
 * them.
 */
export function ModelRouteSettingsDialog(props: {
  modelName: string
  route: ModelRoute & { lines: ModelRouteLine[] }
  /** The user groups two or more lines serve. */
  groups: string[]
  /** Name and groups of every line the route lists, by channel id. */
  lines: Map<number, { channel_name: string; groups: string[] }>
  /** The routing settings' margin floor, which a blank model floor follows. */
  defaultMinMargin?: number
  saving: boolean
  onSave: (route: ModelRoute) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<RouteSettingsDraft>({
    mode: props.route.mode,
    min_margin_percent: props.route.min_margin_percent,
    group_routes: props.route.group_routes,
  })
  const mode =
    ROUTE_MODES.find((item) => item.value === draft.mode) ?? ROUTE_MODES[0]
  const modeItems = ROUTE_MODES.map((item) => ({
    value: item.value === '' ? DEFAULT_MODE : item.value,
    label: t(item.label),
  }))
  const setGroupRoute = (group: string, rule?: ModelRouteGroup) =>
    setDraft((current) => {
      const next = { ...current.group_routes }
      if (rule) next[group] = rule
      else delete next[group]
      return {
        ...current,
        group_routes: Object.keys(next).length ? next : undefined,
      }
    })

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !props.saving) props.onClose()
      }}
      title={t('Route settings')}
      description={<span className='font-mono'>{props.modelName}</span>}
      contentClassName='sm:max-w-lg'
      footer={
        <>
          <Button
            variant='outline'
            disabled={props.saving}
            onClick={props.onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            disabled={props.saving}
            onClick={() => props.onSave({ ...props.route, ...draft })}
          >
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className='space-y-5'>
        <div className='space-y-2'>
          <Label htmlFor='route-mode'>{t('Route mode')}</Label>
          <Select
            value={draft.mode === '' ? DEFAULT_MODE : draft.mode}
            items={modeItems}
            onValueChange={(value) => {
              if (!value) return
              setDraft((current) => ({
                ...current,
                mode: (value === DEFAULT_MODE ? '' : value) as ModelRouteMode,
              }))
            }}
          >
            <SelectTrigger id='route-mode' className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {modeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-xs'>{t(mode.hint)}</p>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='route-min-margin'>
            {t('Minimum margin for this model (%)')}
          </Label>
          <Input
            id='route-min-margin'
            type='number'
            min={0}
            max={90}
            placeholder={
              props.defaultMinMargin === undefined
                ? undefined
                : String(props.defaultMinMargin)
            }
            value={draft.min_margin_percent ?? ''}
            onChange={(event) => {
              const raw = event.target.value.trim()
              setDraft((current) => ({
                ...current,
                min_margin_percent:
                  raw === ''
                    ? undefined
                    : Math.min(90, Math.max(0, Math.floor(Number(raw) || 0))),
              }))
            }}
          />
          <p className='text-muted-foreground text-xs'>
            {t(
              'Blank follows the routing settings. A request stays off a line that earns less than this.'
            )}
          </p>
        </div>

        {props.groups.length > 1 && (
          <div className='space-y-2'>
            <p className='text-sm font-medium'>{t('Route by group')}</p>
            {props.groups.map((group) => {
              const rule = draft.group_routes?.[group]
              let selected = FOLLOW_ROUTE
              if (rule) selected = rule.mode === '' ? DEFAULT_MODE : rule.mode
              const groupLines = props.route.lines.filter((line) =>
                props.lines.get(line.channel_id)?.groups.includes(group)
              )
              const groupItems = [
                { value: FOLLOW_ROUTE, label: t('Same as the route') },
                ...modeItems,
              ]
              return (
                <div
                  key={group}
                  className='space-y-2 rounded-md border px-3 py-2 text-sm'
                >
                  <div className='flex items-center gap-3'>
                    <span className='w-16 shrink-0 font-mono'>{group}</span>
                    <Select
                      value={selected}
                      items={groupItems}
                      onValueChange={(value) => {
                        if (!value) return
                        if (value === FOLLOW_ROUTE) {
                          setGroupRoute(group)
                          return
                        }
                        setGroupRoute(group, {
                          mode: (value === DEFAULT_MODE
                            ? ''
                            : value) as ModelRouteMode,
                          off: rule?.off,
                        })
                      }}
                    >
                      <SelectTrigger
                        className='min-w-0 flex-1'
                        aria-label={t('Route mode of group {{group}}', {
                          group,
                        })}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {groupItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {rule && (
                    <div className='flex flex-wrap gap-x-5 gap-y-2 sm:pl-19'>
                      {groupLines.map((line) => {
                        const name =
                          props.lines.get(line.channel_id)?.channel_name ??
                          `#${line.channel_id}`
                        return (
                          <span
                            key={line.channel_id}
                            className='flex items-center gap-1.5'
                          >
                            <Switch
                              aria-label={t('Use {{name}} in group {{group}}', {
                                name,
                                group,
                              })}
                              disabled={line.off}
                              checked={
                                !line.off &&
                                !rule.off?.includes(line.channel_id)
                              }
                              onCheckedChange={(checked) =>
                                setGroupRoute(group, {
                                  ...rule,
                                  off: checked
                                    ? rule.off?.filter(
                                        (id) => id !== line.channel_id
                                      )
                                    : [...(rule.off ?? []), line.channel_id],
                                })
                              }
                            />
                            {name}
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
