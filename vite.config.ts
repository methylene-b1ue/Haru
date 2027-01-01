import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const single = !!process.env.SINGLE

/** 빌드된 파일 목록을 서비스 워커에 적어 넣는다. 파일이 하나라도 바뀌면 판 번호가 바뀐다. */
const worker = (): Plugin => ({
  name: 'haru-worker', apply: 'build', enforce: 'post',
  generateBundle: { order: 'post', handler(_, bundle) {
    const h = createHash('sha256')
    const files = ['./']
    for (const [name, f] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) {
      h.update(name).update(f.type === 'chunk' ? f.code : f.source)
      if (name !== 'index.html') files.push('./' + name)
    }
    for (const f of readdirSync('public').sort()) { h.update(f).update(readFileSync('public/' + f)); files.push('./' + f) }
    const src = readFileSync('src/sw.js', 'utf8')
    h.update(src)
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: src.replace('const FILES = __FILES__', () => `const FILES = ${JSON.stringify(files)}`).replace("'haru-__VER__'", `'haru-${h.digest('hex').slice(0, 10)}'`) })
  } },
})

/** 한 파일 판에는 딸린 파일이 없다. 주소를 지우고 찾기용 설명을 넣는다. */
const alone = (): Plugin => ({
  name: 'haru-alone', transformIndexHtml: { order: 'pre', handler: (h) => h.replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '').replace('</title>', `</title>
    <meta name="claude:search" content="하루: 지금 할 일 하나만 보여 주고, 너무 크면 천처럼 접어 작게 만드는 하루 돌봄 앱. 해낸 일은 조각보 한 장에 꿰매진다. Korean daily companion and gentle task app styled as a jogakbo patchwork cloth in natural-dye colours, with one task at a time, foldable tasks, a wake-up flow and an evening close." />`) },
})

export default defineConfig({
  base: './', // 어느 하위 경로에 올려도 열린다
  define: { __SINGLE__: JSON.stringify(single) },
  plugins: [react(), ...(single ? [alone(), viteSingleFile()] : [worker()])],
  build: { copyPublicDir: !single, assetsInlineLimit: single ? 1e8 : 0 },
})
