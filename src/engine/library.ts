import type { Step, Thing } from './types'

const s = (...xs: [string, number][]): Step[] => xs.map(([t, m]) => ({ t, m }))

/**
 * 살림 목록. 사람이 하루를 지탱하는 데 드는 일들과, 각각을 접은 모양.
 *
 * 원칙
 * - 가장 작은 단계는 30초 안에, 지금 있는 자리 근처에서 할 수 있어야 한다.
 * - 작은 단계도 '준비 운동'이 아니라 그 자체로 쓸모가 있어야 한다(물에 담가 두기, 물로 헹구기).
 * - 명령이 아니라 눈에 보이는 동작으로 쓴다.
 */
export const LIBRARY: Thing[] = [
  { id: 'water', name: '물 마시기', area: 'eat', from: 'bed', gap: 3, weight: 1,
    steps: s(['물 한 컵 천천히 마시기', 2], ['물 세 모금 마시기', 1], ['물 한 모금 마시기', 0.3], ['물컵 손에 쥐기', 0.2]) },
  { id: 'meal', name: '밥 먹기', area: 'eat', from: 'stand', gap: 5, win: [[7, 10], [11, 15], [17, 21]], weight: 1.35,
    steps: s(['앉아서 제대로 한 끼 먹기', 30], ['있는 걸로 간단히 먹기', 12], ['손에 잡히는 것 하나 먹기', 3], ['냉장고 문 열어 보기', 0.3]) },
  { id: 'teeth', name: '양치', area: 'wash', from: 'sit', gap: 10, win: [[6, 12], [20, 28]], weight: 0.95,
    steps: s(['3분 양치하기', 3], ['30초만 칫솔질하기', 0.5], ['물로 입 헹구기', 0.3], ['칫솔 손에 쥐기', 0.1]) },
  { id: 'face', name: '세수', area: 'wash', from: 'sit', gap: 18, win: [[6, 14], [20, 26]], weight: 0.9,
    steps: s(['세수하고 로션 바르기', 5], ['찬물로 얼굴 한 번 적시기', 1], ['물티슈로 얼굴 닦기', 0.5], ['욕실 불 켜기', 0.2]) },
  { id: 'shower', name: '샤워', area: 'wash', from: 'stand', gap: 40, win: [[7, 13], [18, 24]], weight: 0.8,
    steps: s(['샤워하기', 15], ['머리는 두고 몸만 씻기', 6], ['발만 따뜻한 물에 씻기', 2], ['수건 하나 꺼내 욕실에 두기', 0.5]) },
  { id: 'clothes', name: '옷 갈아입기', area: 'wash', from: 'sit', gap: 20, win: [[6, 16]], weight: 0.85,
    steps: s(['나가도 되는 옷으로 갈아입기', 5], ['깨끗한 편한 옷으로 갈아입기', 3], ['윗옷만 갈아입기', 1], ['양말 신기', 0.4]) },
  { id: 'light', name: '햇빛 보기', area: 'light', from: 'sit', gap: 20, win: [[6, 14]], weight: 1.05,
    steps: s(['밖에 나가 10분 걷기', 10], ['건물 앞에 3분 서 있기', 4], ['창문 열고 바깥 보기', 1], ['커튼 걷기', 0.2]) },
  { id: 'walk', name: '걷기', area: 'move', from: 'stand', gap: 24, win: [[9, 20]], weight: 0.8,
    steps: s(['20분 걷고 오기', 20], ['동네 한 바퀴 돌기', 8], ['편의점까지만 다녀오기', 5], ['신발 신고 현관에 서기', 0.5]) },
  { id: 'stretch', name: '몸 풀기', area: 'move', from: 'bed', gap: 7, weight: 0.65,
    steps: s(['노래 한 곡 동안 몸 움직이기', 4], ['일어서서 기지개 세 번 켜기', 0.7], ['어깨 다섯 번 돌리기', 0.3], ['발목 돌리기', 0.2]) },
  { id: 'dishes', name: '설거지', area: 'home', from: 'stand', gap: 24, win: [[9, 23]], weight: 0.8,
    steps: s(['설거지 다 하기', 15], ['컵이랑 수저만 씻기', 4], ['그릇에 물 받아 두기', 1], ['컵 하나 싱크대로 옮기기', 0.3]) },
  { id: 'trash', name: '쓰레기', area: 'home', from: 'sit', gap: 40, win: [[9, 23]], weight: 0.7,
    steps: s(['쓰레기 버리고 오기', 8], ['봉투 묶어서 현관에 두기', 2], ['눈에 보이는 쓰레기 다섯 개 줍기', 1], ['쓰레기 하나 줍기', 0.2]) },
  { id: 'laundry', name: '빨래', area: 'home', from: 'stand', gap: 96, win: [[9, 20]], weight: 0.7,
    steps: s(['세탁기 돌리고 널기', 15], ['세탁기에 넣고 돌리기', 4], ['빨랫감 한곳에 모으기', 2], ['바닥의 양말 하나 줍기', 0.2]) },
  { id: 'fold', name: '빨래 개기', area: 'home', from: 'sit', gap: 110, win: [[10, 23]], weight: 0.5,
    steps: s(['빨래 다 개서 넣기', 15], ['수건만 개기', 4], ['속옷만 서랍에 넣기', 1.5], ['내일 입을 옷 하나 꺼내기', 0.5]) },
  { id: 'bed', name: '이부자리', area: 'home', from: 'sit', gap: 22, win: [[6, 14]], weight: 0.5,
    steps: s(['이불 털고 침대 정리하기', 4], ['이불 반듯하게 펴기', 1], ['베개만 제자리에 두기', 0.2]) },
  { id: 'air', name: '환기', area: 'home', from: 'sit', gap: 22, win: [[8, 20]], weight: 0.6,
    steps: s(['창문 열고 10분 환기하기', 10], ['창문 한 뼘 열기', 0.5], ['창가로 가 보기', 0.2]) },
  { id: 'floor', name: '바닥 치우기', area: 'home', from: 'sit', gap: 90, win: [[10, 20]], weight: 0.6,
    steps: s(['청소기 돌리기', 15], ['발 닿는 길만 치우기', 5], ['물건 세 개 제자리에 두기', 1], ['발밑의 것 하나 줍기', 0.2]) },
  { id: 'desk', name: '책상 위', area: 'home', from: 'sit', gap: 72, win: [[9, 22]], weight: 0.5,
    steps: s(['책상 위 치우기', 10], ['컵이랑 쓰레기만 치우기', 2], ['공책 한 권 놓을 자리 만들기', 0.7], ['물건 하나 옮기기', 0.2]) },
  { id: 'fridge', name: '냉장고', area: 'home', from: 'stand', gap: 240, win: [[10, 21]], weight: 0.4,
    steps: s(['냉장고 한 칸 정리하기', 10], ['상한 것만 버리기', 4], ['날짜 지난 것 하나 버리기', 1]) },
  { id: 'shop', name: '장보기', area: 'eat', from: 'bed', gap: 100, win: [[9, 22]], weight: 0.6,
    steps: s(['장 봐 오기', 40], ['앱으로 주문하기', 8], ['장바구니에 먹을 것 하나 담기', 1], ['떨어진 것 하나 떠올려 적기', 0.4]) },
  { id: 'bills', name: '돈 나갈 것 확인', area: 'admin', from: 'bed', gap: 240, win: [[9, 21]], weight: 0.6,
    steps: s(['이번 달 낼 돈 확인하고 내기', 15], ['가장 급한 것 하나만 내기', 5], ['은행 앱 열어 잔액만 보기', 1], ['고지서 하나를 눈에 띄는 데 두기', 0.4]) },
  { id: 'mail', name: '우편물·고지서', area: 'admin', from: 'sit', gap: 200, win: [[10, 21]], weight: 0.45,
    steps: s(['쌓인 우편물 다 뜯기', 12], ['세 통만 뜯기', 3], ['버릴 것만 골라내기', 1], ['우편물 한곳에 모으기', 0.5]) },
  { id: 'reply', name: '밀린 답장', area: 'people', from: 'bed', gap: 48, win: [[10, 22]], weight: 0.7,
    steps: s(['답장 세 개 보내기', 10], ['한 사람에게 두 줄 보내기', 2], ['이모티콘 하나 보내기', 0.3], ['누구에게 보낼지 이름만 고르기', 0.2]) },
  { id: 'hello', name: '안부 묻기', area: 'people', from: 'bed', gap: 90, win: [[11, 21]], weight: 0.6,
    steps: s(['편한 사람과 통화하기', 10], ['"뭐 해?" 한마디 보내기', 0.5], ['사진 하나 보내기', 0.4]) },
  { id: 'song', name: '좋아하는 노래', area: 'joy', from: 'bed', gap: 20, weight: 0.7,
    steps: s(['좋아하는 노래 세 곡 듣기', 12], ['노래 한 곡 끝까지 듣기', 4], ['노래 첫 소절만 듣기', 0.4]) },
  { id: 'tea', name: '따뜻한 것 한 잔', area: 'joy', from: 'stand', gap: 22, win: [[8, 21]], weight: 0.6,
    steps: s(['따뜻한 것 한 잔 앉아서 마시기', 10], ['물 끓이기', 3], ['마시고 싶은 것 고르기', 0.3]) },
  { id: 'fun', name: '좋아하던 것', area: 'joy', from: 'bed', gap: 40, win: [[11, 23]], weight: 0.55,
    steps: s(['좋아하던 것 20분 하기', 20], ['좋아하던 것 5분 하기', 5], ['그 물건 꺼내 두기', 1], ['예전에 좋아하던 것 하나 떠올리기', 0.5]) },
  { id: 'nap', name: '제대로 쉬기', area: 'rest', from: 'bed', gap: 8, win: [[13, 17]], weight: 0.45,
    steps: s(['알람 맞추고 20분 눕기', 20], ['폰 엎어 두고 5분 눕기', 5], ['1분 동안 눈 감기', 1]) },
  { id: 'dump', name: '머릿속 꺼내기', area: 'mind', from: 'bed', gap: 30, win: [[10, 26]], weight: 0.5,
    steps: s(['머릿속에 있는 것 다 적기', 5], ['세 가지만 적기', 1.5], ['제일 신경 쓰이는 것 하나 적기', 0.4]) },
]

export const byId = new Map(LIBRARY.map((t) => [t.id, t]))

/** 이미 한 일로 빠르게 꿰맬 수 있는 것들. 버틴 것도 한 일이다. */
export const ALREADY: { label: string; thing: string; area: Thing['area'] }[] = [
  { label: '물 마셨어요', thing: 'water', area: 'eat' },
  { label: '뭐라도 먹었어요', thing: 'meal', area: 'eat' },
  { label: '세수했어요', thing: 'face', area: 'wash' },
  { label: '양치했어요', thing: 'teeth', area: 'wash' },
  { label: '샤워했어요', thing: 'shower', area: 'wash' },
  { label: '옷 갈아입었어요', thing: 'clothes', area: 'wash' },
  { label: '밖에 나갔어요', thing: 'light', area: 'light' },
  { label: '좀 걸었어요', thing: 'walk', area: 'move' },
  { label: '집안일 했어요', thing: 'dishes', area: 'home' },
  { label: '일하거나 공부했어요', thing: 'x-work', area: 'work' },
  { label: '미룬 일 처리했어요', thing: 'bills', area: 'admin' },
  { label: '누구랑 얘기했어요', thing: 'hello', area: 'people' },
  { label: '좋아하는 걸 했어요', thing: 'fun', area: 'joy' },
  { label: '제대로 쉬었어요', thing: 'nap', area: 'rest' },
  { label: '그냥 버텼어요', thing: 'x-hold', area: 'mind' },
]

/** 자세별로 몸을 일으키는 순서. 누워서 할 수 있는 것부터 시작한다. */
export const WAKE: Record<'bed' | 'sit' | 'stand', string[]> = {
  bed: ['발가락 꼼지락거리기', '이불 밖으로 한 발만 내놓기', '옆으로 돌아눕기', 'RISE', '발바닥을 바닥에 대기', '무릎 짚고 일어서기'],
  sit: ['발바닥에 힘 주기', '어깨 한 번 으쓱하기', '앞에 있는 것에 손 짚기', '무릎 짚고 일어서기', '세 걸음 걷기'],
  stand: ['양쪽 발에 번갈아 체중 싣기', '세 걸음 걷기', '창가나 문까지 가기'],
}
