import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiOrigin = env.CONVOX_DEV_API_ORIGIN || 'http://localhost:4000';

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': { target: apiOrigin, changeOrigin: true },
        '/socket.io': { target: apiOrigin, changeOrigin: true, ws: true },
      },
    },
  };
});
