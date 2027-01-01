import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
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

/** 체험판: 파일 하나로 묶고, 글꼴은 공개 CDN에서 받는다 */
const single = (): Plugin => {
  const ver = (p: string) => (JSON.parse(readFileSync(new URL(`./node_modules/${p}/package.json`, import.meta.url), 'utf8')) as { version: string }).version;
  const npm = 'https://cdn.jsdelivr.net/npm/';
  return {
    name: 'haru-single',
    enforce: 'pre',
    resolveId: (id) => (/^(pretendard|@fontsource)/.test(id) ? '\0none.css' : undefined),
    load: (id) => (id === '\0none.css' ? '' : undefined),
    transformIndexHtml: (h) =>
      h
        .replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '')
        .replace('</title>', `</title>
    <meta name="claude:search" content="하루(Haru), a Korean daily manager app you can try in the page. You throw in anything on your mind, and it sorts it into tasks, appointments and notes, breaks each into a first step of a minute or two, and hands you one at a time. The task is a sun in a layered-paper landscape: push it up to start, and what you finish is painted into the day. Also a to-do list, planner, time tracker, focus timer." />
    <link rel="stylesheet" href="${npm}pretendard@${ver('pretendard')}/dist/web/variable/pretendardvariable-dynamic-subset.css" />
    <link rel="stylesheet" href="${npm}@fontsource-variable/hahmlet@${ver('@fontsource-variable/hahmlet')}/index.css" />`),
    generateBundle: {
      order: 'post',
      handler(_, b) {
        const html = b['index.html'];
        if (html?.type !== 'asset') return;
        let h = String(html.source);
        for (const [k, f] of Object.entries(b)) {
          if (f.type === 'chunk') h = h.replace(new RegExp(`<script[^>]*${f.fileName}[^>]*></script>`), () => '').replace('</body>', () => `<script type="module">${f.code.replace(/<\/script/g, '<\\/script').replace(/<!--/g, '<\\!--')}</script>\n  </body>`);
          else if (k.endsWith('.css')) h = h.replace(new RegExp(`<link[^>]*${f.fileName}[^>]*>`), () => `<style>${String(f.source)}</style>`);
          else continue;
          delete b[k];
        }
        html.source = h;
      },
    },
  };
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'demo' ? single() : shell()],
  publicDir: mode === 'demo' ? false : 'public',
  base: mode === 'demo' ? './' : '/',
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787', '/cal': 'http://localhost:8787' } },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    rollupOptions: mode === 'demo' ? { output: { codeSplitting: false } } : { input: { main: 'index.html', sw: 'src/sw.ts' }, output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') } },
  },
  test: { include: ['tests/*.test.ts'] },
}));
