import { MotionConfig, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { createHostBridge } from './bridge/hostBridge.ts';
import type { HostBridge } from './bridge/hostBridge.ts';
import type { ThemeMode } from './domain/types.ts';
import { useIndentStore } from './state/useIndentStore.ts';
import { useWindowMotion } from './state/useWindowMotion.ts';
import { EASE_WINDOW_OUT, SPRING_WINDOW_IN } from './ui/motion.ts';
import { QuickAddBar } from './ui/QuickAddBar.tsx';
import { TaskList } from './ui/TaskList.tsx';
import { WindowChrome } from './ui/WindowChrome.tsx';

const SYSTEM_DARK = '(prefers-color-scheme: dark)';
const WINDOW_VISIBLE = { opacity: 1, scale: 1, y: 0 };
const WINDOW_HIDDEN = { opacity: 0, scale: 0.985, y: 3 };

function useEffectiveTheme(preference: ThemeMode): 'dark' | 'light' {
  const [dark, setDark] = useState(() => window.matchMedia?.(SYSTEM_DARK).matches ?? false);

  useEffect(() => {
    if (preference !== 'system') return;
    const query = window.matchMedia?.(SYSTEM_DARK);
    if (!query) return;
    function update(): void { setDark(query?.matches ?? false); }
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
  const listRef = useRef<HTMLDivElement>(null);
  const theme = useEffectiveTheme(store.settings.theme);
  const frameStyle: CSSProperties & { '--surface-opacity': number } = {
    '--surface-opacity': store.settings.opacity,
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.main className="window-frame" data-theme={theme} style={frameStyle}
        initial={WINDOW_HIDDEN} animate={phase === 'visible' ? WINDOW_VISIBLE : WINDOW_HIDDEN}
        transition={phase === 'hiding' ? EASE_WINDOW_OUT : SPRING_WINDOW_IN}>
        <WindowChrome bridge={bridge} pinned={store.settings.alwaysOnTop} remaining={store.stats.remaining}
          onTogglePinned={store.toggleAlwaysOnTop} onRequestHide={requestHide} />
        <QuickAddBar ready={store.loaded} focusTick={quickAddFocusTick} onAdd={store.addRootTask}
          onFocusList={() => {
            const first = store.visibleRows[0];
            if (!first) return;
            listRef.current?.focus({ preventScroll: true });
            store.selectTask(first.node.id);
          }} onRequestHide={requestHide} />
        <TaskList store={store} listRef={listRef} />
      </motion.main>
    </MotionConfig>
  );
}
