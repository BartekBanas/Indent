import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { SPRING_CHECK } from './motion.ts';

const BURST = Array.from({ length: 6 }, (_, index) => {
  const angle = index * Math.PI / 3 - Math.PI / 2;
  return { x: 13 * Math.cos(angle), y: 13 * Math.sin(angle) };
});

interface AnimatedCheckboxProps {
  checked: boolean;
  label: string;
  onToggle(): void;
}

export function AnimatedCheckbox({ checked, label, onToggle }: AnimatedCheckboxProps): ReactElement {
  const previouslyChecked = useRef(checked);
  const [burst, setBurst] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (checked && !previouslyChecked.current && !reduceMotion) setBurst(true);
    if (!checked) setBurst(false);
    previouslyChecked.current = checked;
  }, [checked, reduceMotion]);

  return (
    <motion.button type="button" role="checkbox" tabIndex={-1} aria-label={label} aria-checked={checked}
      className="task-check" whileTap={{ scale: 0.84 }} transition={SPRING_CHECK}
      onClick={event => { event.stopPropagation(); onToggle(); }}>
      <motion.span className="task-check-fill" aria-hidden="true" initial={false}
        animate={{ opacity: checked ? 1 : 0, scale: checked && burst && !reduceMotion ? [1, 1.15, 1] : 1 }}
        transition={{ opacity: SPRING_CHECK, scale: { duration: 0.22, times: [0, 0.38, 1] } }} />
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
        <motion.path d="m2.5 6 2.2 2.2 4.8-4.9" stroke="currentColor" strokeWidth="1.65"
          strokeLinecap="round" strokeLinejoin="round" initial={false}
          animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }} transition={SPRING_CHECK} />
      </svg>
      {checked && burst && !reduceMotion && BURST.map(({ x, y }, index) => (
        <motion.span key={index} className="check-particle" aria-hidden="true"
          initial={{ x: x * 0.48, y: y * 0.48, scale: 0.65, opacity: 0.9 }}
          animate={{ x, y, scale: 0.45, opacity: 0 }} transition={{ duration: 0.28, ease: 'easeOut' }}
          onAnimationComplete={index === BURST.length - 1 ? () => setBurst(false) : undefined} />
      ))}
    </motion.button>
  );
}
