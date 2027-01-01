import { flushSync } from 'react-dom';

/**
 * Wraps a DOM/React state transition in document.startViewTransition()
 * with graceful fallback and prefers-reduced-motion respect.
 */
export function withViewTransition(updateFn, onFinished) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    updateFn();
    onFinished?.();
    return null;
  }

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced || typeof document.startViewTransition !== 'function') {
    updateFn();
    if (onFinished) {
      queueMicrotask(onFinished);
    }
    return null;
  }

  const transition = document.startViewTransition(() => {
    flushSync(updateFn);
  });

  if (onFinished && transition?.finished) {
    transition.finished.finally(onFinished);
  }

  return transition;
}
