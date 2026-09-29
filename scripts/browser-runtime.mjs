import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
export const gameUrl=process.env.TIDEBOUND_URL||'http://127.0.0.1:5180/';
export async function launchBrowser(){
 const executablePath=process.env.TIDEBOUND_BROWSER_PATH||[
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium','/usr/bin/google-chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
 ].find(path=>existsSync(path));
 return chromium.launch({...(executablePath?{executablePath}:{}),headless:true});
}
