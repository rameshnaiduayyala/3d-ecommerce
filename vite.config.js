import { defineConfig } from 'vite';

export default defineConfig(() => ({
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
