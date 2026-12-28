import { defineConfig } from '@playwright/test'
import productionConfig from './playwright.config.js'

export default defineConfig({
  ...productionConfig,
  outputDir: 'test-results/dev',
  testMatch: "**/*.dev.e2e.js",
  testIgnore: [],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
