import { newVapid } from '../server/push.ts';
// 여러 서버가 같은 알림 열쇠를 써야 할 때만 필요하다. 서버 하나면 자동으로 만들어진다.
const k = await newVapid();
console.log(`VAPID_PUBLIC_KEY=${k.pub}\nVAPID_PRIVATE_KEY=${k.priv}`);
