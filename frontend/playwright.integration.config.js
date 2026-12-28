import process from 'node:process'
import { defineConfig } from '@playwright/test'
import dev from './playwright.dev.config.js'

if(!process.env.TEST_DATABASE_URL)throw new Error('TEST_DATABASE_URL is required for the real-database browser journeys.')
export default defineConfig({
  ...dev,
  outputDir: 'test-results/integration',
  testMatch:'**/*.integration.e2e.js',
  workers:1,
  timeout:120000,
})
