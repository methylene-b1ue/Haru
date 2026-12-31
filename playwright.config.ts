import { defineConfig, devices } from '@playwright/test'

const PORT = 4179
export default defineConfig({
  testDir: 'tests/e2e', fullyParallel: true, reporter: 'list', timeout: 30000,
  use: {
    baseURL: `http://localhost:${PORT}`, locale: 'ko-KR', timezoneId: 'Asia/Seoul',
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined },
  },
  projects: [
    { name: '폰', use: { ...devices['Pixel 7'] } },
    { name: '작은 폰', use: { ...devices['Pixel 7'], viewport: { width: 320, height: 568 } }, grep: /@모든크기/ },
    { name: '데스크톱', use: { viewport: { width: 1280, height: 800 } }, grep: /@모든크기/ },
  ],
  webServer: { command: `npm run build && PORT=${PORT} DATA=test-results/data node server/index.mjs`, url: `http://localhost:${PORT}/healthz`, timeout: 60000 },
})
