import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostBridge } from '../bridge/hostBridge.ts';

const HIDE_DURATION = 115;

interface WindowMotionState {
  phase: 'entering' | 'visible' | 'hiding';
  revealKey: number;
  quickAddFocusTick: number;
}

export interface WindowMotion extends WindowMotionState {
  requestHide(): void;
}

export function useWindowMotion(bridge: HostBridge, onBeforeHide: () => Promise<void>): WindowMotion {
  const [state, setState] = useState<WindowMotionState>({
    phase: 'entering', revealKey: 0, quickAddFocusTick: 0,
  });
  const beforeHide = useRef(onBeforeHide);
  const hideRequest = useRef<symbol | null>(null);

  useEffect((): void => {
    beforeHide.current = onBeforeHide;
  }, [onBeforeHide]);

  const requestHide: () => void = useCallback((): void => {
    if (hideRequest.current !== null) return;
    const request: symbol = Symbol();
    hideRequest.current = request;
    setState((current: WindowMotionState): WindowMotionState => ({ ...current, phase: 'hiding' }));

    const exit: Promise<void> = new Promise((resolve) => setTimeout(resolve, HIDE_DURATION));
    const saves: Promise<void> = Promise.resolve().then((): Promise<void> => beforeHide.current());
    void Promise.all([exit, saves]).then(async (): Promise<void> => {
      if (hideRequest.current === request) await bridge.hideWindowNow();
    }).catch((error: unknown): void => {
      if (hideRequest.current !== request) return;
      console.error(error);
      hideRequest.current = null;
      setState((current: WindowMotionState): WindowMotionState => ({ ...current, phase: 'visible' }));
    });
  }, [bridge]);

  useEffect((): (() => void) => {
    let active: boolean = true;
    let frame: number;
    function finishEntrance(): void {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame((): void => {
        if (hideRequest.current === null) {
          setState((current: WindowMotionState): WindowMotionState => ({ ...current, phase: 'visible' }));
        }
      });
    }
    const subscription: Promise<() => void> = bridge.subscribe({
      onWindowShown(): void {
        if (!active) return;
        hideRequest.current = null;
        setState((current: WindowMotionState): WindowMotionState => ({
          phase: 'entering',
          revealKey: current.revealKey + 1,
          quickAddFocusTick: current.quickAddFocusTick + 1,
        }));
        finishEntrance();
      },
      onWindowHideRequested(): void {
        if (active) requestHide();
      },
    });
    void subscription.catch(console.error);
    finishEntrance();

    return (): void => {
      active = false;
      hideRequest.current = null;
      cancelAnimationFrame(frame);
      void subscription.then((unlisten: () => void): void => unlisten(), (): void => {});
    };
  }, [bridge, requestHide]);

  return { ...state, requestHide };
}
