import type { RefObject } from 'react';

// Web half of the theme reveal, as in the portfolio: a view transition whose new snapshot grows in a circle.

let styled = false;

/** `update` switches the theme and resolves once React has rendered it; the browser waits for it. */
export function viewTransition(update: () => Promise<void>, x: number, y: number, r: number, ms: number) {
  if (!document.startViewTransition) return void update();
  if (!styled) {
    // The circle replaces the default cross-fade.
    const s = document.createElement('style');
    s.textContent = '::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}';
    document.head.appendChild(s);
    styled = true;
  }
  document.startViewTransition(update).ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: ms, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
    );
  });
}

export const capture: ((target: RefObject<unknown>) => Promise<string>) | null = null;

export const release = (_uri: string) => undefined;
