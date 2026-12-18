import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { SPRING_POPOVER } from './motion.ts';

const SHOW_DELAY = 380;
const WARM_WINDOW = 450;
const ACTIONS_REVEAL = 220;
const EDGE = 8;
const PAD_X = 10;
const GAP = 5;
const ARROW_SIZE = 8;
const ARROW_INSET = 12;

let lastHiddenAt = Number.NEGATIVE_INFINITY;

interface Anchor {
  frame: HTMLElement;
  left: number;
  top: number;
  bottom: number;
  frameWidth: number;
  frameHeight: number;
}

function measure(label: HTMLElement): Anchor | null {
  const frame = label.closest<HTMLElement>('.window-frame');
  if (!frame) return null;
  const frameRect = frame.getBoundingClientRect();
  const labelRect = label.getBoundingClientRect();
  const scale = frame.offsetWidth ? frameRect.width / frame.offsetWidth : 1;
  const toLocalX = (x: number) => (x - frameRect.left) / scale - frame.clientLeft;
  const toLocalY = (y: number) => (y - frameRect.top) / scale - frame.clientTop;
  return {
    frame,
    left: toLocalX(labelRect.left),
    top: toLocalY(labelRect.top),
    bottom: toLocalY(labelRect.bottom),
    frameWidth: frame.clientWidth,
    frameHeight: frame.clientHeight,
  };
}

export function useTaskNamePopup(enabled: boolean) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [instant, setInstant] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(current => {
      if (current) lastHiddenAt = performance.now();
      return null;
    });
  }, []);

  const show = useCallback((event: PointerEvent<HTMLElement>) => {
    const label = event.currentTarget;
    if (event.pointerType === 'touch') return;
    window.clearTimeout(timer.current);
    const warm = performance.now() - lastHiddenAt < WARM_WINDOW;
    const clipped = () => label.isConnected && label.scrollWidth > label.clientWidth;
    const reveal = () => {
      if (!clipped()) return;
      setInstant(warm);
      setAnchor(measure(label));
    };
    if (warm && clipped()) reveal();
    else timer.current = window.setTimeout(reveal, warm ? ACTIONS_REVEAL : SHOW_DELAY);
  }, []);

  useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);

  useEffect(() => {
    if (!anchor) return;
    window.addEventListener('scroll', hide, true);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, [anchor, hide]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return { anchor: enabled ? anchor : null, instant, show, hide };
}

interface TaskNamePopupProps {
  anchor: Anchor | null;
  instant: boolean;
  text: string;
  completed: boolean;
}

export function TaskNamePopup({ anchor, instant, text, completed }: TaskNamePopupProps): ReactElement | null {
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  if (anchor && anchor.frame !== frame) setFrame(anchor.frame);
  if (!frame) return null;
  return createPortal(
    <AnimatePresence>
      {anchor && <PopupCard anchor={anchor} instant={instant} text={text} completed={completed} />}
    </AnimatePresence>,
    frame,
  );
}

function PopupCard({ anchor, instant, text, completed }: Omit<TaskNamePopupProps, 'anchor'> & { anchor: Anchor }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const maxWidth = Math.max(0, anchor.frameWidth - EDGE * 2);
  const preferredLeft = anchor.left - PAD_X;
  const [position, setPosition] = useState({
    left: Math.max(EDGE, preferredLeft),
    top: anchor.bottom + GAP,
    arrow: ARROW_INSET,
    below: true,
  });

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const { offsetWidth: width, offsetHeight: height } = card;
    const left = Math.max(EDGE, Math.min(preferredLeft, anchor.frameWidth - EDGE - width));
    const below = anchor.bottom + GAP + height <= anchor.frameHeight - EDGE || anchor.top - GAP - height < EDGE;
    const top = below ? anchor.bottom + GAP : anchor.top - GAP - height;
    const arrow = Math.max(ARROW_INSET, Math.min(anchor.left + ARROW_INSET - PAD_X - left, width - ARROW_INSET - ARROW_SIZE));
    setPosition({ left, top, arrow, below });
  }, [anchor, preferredLeft]);

  const style: CSSProperties = {
    left: position.left,
    top: position.top,
    maxWidth,
    transformOrigin: `${position.arrow + ARROW_SIZE / 2}px ${position.below ? 'top' : 'bottom'}`,
  };
  const hidden = { opacity: 0, scale: 0.96, y: position.below ? -4 : 4, filter: 'blur(3px)' };

  return (
    <motion.div ref={ref} className={`task-name-popup${completed ? ' is-completed' : ''}`} aria-hidden="true"
      data-placement={position.below ? 'below' : 'above'}
      style={style} initial={instant ? false : hidden}
      animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ ...hidden, transition: { duration: 0.12, ease: 'easeOut' } }} transition={SPRING_POPOVER}>
      <span className="task-name-popup-arrow" style={{ left: position.arrow }} />
      <span className="task-name-popup-text">{text}</span>
    </motion.div>
  );
}
