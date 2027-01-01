import { existsSync } from 'node:fs';
// 다른 모듈이 설정을 읽기 전에 .env를 먼저 올린다. index.ts에서 가장 먼저 불러야 한다
if (existsSync('.env')) process.loadEnvFile('.env');
// 빈칸으로 둔 설정은 없는 것으로 본다 (.env.example을 그대로 복사해도 기본값으로 돌게)
for (const k of Object.keys(process.env)) if (process.env[k] === '' && /^(HARU_|VAPID_|ANTHROPIC_|PORT$|HOST$)/.test(k)) delete process.env[k];
