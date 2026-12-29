import {defineConfig, devices} from '@playwright/test';

// Own preview server and fresh Chromium contexts; no real credentials or cloud traffic.
export default defineConfig({
  testDir:'./perf', workers:1, retries:0, timeout:120000, reporter:'list',
  use:{...devices['Desktop Chrome'], viewport:{width:1440,height:900},
    baseURL:'http://127.0.0.1:4174', trace:'off', screenshot:'off', video:'off', serviceWorkers:'block'},
  webServer:{command:'bun run preview --port 4174 --strictPort',
    url:'http://127.0.0.1:4174', reuseExistingServer:false, timeout:30000},
});
