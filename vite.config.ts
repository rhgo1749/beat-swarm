import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'qrcode-license',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'licenses/qrcode.txt',
        source: readFileSync(new URL('./QRCODE-LICENSE.txt', import.meta.url), 'utf8'),
      });
    },
  }],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
});
