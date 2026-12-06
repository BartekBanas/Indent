import { mergeConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

const hashInPath: boolean = import.meta.dirname.includes('#');
if (hashInPath) {
  // Vite resolves Windows junctions to their real paths. Use Node's loader for hashes.
  import.meta.resolve('jsdom');
  process.env.VITEST_SKIP_INSTALL_CHECKS = '1';
}

export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
    experimental: { viteModuleRunner: !hashInPath },
  },
}));
