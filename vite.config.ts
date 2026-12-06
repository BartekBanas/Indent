import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  // Rolldown's dependency scan treats a hash in the project path as a URL fragment.
  optimizeDeps: { noDiscovery: import.meta.dirname.includes('#') },
});
