import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { cpSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

/** Copia o modelo do basic-pitch para public/model (servido e guardado offline). */
function copiarModelo(): Plugin {
  const copy = () => {
    const dest = resolve(import.meta.dirname, 'public/model');
    mkdirSync(dest, { recursive: true });
    cpSync(resolve(import.meta.dirname, 'node_modules/@spotify/basic-pitch/model'), dest, { recursive: true });
  };
  return { name: 'copiar-modelo-basic-pitch', buildStart: copy, configureServer: copy };
}

export default defineConfig({
  // './' funciona tanto no GitHub Pages (subpasta) quanto no Netlify (raiz).
  base: process.env.BASE ?? './',
  plugins: [
    copiarModelo(),
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Reshimot — voz para MIDI',
        short_name: 'Reshimot',
        description: 'Cante uma ideia e transforme em MIDI.',
        lang: 'pt-BR',
        theme_color: '#0e0f10',
        background_color: '#0e0f10',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Gravar agora', short_name: 'Gravar', url: './?gravar=1', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Biblioteca', short_name: 'Biblioteca', url: './?tela=biblioteca', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,json,bin,wasm,woff2}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        // nova versão do cache; chamadas a api.github.com nunca passam pelo service worker
        cacheId: 'reshimot-v2',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2500,
    // o AudioWorklet precisa ser um arquivo de verdade (Safari não aceita data: URL)
    assetsInlineLimit: (arquivo: string) => (arquivo.includes('worklet') ? false : undefined),
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60000 },
} as any);
