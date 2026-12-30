import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // openapi.yaml の servers は同じオリジンの /api/v1 なので、開発中は backend へ中継する
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
