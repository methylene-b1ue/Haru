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

export default defineConfig({
  base: './', // 어느 하위 경로에 올려도 열린다
  define: { __SINGLE__: JSON.stringify(single) },
  plugins: [react(), ...(single ? [viteSingleFile()] : [worker()])],
  build: { copyPublicDir: !single, assetsInlineLimit: single ? 1e8 : 0 },
})
