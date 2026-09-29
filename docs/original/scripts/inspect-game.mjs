import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';

await fs.mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.goto('http://127.0.0.1:5180/', { waitUntil: 'networkidle' });
await page.getByRole('button',{name:'Pause simulation',exact:true}).click();
await page.screenshot({ path:'artifacts/desktop-initial.png' });
console.log(JSON.stringify({ title:await page.title(), heading:await page.locator('h1').textContent(), canvas:await page.locator('canvas').count(), errors },null,2));
await page.getByRole('button',{name:'Research',exact:true}).click();
await page.screenshot({path:'artifacts/research-initial.png'});
await browser.close();
