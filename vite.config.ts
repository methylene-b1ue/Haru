import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** 서비스워커에 미리 담을 파일 목록과 판 번호를 넣는다 (글꼴 조각은 쓰는 것만 나중에 담는다) */
const shell = (): Plugin => ({
  name: 'haru-shell',
  generateBundle(_, bundle) {
    const sw = bundle['sw.js'];
    if (!sw || sw.type !== 'chunk') return;
    const files = Object.keys(bundle).filter((f) => f !== 'sw.js' && !/\.(woff2?|map)$/.test(f) && f !== 'index.html');
    const ver = files.join('|').split('').reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7).toString(36);
    sw.code = sw.code.replace('__FILES__', JSON.stringify(['/', ...files.map((f) => '/' + f), '/icon.svg', '/icon-192.png', '/manifest.webmanifest'])).replace('__VER__', ver);
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [] : [shell()])],
  base: mode === 'demo' ? './' : '/',
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787', '/cal': 'http://localhost:8787' } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    rollupOptions: mode === 'demo' ? {} : { input: { main: 'index.html', sw: 'src/sw.ts' }, output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') } },
  },
  test: { include: ['tests/*.test.ts'] },
}));
