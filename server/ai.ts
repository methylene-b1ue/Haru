import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { LT, Profile } from '../shared/types.ts';
import { SYSTEM, P, context, CATS } from '../shared/prompts.ts';

/** Claude 호출. 키가 없으면 앱은 내장 규칙 엔진으로 돈다. HARU_AI=on은 `ant auth login`으로 로그인해 둔 컴퓨터에서 키 없이 쓸 때 */
export const MODEL = process.env.HARU_MODEL || 'claude-opus-5-6';
let client: Anthropic | null = null;
export const aiOn = (): boolean => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.HARU_AI === 'on');
const api = (): Anthropic => (client ??= new Anthropic({ timeout: 120_000, maxRetries: 2, ...(process.env.HARU_AI_BASE ? { baseURL: process.env.HARU_AI_BASE } : {}) }));

const Step = z.object({ t: z.string(), min: z.number() });
const Cat = z.enum(CATS as [string, ...string[]]);
const Broken = z.object({ tiny: Step, steps: z.array(Step), min: z.number(), cat: Cat, energy: z.number(), docs: z.array(z.string()) });
const Items = z.object({
  items: z.array(z.object({
    type: z.enum(['task', 'memo', 'park', 'ask', 'feel']), text: z.string(), title: z.string(), at: z.string().nullable(), due: z.string().nullable(), on: z.string().nullable(), hard: z.boolean(),
    tiny: Step, steps: z.array(Step), min: z.number(), cat: Cat, energy: z.number(), docs: z.array(z.string()),
  })),
});
const Found = z.object({
  title: z.string(), why: z.string(), start: z.string().nullable(), due: z.string().nullable(), guess: z.boolean(), hard: z.boolean(), steps: z.array(Step), docs: z.array(z.string()),
  url: z.string().nullable(), quote: z.string().nullable(), from: z.string(), cat: Cat, i: z.number().nullable(),
});
const Research = z.object({ answer: z.string(), findings: z.array(Found) });
const Notices = z.object({ findings: z.array(Found) });

export class AiError extends Error {
  status: 429 | 502 | 503;
  constructor(m: string, status: 429 | 502 | 503 = 502) {
    super(m);
    this.status = status;
  }
}

/** SDK의 자동 해석은 중간 설명까지 JSON으로 읽으려다 실패하므로 형식만 쓴다 */
const format = (x: z.ZodType) => {
  const { type, schema } = zodOutputFormat(x);
  return { type, schema };
};
type Content = Anthropic.Beta.BetaContentBlockParam[];
async function ask(o: { me: Profile; now: LT; content: Content; schema?: z.ZodType; effort: 'low' | 'medium'; web?: boolean }): Promise<unknown> {
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: [{ type: 'text', text: context(o.me, o.now) }, ...o.content] }];
  const tools: Anthropic.Beta.BetaToolUnion[] = o.web
    ? [
        { type: 'web_search_20260318', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } },
        { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 5, max_content_tokens: 20_000 },
      ]
    : [];
  let container: string | undefined;
  try {
    for (let i = 0; i < 5; i++) {
      const r = await api()
        .beta.messages.stream({
          model: MODEL,
          max_tokens: 32_000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
          messages,
          ...(tools.length ? { tools } : {}),
          ...(container ? { container } : {}),
          output_config: { effort: o.effort, ...(o.schema ? { format: format(o.schema) } : {}) },
        })
        .finalMessage();
      container = r.container?.id ?? container;
      if (r.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: r.content as Anthropic.Beta.BetaContentBlockParam[] });
        continue;
      }
      if (r.stop_reason === 'refusal') throw new AiError('이 내용은 AI가 도와드리기 어려워요.');
      if (r.stop_reason !== 'end_turn') throw new AiError('AI 답이 중간에 끊겼어요. 잠시 뒤 다시 해볼게요.');
      const texts = r.content.flatMap((b) => (b.type === 'text' ? [b.text] : []));
      if (!o.schema) return texts.join('').trim();
      // 웹 검색을 쓰면 중간 설명이 앞 블록에 올 수 있어, 마지막 text 블록이 답이다
      return JSON.parse(texts.at(-1) ?? '');
    }
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('AI 키를 확인해 주세요.', 503);
    if (e instanceof Anthropic.RateLimitError) throw new AiError('AI가 지금 붐벼요. 잠시 뒤 다시 해볼게요.', 429);
    if (e instanceof Anthropic.APIError) console.error('[ai]', e.status, e.message);
    else console.error('[ai]', e instanceof Error ? e.message : e);
    throw new AiError('AI와 잠시 연결이 안 돼요.');
  }
  throw new AiError('알아보는 데 너무 오래 걸려서 멈췄어요.');
}

const t = (text: string): Content => [{ type: 'text', text }];
export type Img = { type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; data: string };
export const ai = {
  capture: (me: Profile, now: LT, text: string, imgs: Img[]) =>
    ask({ me, now, effort: 'low', schema: Items, content: [...imgs.map((i) => ({ type: 'image' as const, source: { type: 'base64' as const, media_type: i.type, data: i.data } })), ...t(P.capture(text))] }),
  breakdown: (me: Profile, now: LT, title: string, x: { note?: string; why?: string; done?: string[] }) => ask({ me, now, effort: 'low', schema: Broken, content: t(P.breakdown(title, x)) }),
  research: (me: Profile, now: LT, q: string) => ask({ me, now, effort: 'medium', schema: Research, web: true, content: t(P.research(q)) }),
  notices: (me: Profile, now: LT, site: string, list: { i: number; title: string; body?: string }[], words: string[]) => ask({ me, now, effort: 'low', schema: Notices, content: t(P.notices(site, list, words)) }),
  draft: (me: Profile, now: LT, kind: string, about: string) => ask({ me, now, effort: 'low', content: t(P.draft(kind, about, me.name)) }) as Promise<string>,
};
