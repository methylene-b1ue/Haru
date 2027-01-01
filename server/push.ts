/** 웹 푸시 (RFC 8291 암호화 + RFC 8292 VAPID). 외부 라이브러리 없이 WebCrypto만 쓴다. */
const te = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
export const b64u = (b: Uint8Array): string => Buffer.from(b).toString('base64url');
export const unb64u = (s: string): Bytes => new Uint8Array(Buffer.from(s, 'base64url'));
const cat = (...xs: Uint8Array[]): Bytes => {
  const o = new Uint8Array(xs.reduce((a, x) => a + x.length, 0));
  let i = 0;
  for (const x of xs) {
    o.set(x, i);
    i += x.length;
  }
  return o;
};
const EC = { name: 'ECDH', namedCurve: 'P-256' } as const;

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, len: number): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
const jwk = (pub: Bytes, d?: string): JsonWebKey => ({ kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ...(d ? { d } : {}) });

export interface Sub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function encrypt(sub: Pick<Sub, 'p256dh' | 'auth'>, text: string, fixed?: { salt: string; pub: string; priv: string }): Promise<Bytes> {
  const ua = unb64u(sub.p256dh);
  let asPub: Bytes;
  let priv: CryptoKey;
  if (fixed) {
    asPub = unb64u(fixed.pub);
    priv = await crypto.subtle.importKey('jwk', jwk(asPub, fixed.priv), EC, false, ['deriveBits']);
  } else {
    const kp = await crypto.subtle.generateKey(EC, true, ['deriveBits']);
    priv = kp.privateKey;
    asPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', ua, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, priv, 256));
  const ikm = await hkdf(unb64u(sub.auth), shared, cat(te.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = fixed ? unb64u(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0') as Bytes, 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0') as Bytes, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, body);
}

export interface Vapid {
  pub: string;
  priv: string;
  subject: string;
}
export async function newVapid(): Promise<Omit<Vapid, 'subject'>> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { pub: b64u(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))), priv: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d! };
}
export async function vapidHeader(v: Vapid, endpoint: string, nowMs = Date.now()): Promise<string> {
  const part = (o: object) => b64u(te.encode(JSON.stringify(o)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: v.subject })}`;
  const key = await crypto.subtle.importKey('jwk', jwk(unb64u(v.pub), v.priv), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(body)));
  return `vapid t=${body}.${b64u(sig)}, k=${v.pub}`;
}

/** 브라우저 회사의 푸시 서버로만 보낸다 (임의 주소 요청에 악용되지 않도록) */
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
export function pushHostOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return (u.protocol === 'https:' && HOSTS.test(u.hostname)) || (!!process.env.HARU_TEST_PUSH && u.origin === process.env.HARU_TEST_PUSH);
  } catch {
    return false;
  }
}

/** ok: 보냄, gone: 구독이 사라짐, fail: 잠시 뒤 다시 */
export async function send(v: Vapid, sub: Sub, payload: object, o: { ttl: number; urgent: boolean }): Promise<'ok' | 'gone' | 'fail'> {
  if (!pushHostOk(sub.endpoint)) return 'gone';
  try {
    const r = await fetch(sub.endpoint, {
      method: 'POST',
      headers: { Authorization: await vapidHeader(v, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(o.ttl), Urgency: o.urgent ? 'high' : 'normal' },
      body: await encrypt(sub, JSON.stringify(payload)),
      signal: AbortSignal.timeout(10_000),
    });
    if (r.ok) return 'ok';
    return r.status === 404 || r.status === 410 ? 'gone' : 'fail';
  } catch {
    return 'fail';
  }
}
