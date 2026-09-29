import {expect} from '@playwright/test';
import {launchBrowser,gameUrl} from './browser-runtime.mjs';
import fs from 'node:fs/promises';
const browser=await launchBrowser();
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
const errors=[],externalRequests=[];page.on('pageerror',error=>errors.push(error.message));
await page.route('**/*',route=>{if(new URL(route.request().url()).origin!==new URL(gameUrl).origin){externalRequests.push(route.request().url());return route.abort();}return route.continue();});
try{
 await page.goto(gameUrl,{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'Pause simulation',exact:true}).click();
 await page.mouse.click(720,480);
 await expect(page.getByRole('dialog',{name:'building',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Cottage',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Close panel',exact:true}).click();
 await page.screenshot({path:'artifacts/release-game.png'});
 await page.goto(new URL('progress.html',gameUrl).href,{waitUntil:'networkidle'});
 await expect(page.locator('.metric').nth(1).locator('strong')).toHaveText('100%');
 await expect(page.locator('.metric').nth(2).locator('strong')).toHaveText('10 / 10');
 await page.screenshot({path:'artifacts/progress.png'});
 if(errors.length||externalRequests.length)throw new Error(JSON.stringify({errors,externalRequests}));
 const report={production:true,roofRaycastPassed:true,checklistTasks:49,checklistComplete:true,phasesAccepted:10,externalRequests,errors,date:new Date().toISOString()};
 await fs.writeFile('artifacts/release-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
