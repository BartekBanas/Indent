import { Minus, Pin, Settings2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { PointerEvent, ReactElement, RefObject } from 'react';
import type { HostBridge } from '../bridge/hostBridge.ts';
import type { ResizeDirection } from '../domain/types.ts';
import { SPRING_PILL } from './motion.ts';

const RESIZE_DIRECTIONS: readonly ResizeDirection[] = [
  'North', 'South', 'East', 'West', 'NorthEast', 'NorthWest', 'SouthEast', 'SouthWest',
];

interface WindowChromeProps {
  bridge: HostBridge;
  remaining: number;
  pinned: boolean;
  settingsId: string;
  settingsOpen: boolean;
  settingsButtonRef: RefObject<HTMLButtonElement | null>;
  onTogglePinned(): Promise<boolean>;
  onToggleSettings(): void;
  onRequestHide(): void;
}

export function WindowChrome({
  bridge, remaining, pinned, settingsId, settingsOpen, settingsButtonRef,
  onTogglePinned, onToggleSettings, onRequestHide,
}: WindowChromeProps): ReactElement {
  function startDragging(event: PointerEvent<HTMLElement>): void {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('button'))) return;
    event.preventDefault();
    void bridge.startDragging().catch(console.error);
  }

  return (
    <>
      {RESIZE_DIRECTIONS.map(direction => (
        <div key={direction} className="resize-handle" data-side={direction} aria-hidden="true"
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.preventDefault();
            void bridge.startResizeDragging(direction).catch(console.error);
          }}
        />
      ))}
      <header className="window-bar" onPointerDown={startDragging}>
        <div className="window-brand">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M2 3.5h11.5M5 8h8.5M8 12.5h5.5" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" />
          </svg>
          <span className="wordmark">Indent</span>
          <AnimatePresence initial={false}>
            {remaining > 0 && (
              <motion.span className="remaining-count count" aria-label={`${remaining} remaining`} layout
                initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }} transition={SPRING_PILL}>
                <motion.span key={remaining} aria-hidden="true"
                  initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={SPRING_PILL}>
                  {remaining}
                </motion.span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="window-actions">
          <button type="button" className="icon-button" title="Always on Top" aria-label="Always on Top"
            aria-pressed={pinned} onClick={() => void onTogglePinned().catch(console.error)}>
            <motion.span initial={false} animate={{ rotate: pinned ? 0 : 35 }} transition={SPRING_PILL}>
              <Pin size={14} aria-hidden="true" />
            </motion.span>
          </button>
          <button type="button" className="icon-button" ref={settingsButtonRef} title="Settings" aria-label="Settings"
            aria-haspopup="dialog" aria-expanded={settingsOpen} aria-controls={settingsOpen ? settingsId : undefined}
            onClick={onToggleSettings}>
            <Settings2 size={15} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" title="Hide" aria-label="Hide" onClick={onRequestHide}>
            <Minus size={16} aria-hidden="true" />
          </button>
        </div>
      </header>
    </>
  );
}
