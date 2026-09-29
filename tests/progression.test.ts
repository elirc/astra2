import {it,expect} from 'vitest';
import {mkdirSync,writeFileSync} from 'node:fs';
import {env} from 'node:process';
import {BUILDINGS,TECHNOLOGIES,RESOURCE_META} from '../src/data';
import {newGame,tick,placeBuilding,getPlacementError,research,trade,exploreIsland,settleIsland,createRoute,buildShip,getIslandStats,getObjectives,parseSave,serializeGame} from '../src/engine';
import {RESOURCES,type BuildingType,type GameState,type Inventory,type Island} from '../src/types';

// This planner uses only public game actions and simulation time. It never grants
// currencies, inventory, technologies, buildings, route progress or victory flags.
function afford(s:GameState,i:Island,cost:Partial<Inventory>,gold=0){
  const missing=RESOURCES.map(r=>({r,n:Math.max(0,Math.ceil((cost[r]??0)-i.inventory[r]))}));
  const price=missing.reduce((n,m)=>n+m.n*RESOURCE_META[m.r].price*(s.researched.includes('commerce')?1.1:1.25),gold);
  if(s.gold<price+20)return false;
  for(const m of missing)if(m.n&&!trade(s,i.id,m.r,m.n,'buy').ok)return false;
  return true;
}
function build(s:GameState,i:Island,type:BuildingType){
  const d=BUILDINGS[type];if(d.unlock&&!s.researched.includes(d.unlock))return false;
  if(!afford(s,i,d.cost,d.gold))return false;
  const tile=i.tiles.find(t=>getPlacementError(s,i.id,type,t.x,t.z)===null);
  return tile?placeBuilding(s,i.id,type,tile.x,tile.z).ok:false;
}
function count(i:Island,t:BuildingType){return i.buildings.filter(b=>b.type===t).length;}

it('wins from a genuine new game using earned resources and public actions within 90 simulated minutes',()=>{
  const s=newGame('release-progression'),home=s.islands[0];
  expect(exploreIsland(s,'island-1').ok).toBe(true);expect(exploreIsland(s,'island-2').ok).toBe(true);
  const priorities=['forestry','masonry','education','commerce','textiles','shipbuilding','navigation','mining','metalworking','botany','agriculture','architecture'];
  const milestones:Record<string,number>={};
  const started=performance.now();
  for(let turn=0;turn<540&&!s.victory;turn++){
    // Export surpluses while retaining food and construction buffers. Trade is
    // an ordinary harbor action and every sale removes actual produced goods.
    for(const i of s.islands.filter(i=>i.settled))for(const r of RESOURCES){
      const reserve=r==='fish'||r==='grain'?110:r==='planks'||r==='bricks'?125:r==='tools'?45:r==='cloth'?35:r==='wood'||r==='stone'?90:40;
      const extra=Math.floor(i.inventory[r]-reserve);if(extra>0)trade(s,i.id,r,extra,'sell');
    }
    const next=priorities.find(t=>!s.researched.includes(t));if(next&&research(s,next).ok)milestones[next]=s.time;
    const development:[BuildingType,number][]=[['cottage',4],['fishery',3],['farm',1],['quarry',1],['sawmill',1],['brickworks',1],['school',1],['cottage',6],['market',1],['weaver',1],['ironmine',1],['toolsmith',1],['teahouse',1],['warehouse',2]];
    for(const [type,target] of development)if(count(home,type)<target){if(build(s,home,type))break;}
    if(!s.routes.length&&home.inventory.wood>=30)createRoute(s,s.ships[0].id,home.id,'island-3','wood',5);
    if(s.researched.includes('navigation'))for(const i of s.islands.slice(1,3)){
      if(!i.settled&&afford(s,home,{wood:35,stone:20,fish:15},120)&&settleIsland(s,i.id).ok)milestones[i.id]=s.time;
      if(i.settled&&count(i,'fishery')===0)build(s,i,'fishery');
    }
    if(s.researched.includes('architecture')&&!count(home,'monument')&&build(s,home,'monument'))milestones.monument=s.time;
    tick(s,10);
  }
  const cpuMs=performance.now()-started;
  const report={simulationSeconds:s.time,cpuMs:Math.round(cpuMs),gold:Math.round(s.gold),knowledge:Math.round(s.knowledge),buildings:s.islands.reduce((n,i)=>n+i.buildings.length,0),population:s.islands.reduce((n,i)=>n+getIslandStats(s,i.id).population,0),deliveries:s.routes.reduce((n,r)=>n+r.trips,0),milestones,objectives:getObjectives(s)};
  console.log('GENUINE_PROGRESSION_RESULT',JSON.stringify(report));
  expect(s.victory,JSON.stringify(report)).toBe(true);expect(s.time).toBeLessThanOrEqual(5400);expect(parseSave(serializeGame(s))).toEqual(s);
  // Expand the earned winning settlement through the same public actions before
  // measuring a supported late-game scale. The benchmark also grants no resources.
  const colonies=s.islands.filter(i=>i.settled);
  const mix:BuildingType[]=['cottage','fishery','lumberyard','quarry','warehouse','farm','sawmill','brickworks','school','market'];
  for(const i of colonies)build(s,i,'warehouse');
  for(let attempt=0;attempt<300&&colonies.reduce((n,i)=>n+i.buildings.length,0)<100;attempt++)build(s,colonies[attempt%colonies.length],mix[attempt%mix.length]);
  expect(colonies.reduce((n,i)=>n+i.buildings.length,0)).toBeGreaterThanOrEqual(100);
  expect(build(s,home,'shipyard')).toBe(true);
  while(s.ships.length<6){expect(afford(s,home,{planks:20,cloth:8},90)).toBe(true);expect(buildShip(s,home.id).ok).toBe(true);}
  for(let n=1;n<s.ships.length;n++)expect(createRoute(s,s.ships[n].id,home.id,`island-${3+n%3}`,'fish',10,'wood').ok).toBe(true);
  const benchmarkStart=performance.now();tick(s,300);const elapsed=performance.now()-benchmarkStart;
  const benchmark={playerBuildings:colonies.reduce((n,i)=>n+i.buildings.length,0),ships:s.ships.length,simulationSeconds:300,cpuMs:Math.round(elapsed),millisecondsPerSimulationSecond:Number((elapsed/300).toFixed(3))};
  console.log('LATE_GAME_BENCHMARK',JSON.stringify(benchmark));
  expect(parseSave(serializeGame(s))).toEqual(s);
  if(env.TIDEBOUND_EXPORT_FIXTURE==='1'){
    mkdirSync('artifacts',{recursive:true});
    writeFileSync('artifacts/late-game-save.json',serializeGame(s),'utf8');
    writeFileSync('artifacts/simulation-report.json',JSON.stringify({provenance:'Earned through public game actions from newGame("release-progression"); no state grants.',progression:report,benchmark},null,2),'utf8');
  }
// The simulation-time victory bound above stays unchanged. Allow slower shared
// machines enough wall time to execute the full earned late-game benchmark.
},120000);
