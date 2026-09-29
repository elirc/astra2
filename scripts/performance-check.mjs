import { expect } from '@playwright/test';
import { launchBrowser, gameUrl } from './browser-runtime.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
await fs.mkdir('artifacts',{recursive:true});
const browser=await launchBrowser();
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
async function sample(){return page.evaluate(()=>new Promise(resolve=>{const frames=[];let started=0,last=0;function frame(now){if(!started){started=now;last=now;requestAnimationFrame(frame);return;}frames.push(now-last);last=now;if(now-started<5000){requestAnimationFrame(frame);return;}const ordered=[...frames].sort((a,b)=>a-b);resolve({frames:frames.length,durationMs:Math.round(now-started),averageFps:Number((frames.length*1000/(now-started)).toFixed(1)),medianFrameMs:Number(ordered[Math.floor(ordered.length/2)].toFixed(2)),p95FrameMs:Number(ordered[Math.floor(ordered.length*.95)].toFixed(2))});}requestAnimationFrame(frame);}));}
try{
 await page.goto(gameUrl,{waitUntil:'networkidle'});
 const initial=await sample();
 await page.locator('#import-file').setInputFiles({name:'late-game-save.json',mimeType:'application/json',buffer:await fs.readFile('artifacts/late-game-save.json')});
 await page.getByRole('button',{name:'Import this voyage',exact:true}).click();
 await expect(page.locator('.toast').last()).toContainText('arrived safely',{timeout:15000});
 const lateGame=await sample();
 await page.screenshot({path:'artifacts/late-game.png'});
 await page.getByRole('button',{name:'Settings',exact:true}).click();
 await page.locator('[data-setting="shadows"]').uncheck();
 await page.getByRole('button',{name:'Close panel',exact:true}).click();
 const lateGameNoShadows=await sample();
 const graphics=await page.locator('canvas').evaluate(canvas=>{const gl=canvas.getContext('webgl2'),ext=gl?.getExtension('WEBGL_debug_renderer_info');return {webgl:gl?.getParameter(gl.VERSION),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Not exposed',vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):'Not exposed'};});
 await page.getByRole('button',{name:'Research',exact:true}).click();
 await expect(page.locator('.researched')).toHaveCount(12);
 await page.screenshot({path:'artifacts/late-game-research.png'});
 await page.getByRole('button',{name:'Close panel',exact:true}).click();
 await page.locator('.chapter-card [data-panel="objectives"]').click();
 await expect(page.locator('.objective-row.complete')).toHaveCount(5);
 await page.screenshot({path:'artifacts/victory.png'});
 if(errors.length)throw new Error(errors.join('\n'));
 const report={date:new Date().toISOString(),browser:await browser.version(),cpu:os.cpus()[0]?.model,logicalCores:os.cpus().length,viewport:'1440x1000; device pixel ratio 1; headless Chrome',graphics,initial,lateGame:{playerBuildings:101,ships:6,shadows:true,...lateGame},lateGameNoShadows,errors,notes:'Frame callbacks measured over five seconds per scenario. Late-game state was earned through public game actions. Results are machine-specific and not a guarantee for all graphics hardware.'};
 await fs.writeFile('artifacts/performance-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(error){console.error({error,errors});await page.screenshot({path:'artifacts/performance-failure.png'});process.exitCode=1;}finally{await browser.close();}
