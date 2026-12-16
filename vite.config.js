import { defineConfig } from 'vite';

export default defineConfig(() => ({
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/three/examples/jsm')) {
            return 'three-extras';
          }
          if (id.includes('node_modules/three')) {
            return 'three-core';
          }
        },
      },
    },
  },
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.sqlite*'],
    },
    proxy: {
      '/raphaedgeai-assets': {
        target: 'https://assets.raphaedgeai.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/raphaedgeai-assets/, ''),
      },
    },
  },
}));
