import { mergeConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

const hashInPath: boolean = import.meta.dirname.includes('#');
// Let jsdom provide browser storage when Node defines its own global.
const workerArgs: string[] = process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
  ? ['--no-experimental-webstorage']
  : [];
if (hashInPath) {
  // Vite resolves Windows junctions to their real paths. Use Node's loader for hashes.
  import.meta.resolve('jsdom');
  process.env.VITEST_SKIP_INSTALL_CHECKS = '1';
  workerArgs.push(`--import=${new URL('./vitest.hash-loader.ts', import.meta.url).href}`);
}

export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
    experimental: { viteModuleRunner: !hashInPath },
    execArgv: workerArgs,
  },
}));
