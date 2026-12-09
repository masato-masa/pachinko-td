import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // `vite build --mode app` は iPhone アプリ（Capacitor）用。base を相対にし、出力は dist-app。
  const app = mode === 'app';
  return {
    base: app ? './' : '/pachinko-td/',
    build: { outDir: app ? 'dist-app' : 'dist' },
    plugins: [react()],
    server: { port: 5191, strictPort: true },
  };
});
