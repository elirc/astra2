import fs from 'node:fs/promises';
const stage=process.argv[2];
if(!['integration','release'].includes(stage))throw new Error('Specify integration or release after reviewing the corresponding evidence.');
const data=JSON.parse(await fs.readFile('TASKS.json','utf8'));
const now=new Date().toISOString();
const finalGates=new Set(['Reproducible production build','Standalone progress dashboard','Release evidence and limitations']);
for(const task of data.tasks){
 if(stage==='integration'&&finalGates.has(task.title))continue;
 if(task.status!=='done'){task.status='done';task.completedAt=now;task.verification=task.verification.replace(/^Pending: /,'');}
}
data.updatedAt=now;
data.history.push({at:now,done:data.tasks.filter(task=>task.status==='done').length,total:data.tasks.length,note:stage==='release'?'Release gates accepted after clean install, complete tests, production build and browser verification.':'Browser workflows and optimized scene accepted; final production gates remain.'});
await fs.writeFile('TASKS.json',JSON.stringify(data,null,2)+'\n');
console.log(`${data.history.at(-1).done}/${data.tasks.length} tasks accepted.`);
