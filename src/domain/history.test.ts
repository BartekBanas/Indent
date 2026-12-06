import { describe, expect, it } from 'vitest';
import {
  canRedo, canUndo, createHistory, MAX_HISTORY, pushHistory, redoHistory, undoHistory,
} from './history.ts';
import type { HistoryState } from './history';

describe('history', () => {
  it('ignores unavailable operations and pushes of the current value', () => {
    const history: HistoryState<string> = createHistory('a');
    expect(canUndo(history)).toBe(false);
    expect(canRedo(history)).toBe(false);
    expect(undoHistory(history)).toBe(history);
    expect(redoHistory(history)).toBe(history);
    expect(pushHistory(history, 'a')).toBe(history);
  });

  it('undoes and redoes in order without changing earlier snapshots', () => {
    const a: HistoryState<string> = createHistory('a');
    const c: HistoryState<string> = pushHistory(pushHistory(a, 'b'), 'c');
    const b: HistoryState<string> = undoHistory(c);
    const undone: HistoryState<string> = undoHistory(b);
    expect(c.present).toBe('c');
    expect(b.present).toBe('b');
    expect(undone.present).toBe('a');
    expect(canUndo(undone)).toBe(false);
    expect(canRedo(undone)).toBe(true);
    expect(redoHistory(undone)).toEqual(b);
    expect(redoHistory(b)).toEqual(c);
    expect(a.past).toEqual([]);
  });

  it('drops the redo branch when a new edit is pushed', () => {
    const history: HistoryState<string> = undoHistory(pushHistory(createHistory('a'), 'b'));
    expect(canRedo(pushHistory(history, 'a'))).toBe(true);
    const branched: HistoryState<string> = pushHistory(history, 'c');
    expect(canRedo(branched)).toBe(false);
    expect(undoHistory(branched).present).toBe('a');
  });

  it('keeps only the latest 60 undo steps', () => {
    let history: HistoryState<number> = createHistory(0);
    for (let value: number = 1; value <= MAX_HISTORY + 5; value++) {
      history = pushHistory(history, value);
    }
    expect(history.past).toHaveLength(MAX_HISTORY);
    for (let step: number = 0; step < MAX_HISTORY; step++) {
      history = undoHistory(history);
    }
    expect(history.present).toBe(5);
    expect(canUndo(history)).toBe(false);
    for (let step: number = 0; step < MAX_HISTORY; step++) {
      history = redoHistory(history);
    }
    expect(history.present).toBe(MAX_HISTORY + 5);
    expect(canRedo(history)).toBe(false);
  });
});
