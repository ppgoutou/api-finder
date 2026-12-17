import { describe, expect, it } from 'vitest'

import { newUserBonusAmount, newUserBonusPopupArea } from './new-user-bonus'

const offer = { percent: 10, max_bonus_usd: 20, ends_at: 2000 }

describe('newUserBonusAmount', () => {
  it('gives the percent of the amount up to the cap', () => {
    expect(newUserBonusAmount(offer, 10, 10, 1000)).toBe(1)
    expect(newUserBonusAmount(offer, 200, 200, 1000)).toBe(20)
    expect(newUserBonusAmount(offer, 500, 500, 1000)).toBe(20)
  })

  it('keeps the amount unit when amounts are not in USD', () => {
    // ¥680 is $100: 10% is ¥68; ¥3,400 is $500: capped at $20 = ¥136.
    expect(newUserBonusAmount(offer, 680, 100, 1000)).toBeCloseTo(68)
    expect(newUserBonusAmount(offer, 3400, 500, 1000)).toBeCloseTo(136)
  })

  it('is 0 without an offer or once it has ended', () => {
    expect(newUserBonusAmount(null, 10, 10, 1000)).toBe(0)
    expect(newUserBonusAmount(offer, 10, 10, 2000)).toBe(0)
    expect(
      newUserBonusAmount({ ...offer, max_bonus_usd: 0 }, 500, 500, 1000)
    ).toBe(50)
  })
})

describe('newUserBonusPopupArea', () => {
  it('tells the studio and the wallet apart from the rest of the site', () => {
    expect(newUserBonusPopupArea('/video-studio')).toBe('studio')
    expect(newUserBonusPopupArea('/video-studio/image')).toBe('studio')
    expect(newUserBonusPopupArea('/wallet')).toBe('wallet')
    expect(newUserBonusPopupArea('/dashboard')).toBe('site')
  })
})
