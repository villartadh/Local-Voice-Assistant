import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',timeout:30000,workers:1,use:{baseURL:'http://127.0.0.1:1420',browserName:'chromium',viewport:{width:800,height:720},launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:undefined},
 webServer:{command:'npm run dev',url:'http://127.0.0.1:1420',reuseExistingServer:false},reporter:'list'
});
