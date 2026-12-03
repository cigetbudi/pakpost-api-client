import {defineConfig} from '@playwright/test';
import production from './playwright.config.js';

// Opt-in regression for the same Vite module graph used by tauri dev.
// Does not need credentials or send requests to a real API.
process.env.PAKPOST_E2E_DEV='1';
export default defineConfig({
  ...production,
  testMatch:'postman-legacy-compat.spec.js',
  use:{...production.use,baseURL:'http://127.0.0.1:5173'},
  webServer:{command:'bun run dev',url:'http://127.0.0.1:5173',reuseExistingServer:false,timeout:30000},
});
