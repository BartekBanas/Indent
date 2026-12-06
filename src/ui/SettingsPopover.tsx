import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, ReactElement, RefObject } from 'react';
import type { ThemeMode } from '../domain/types.ts';
import type { IndentStore } from '../state/useIndentStore.ts';
import { SPRING_PILL, SPRING_POPOVER } from './motion.ts';
import { ShortcutRecorder } from './ShortcutRecorder.tsx';

const MIN_OPACITY = 0.35;
const MAX_OPACITY = 1;
const THEMES: readonly { value: ThemeMode; label: string }[] = [
  { value: 'system', label: 'System' }, { value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' },
];

interface SettingsPopoverProps {
  id: string;
  open: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  store: IndentStore;
  onClose(): void;
}

export function SettingsPopover({ id, open, anchorRef, store, onClose }: SettingsPopoverProps): ReactElement {
  const panelRef = useRef<HTMLElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const { opacity, theme, shortcut, showCompleted } = store.settings;
  const percentage = `${Math.round(opacity * 100)}%`;
  const sliderStyle: CSSProperties & { '--slider-fill': string } = {
    '--slider-fill': `${(opacity - MIN_OPACITY) / (MAX_OPACITY - MIN_OPACITY) * 100}%`,
  };

  useLayoutEffect(() => {
    if (open) sliderRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent): void {
      const { target } = event;
      if (!(target instanceof Node) || panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    }
    document.addEventListener('pointerdown', dismissOutside, true);
    return () => document.removeEventListener('pointerdown', dismissOutside, true);
  }, [anchorRef, open, onClose]);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.section id={id} ref={panelRef} className="settings-popover" role="dialog" aria-label="Settings"
          initial={{ opacity: 0, scale: 0.96, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: -3, pointerEvents: 'none' }} transition={SPRING_POPOVER}
          onBlur={event => {
            const next = event.relatedTarget;
            if (next && !event.currentTarget.contains(next) && !anchorRef.current?.contains(next)) onClose();
          }}>
          <div className="settings-row">
            <label htmlFor={`${id}-opacity`}>Opacity</label>
            <div className="opacity-control">
              <input id={`${id}-opacity`} ref={sliderRef} className="opacity-slider" type="range"
                min={MIN_OPACITY} max={MAX_OPACITY} step={0.01} value={opacity} aria-valuetext={percentage}
                style={sliderStyle} onChange={event => store.setOpacity(event.target.valueAsNumber)} />
              <output className="count" htmlFor={`${id}-opacity`}>{percentage}</output>
            </div>
          </div>
          <div className="settings-row">
            <span id={`${id}-theme`}>Theme</span>
            <div className="theme-options" role="group" aria-labelledby={`${id}-theme`}>
              <LayoutGroup id={id}>
                {THEMES.map(({ value, label }) => (
                  <button type="button" key={value} aria-pressed={theme === value} onClick={() => store.setTheme(value)}>
                    {theme === value && (
                      <motion.span className="theme-thumb" layoutId="theme-thumb" transition={SPRING_PILL} />
                    )}
                    <span className="theme-label">{label}</span>
                  </button>
                ))}
              </LayoutGroup>
            </div>
          </div>
          <ShortcutRecorder shortcut={shortcut} onRecord={store.setShortcut} />
          <div className="settings-row">
            <span id={`${id}-completed`}>Completed</span>
            <button type="button" className="completed-switch" role="switch" aria-checked={showCompleted}
              aria-labelledby={`${id}-completed`} onClick={() => store.setShowCompleted(!showCompleted)}>
              <motion.span initial={false} animate={{ x: showCompleted ? 14 : 0 }} transition={SPRING_PILL} />
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
