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
  ModelRouteSessionMode,
} from '../../types'

/** The select value of a group that follows the model's route. */
const FOLLOW_ROUTE = 'follow'

type RouteSettingsDraft = Pick<
  ModelRoute,
  | 'mode'
  | 'min_margin_percent'
  | 'group_routes'
  | 'session_mode'
  | 'retry_times'
  | 'max_wait_seconds'
>

/** The number settings a model can take over from the routing settings. */
type OwnNumber = 'min_margin_percent' | 'retry_times' | 'max_wait_seconds'

const SESSION_MODES: {
  value: ModelRouteSessionMode
  label: string
  hint: string
}[] = [
  {
    value: 'off',
    label: 'Do not keep sessions',
    hint: 'Every request follows the route, whatever session it belongs to.',
  },
  {
    value: 'prefer',
    label: 'Prefer the original channel, allow switching',
    hint: 'A session stays on the line that last served it, which helps prompt caching; a failed attempt moves to another line.',
  },
  {
    value: 'strict',
    label: 'Require the original channel',
    hint: 'A session never leaves its line: a failed attempt is not retried elsewhere.',
  },
]

/**
 * One model's route settings: its mode, its own margin floor, session
 * behavior, retries and longest wait, and each user group's own mode and
 * lines. Saving keeps the lines as the route row has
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
  /** The routing settings' retries and longest wait, followed when blank. */
  defaultRetryTimes?: number
  defaultMaxWait?: number
  saving: boolean
  onSave: (route: ModelRoute) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<RouteSettingsDraft>({
    mode: props.route.mode,
    min_margin_percent: props.route.min_margin_percent,
    group_routes: props.route.group_routes,
    session_mode: props.route.session_mode,
    retry_times: props.route.retry_times,
    max_wait_seconds: props.route.max_wait_seconds,
  })
  const mode =
    ROUTE_MODES.find((item) => item.value === draft.mode) ?? ROUTE_MODES[0]
  const modeItems = ROUTE_MODES.map((item) => ({
    value: item.value,
    label: t(item.label),
  }))
  const sessionItems = [
    { value: FOLLOW_ROUTE, label: t('Follow the session rules') },
    ...SESSION_MODES.map((item) => ({
      value: item.value,
      label: t(item.label),
    })),
  ]
  const session = SESSION_MODES.find(
    (item) => item.value === draft.session_mode
  )
  /** A number of this model's own; blank follows the routing settings. */
  const numberInput = (
    name: OwnNumber,
    id: string,
    max: number,
    fallback: number | undefined
  ) => (
    <Input
      id={id}
      type='number'
      min={0}
      max={max}
      placeholder={fallback === undefined ? undefined : String(fallback)}
      value={draft[name] ?? ''}
      onChange={(event) => {
        const raw = event.target.value.trim()
        const value = Math.min(max, Math.max(0, Math.floor(Number(raw) || 0)))
        setDraft((current) => ({
          ...current,
          [name]: raw === '' ? undefined : value,
        }))
      }}
    />
  )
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
            value={draft.mode}
            items={modeItems}
            onValueChange={(value) => {
              if (!value) return
              setDraft((current) => ({
                ...current,
                mode: value as ModelRouteMode,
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
          {numberInput(
            'min_margin_percent',
            'route-min-margin',
            90,
            props.defaultMinMargin
          )}
          <p className='text-muted-foreground text-xs'>
            {t(
              'Blank follows the routing settings. A request stays off a line that earns less than this.'
            )}
          </p>
        </div>

        <div className='space-y-2'>
          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-2'>
              <Label htmlFor='route-retry-times'>
                {t('Retries for this model')}
              </Label>
              {numberInput(
                'retry_times',
                'route-retry-times',
                99,
                props.defaultRetryTimes
              )}
            </div>
            <div className='space-y-2'>
              <Label htmlFor='route-max-wait'>
                {t('Longest wait for this model (seconds)')}
              </Label>
              {numberInput(
                'max_wait_seconds',
                'route-max-wait',
                3600,
                props.defaultMaxWait
              )}
            </div>
          </div>
          <p className='text-muted-foreground text-xs'>
            {t(
              'Blank follows the routing settings. 0 retries sends a request once; 0 seconds sets no wait limit.'
            )}
          </p>
        </div>

        <div className='space-y-2'>
          <Label htmlFor='route-session'>{t('Session behavior')}</Label>
          <Select
            value={draft.session_mode ?? FOLLOW_ROUTE}
            items={sessionItems}
            onValueChange={(value) => {
              if (!value) return
              setDraft((current) => ({
                ...current,
                session_mode:
                  value === FOLLOW_ROUTE
                    ? undefined
                    : (value as ModelRouteSessionMode),
              }))
            }}
          >
            <SelectTrigger id='route-session' className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sessionItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className='text-muted-foreground text-xs'>
            {session
              ? t(session.hint)
              : t('The session rules in the system settings decide.')}
          </p>
          {(draft.session_mode === 'prefer' ||
            draft.session_mode === 'strict') && (
            <p className='text-muted-foreground text-xs'>
              {t(
                'Only works for requests that carry a session ID, and while session affinity is on in the system settings. Video requests usually carry none.'
              )}
            </p>
          )}
        </div>

        {props.groups.length > 1 && (
          <div className='space-y-2'>
            <p className='text-sm font-medium'>{t('Route by group')}</p>
            {props.groups.map((group) => {
              const rule = draft.group_routes?.[group]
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
                      value={rule?.mode ?? FOLLOW_ROUTE}
                      items={groupItems}
                      onValueChange={(value) => {
                        if (!value) return
                        if (value === FOLLOW_ROUTE) {
                          setGroupRoute(group)
                          return
                        }
                        setGroupRoute(group, {
                          mode: value as ModelRouteMode,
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
