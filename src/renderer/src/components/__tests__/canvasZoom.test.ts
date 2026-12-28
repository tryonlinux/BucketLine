import { describe, expect, it } from 'vitest'
import { MAX_SCALE, MIN_SCALE, wheelZoomFactor, zoomAt } from '../canvasZoom'

describe('wheelZoomFactor', () => {
  it('zooms a single mouse-wheel notch by a modest step, not a jump to the scale limits', () => {
    // Windows reports deltaY = 100 per notch; some mice report several hundred
    for (const delta of [100, 360, 1200]) {
      const zoomOut = wheelZoomFactor(delta)
      const zoomIn = wheelZoomFactor(-delta)
      expect(zoomOut).toBeGreaterThan(0.75)
      expect(zoomOut).toBeLessThan(0.95)
      expect(zoomIn).toBeCloseTo(1 / zoomOut)
    }
  })

  it('treats line-based deltas like the equivalent pixel scroll', () => {
    // Firefox-style deltaMode 1: 3 lines ≈ 48px
    expect(wheelZoomFactor(3, 1)).toBeCloseTo(wheelZoomFactor(48))
  })

  it('keeps small trackpad deltas fine-grained', () => {
    const f = wheelZoomFactor(4)
    expect(f).toBeLessThan(1)
    expect(f).toBeGreaterThan(0.99)
  })
})

describe('zoomAt', () => {
  it('keeps the canvas point under the cursor fixed on screen', () => {
    const before = { x: 40, y: -120, scale: 0.8 }
    const after = zoomAt(before, 1.25, 300, 200)
    expect(after.scale).toBeCloseTo(1)
    // canvas coord under the cursor = (screen - offset) / scale
    expect((300 - after.x) / after.scale).toBeCloseTo((300 - before.x) / before.scale)
    expect((200 - after.y) / after.scale).toBeCloseTo((200 - before.y) / before.scale)
  })

  it('clamps to the scale limits without drifting the view', () => {
    const atMax = zoomAt({ x: 10, y: 20, scale: MAX_SCALE }, 1.5, 300, 200)
    expect(atMax).toEqual({ x: 10, y: 20, scale: MAX_SCALE })
    expect(zoomAt({ x: 0, y: 0, scale: 0.12 }, 0.5, 0, 0).scale).toBe(MIN_SCALE)
  })
})
