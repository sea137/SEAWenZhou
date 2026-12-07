import { describe, it, expect } from 'vitest'
import { createSweepTracker } from './sweep-toggle'

describe('按住 Alt 划过切换', () => {
  it('没有按住 Alt 时经过不切换，点击照常生效', () => {
    const sweep = createSweepTracker()
    expect(sweep.enter('同盟')).toBe(false)
    expect(sweep.suppressClick('同盟')).toBe(false)
  })
  it('按住 Alt 划过每个开关各切换一次，离开再回来才会再次切换', () => {
    const sweep = createSweepTracker()
    sweep.press()
    expect(sweep.enter('同盟')).toBe(true)
    expect(sweep.enter('同盟')).toBe(false)
    expect(sweep.enter('对立')).toBe(true)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(true)
  })
  it('划过已经切换过的开关时，随后那次点击不会重复切换', () => {
    const sweep = createSweepTracker()
    sweep.press()
    sweep.enter('同盟')
    expect(sweep.suppressClick('同盟')).toBe(true)
    expect(sweep.suppressClick('对立')).toBe(false)
  })
  it('松开 Alt 后回到普通点击，窗口失焦也会结束划过', () => {
    const sweep = createSweepTracker()
    sweep.press(); sweep.enter('同盟'); sweep.release()
    expect(sweep.suppressClick('同盟')).toBe(false)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(false)
    sweep.press(); sweep.enter('同盟'); sweep.reset()
    expect(sweep.suppressClick('同盟')).toBe(false)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(false)
  })
  it('按住 Alt 时鼠标原本就停着的开关不会被切换，划出去再划回来才会', () => {
    const sweep = createSweepTracker()
    expect(sweep.enter('同盟')).toBe(false)
    sweep.press()
    expect(sweep.enter('同盟')).toBe(false)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(true)
  })
  it('同一次按住期间反复进出同一个开关，每次进入都切换', () => {
    const sweep = createSweepTracker()
    sweep.press()
    expect(sweep.enter('同盟')).toBe(true)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(true)
    sweep.leave('同盟')
    expect(sweep.enter('同盟')).toBe(true)
  })
})
