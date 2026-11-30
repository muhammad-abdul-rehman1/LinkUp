import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development the browser only talks to Vite (port 5173). Vite forwards API,
// upload and WebSocket traffic to the Express server, so everything is same-origin:
// no CORS preflights, and <a download> works for files.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_API_PROXY_TARGET || 'http://localhost:5000';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      proxy: {
        '/api': { target, xfwd: true },
        '/uploads': { target, xfwd: true },
        '/socket.io': { target, ws: true, xfwd: true },
      },
    },
  };
});
