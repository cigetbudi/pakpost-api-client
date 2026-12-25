import { readFileSync } from 'node:fs';
import { CLIENT_API_VERSION } from '../src/features/settings/services/systemCompatibility.js';

export function versionManifestPlugin() {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const source = JSON.stringify({ service: 'pakpost-web', version, clientApiVersion: CLIENT_API_VERSION });
  return {
    name: 'pakpost-version-manifest',
    configureServer(server) {
      server.middlewares.use('/version.json', (req, res, next) => {
        if (!['GET', 'HEAD'].includes(req.method)) return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(req.method === 'HEAD' ? undefined : source);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source });
    },
  };
}
