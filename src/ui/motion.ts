import type { Transition } from 'motion/react';

export const SPRING_LAYOUT = { type: 'spring', stiffness: 520, damping: 38, mass: 0.72 } satisfies Transition;
export const SPRING_PILL = { type: 'spring', stiffness: 620, damping: 42, mass: 0.6 } satisfies Transition;
export const SPRING_CHECK = { type: 'spring', stiffness: 580, damping: 28, mass: 0.55 } satisfies Transition;
export const SPRING_POPOVER = { type: 'spring', stiffness: 500, damping: 34, mass: 0.65 } satisfies Transition;
export const SPRING_WINDOW_IN = { type: 'spring', stiffness: 560, damping: 36, mass: 0.65 } satisfies Transition;
export const EASE_WINDOW_OUT = { duration: 0.11, ease: [0.32, 0, 0.67, 0] } satisfies Transition;
