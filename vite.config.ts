/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config';

// dispatch.discordwell.com is a root host (not a subpath), so base '/'.
export default defineConfig({
  base: '/',
  build: {
    outDir: 'dist',
    target: 'es2022',
    // Ruling 2026-11-29 (coordinator): the layout rules nest under <html data-layout>; lowering the CSS
    // for these browsers flattens the nesting, so Safari before 16.5 still gets the phone layouts.
    cssTarget: ['chrome87', 'edge88', 'firefox78', 'safari14'],
    sourcemap: true,
  },
  test: {
    // Pure core/* logic runs in node — fast, no jsdom. The drag UI is wet-tested in a browser.
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
});
