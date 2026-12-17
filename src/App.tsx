import { MotionConfig, motion, useAnimationControls } from 'motion/react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { createHostBridge } from './bridge/hostBridge.ts';
import type { HostBridge } from './bridge/hostBridge.ts';
import { DEFAULT_SETTINGS } from './domain/types.ts';
import type { ThemeMode } from './domain/types.ts';
import { ZOOM_STEP } from './domain/zoom.ts';
import { useIndentStore } from './state/useIndentStore.ts';
import { useWindowMotion } from './state/useWindowMotion.ts';
import { EASE_WINDOW_OUT, SPRING_WINDOW_IN } from './ui/motion.ts';
import { QuickAddBar } from './ui/QuickAddBar.tsx';
import { SettingsPopover } from './ui/SettingsPopover.tsx';
import { TaskList } from './ui/TaskList.tsx';
import { UndoToast } from './ui/UndoToast.tsx';
import { WindowChrome } from './ui/WindowChrome.tsx';

const SYSTEM_DARK = '(prefers-color-scheme: dark)';
const WINDOW_VISIBLE = { opacity: 1, scale: 1, y: 0 };
const WINDOW_HIDDEN = { opacity: 0, scale: 0.985, y: 3 };
const ZOOM_KEYS = new Map([
  ['=', 0.1], ['+', 0.1], ['NumpadAdd', 0.1],
  ['-', -0.1], ['_', -0.1], ['NumpadSubtract', -0.1],
  ['0', 0], ['Numpad0', 0],
]);

function useEffectiveTheme(preference: ThemeMode): 'dark' | 'light' {
  const [dark, setDark] = useState(() => window.matchMedia?.(SYSTEM_DARK).matches ?? false);

  useEffect(() => {
    if (preference !== 'system') return;
    const query = window.matchMedia?.(SYSTEM_DARK);
    if (!query) return;
    const update = () => setDark(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [preference]);

  return preference === 'system' ? (dark ? 'dark' : 'light') : preference;
}

export default function App({ hostBridge }: { hostBridge?: HostBridge }): ReactElement {
  const [bridge] = useState(() => hostBridge ?? createHostBridge());
  const store = useIndentStore(bridge);
  const { phase, quickAddFocusTick, requestHide } = useWindowMotion(bridge, store.flushPendingSaves);
  const controls = useAnimationControls();
  const lastReveal = useRef(quickAddFocusTick);
  const [settingsReveal, setSettingsReveal] = useState<number | null>(null);
  const [localFocusTick, setLocalFocusTick] = useState(0);
  const [quickAddText, setQuickAddText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const settingsId = useId();
  const settingsOpen = settingsReveal === quickAddFocusTick && phase !== 'hiding';
  const closeSettings = useCallback(() => setSettingsReveal(null), []);
  const theme = useEffectiveTheme(store.settings.theme);
  const { undo, redo, editingId, stopEditing, setZoom, stepZoom } = store;
  const frameStyle: CSSProperties & { '--surface-opacity': number } = {
    '--surface-opacity': store.settings.opacity,
    zoom: bridge.isNative ? undefined : store.settings.zoom,
  };

  useLayoutEffect(() => {
    if (phase === 'hiding') {
      void controls.start(WINDOW_HIDDEN, EASE_WINDOW_OUT);
      return;
    }
    if (lastReveal.current !== quickAddFocusTick) {
      lastReveal.current = quickAddFocusTick;
      controls.set(WINDOW_HIDDEN);
    }
    void controls.start(WINDOW_VISIBLE, SPRING_WINDOW_IN);
  }, [controls, phase, quickAddFocusTick]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent): void {
      if (event.defaultPrevented || event.isComposing || phase === 'hiding') return;
      const { ctrlKey, shiftKey, altKey, metaKey, target } = event;
      const key = event.key.toLowerCase();
      if (key === 'escape' && !ctrlKey && !altKey && !metaKey) {
        event.preventDefault();
        if (settingsOpen) {
          closeSettings();
          settingsButtonRef.current?.focus();
        } else if (editingId) {
          stopEditing(editingId);
        } else if (quickAddText) {
          setQuickAddText('');
        } else {
          requestHide();
        }
        return;
      }
      if (altKey || metaKey) return;
      const zoomDelta = ctrlKey ? ZOOM_KEYS.get(event.code) ?? ZOOM_KEYS.get(key) : undefined;
      if (zoomDelta !== undefined) {
        event.preventDefault();
        if (zoomDelta === 0) setZoom(DEFAULT_SETTINGS.zoom);
        else stepZoom(zoomDelta);
        return;
      }
      if (ctrlKey && (key === 'z' || key === 'y')) {
        if (target instanceof HTMLTextAreaElement) return;
        event.preventDefault();
        (key === 'y' || shiftKey ? redo : undo)();
        return;
      }
      const typing = target instanceof HTMLElement && (target.isContentEditable
        || target.matches('input:not([type="range"]), textarea'));
      if (!typing && ((ctrlKey && !shiftKey && key === 'k') || (!ctrlKey && key === '/'))) {
        event.preventDefault();
        closeSettings();
        setLocalFocusTick(tick => tick + 1);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [closeSettings, editingId, phase, quickAddText, redo, requestHide, settingsOpen, setZoom, stepZoom, stopEditing, undo]);

  useEffect(() => {
    function handleWheel(event: WheelEvent): void {
      if (event.defaultPrevented || !event.ctrlKey || phase === 'hiding') return;
      event.preventDefault();
      if (event.deltaY !== 0) stepZoom(-Math.sign(event.deltaY) * ZOOM_STEP);
    }
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => window.removeEventListener('wheel', handleWheel);
  }, [phase, stepZoom]);

  return (
    <MotionConfig reducedMotion="user">
      <motion.main className="window-frame" data-theme={theme} style={frameStyle}
        initial={WINDOW_HIDDEN} animate={controls}>
        <WindowChrome bridge={bridge} pinned={store.settings.alwaysOnTop} remaining={store.stats.remaining}
          settingsId={settingsId} settingsOpen={settingsOpen} settingsButtonRef={settingsButtonRef}
          onToggleSettings={() => setSettingsReveal(settingsOpen ? null : quickAddFocusTick)}
          onTogglePinned={store.toggleAlwaysOnTop} onRequestHide={requestHide} />
        <SettingsPopover id={settingsId} open={settingsOpen} anchorRef={settingsButtonRef} store={store}
          onClose={closeSettings} />
        <QuickAddBar ready={store.loaded} focusTick={quickAddFocusTick + localFocusTick} onAdd={store.addRootTask}
          text={quickAddText} onChange={setQuickAddText}
          onFocusList={() => {
            const first = store.visibleRows[0];
            if (!first) return;
            listRef.current?.focus({ preventScroll: true });
            store.selectTask(first.node.id);
          }} />
        <TaskList store={store} listRef={listRef} />
        <UndoToast toast={store.undoToast} onDismiss={store.dismissUndoToast} onUndo={() => {
          undo();
          listRef.current?.focus({ preventScroll: true });
        }} />
      </motion.main>
    </MotionConfig>
  );
}
