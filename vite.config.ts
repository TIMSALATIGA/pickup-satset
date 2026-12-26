import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          lang: 'id',
          name: 'JNE Salatiga Command Center',
          short_name: 'Command Center',
          description:
            'Monitoring pickup request real-time, pelacakan GPS kurir, dan bukti penjemputan JNE Express Salatiga.',
          theme_color: '#0F3D4C',
          background_color: '#F8FAFC',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Pickup List',
              short_name: 'Pickup List',
              description: 'Buka daftar pickup dan penugasan kurir',
              url: '/?tab=pickup_list',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Input Pickup',
              short_name: 'Input Pickup',
              description: 'Buat order pickup baru dari WhatsApp',
              url: '/?tab=cs',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            'assets/aistudio/**',
            'src/assets/**',
            'assets/AdminMonitorWorkspace-*.js',
            'assets/AtasanDashboard-*.js',
            'assets/CSWorkspace-*.js',
            'assets/ComplaintsWorkspace-*.js',
            'assets/CustomerDirectoryWorkspace-*.js',
            'assets/EditPickupModal-*.js',
            'assets/LiveSalatigaMap-*.js',
            'assets/LiveSalatigaMap-*.css',
            'assets/PaginationBar-*.js',
            'assets/PickupListWorkspace-*.js',
            'assets/ReturWorkspace-*.js',
            'assets/SuperadminWorkspace-*.js',
            'assets/browser-*.js',
            'assets/excelExport-*.js',
            'assets/useDebouncedValue-*.js',
          ],
          runtimeCaching: [
            {
              urlPattern: ({url}) =>
                url.pathname.startsWith('/assets/') &&
                !url.pathname.startsWith('/assets/aistudio/') &&
                (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'lazy-workspace-chunks',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 30 * 24 * 60 * 60,
                },
              },
            },
            {
              urlPattern: ({url}) =>
                url.pathname === '/assets/aistudio/jne-salatiga-transparent_af4b1533.png',
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-logo-asset',
                expiration: {
                  maxEntries: 4,
                  maxAgeSeconds: 90 * 24 * 60 * 60,
                },
              },
            },
          ],
          navigateFallbackDenylist: [/^\/api\//],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-firebase-firestore',
                test: /node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|re2js|idb)[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-firebase-auth',
                test: /node_modules[\\/]@firebase[\\/]auth[\\/]/,
                priority: 25,
              },
              {
                name: 'vendor-firebase-core',
                test: /node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
