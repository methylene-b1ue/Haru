// docs/EVIDENCE.md를 앱 안의 근거 자료에서 그대로 만든다. 앱과 문서가 어긋나지 않게: npm run docs
import { writeFileSync } from 'node:fs'
import { GRADE, REFS, STRATEGIES } from '../src/engine/evidence.ts'

const cite = (k) => { const r = REFS[k]; return `[${r.a} ${r.y}](https://doi.org/${r.doi})` }
const used = new Set(STRATEGIES.flatMap((s) => s.refs))
const out = ['# 방법과 근거', '', '앱의 **더 보기 → 방법과 근거**에 나오는 내용과 같습니다. `src/engine/evidence.ts`에서 `npm run docs`로 만듭니다.', '',
  '| 등급 | 뜻 |', '|---|---|', ...Object.values(GRADE).map((g) => `| ${g.name} | ${g.note} |`), '']
for (const s of STRATEGIES) out.push(`## ${s.name}`, '', `**앱에서:** ${s.where} · **${GRADE[s.grade].name}**`, '', s.plain, '', `- **연구에서는** ${s.found}`, `- **한계는** ${s.limit}`, `- **문헌** ${s.refs.map(cite).join(', ')}`, '')
out.push('## 문헌', '', ...Object.entries(REFS).sort(([, a], [, b]) => a.a.localeCompare(b.a) || a.y - b.y).map(([k, r]) => `- ${r.a} (${r.y}). ${r.t}. *${r.j}*. https://doi.org/${r.doi}${used.has(k) ? '' : ' (어려움을 이해하는 데 참고)'}`), '')
writeFileSync(new URL('../docs/EVIDENCE.md', import.meta.url), out.join('\n'))
