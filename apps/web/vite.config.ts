import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

// 127.0.0.1 plutot que localhost : sous Windows, `localhost` resout
// d'abord en ::1, et un autre service ecoutant en IPv6 sur le meme port
// capterait silencieusement les appels de l'API.
const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:4010';

const TUNNEL = process.env.TUNNEL === '1';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // injectManifest : on ecrit nous-memes le service worker (src/sw.ts)
      // parce qu'il doit aussi gerer les notifications push.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
      devOptions: {
        // Permet de tester l'installation et le push en `pnpm dev`.
        enabled: true,
        type: 'module',
        navigateFallback: 'index.html',
      },
      manifest: {
        name: 'JBzapp',
        short_name: 'JBzapp',
        description: 'Messagerie instantanee privee',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait-primary',
        background_color: '#0b141a',
        theme_color: '#1fa855',
        categories: ['social', 'communication'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        shortcuts: [
          {
            name: 'Nouvelle discussion',
            url: '/contacts',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
    }),
  ],
  server: {
    port: 5183,
    // Le tunnel expose un hostname *.trycloudflare.com que Vite refuserait
    // par defaut (protection anti-DNS-rebinding). Serveur de dev : on accepte.
    allowedHosts: true,
    // Derriere le tunnel la page arrive en https sur le port 443. Sans ca le
    // client HMR rappellerait 5183 en clair, dans le vide.
    ...(TUNNEL ? { hmr: { protocol: 'wss' as const, clientPort: 443 } } : {}),
    // Echouer plutot que glisser sur un autre port : WEB_ORIGIN cote
    // serveur doit correspondre exactement, sinon CORS bloque tout.
    strictPort: true,
    proxy: {
      // Le front parle en chemins relatifs : plus de CORS a gerer,
      // et le WebSocket passe par la meme origine.
      '/api': { target: API_TARGET, changeOrigin: true },
      '/socket.io': { target: API_TARGET, ws: true, changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
