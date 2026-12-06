import { useState } from 'react';
import type { ReactElement } from 'react';
import { createHostBridge } from './bridge/hostBridge.ts';
import type { HostBridge } from './bridge/hostBridge.ts';
import { useIndentStore } from './state/useIndentStore.ts';
import { useWindowMotion } from './state/useWindowMotion.ts';

export default function App(): ReactElement {
  const [bridge] = useState<HostBridge>(createHostBridge);
  const { flushPendingSaves } = useIndentStore(bridge);
  const { phase } = useWindowMotion(bridge, flushPendingSaves);

  return (
    <main
      className="min-h-dvh rounded-xl bg-zinc-900 p-6 text-zinc-100 transition-opacity duration-115"
      style={{ opacity: phase === 'visible' ? 1 : 0 }}
    >
      <h1 className="text-lg font-semibold">Indent</h1>
    </main>
  );
}
