export interface CanvasTransform {
  x: number
  y: number
  scale: number
}

export const MIN_SCALE = 0.1
export const MAX_SCALE = 2

// One scroll-wheel notch reports deltaY ≈ 100 on Windows (and some mice far more),
// while trackpads send many small deltas. Clamping per event and zooming
// proportionally gives ~18% per notch and stays smooth on trackpads.
const MAX_WHEEL_DELTA = 100
const ZOOM_SENSITIVITY = 0.002
const LINE_HEIGHT_PX = 16

export function wheelZoomFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * LINE_HEIGHT_PX : deltaMode === 2 ? deltaY * 800 : deltaY
  const clamped = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, px))
  return Math.exp(-clamped * ZOOM_SENSITIVITY)
}

// Zooms by `factor` keeping the canvas point under (pointX, pointY) — in
// wrapper-relative screen pixels — fixed on screen.
export function zoomAt(t: CanvasTransform, factor: number, pointX: number, pointY: number): CanvasTransform {
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, t.scale * factor))
  const ratio = scale / t.scale
  return {
    scale,
    x: pointX - (pointX - t.x) * ratio,
    y: pointY - (pointY - t.y) * ratio,
  }
}
