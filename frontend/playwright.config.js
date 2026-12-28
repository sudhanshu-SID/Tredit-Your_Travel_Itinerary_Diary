import process from 'node:process'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  outputDir: 'test-results/offline',
  testMatch: '**/*.e2e.js',
  testIgnore: ['**/*.dev.e2e.js','**/*.integration.e2e.js'],
  use: {
    baseURL: 'http://127.0.0.1:4178',
    ...(process.env.TREDIT_BROWSER_EXECUTABLE
      ? {launchOptions:{executablePath:process.env.TREDIT_BROWSER_EXECUTABLE}}
      : process.env.CI?{}:{channel:'chrome'}),
    headless: true,
    trace:'retain-on-failure',
    screenshot:'only-on-failure',
  },
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4178 --strictPort',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
