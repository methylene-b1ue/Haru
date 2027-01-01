import type { Task } from './types.ts';
import { nextMove } from './breakdown.ts';

/** 막혔을 때: 이유마다 다른, 근거 있는 한 수 */
export type Why = 'big' | 'where' | 'fear' | 'tired' | 'perfect' | 'away';
export const WHY: { k: Why; t: string; sub: string }[] = [
  { k: 'big', t: '너무 커 보여요', sub: '더 작게 잘라볼게요' },
  { k: 'where', t: '어디서부터인지 모르겠어요', sub: '첫 동작을 골라줄게요' },
  { k: 'fear', t: '불안하거나 하기 싫어요', sub: '마음부터 볼게요' },
  { k: 'tired', t: '기운이 없어요', sub: '쉬거나 줄일게요' },
  { k: 'perfect', t: '잘하고 싶어서요', sub: '첫 판은 대충으로' },
  { k: 'away', t: '딴 데로 샜어요', sub: '돌아온 게 어려운 부분이에요' },
];

export const FEELINGS: { k: string; t: string; say: string }[] = [
  { k: 'anx', t: '불안해요', say: '불안은 이 일이 나한테 중요하다는 신호예요. 사라지길 기다리지 않아도 시작할 수 있어요.' },
  { k: 'bored', t: '지루해요', say: '재미없는 일이 맞아요. 좋아하는 소리를 틀고, 짧게 끊어서 해요.' },
  { k: 'shame', t: '부끄러워요', say: '늦은 걸 나무라는 사람보다 도착한 걸 반기는 사람이 많아요. 지금 내는 게 제일 빠른 거예요.' },
  { k: 'angry', t: '짜증나요', say: '억지로 하는 일엔 짜증이 나요. 2분만 하고, 그만둘 권리는 나한테 있어요.' },
  { k: 'numb', t: '막막해요', say: '전체를 보면 누구나 막막해요. 지금은 손이 닿는 것 하나만 봐요.' },
];

/** 자주 떠오르는 생각과, 증거로 다시 보기 (인지 재구성의 짧은 판) */
export const THOUGHTS: { t: string; back: string }[] = [
  { t: '어차피 또 못 할 거야', back: '전에 못 한 날도 있고, 한 날도 있어요. 오늘은 2분짜리만 정해져 있어요.' },
  { t: '이미 늦어서 소용없어', back: '늦은 제출과 안 한 제출은 결과가 달라요. 지금 할 수 있는 가장 이른 시각은 지금이에요.' },
  { t: '제대로 못 할 바엔 안 해', back: '60점짜리는 고칠 수 있지만 0점짜리는 고칠 데가 없어요.' },
  { t: '남들은 다 쉽게 해', back: '남의 시작하기까지의 시간은 안 보여요. 나한테 맞는 크기로 하면 돼요.' },
  { t: '나는 원래 게을러', back: '게으른 사람은 이 앱에서 막혔다고 누르지 않아요. 하려는 마음과 시작하는 힘은 다른 거예요.' },
];

export function ifThen(t: Task): { cue: string; line: string }[] {
  const mv = nextMove(t, 'tiny');
  return ['물 한 잔 마시고 나면', '이 노래가 끝나면', '자리에 앉으면'].map((cue) => ({ cue, line: `${cue}, ${mv.t.replace(/(.)기$/, (_, c) => present(c))}` }));
}
const present = (c: string): string => {
  const code = c.charCodeAt(0) - 0xac00;
  if (code < 0 || code >= 11172) return c + ' 한다';
  if (code % 28 === 0) return String.fromCharCode(c.charCodeAt(0) + 4) + '다'; // 가 → 간다
  if (code % 28 === 8) return String.fromCharCode(c.charCodeAt(0) - 4) + '다'; // 열 → 연다
  return c + '는다';
};

// ── 대신 써주기 ─────────────────────────────────────────────
export interface DraftKind {
  k: string;
  t: string;
  ask: string;
}
export const DRAFTS: DraftKind[] = [
  { k: 'late', t: '늦은 답장', ask: '누구에게, 무슨 얘기에 답하나요?' },
  { k: 'extend', t: '기한 늘려달라고 하기', ask: '누구에게, 무엇을, 언제까지로?' },
  { k: 'move', t: '약속 미루기', ask: '누구와, 언제로 옮기고 싶나요?' },
  { k: 'no', t: '부탁 거절하기', ask: '누가 무엇을 부탁했나요?' },
  { k: 'call', t: '전화 대본', ask: '어디에 무슨 일로 거나요?' },
];

export function draft(kind: string, about: string, name = '', easy = false): string {
  const a = about.trim();
  const me = name ? `\n${name} 드림` : '';
  switch (kind) {
    case 'late':
      return easy
        ? `답이 늦었지, 미안!\n${a ? `${a} 말이야, ` : ''}이제야 답해.\n\n[하고 싶은 말 한 줄]\n\n답은 천천히 줘도 돼.`
        : `안녕하세요. 답이 늦어 죄송합니다.\n${a ? `${a} 관련해 말씀드립니다.\n` : ''}\n[하고 싶은 말 한 줄]\n\n감사합니다.${me}`;
    case 'extend':
      return easy
        ? `미안, ${a || '부탁받은 것'} 말인데 시간이 조금 더 필요할 것 같아.\n[원하는 날짜]까지 줘도 괜찮을까?\n지금까지 한 건 먼저 보낼 수 있어.`
        : `안녕하세요.\n${a || '맡은 일'} 건으로 연락드립니다.\n\n사정이 있어 기한을 지키기 어려울 것 같아 말씀드립니다. [원하는 날짜]까지 제출해도 괜찮을지 여쭙습니다.\n지금까지 진행한 부분은 먼저 보내드릴 수 있습니다.\n\n감사합니다.${me}`;
    case 'move':
      return easy
        ? `미안, ${a || '우리 약속'} 말인데 조금 미룰 수 있을까?\n그날 가도 제대로 못 있을 것 같아서 미리 말해.\n[가능한 날 두 개] 중에 괜찮은 날 있으면 내가 맞출게.`
        : `안녕하세요. ${a || '예정된 약속'} 일정으로 연락드립니다.\n\n사정이 생겨 그날 참석이 어려울 것 같습니다. [가능한 날 두 개] 중에 옮길 수 있는 날이 있을까요?\n갑자기 말씀드려 죄송합니다.${me}`;
    case 'no':
      return easy
        ? `얘기해 줘서 고마워.\n${a ? `${a}, ` : ''}지금은 내가 맡기 어려워. 맡으면 제대로 못 해서 오히려 미안해질 것 같아.\n여유 생기면 먼저 말할게.`
        : `말씀해 주셔서 감사합니다.\n${a ? `${a} 건은 ` : ''}지금 제가 맡기 어렵습니다. 맡으면 제대로 해내지 못할 것 같아 미리 말씀드립니다.\n다음에 여유가 생기면 먼저 연락드리겠습니다.${me}`;
    default:
      return `“안녕하세요, ${a ? `${a} 때문에` : '[용건] 때문에'} 전화드렸어요.”\n\n물어볼 것\n1. 지금 가능한지, 아니면 언제 되는지\n2. 준비할 것이 있는지\n3. 비용이나 걸리는 시간\n\n마칠 때: “그럼 [날짜·시각]으로 부탁드릴게요. 감사합니다.”`;
  }
}
