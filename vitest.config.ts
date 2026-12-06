import { mergeConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

if (import.meta.dirname.includes('#')) {
  // Vitest's install check misresolves dependencies from paths that contain a hash.
  import.meta.resolve('jsdom');
  process.env.VITEST_SKIP_INSTALL_CHECKS = '1';
}

export default mergeConfig(viteConfig, defineConfig({
  test: { environment: 'jsdom', passWithNoTests: true },
}));
