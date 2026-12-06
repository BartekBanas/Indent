import { useEffect } from 'react';
import { hostBridge } from './hostBridge';

export default function App() {
  useEffect(() => {
    let disposed = false;
    const subscription = hostBridge.onWindowHideRequested(() => {
      if (!disposed) void hostBridge.hideWindowNow().catch(console.error);
    });

    return () => {
      disposed = true;
      void subscription.then((unlisten) => unlisten()).catch(console.error);
    };
  }, []);

  return (
    <main className="min-h-dvh rounded-xl bg-zinc-900 p-6 text-zinc-100">
      <h1 className="text-lg font-semibold">Indent</h1>
    </main>
  );
}
