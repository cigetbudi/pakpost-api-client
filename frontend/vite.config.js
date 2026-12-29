
import { defineConfig } from 'vite';
import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {sandboxLibraryPlugin} from './scripts/sandbox-library-bundles.mjs';
import {fontWoff2Plugin} from './scripts/font-woff2.mjs';
import {versionManifestPlugin} from './scripts/version-manifest.mjs';

const apiOrigin = 'http://127.0.0.1:5080';

// Bruno's CommonJS parser expects require('ohm-js').grammar. Ohm v16's
// module entry exposes a default export instead. Use the exact dependency
// resolved by Bruno, even when Bun installs it in a nested node_modules.
const require = createRequire(import.meta.url);
const brunoRequire = createRequire(require.resolve('@usebruno/lang/v2/src/bruToJson.js'));
const brunoOhmEntry = brunoRequire.resolve('ohm-js');
const brunoLanguageEntries = [
  'bruToJson', 'jsonToBru', 'collectionBruToJson', 'jsonToCollectionBru', 'envToJson', 'jsonToEnv',
].map(name => `@usebruno/lang/v2/src/${name}.js`);

export default defineConfig(({command})=>({
  plugins: [react(), tailwindcss(), sandboxLibraryPlugin(), versionManifestPlugin()],
  css: {postcss:{plugins:[fontWoff2Plugin()]}},
  resolve: {
    alias: [{ find: /^ohm-js$/, replacement: brunoOhmEntry }],
  },
  optimizeDeps: {
    include: [
      ...brunoLanguageEntries,
      'quickjs-emscripten-core',
      '@jitl/quickjs-singlefile-browser-release-sync/ffi',
      '@jitl/quickjs-singlefile-browser-release-sync/emscripten-module',
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,

    // Allow local HTTPS reverse proxy (Caddy)
    allowedHosts: ['pakpost.local.test'],

    proxy: {
      '/api': apiOrigin,
      // SignalR negotiation and WebSocket upgrades use the same API origin.
      '/hubs': { target: apiOrigin, ws: true },
      '/health': apiOrigin,
    },
  },
  build: {
    manifest: true,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          const path = id.replaceAll('\\', '/');
          if (!path.includes('/node_modules/')) return;
          if (/\/node_modules\/(?:react|react-dom|scheduler)\//.test(path)) return 'vendor-react';
          if (/\/node_modules\/@lezer\//.test(path)) return 'vendor-parser';
          if (/\/node_modules\/@codemirror\/lang-/.test(path)) return 'vendor-editor-languages';
          if (/\/node_modules\/(?:@codemirror|@uiw)\//.test(path)) return 'vendor-editor';
        },
      },
    },
  },
  worker: {
    // Opt-in production experiment; default builds and Vite dev stay inline.
    plugins: () => [sandboxLibraryPlugin({split:command==='build'&&process.env.PAKPOST_SPLIT_SANDBOX_LIBRARIES==='1'})],
    format: 'es',
  },
}));
