import { spawn } from 'node:child_process';
// API 서버(8787)와 화면 개발 서버(5173)를 함께 띄운다
const run = (cmd: string, args: string[], env = {}) => spawn(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
const ps = [run('node', ['--disable-warning=ExperimentalWarning', '--watch-path=server', '--watch-path=shared', 'server/index.ts'], { PORT: '8787' }), run('node', ['node_modules/vite/bin/vite.js'])];
const stop = () => ps.forEach((p) => p.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
ps.forEach((p) => p.on('exit', stop));
