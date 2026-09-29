import fs from 'node:fs/promises';
const response=await fetch('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Libre+Caslon+Display&display=swap',{headers:{'User-Agent':'Mozilla/5.0 Chrome/120.0.0.0 Safari/537.36'},signal:AbortSignal.timeout(20000)});
if(!response.ok)throw new Error('Font stylesheet unavailable');
let css=await response.text();
const urls=[...new Set([...css.matchAll(/url\((https:\/\/[^)]+)\)/g)].map(match=>match[1]))];
await fs.mkdir('public/fonts',{recursive:true});
for(const [index,url] of urls.entries()){
 const name=`tidebound-${index}.${url.split('.').at(-1)}`;
 const file=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!file.ok)throw new Error('Font download failed');
 await fs.writeFile('public/fonts/'+name,Buffer.from(await file.arrayBuffer()));css=css.replaceAll(url,'/fonts/'+name);
}
await fs.writeFile('src/fonts.css',css);
for(const family of ['dmsans','librecaslondisplay']){
 const license=await fetch(`https://raw.githubusercontent.com/google/fonts/main/ofl/${family}/OFL.txt`,{signal:AbortSignal.timeout(20000)});
 if(!license.ok)throw new Error('Font license unavailable');await fs.writeFile(`public/fonts/${family}-OFL.txt`,await license.text());
}
console.log(`Vendored ${urls.length} font files and both SIL Open Font Licenses.`);
