import { expect, it } from 'vitest';
import { b64u, encrypt, newVapid, pushHostOk, unb64u, vapidHeader } from '../server/push.ts';
import { checkUrl, privateIp } from '../server/net.ts';

it('RFC 8291 부록 A의 예시와 바이트까지 같다', async () => {
  const out = await encrypt(
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    'When I grow up, I want to be a watermelon',
    { salt: 'DGv6ra1nlYgDCS1FRnbzlw', pub: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', priv: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' },
  );
  expect(b64u(out)).toBe('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
it('VAPID 서명이 검증된다', async () => {
  const k = await newVapid();
  const h = await vapidHeader({ ...k, subject: 'mailto:a@b.c' }, 'https://fcm.googleapis.com/fcm/send/x');
  const [, t] = /t=([^,]+)/.exec(h)!;
  const [a, b, sig] = t.split('.');
  const pub = await crypto.subtle.importKey('raw', unb64u(k.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, unb64u(sig), new TextEncoder().encode(`${a}.${b}`))).toBe(true);
  expect(JSON.parse(Buffer.from(b, 'base64url').toString()).aud).toBe('https://fcm.googleapis.com');
});
it('푸시는 브라우저 회사 서버로만', () => {
  expect(pushHostOk('https://fcm.googleapis.com/fcm/send/a')).toBe(true);
  expect(pushHostOk('https://web.push.apple.com/x')).toBe(true);
  for (const u of ['https://evil.com/fcm.googleapis.com', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x', 'zzz']) expect(pushHostOk(u)).toBe(false);
});
it('내부망 주소를 막는다', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0', '100.64.0.1']) expect(privateIp(ip)).toBe(true);
  for (const ip of ['8.8.8.8', '2404:6800:4004:80a::200e', '172.32.0.1']) expect(privateIp(ip)).toBe(false);
  for (const u of ['http://localhost/', 'file:///etc/passwd', 'http://169.254.169.254/latest', 'http://a.internal/', 'https://u:p@x.com/', 'http://x.com:22/', 'http://[::1]/']) expect(() => checkUrl(u)).toThrow();
  expect(checkUrl('https://www.snu.ac.kr/notice').hostname).toBe('www.snu.ac.kr');
});
