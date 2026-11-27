import { describe, expect, it } from '@jest/globals'

import {
  calcEffectiveTargetWords,
  DEFAULT_BID_STYLE_CONFIG,
  mergeBidStyleConfig,
} from './bid.constants'
import { BID_PERMISSIONS } from './permissions'

describe('bid.constants 与权限清单', () => {
  it('mergeBidStyleConfig 在传入局部暗标补丁时保留默认四边距与未覆写字段', () => {
    const merged = mergeBidStyleConfig(undefined, {
      darkBidMode: true,
      bwImages: true,
      marginMm: { top: 20 } as never,
    })

    expect(merged.darkBidMode).toBe(true)
    expect(merged.bwImages).toBe(true)
    expect(merged.marginMm.top).toBe(20)
    expect(merged.marginMm.left).toBe(DEFAULT_BID_STYLE_CONFIG.marginMm.left)
    expect(merged.marginMm.bottom).toBe(DEFAULT_BID_STYLE_CONFIG.marginMm.bottom)
    expect(merged.marginMm.right).toBe(DEFAULT_BID_STYLE_CONFIG.marginMm.right)
    expect(merged.bodyFont).toBe(DEFAULT_BID_STYLE_CONFIG.bodyFont)
    expect(merged.headingStyles).toHaveLength(6)
  })

  it('BID_PERMISSIONS 包含 14 项且全部以 bid: 开头', () => {
    expect(BID_PERMISSIONS).toHaveLength(14)
    for (const item of BID_PERMISSIONS) {
      expect(item.code.startsWith('bid:')).toBe(true)
    }
  })

  it('calcEffectiveTargetWords 按总页数与图文/表格风格折算目标纯文字字数', () => {
    expect(calcEffectiveTargetWords(2000, { bodyStyle: 'rich_media' }, 80)).toBe(1300)
    expect(calcEffectiveTargetWords(2000, { bodyStyle: 'table' }, 80)).toBe(1500)
    expect(calcEffectiveTargetWords(2000, { bodyStyle: 'text' }, 200)).toBe(2000)
  })
})
