import { useSyncExternalStore } from 'react'

/**
 * Subscribe to a media query.
 *
 * useSyncExternalStore rather than useState plus an effect: the first render
 * already has the right answer, so a phone never paints the desktop layout
 * for a frame before correcting itself.
 */
export function useMedia(query) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,              // server/initial: assume roomy, correct on mount
  )
}

/** Narrow, or roomy-but-touch: see the matching rule in shell.css. */
export const COMPACT = '(max-width: 900px), (max-width: 1100px) and (pointer: coarse)'
export const PHONE = '(max-width: 620px)'
export const COARSE = '(pointer: coarse)'
