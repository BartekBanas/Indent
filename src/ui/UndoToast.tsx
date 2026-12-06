import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useEffect } from 'react';
import type { ReactElement } from 'react';
import type { IndentStore } from '../state/useIndentStore.ts';
import { SPRING_POPOVER } from './motion.ts';

interface UndoToastProps {
  toast: IndentStore['undoToast'];
  onDismiss(): void;
  onUndo(): void;
}

function UndoMessage({ message, onUndo }: { message: string; onUndo(): void }): ReactElement {
  const present = useIsPresent();
  return (
    <motion.div className="undo-toast" aria-hidden={!present || undefined} inert={!present || undefined}
      initial={{ opacity: 0, y: 9, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 6, scale: 0.97 }} transition={SPRING_POPOVER}>
      <span role="status">{message}</span>
      <button type="button" onClick={onUndo} disabled={!present}>Undo</button>
    </motion.div>
  );
}

export function UndoToast({ toast, onDismiss, onUndo }: UndoToastProps): ReactElement {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div className="toast-anchor">
      <AnimatePresence initial={false}>
        {toast && <UndoMessage key={toast.id} message={toast.message} onUndo={onUndo} />}
      </AnimatePresence>
    </div>
  );
}
