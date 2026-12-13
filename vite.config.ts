import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync } from 'node:fs';

export default defineConfig(({ mode }) => {
  // `vite build --mode app` は iPhone アプリ（Capacitor）用。base を相対にし、出力は dist-app。
  const app = mode === 'app';
  return {
    base: app ? './' : '/pachinko-td/',
    build: { outDir: app ? 'dist-app' : 'dist' },
    plugins: [
      react(),
      // スタジオ版（public/studio/）はブラウザのテスト用モード専用。iPhone アプリには入れない
      { name: 'drop-studio-in-app', apply: 'build', closeBundle() { if (app) rmSync('dist-app/studio', { recursive: true, force: true }); } },
    ],
    server: { port: 5191, strictPort: true },
  };
});
