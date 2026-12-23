import { AxiosError } from 'axios'
import i18next from 'i18next'
import { beforeAll, describe, expect, test } from 'vitest'

import {
  getServerErrorMessage,
  translateServerText,
} from '../server-error-message'

const key = 'Model {{model}} is temporarily unavailable.'
const refusedVideo =
  'Reference video {{n}} did not pass the content review, so generation did not start.'

beforeAll(async () => {
  await i18next.init({
    lng: 'zh',
    keySeparator: false,
    nsSeparator: false,
    resources: {
      zh: {
        translation: {
          [key]: '模型 {{model}} 暂时不可用。',
          'Network connection failed or server not responding':
            '网络连接失败或服务器未响应',
          [refusedVideo]: '第 {{n}} 个参考视频未通过内容审核，任务未开始生成。',
        },
      },
    },
  })
})

describe('getServerErrorMessage with a classified relay error', () => {
  test('nested error with message_key renders in the console language', () => {
    const error = {
      response: {
        data: {
          error: {
            message: 'Model m is temporarily unavailable. (request id: r)',
            message_key: key,
            message_params: { model: 'm' },
          },
        },
      },
    }
    expect(getServerErrorMessage(error)).toBe('模型 m 暂时不可用。')
  })

  test('nested error without message_key keeps the server text', () => {
    const error = { response: { data: { error: { message: 'Plain text' } } } }
    expect(getServerErrorMessage(error)).toBe('Plain text')
  })
})

describe('getServerErrorMessage when no response arrived', () => {
  test.each([
    ['timeout exceeded', 'ECONNABORTED'],
    ['timeout of 10000ms exceeded', 'ETIMEDOUT'],
    ['Network Error', 'ERR_NETWORK'],
  ])('shows translated network text instead of "%s"', (message, code) => {
    const error = new AxiosError(message, code)
    expect(getServerErrorMessage(error, 'Failed to sign out session')).toBe(
      '网络连接失败或服务器未响应'
    )
  })

  test('keeps the server reason when a response did arrive', () => {
    const error = Object.assign(new AxiosError('timeout', 'ETIMEDOUT'), {
      response: { status: 504, data: { message: 'Upstream is busy' } },
    })
    expect(getServerErrorMessage(error)).toBe('Upstream is busy')
  })

  test('keeps the message of an error that wraps a network failure', () => {
    const error = new Error('Upload failed', {
      cause: new AxiosError('Network Error', 'ERR_NETWORK'),
    })
    expect(getServerErrorMessage(error)).toBe('Upload failed')
  })
})

describe('translateServerText', () => {
  test('fills the placeholders of a fail reason key the server sent params for', () => {
    expect(translateServerText(i18next.t, refusedVideo, { n: 2 })).toBe(
      '第 2 个参考视频未通过内容审核，任务未开始生成。'
    )
  })

  test('shows upstream text with braces as written when no params came', () => {
    expect(translateServerText(i18next.t, 'bad {{field}} value')).toBe(
      'bad {{field}} value'
    )
  })
})
