import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

/**
 * Blender-style sweep toggles. While the modifier is held, moving the pointer onto a toggle flips it once;
 * leaving and coming back flips it again. A toggle the pointer is already resting on when the modifier goes
 * down is left alone, so the modifier keeps working for keyboard shortcuts. A plain click is unchanged.
 */
export type SweepTracker = {
  /** Modifier went down: start a sweep pass. */
  press(): void
  /** Modifier went up: end the pass and forget what was already flipped. */
  release(): void
  /** Forget every tracked pointer position, for example when the window loses focus. */
  reset(): void
  /** Pointer entered a toggle. Returns true when it must flip now. */
  enter(key: string): boolean
  /** Pointer left a toggle, so entering it again counts as a new pass over it. */
  leave(key: string): void
  /** True when the click that follows was already produced by the sweep and must not flip the toggle twice. */
  suppressClick(key: string): boolean
}

export function createSweepTracker(): SweepTracker {
  let held = false, inside = new Set<string>(), flipped = new Set<string>()
  return {
    press() { if (held) return; held = true; flipped = new Set() },
    release() { held = false; flipped = new Set() },
    reset() { held = false; inside = new Set(); flipped = new Set() },
    enter(key) { const entering = !inside.has(key); inside.add(key); if (!held || !entering) return false; flipped.add(key); return true },
    leave(key) { inside.delete(key) },
    suppressClick(key) { return held && flipped.has(key) },
  }
}

export function useSweepToggle(onToggle: (key: string) => void) {
  const [tracker] = useState(createSweepTracker)
  const [sweeping, setSweeping] = useState(false)
  const handler = useRef(onToggle); handler.current = onToggle
  useEffect(() => {
    const press = (event: KeyboardEvent) => { if (event.key === 'Alt' && !event.repeat) { tracker.press(); setSweeping(true) } }
    const release = (event: KeyboardEvent) => { if (event.key === 'Alt' || !event.altKey) { tracker.release(); setSweeping(false) } }
    const blur = () => { tracker.reset(); setSweeping(false) }
    window.addEventListener('keydown', press); window.addEventListener('keyup', release); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('keyup', release); window.removeEventListener('blur', blur) }
  }, [tracker])
  /** Spread on a toggle: flips it when a sweep passes over. */
  const enter = useCallback((key: string) => ({
    onPointerEnter: (event: ReactPointerEvent) => { if (event.pointerType !== 'mouse') return; if (tracker.enter(key)) handler.current(key) },
    onPointerLeave: () => tracker.leave(key),
    onPointerCancel: () => tracker.leave(key),
  }), [tracker])
  /** Spread on the same toggle's click: skips the click when the sweep already flipped it. */
  const click = useCallback((key: string, action: () => void) => ({
    onClick: () => { if (!tracker.suppressClick(key)) action() },
  }), [tracker])
  return { sweeping, enter, click }
}
