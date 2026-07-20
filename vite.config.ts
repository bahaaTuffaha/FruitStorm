import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3456',
        changeOrigin: true,
        // Forward cookies for session auth in dev
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            if (req.headers.cookie) {
              proxyReq.setHeader('cookie', req.headers.cookie);
            }
          });
        },
        // Disable timeouts so long-running LLM generations (and their polling)
        // don't cause ETIMEDOUT on the status checks during "processing prompt"
        // vs token generation on the LLM side.
        timeout: 0,
        proxyTimeout: 0,
      },
    },
  },
})
