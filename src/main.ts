import './style.css';
import './voyages.css';
import { VoyageRepository, VoyageError, type Voyage, type Slot } from './voyages';
import { VoyageLibrary } from './voyageLibrary';
import { RESOURCES, type GameState, type BuildingType, type Resource, type Island, type ActionResult } from './types';
import { BUILDINGS, TECHNOLOGIES, RESOURCE_META } from './data';
import { newGame, tick, placeBuilding, getPlacementError, removeBuilding, research, buildShip, createRoute, exploreIsland, settleIsland, trade, getIslandStats, getObjectives, serializeGame, parseSave } from './engine';
import { WorldView } from './world';
import { icon, buildingArt } from './icons';
import { AudioBus } from './audio';

async function start() {
const $ = <T extends HTMLElement=HTMLElement>(selector:string)=>document.querySelector<T>(selector)!;
const markupCache=new WeakMap<HTMLElement,string>();
function setMarkup(selector:string,content:string){const element=$(selector);if(markupCache.get(element)!==content){element.innerHTML=content;markupCache.set(element,content);}}
const esc=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const fmt=(value:number)=>Math.floor(value).toLocaleString();
const resourceName=(resource:Resource)=>RESOURCE_META[resource].name;
const audio=new AudioBus();
let state:GameState = newGame('TIDEBOUND'), recoveryMessage='';
let repository: VoyageRepository | null = null;
const slots: Partial<Record<Slot, Voyage>> = {};
const blockedSlots = new Set<Slot>();
let generation = 0, saveSequence = 0, switching = false;
let operations: Promise<unknown> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const next = operations.then(operation, operation);
  operations = next.catch(() => undefined);
  return next;
}
try {
  repository = await VoyageRepository.open();
  const rows = await repository.list();
  for (const slot of ['manual', 'autosave'] as const) {
    slots[slot] = rows.find(row => row.kind === slot);
    if (!slots[slot]) {
      // Copy valid legacy slots once. The old keys are never changed or deleted.
      try {
        const raw = localStorage.getItem('tidebound.' + slot);
        if (raw) slots[slot] = await repository.saveSlot(slot, 0, raw);
      } catch (error) {
        if (error instanceof VoyageError && error.code === 'conflict') {
          slots[slot] = (await repository.read(slot)).voyage;
        } else {
          blockedSlots.add(slot);
          recoveryMessage += `The previous ${slot} could not be copied. Its original data is untouched. Use the library or export to preserve new work. `;
        }
      }
    }
  }
  if (slots.autosave) {
    try { const saved = await repository.read('autosave'); state = saved.state; slots.autosave = saved.voyage; }
    catch { blockedSlots.add('autosave'); recoveryMessage += 'The stored autosave could not be opened; automatic writes are paused. Export new work or save a separate checkpoint. '; }
  }
} catch {
  recoveryMessage += 'Browser storage is unavailable. You can play and export, but local saves are disabled. ';
  repository?.close(); repository = null;
  try { const raw = localStorage.getItem('tidebound.autosave'); if (raw) state = parseSave(raw); } catch { /* Keep original bytes untouched. */ }
}
let selectedIsland=state.islands.find(i=>i.settled&&!i.npc)!.id;
let selectedBuilding:string|null=null;
let category='essentials';
let placement:BuildingType|null=null;
let activePanel:string|null=null;
let previousSpeed:1|2|4=1;
let lastAutosave=performance.now();
let victoryShown=state.victory;
let fps=60, frames=0, frameClock=performance.now(), lastUI=0, lastPanelRefresh=0;

$('#app').innerHTML=`
 <div id="world" aria-label="Interactive 3D archipelago. Select a building from the construction dock, then click a free tile on your island."></div>
 <div class="vignette"></div>
 <header class="topbar">
  <button class="brand" data-action="home" aria-label="Tidebound home island"><span class="brand-symbol">${icon('ship',30)}</span><span>TIDEBOUND<small>AN ARCHIPELAGO OF POSSIBILITY</small></span></button>
  <div class="resource-bar" id="resource-bar"></div>
  <div class="top-actions"><button class="knowledge-pill" data-action="panel" data-panel="research" title="Research">${icon('research',17)}<span id="knowledge">0</span></button><button class="icon-button" data-action="save" title="Quick save" aria-label="Quick save">${icon('save')}</button><button class="icon-button" data-action="panel" data-panel="settings" title="Settings" aria-label="Settings">${icon('settings')}</button></div>
 </header>
 <nav class="rail" aria-label="Management">
  <div class="rail-group"><button class="rail-button active" data-action="panel" data-panel="colony" title="Settlement" aria-label="Settlement">${icon('home')}<span>Colony</span></button><button class="rail-button" data-action="panel" data-panel="atlas" title="Archipelago" aria-label="Archipelago">${icon('compass')}<span>Explore</span></button><button class="rail-button" data-action="panel" data-panel="economy" title="Economy" aria-label="Economy">${icon('chart')}<span>Economy</span></button><button class="rail-button" data-action="panel" data-panel="fleet" title="Fleet and trade" aria-label="Fleet and trade">${icon('ship')}<span>Fleet</span></button><button class="rail-button" data-action="panel" data-panel="research" title="Research" aria-label="Research">${icon('research')}<span>Research</span></button></div>
  <div class="rail-bottom"><button class="rail-button" data-action="panel" data-panel="journal" title="Captain’s journal" aria-label="Captain’s journal">${icon('book')}</button><button class="rail-button" data-action="panel" data-panel="help" title="How to play" aria-label="How to play">${icon('help')}</button></div>
 </nav>
 <aside class="island-card paper" id="island-card"></aside>
 <aside class="chapter-card paper" id="chapter-card"></aside>
 <div class="world-caption"><span class="eyebrow">THE EMERALD REACH</span><span>A little land. An ocean of possibility.</span></div>
 <div class="camera-controls"><button class="icon-button" data-action="zoom-in" title="Zoom in" aria-label="Zoom in">${icon('plus',18)}</button><button class="icon-button" data-action="zoom-out" title="Zoom out" aria-label="Zoom out">${icon('minus',18)}</button><span></span><button class="icon-button" data-action="rotate" title="Rotate view (R)" aria-label="Rotate view">${icon('rotate',18)}</button><button class="icon-button" data-action="home" title="Return home (H)" aria-label="Return home">${icon('compass',18)}</button></div>
 <aside class="minimap paper"><div class="minimap-heading"><span class="eyebrow">YOUR ARCHIPELAGO</span><button class="text-button" data-action="panel" data-panel="atlas" aria-label="Open archipelago">${icon('arrow',16)}</button></div><div id="minimap"></div><div class="map-legend"><span><i></i>Settled</span><span><i class="unknown"></i>Uncharted</span></div></aside>
 <div id="placement-hint" class="placement-hint" hidden></div>
 <section class="build-dock paper" aria-label="Construction"><div class="dock-header"><div class="dock-title">${icon('hammer',17)}<span>Build your settlement</span></div><div class="build-tabs" role="tablist" aria-label="Building categories"></div><button class="icon-button dock-collapse" data-action="toggle-dock" title="Toggle construction dock (B)" aria-label="Toggle construction dock">${icon('minus',17)}</button></div><div id="build-cards" class="build-cards"></div><div class="dock-footer"><span>${icon('compass',12)} Right-drag to orbit · Scroll to zoom · Click to inspect</span><span id="build-count"></span></div></section>
 <footer class="timebar"><div class="weather">${icon('sun',18)}<span id="day-label">Day 1</span><span class="time-separator">/</span><span id="weather-label">A fair breeze</span></div><div class="speed-controls"><button data-action="pause" aria-label="Pause simulation" id="pause-button">${icon('pause',14)}</button><button data-action="speed" data-speed="1">1×</button><button data-action="speed" data-speed="2">2×</button><button data-action="speed" data-speed="4">4×</button></div><div class="save-status" id="save-status"><span class="status-dot"></span>All shores quiet</div></footer>
 <div class="toast-stack" id="toasts" aria-live="polite"></div>
 <div class="modal-backdrop" id="modal" hidden></div>
 <input type="file" id="import-file" accept=".json,application/json" hidden/>
`;

const world=new WorldView($('#world'),{
 onTile:(islandId,x,z)=>{if(switching)return;if(placement){const result=placeBuilding(state,islandId,placement,x,z);feedback(result);if(result.ok){selectedIsland=islandId;audio.play('build');refresh();}}},
 onIsland:id=>{if(switching)return;if(!placement){selectedIsland=id;renderHud(true);}},
 onBuilding:(islandId,buildingId)=>{if(switching)return;if(placement)return;selectedIsland=islandId;selectedBuilding=buildingId;openPanel('building');}
});
world.update(state,0);
const library = new VoyageLibrary(repository, () => serializeGame(state), raw => switchVoyage(parseSave(raw)));
const currentIsland=()=>state.islands.find(i=>i.id===selectedIsland)||state.islands[0];
const costHtml=(cost:Partial<Record<Resource,number>>,gold=0)=>`${gold?`<span>${icon('coin',13)}${fmt(gold)}</span>`:''}${Object.entries(cost).map(([r,n])=>`<span title="${esc(resourceName(r as Resource))}">${icon(r,13)}${fmt(n!)}</span>`).join('')}`;
function toast(message:string,tone='info'){const node=document.createElement('div');node.className=`toast ${tone}`;node.innerHTML=`${icon(tone==='warning'?'warning':tone==='good'?'check':'anchor',18)}<span>${esc(message)}</span>`;$('#toasts').append(node);window.setTimeout(()=>node.remove(),5500);}
function feedback(result:ActionResult){toast(result.message,result.ok?'good':'warning');audio.play(result.ok?'select':'error');}
function choosePlacement(type:BuildingType|null){
 placement=placement===type?null:type;
 world.setPlacement(placement,placement?(id,x,z)=>!getPlacementError(state,id,placement!,x,z):undefined);
 $('#placement-hint').hidden=!placement;
 if(placement)$('#placement-hint').innerHTML=`${icon('hammer',16)}<span>Place <strong>${esc(BUILDINGS[placement].name)}</strong> on a free tile${BUILDINGS[placement].coastal?' along the coast':''}</span><button data-action="cancel-build">Esc ${icon('close',14)}</button>`;
 renderBuild();
}
function renderBuild(){
 const categories=[['essentials','Essentials'],['production','Production'],['maritime','Maritime'],['civic','Community']];
 $('.build-tabs').innerHTML=categories.map(([id,name])=>`<button role="tab" aria-selected="${category===id}" class="${category===id?'active':''}" data-action="category" data-category="${id}">${name}</button>`).join('');
 const essential:BuildingType[]=['cottage','lumberyard','quarry','fishery','farm','warehouse'];
 const defs=Object.values(BUILDINGS).filter(b=>category==='essentials'?essential.includes(b.id):b.category===category);
 $('#build-cards').innerHTML=defs.map(b=>{const locked=b.unlock&&!state.researched.includes(b.unlock);return `<button class="build-card ${placement===b.id?'selected':''} ${locked?'locked':''}" data-action="build" data-type="${b.id}" aria-label="Build ${esc(b.name)}" title="${esc(b.description)}${locked?' Requires research: '+b.unlock:''}"><div class="building-art">${buildingArt(b.id,b.color)}${locked?`<span class="lock-badge">${icon('lock',12)}</span>`:''}</div><span class="building-name">${esc(b.name)}</span><div class="cost">${costHtml(b.cost,b.gold)}</div></button>`;}).join('');
 $('#build-count').textContent=`${Object.values(BUILDINGS).filter(b=>!b.unlock||state.researched.includes(b.unlock)).length} / ${Object.keys(BUILDINGS).length} buildings unlocked`;
}
function renderHud(full=false){
 const island=currentIsland(),stats=getIslandStats(state,island.id);
 setMarkup('#resource-bar',`<button class="resource gold" data-action="panel" data-panel="economy" title="Treasury">${icon('coin',19)}<strong>${fmt(state.gold)}</strong><span>Coins</span></button>${(['wood','stone','fish','planks','tools'] as Resource[]).map(r=>`<button class="resource" data-action="panel" data-panel="economy" title="${esc(resourceName(r))} on ${esc(island.name)}">${icon(r,19)}<strong>${fmt(island.inventory[r])}</strong><span>${esc(resourceName(r))}</span></button>`).join('')}`);
 $('#knowledge').textContent=fmt(state.knowledge);
 const storage=Object.values(island.inventory).reduce((a,b)=>a+b,0),percent=Math.min(100,storage/Math.max(1,stats.capacity)*100);
 setMarkup('#island-card',`<div class="island-heading"><span class="eyebrow">${island.npc?'INDEPENDENT TRADING PORT':island.settled?'YOUR SETTLEMENT':island.discovered?'DISCOVERED ISLAND':'UNCHARTED TERRITORY'}</span><span class="live-dot"></span></div><h1>${esc(island.discovered?island.name:'Beyond the horizon')}</h1><div class="island-subtitle">${icon('leaf',14)} ${island.discovered?esc(island.biome[0].toUpperCase()+island.biome.slice(1))+' island':'An island awaits your expedition'}<span>·</span>${island.npc?'Trading partner':island.settled?'Growing together':'New possibilities'}</div><div class="settlement-stats"><div>${icon('people',18)}<strong>${fmt(stats.population)}</strong><span>Residents</span></div><div>${icon('smile',18)}<strong>${fmt(stats.happiness)}<small>%</small></strong><span>Happiness</span></div><div>${icon('hammer',18)}<strong>${Math.max(0,stats.workers-stats.employed)}</strong><span>Free workers</span></div></div>${island.settled&&!island.npc?`<div class="storage-label"><span>Island storage</span><strong>${fmt(storage)} <small>/ ${fmt(stats.capacity)}</small></strong></div><div class="progress-track"><i style="width:${percent}%"></i></div><div class="island-note">${icon(stats.food<20?'warning':'anchor',15)}<span>${stats.food<20?'Food is running low. Build a fishery or farm.':'Your next chapter starts at the shoreline.'}</span></div><button class="card-link" data-action="panel" data-panel="colony">Manage settlement ${icon('arrow',16)}</button>`:`<p class="island-note">${island.npc?'Exchange cargo, discover new goods, and grow your maritime economy.':'Rich soil, quiet coves, and a place for your next settlement.'}</p><button class="primary full" data-action="${!island.discovered?'explore':island.npc?'market':'settle'}" data-id="${island.id}">${!island.discovered?'Send expedition':island.npc?'Visit the market':'Establish settlement'} ${icon('arrow',16)}</button>`}`);
 const objectives=getObjectives(state),done=objectives.filter(o=>o.complete).length;
 const onboarding=[
  {title:'Make room to grow',detail:'Build another cottage for more workers.',done:state.islands.some(i=>i.settled&&!i.npc&&i.buildings.filter(b=>b.type==='cottage').length>=2)},
  {title:'Put down roots',detail:'Build a farm to diversify your food.',done:state.islands.some(i=>!i.npc&&i.buildings.some(b=>b.type==='farm'))},
  {title:'Shape a new industry',detail:'Research a technology, then build a sawmill.',done:state.islands.some(i=>!i.npc&&i.buildings.some(b=>b.type==='sawmill'))}
 ];
 const introDone=onboarding.every(o=>o.done);
 const shown=introDone?objectives.filter(o=>!o.complete).slice(0,3).map(o=>({title:o.title,detail:`${fmt(o.current)} / ${o.target} · ${o.description}`,done:o.complete})):onboarding;
 setMarkup('#chapter-card',`<div class="chapter-top"><span class="chapter-number">${state.victory?'✓':introDone?'02':'01'}</span><span class="eyebrow">${state.victory?'A LEGACY IN THE MAKING':'THE TIDEBOUND CHRONICLES'}</span>${icon('flag',17)}</div><h2>${state.victory?'An archipelago, united.':introDone?'Beyond the familiar shore':'A foothold in the blue'}</h2><p>${state.victory?'Your story continues. Keep building, exploring, and trading.':introDone?'Connect your islands. Build something that lasts.':'Every great voyage begins with a place to call home.'}</p><div class="chapter-tasks">${shown.map(o=>`<div class="chapter-task ${o.done?'complete':''}"><span class="task-check">${o.done?icon('check',12):''}</span><span><strong>${esc(o.title)}</strong><small>${esc(o.detail)}</small></span></div>`).join('')}</div><button class="card-link" data-action="panel" data-panel="objectives">${done} of ${objectives.length} milestones reached ${icon('arrow',16)}</button>`);
 $('#day-label').textContent=`Day ${Math.floor(state.time/120)+1}`;
 $('#weather-label').textContent=state.events.length?state.events.map(e=>e.title).join(' · '):(Math.floor(state.time/120)%2===0?'A fair breeze':'Calm waters');
 $('.weather > svg').outerHTML=icon(state.events.some(e=>e.type==='storm')?'wind':state.time%120>85?'moon':'sun',18);
 document.querySelectorAll<HTMLElement>('[data-action="speed"]').forEach(button=>button.classList.toggle('active',Number(button.dataset.speed)===state.speed));
 $('#pause-button').innerHTML=icon(state.speed===0?'play':'pause',14);$('#pause-button').setAttribute('aria-label',state.speed===0?'Resume simulation':'Pause simulation');
 $('#pause-button').classList.toggle('active',state.speed===0);
 renderMinimap();
 if(full)renderBuild();
 if(state.victory&&!victoryShown){victoryShown=true;openPanel('victory');audio.play('success');}
}
function mapSvg(large=false){
 const all=state.islands;const minX=Math.min(...all.map(i=>i.x))-20,maxX=Math.max(...all.map(i=>i.x))+20,minZ=Math.min(...all.map(i=>i.z))-20,maxZ=Math.max(...all.map(i=>i.z))+20;
 const px=(x:number)=>18+(x-minX)/(maxX-minX)*264,pz=(z:number)=>15+(z-minZ)/(maxZ-minZ)*155;
 return `<svg viewBox="0 0 300 185" role="img" aria-label="Map of the archipelago"><defs><pattern id="mapgrid${large?'l':''}" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#ffffff10" stroke-width=".6"/></pattern></defs><rect width="300" height="185" rx="9" fill="#204d50"/><rect width="300" height="185" fill="url(#mapgrid${large?'l':''})"/>${state.routes.filter(r=>r.active).map(r=>{const a=all.find(i=>i.id===r.from)!,b=all.find(i=>i.id===r.to)!;return `<path d="M${px(a.x)} ${pz(a.z)}L${px(b.x)} ${pz(b.z)}" stroke="#edc484" stroke-width="1" stroke-dasharray="3 4"/>`;}).join('')}${all.map(i=>`<g class="map-island" role="button" tabindex="0" aria-label="${esc(i.discovered?i.name:'Uncharted island')}" data-action="map-focus" data-id="${i.id}"><ellipse cx="${px(i.x)}" cy="${pz(i.z)}" rx="${i.radius*.75+4}" ry="${i.radius*.45+3}" fill="${i.discovered?i.settled?'#87a581':i.npc?'#c0ae7d':'#788e70':'#446769'}" stroke="${i.id===selectedIsland?'#f5d99a':'#b2c6ab44'}" stroke-width="${i.id===selectedIsland?2:1}" transform="rotate(-18 ${px(i.x)} ${pz(i.z)})"/>${i.discovered?`<circle cx="${px(i.x)}" cy="${pz(i.z)}" r="2" fill="${i.settled?'#f5d99a':'#e6e7dc'}"/>`:`<text x="${px(i.x)}" y="${pz(i.z)+3}" fill="#ccd7ce" text-anchor="middle" font-size="10">?</text>`}${large?`<text x="${px(i.x)}" y="${pz(i.z)+i.radius*.45+15}" fill="#e9e4d1" text-anchor="middle" font-size="7">${esc(i.discovered?i.name:'Uncharted')}</text>`:''}</g>`).join('')}<text x="282" y="20" fill="#d9e3d4" font-size="9" text-anchor="middle">N</text><path d="m282 24-3 9 3-2 3 2z" fill="#d9e3d4"/></svg>`;
}
function renderMinimap(){setMarkup('#minimap',mapSvg());}
function refresh(){renderHud(true);if(activePanel)renderModal();}
let modalReturnFocus:HTMLElement|null=null;
function backgroundInert(value:boolean){document.querySelectorAll<HTMLElement>('#app > :not(#modal):not(#toasts):not(#import-file)').forEach(element=>element.inert=value);}
function openPanel(panel:string){if(!activePanel)modalReturnFocus=document.activeElement as HTMLElement;activePanel=panel;renderModal();$('#modal').hidden=false;backgroundInert(true);document.querySelectorAll<HTMLElement>('.rail [data-panel]').forEach(button=>button.classList.toggle('active',button.dataset.panel===panel));window.requestAnimationFrame(()=>$('#modal').querySelector<HTMLButtonElement>('.modal-close,button')?.focus());audio.play('select');}
function closePanel(){activePanel=null;$('#modal').hidden=true;backgroundInert(false);document.querySelectorAll<HTMLElement>('.rail [data-panel]').forEach(button=>button.classList.toggle('active',button.dataset.panel==='colony'));modalReturnFocus?.focus();}
function focusConfirmation(){queueMicrotask(()=>$('#modal').querySelector<HTMLButtonElement>('button')?.focus());}
const panelHeader=(eyebrow:string,title:string,subtitle='')=>`<div class="modal-heading"><span class="eyebrow">${eyebrow}</span><h2>${title}</h2>${subtitle?`<p>${subtitle}</p>`:''}</div>`;
const empty=(title:string,description:string,action='')=>`<div class="empty-state">${icon('anchor',35)}<h3>${title}</h3><p>${description}</p>${action}</div>`;
function renderModal(){
 const island=currentIsland(),stats=getIslandStats(state,island.id);let content='';
 if(activePanel==='colony')content=`${panelHeader('ISLAND OVERVIEW',esc(island.name),'A good settlement is more than the sum of its buildings.')}<div class="metric-grid"><div><small>Population</small><strong>${stats.population}</strong></div><div><small>Happiness</small><strong>${fmt(stats.happiness)}%</strong></div><div><small>Workforce assigned</small><strong>${stats.employed} / ${stats.workers}</strong></div><div><small>Food in storage</small><strong>${fmt(stats.food)}</strong></div></div><div class="section-label">BUILDINGS <span>${island.buildings.length}</span></div><div class="building-list">${island.buildings.map(b=>`<button class="building-row" data-action="inspect" data-id="${b.id}"><span class="list-art">${buildingArt(b.type,BUILDINGS[b.type].color)}</span><span><strong>${esc(BUILDINGS[b.type].name)}</strong><small>${esc(b.status||'Ready')} · ${BUILDINGS[b.type].workers} workers</small></span><span class="status-tag ${b.enabled?'':'muted'}">${b.enabled?'Operating':'Paused'}</span>${icon('chevron',16)}</button>`).join('')||empty('A new beginning','Establish a settlement to start building here.')}</div>`;
 if(activePanel==='building'){
 const building=island.buildings.find(b=>b.id===selectedBuilding);
 if(!building){closePanel();return;}const def=BUILDINGS[building.type];
 content=`<div class="building-detail-art">${buildingArt(def.id,def.color)}</div>${panelHeader('BUILDING DETAILS',esc(def.name),esc(def.description))}<div class="metric-grid"><div><small>Workforce</small><strong>${def.workers}</strong></div><div><small>Production cycle</small><strong>${def.duration}s</strong></div><div><small>Condition</small><strong>${building.enabled?'Active':'Paused'}</strong></div></div><div class="callout">${icon('chart')}<span>${esc(building.status||'Ready to work')}</span></div>${def.input||def.output?`<div class="recipe"><div><span class="eyebrow">INPUT PER CYCLE</span><div class="cost">${costHtml(def.input||{})||'<span>Natural resources</span>'}</div></div>${icon('arrow')}<div><span class="eyebrow">OUTPUT PER CYCLE</span><div class="cost">${costHtml(def.output||{})||'<span>Island services</span>'}</div></div></div>`:''}<div class="progress-track"><i style="width:${Math.min(100,building.progress*100)}%"></i></div><div class="button-row"><button class="primary" data-action="toggle-building" data-id="${building.id}">${icon(building.enabled?'pause':'play',16)}${building.enabled?'Pause production':'Resume production'}</button><button class="secondary danger" data-action="confirm-demolish" data-id="${building.id}">Demolish</button></div>`;
 }
 if(activePanel==='economy')content=`${panelHeader('THE ISLAND ECONOMY','Every resource has a story',`Inventory on ${esc(island.name)}. Supplies stay on their island until a ship carries them elsewhere.`)}<div class="metric-grid"><div><small>Shared treasury</small><strong>${fmt(state.gold)}<small> coins</small></strong></div><div><small>Shared knowledge</small><strong>${fmt(state.knowledge)}</strong></div><div><small>Storage capacity</small><strong>${fmt(stats.capacity)}</strong></div></div><div class="resource-grid">${RESOURCES.map(r=>{const producers=island.buildings.filter(b=>BUILDINGS[b.type].output?.[r]);return `<div class="inventory-card"><span class="resource-icon" style="color:${RESOURCE_META[r].color}">${icon(r,25)}</span><div><span>${esc(resourceName(r))}</span><strong>${fmt(island.inventory[r])}</strong><small>${producers.length?producers.length+' production building'+(producers.length>1?'s':''):'No local production'}</small></div></div>`;}).join('')}</div><div class="callout">${icon('people')}<span>Homes provide workers. Food, markets, and tea improve happiness. Warehouses add storage. Inspect a building to see why it is waiting.</span></div>`;
 if(activePanel==='atlas')content=`${panelHeader('CHART YOUR OWN COURSE','The Emerald Reach','A scattered world, waiting to be connected. Select an island to visit its shore.')}<div class="atlas-map">${mapSvg(true)}</div><div class="island-list">${state.islands.map(i=>`<div class="atlas-row"><span class="biome-icon ${i.biome}">${icon(i.npc?'anchor':i.discovered?'leaf':'compass',22)}</span><div><strong>${esc(i.discovered?i.name:'Uncharted island')}</strong><small>${i.discovered?esc(i.biome)+' · '+(i.npc?'Independent trading port':i.settled?'Your settlement':'Available to settle'):'Send an expedition to reveal this shore'}</small></div><button class="secondary small" data-action="${i.discovered?'visit':'explore'}" data-id="${i.id}">${i.discovered?'Visit':'Explore'} ${icon('arrow',14)}</button></div>`).join('')}</div><div class="callout">${icon('compass')}<span>Explore islands for coins; research navigation to expand. A new settlement needs provisions and building materials from your home harbor.</span></div>`;
 if(activePanel==='fleet'){
 const ports=state.islands.filter(i=>i.discovered&&(i.settled||i.npc)),available=state.ships;
 content=`${panelHeader('MARITIME AFFAIRS','A world connected by water','Build ships at a shipyard and assign them to automatic two-way trade routes.')}<div class="section-label">YOUR FLEET <span>${state.ships.length} vessels</span></div>${state.ships.length?`<div class="ship-list">${state.ships.map(s=>`<div class="ship-row"><span class="ship-emblem">${icon('ship',30)}</span><div><strong>${esc(s.name)}</strong><small>${esc(s.status)} · ${fmt(Object.values(s.cargo).reduce((a,b)=>a+b,0))}/${s.capacity} cargo</small></div><span class="status-tag">${s.routeId?'On route':'Available'}</span></div>`).join('')}</div>`:empty('The sea is calling','Research shipbuilding, place a shipyard on the coast, then commission your first ship.')}<button class="secondary" data-action="build-ship">${icon('plus',16)}Commission ship at ${esc(island.name)}</button><div class="section-label">TRADE ROUTES <span>${state.routes.length}</span></div>${state.routes.map(r=>`<div class="route-row"><div><strong>${esc(state.islands.find(i=>i.id===r.from)?.name)} ${icon('arrow',14)} ${esc(state.islands.find(i=>i.id===r.to)?.name)}</strong><small>${r.amount} ${resourceName(r.resource)} outbound${r.returnResource?' · '+resourceName(r.returnResource)+' return':''} · ${r.trips} deliveries</small></div><button class="secondary small" data-action="toggle-route" data-id="${r.id}">${r.active?'Pause':'Resume'}</button></div>`).join('')||'<p class="muted-text">No routes yet. Your first connection starts below.</p>'}<details class="route-form" ${available.length?'open':''}><summary>Create or update a trade route ${icon('plus',16)}</summary><div class="form-grid"><label>Ship<select id="route-ship">${available.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('')||'<option value="">No available ships</option>'}</select></label><label>Cargo quantity<input id="route-amount" type="number" min="1" max="60" value="20"/></label><label>Origin<select id="route-from">${ports.filter(i=>!i.npc).map(i=>`<option value="${i.id}" ${i.id===selectedIsland?'selected':''}>${esc(i.name)}</option>`).join('')}</select></label><label>Destination<select id="route-to">${ports.map(i=>`<option value="${i.id}" ${i.id!==selectedIsland&&i.npc?'selected':''}>${esc(i.name)}</option>`).join('')}</select></label><label>Outbound cargo<select id="route-resource">${RESOURCES.map(r=>`<option value="${r}">${resourceName(r)}</option>`).join('')}</select></label><label>Return cargo<select id="route-return"><option value="">Return empty</option>${RESOURCES.map(r=>`<option value="${r}">${resourceName(r)}</option>`).join('')}</select></label></div><button class="primary" data-action="create-route" ${!available.length?'disabled':''}>Establish route ${icon('arrow',16)}</button></details><div class="section-label">INDEPENDENT MARKETS</div><div class="button-row">${state.islands.filter(i=>i.npc&&i.discovered).map(i=>`<button class="secondary" data-action="market" data-id="${i.id}">${icon('anchor',16)}${esc(i.name)}</button>`).join('')||'<p class="muted-text">Explore to discover trading partners.</p>'}</div>`;
 }
 if(activePanel==='market')content=`${panelHeader('INDEPENDENT TRADING PORT',esc(island.name),'Purchase supplies for your home harbor or sell surplus cargo. Prices are per unit.')}<div class="treasury-strip">${icon('coin',20)}<strong>${fmt(state.gold)} coins available</strong></div><div class="market-table"><div class="market-table-head"><span>Commodity</span><span>Buy / sell</span><span>Trade 10 units</span></div>${RESOURCES.map(r=>`<div class="market-row"><span>${icon(r,20)}${resourceName(r)}</span><span>${(RESOURCE_META[r].price*(state.researched.includes('commerce')?1.1:1.25)).toFixed(2)} / ${(RESOURCE_META[r].price*.7).toFixed(2)}</span><div><button class="secondary small" data-action="trade" data-resource="${r}" data-side="buy">Buy 10</button><button class="secondary small" data-action="trade" data-resource="${r}" data-side="sell">Sell 10</button></div></div>`).join('')}</div><p class="muted-text">Direct market purchases use the home harbor inventory. Ship routes move cargo automatically and charge for NPC purchases.</p>`;
 if(activePanel==='research')content=`${panelHeader('IDEAS THAT CARRY YOU FURTHER','The next horizon','Knowledge grows with your settlement. Schools accelerate discovery.')}<div class="treasury-strip">${icon('research',20)}<strong>${fmt(state.knowledge)} knowledge available</strong><span>${state.researched.length} / ${TECHNOLOGIES.length} discovered</span></div><div class="research-grid">${TECHNOLOGIES.map((tech,index)=>{const done=state.researched.includes(tech.id),blocked=tech.requires.some(id=>!state.researched.includes(id));return `<article class="research-card ${done?'researched':''}"><div class="research-top"><span>${icon(done?'check':blocked?'lock':index%3===0?'ship':index%3===1?'tools':'research',23)}</span><small>${String(index+1).padStart(2,'0')}</small></div><h3>${esc(tech.name)}</h3><p>${esc(tech.description)}</p>${tech.requires.length?`<small class="prerequisite">Requires ${tech.requires.map(id=>esc(TECHNOLOGIES.find(t=>t.id===id)?.name||id)).join(', ')}</small>`:''}<button class="${done?'secondary':'primary'} small" data-action="research" data-id="${tech.id}" ${done||blocked||state.knowledge<tech.cost?'disabled':''}>${done?'Discovered':`${icon('research',14)} ${tech.cost} · Research`}</button></article>`;}).join('')}</div>`;
 if(activePanel==='objectives'||activePanel==='victory')content=`${panelHeader(state.victory?'THE ARCHIPELAGO IS YOURS':'THE TIDEBOUND CHRONICLES',state.victory?'A legacy between the tides':'From a harbor to a home',state.victory?'You have brought the Emerald Reach together. Continue in sandbox mode and make these islands your own.':'Complete these milestones to unite your archipelago. Progress is shared across your settlements.')}<div class="objective-list">${getObjectives(state).map((o,index)=>`<div class="objective-row ${o.complete?'complete':''}"><span class="objective-number">${o.complete?icon('check',22):String(index+1).padStart(2,'0')}</span><div><h3>${esc(o.title)}</h3><p>${esc(o.description)}</p><div class="progress-track"><i style="width:${Math.min(100,o.current/Math.max(1,o.target)*100)}%"></i></div></div><strong>${fmt(o.current)}<small> / ${o.target}</small></strong></div>`).join('')}</div><button class="primary" data-action="close">${state.victory?'Continue your story':'Return to the islands'} ${icon('arrow',16)}</button>`;
 if(activePanel==='journal')content=`${panelHeader('THE CAPTAIN’S JOURNAL','Notes from the shoreline','Discoveries, small victories, and the occasional change in the weather.')}<div class="event-list">${state.events.map(e=>`<article class="event-card"><span>${icon(e.type==='storm'?'wind':'flag',22)}</span><div><h3>${esc(e.title)}</h3><p>${esc(e.description)}</p><small>${Math.ceil(e.remaining)} simulation seconds remaining</small></div></article>`).join('')}</div><div class="journal">${state.log.map(log=>`<div class="journal-entry ${log.tone}"><span>DAY ${Math.floor(log.time/120)+1}</span><p>${esc(log.text)}</p></div>`).join('')||empty('A fresh page','Your story will fill these pages as you build and explore.')}</div>`;
 if(activePanel==='help')content=`${panelHeader('WELCOME ABOARD','A home between the tides','Build thoughtfully. Follow the currents. Let a little island become something extraordinary.')}<div class="help-steps">${[['home','Make room for your people','Build cottages for workers, fisheries and farms for food. Every production building needs a free workforce.'],['wood','Build a working economy','Lumberyards and quarries supply construction. Research industry to turn wood into planks, stone into bricks, and iron into tools.'],['compass','Look beyond your island','Open Explore to chart new islands. Research navigation, stock your home harbor, and establish another settlement.'],['ship','Connect the shores','Research shipbuilding and build a coastal shipyard. Commission a ship and create a route in Fleet. Cargo has physical storage and capacity limits.'],['research','Leave your mark','Schools create knowledge. Research the full technology tree, grow your population and trade network, and build a monument to unite the islands.']].map(([i,t,d],index)=>`<div class="help-step"><span>${icon(i,24)}</span><div><small>0${index+1}</small><h3>${t}</h3><p>${d}</p></div></div>`).join('')}</div><div class="controls-grid"><span><kbd>Click</kbd> Select / place</span><span><kbd>Right drag</kbd> Orbit</span><span><kbd>Scroll</kbd> Zoom</span><span><kbd>Space</kbd> Pause / resume</span><span><kbd>R</kbd> Rotate</span><span><kbd>H</kbd> Home island</span><span><kbd>B</kbd> Construction dock</span><span><kbd>Esc</kbd> Cancel / close</span></div><div class="callout">${icon('save')}<span>Your game autosaves every 30 seconds. Manual saves and export/import are in Settings. Time continues while management panels are open; use Space before opening them if you want to plan quietly.</span></div><button class="primary" data-action="close">Find your sea legs ${icon('arrow',16)}</button>`;
 if(activePanel==='settings')content=`${panelHeader('MAKE YOURSELF AT HOME','Settings & saved voyages','Your world stays on this device. Export a save to take it with you.')}<div class="settings-section"><h3>Sound & atmosphere</h3><label class="range-label">Ocean & ambient music <input type="range" min="0" max="100" value="${state.settings.music*100}" data-setting="music"/><span>${Math.round(state.settings.music*100)}%</span></label><label class="range-label">Sound effects <input type="range" min="0" max="100" value="${state.settings.effects*100}" data-setting="effects"/><span>${Math.round(state.settings.effects*100)}%</span></label><label class="check-label"><input type="checkbox" data-setting="shadows" ${state.settings.shadows?'checked':''}/>Soft shadows</label><label class="check-label"><input type="checkbox" data-setting="reducedMotion" ${state.settings.reducedMotion?'checked':''}/>Reduce decorative motion</label></div><div class="settings-section"><h3>Your voyages</h3><button class="primary" data-action="voyage-library">Open voyage library</button><p>Save named checkpoints, add learning notes, and manage earlier experiments. The library pauses the simulation.</p><div class="save-slot"><span>${icon('save',22)}</span><div><strong>Captain’s save</strong><small>${saveDate('manual')}</small></div><button class="secondary small" data-action="save">Save</button><button class="secondary small" data-action="load" data-slot="manual" ${hasSave('manual')?'':'disabled'}>Load</button></div><div class="save-slot"><span>${icon('rotate',22)}</span><div><strong>Automatic save</strong><small>${saveDate('autosave')}</small></div><button class="secondary small" data-action="load" data-slot="autosave" ${hasSave('autosave')?'':'disabled'}>Load</button></div><div class="button-row"><button class="secondary" data-action="export">${icon('download',16)}Export save</button><button class="secondary" data-action="import">${icon('upload',16)}Import save</button></div></div><div class="settings-section"><h3>A new beginning</h3><label>World seed<input id="world-seed" maxlength="80" value="${esc(state.seed)}" placeholder="Name your next voyage"/></label><button class="secondary danger" data-action="confirm-new">Start a new voyage</button><small class="muted-text">A new voyage replaces the active world and autosave. Your manual save is kept.</small></div><div class="about-game"><span>TIDEBOUND · v1.0</span><span>${Math.round(fps)} FPS · ${state.islands.length} islands · ${state.islands.reduce((n,i)=>n+i.buildings.length,0)} buildings</span><a href="/progress.html" target="_blank" rel="noopener">Build progress ${icon('arrow',12)}</a></div>`;
 $('#modal').innerHTML=`<section class="modal-sheet ${activePanel==='atlas'?'atlas-sheet':''}" role="dialog" aria-modal="true" aria-label="${esc(activePanel||'Game panel')}"><button class="modal-close icon-button" data-action="close" aria-label="Close panel">${icon('close')}</button>${content}</section>`;
}
function hasSave(slot:Slot){return !!slots[slot];}
function saveDate(slot:Slot){return slots[slot] ? new Date(slots[slot]!.savedAt).toLocaleString() : repository ? 'No voyage saved yet' : 'Storage unavailable';}
function save(slot:Slot='manual',silent=false):Promise<boolean>{
 if(switching)return Promise.resolve(false);
 const raw=serializeGame(state), capturedGeneration=generation, sequence=++saveSequence;
 $('#save-status').textContent='Saving voyage…';
 return enqueue(async()=>{
  if(capturedGeneration!==generation)return false;
  if(blockedSlots.has(slot)){
   if(sequence===saveSequence)$('#save-status').textContent='Save needs review';
   if(!silent)toast('This save slot needs review. Load its stored version or save a separate checkpoint in the voyage library.','warning');
   return false;
  }
  try{
   if(!repository)throw new Error('Local storage is unavailable. Export your voyage from Settings.');
   const saved=await repository.saveSlot(slot,slots[slot]?.revision??0,raw);
   slots[slot]=saved;
   if(sequence===saveSequence)$('#save-status').textContent=slot==='manual'?'Voyage saved':'Autosaved just now';
   if(!silent&&sequence===saveSequence){toast('Your voyage has been saved.','good');if(activePanel==='settings')renderModal();}
   return true;
  }catch(error){
   if(error instanceof VoyageError&&error.code==='conflict')blockedSlots.add(slot);
   if(sequence===saveSequence)$('#save-status').textContent='Save needs attention';
   toast(error instanceof Error?error.message:'Unable to save. Export your voyage to keep it safe.','warning');
   return false;
  }
 });
}
async function switchVoyage(next:GameState, source?:{voyage:Voyage}){
 if(switching)throw new Error('A voyage is already loading. Please wait.');
 switching=true;
 saveSequence++;$('#save-status').textContent='Loading voyage…';
 try{
  await enqueue(async()=>{
   if(!repository)throw new Error('Local storage is unavailable. Export your current voyage before reloading.');
   // Replacing the active world requires a committed autosave first.
   if(source?.voyage.kind==='autosave'){
    slots.autosave=source.voyage;
   }else{
    const saved=await repository.saveSlot('autosave',slots.autosave?.revision??0,serializeGame(next));
    slots.autosave=saved;
   }
   if(source&&(source.voyage.kind==='manual'||source.voyage.kind==='autosave')){
    slots[source.voyage.kind]=source.voyage;blockedSlots.delete(source.voyage.kind);
   }
   blockedSlots.delete('autosave');
   generation++;loadState(next);lastAutosave=performance.now();
   $('#save-status').textContent='Loaded saved voyage';
  });
 }catch(error){$('#save-status').textContent='Load needs attention';throw error;}
 finally{switching=false;}
}
function loadState(next:GameState){state=next;accumulator=0;previous=performance.now();document.documentElement.classList.toggle('reduced-motion',state.settings.reducedMotion);selectedIsland=state.islands.find(i=>i.settled&&!i.npc)!.id;selectedBuilding=null;placement=null;world.setPlacement(null);$('#placement-hint').hidden=true;victoryShown=state.victory;world.update(state,0);world.focusIsland(selectedIsland);audio.update(state);closePanel();refresh();}
function goHome(){selectedIsland=state.islands.find(i=>i.settled&&!i.npc)!.id;world.focusIsland(selectedIsland);renderHud(true);}
let newSeed='', pendingImport='';
let pendingSlot:Slot='manual';
document.addEventListener('click',async event=>{
 const target=(event.target as Element).closest<HTMLElement>('[data-action]');if(!target||target.matches(':disabled'))return;
 audio.start(state);const action=target.dataset.action!,id=target.dataset.id!;
 if(switching)return;
 if(action==='voyage-library'){state.speed=0;closePanel();renderHud();void library.open();return;}
 if(action==='home'){goHome();return;}
 if(action==='panel'){openPanel(target.dataset.panel!);return;}
 if(action==='close'){closePanel();return;}
 if(action==='category'){category=target.dataset.category!;renderBuild();return;}
 if(action==='build'){const type=target.dataset.type as BuildingType,def=BUILDINGS[type];if(def.unlock&&!state.researched.includes(def.unlock)){toast(`Discover ${TECHNOLOGIES.find(t=>t.id===def.unlock)?.name||def.unlock} in Research to unlock this building.`,'warning');return;}choosePlacement(type);return;}
 if(action==='cancel-build'){choosePlacement(null);return;}
 if(action==='toggle-dock'){$('.build-dock').classList.toggle('collapsed');return;}
 if(action==='rotate'){world.rotate(1);return;}
 if(action==='zoom-in'||action==='zoom-out'){world.zoom(action==='zoom-in'?1:-1);return;}
 if(action==='pause'){if(state.speed){previousSpeed=state.speed;state.speed=0;}else state.speed=previousSpeed;renderHud();return;}
 if(action==='speed'){state.speed=Number(target.dataset.speed) as 1|2|4;previousSpeed=state.speed;renderHud();return;}
 if(action==='save'){save();return;}
 if(action==='load'){
  pendingSlot=target.dataset.slot as Slot;activePanel='load-confirm';
  $('#modal').innerHTML=`<section class="modal-sheet compact" role="dialog" aria-modal="true" aria-label="Load saved voyage">${panelHeader('RETURN TO A SAVED WORLD','Replace the active voyage?','Unsaved active progress will be replaced. Cancel and save a separate checkpoint first if you need it.')}<div class="button-row"><button class="primary" data-action="confirm-load">Load saved voyage</button><button class="secondary" data-action="panel" data-panel="settings">Cancel load</button></div></section>`;focusConfirmation();return;
 }
 if(action==='confirm-load'){
  try{if(!repository)throw new Error('Storage is unavailable.');switching=true;const saved=await repository.read(pendingSlot);switching=false;await switchVoyage(saved.state,saved);toast('Welcome back to your islands.','good');}
  catch(error){switching=false;toast(error instanceof Error?error.message:'Unable to open this save.','warning');}return;
 }
 if(action==='export'){const blob=new Blob([serializeGame(state)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`tidebound-${state.seed.replace(/[^a-z0-9_-]/gi,'-')}-day-${Math.floor(state.time/120)+1}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('Your voyage is ready to keep.','good');return;}
 if(action==='import'){$('#import-file').click();return;}
 if(action==='confirm-new'){activePanel='new-confirm';newSeed=$<HTMLInputElement>('#world-seed').value.trim()||'TIDEBOUND';$('#modal').innerHTML=`<section class="modal-sheet compact" role="dialog" aria-modal="true" aria-label="Start new voyage">${panelHeader('A NEW BEGINNING','Set sail again?','This replaces your active world and autosave. Your manual save will remain available.')}<div class="button-row"><button class="primary" data-action="new-game">Begin new voyage</button><button class="secondary" data-action="panel" data-panel="settings">Keep this voyage</button></div></section>`;focusConfirmation();return;}
 if(action==='new-game'){try{await switchVoyage(newGame(newSeed));toast('A new horizon. A new beginning.','good');}catch(error){toast(error instanceof Error?error.message:'Unable to start voyage.','warning');}return;}
 if(action==='confirm-import'){try{await switchVoyage(parseSave(pendingImport));pendingImport='';toast('Your voyage has arrived safely.','good');}catch(error){toast(error instanceof Error?error.message:'Unable to import voyage.','warning');}return;}
 if(action==='visit'||action==='map-focus'){selectedIsland=id;closePanel();world.focusIsland(id);renderHud(true);return;}
 if(action==='explore'){feedback(exploreIsland(state,id));refresh();return;}
 if(action==='settle'){feedback(settleIsland(state,id));refresh();return;}
 if(action==='market'){selectedIsland=id;openPanel('market');return;}
 if(action==='inspect'){selectedBuilding=id;openPanel('building');return;}
 if(action==='toggle-building'){const b=currentIsland().buildings.find(b=>b.id===id);if(b){b.enabled=!b.enabled;refresh();}return;}
 if(action==='confirm-demolish'){activePanel='demolish-confirm';$('#modal').innerHTML=`<section class="modal-sheet compact" role="dialog" aria-modal="true" aria-label="Demolish building">${panelHeader('MAKE ROOM FOR SOMETHING NEW','Demolish this building?','Production and services from this building will stop. Some construction materials are recovered.')}<div class="button-row"><button class="primary" data-action="demolish" data-id="${id}">Demolish building</button><button class="secondary" data-action="panel" data-panel="building">Keep building</button></div></section>`;focusConfirmation();return;}
 if(action==='demolish'){const result=removeBuilding(state,selectedIsland,id);feedback(result);if(result.ok)closePanel();refresh();return;}
 if(action==='research'){feedback(research(state,id));refresh();return;}
 if(action==='build-ship'){feedback(buildShip(state,selectedIsland));refresh();return;}
 if(action==='create-route'){const value=(selector:string)=>$<HTMLInputElement>(selector).value;feedback(createRoute(state,value('#route-ship'),value('#route-from'),value('#route-to'),value('#route-resource') as Resource,Number(value('#route-amount')),(value('#route-return')||null) as Resource|null));refresh();return;}
 if(action==='toggle-route'){const route=state.routes.find(r=>r.id===id);if(route){route.active=!route.active;toast(route.active?'Trade route resumed.':'Trade route paused.');refresh();}return;}
 if(action==='trade'){feedback(trade(state,state.islands.find(i=>i.settled&&!i.npc)!.id,target.dataset.resource as Resource,10,target.dataset.side as 'buy'|'sell'));refresh();return;}
});
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal'))closePanel();});
document.addEventListener('input',event=>{const input=event.target as HTMLInputElement,key=input.dataset.setting;if(key==='music'||key==='effects'){state.settings[key]=Number(input.value)/100;if(input.nextElementSibling)input.nextElementSibling.textContent=input.value+'%';audio.start(state);audio.update(state);}else if(key==='shadows'||key==='reducedMotion'){state.settings[key]=input.checked;document.documentElement.classList.toggle('reduced-motion',state.settings.reducedMotion);}});
$('#import-file').addEventListener('change',async event=>{
 const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return;
 try{
  if(file.size>5_000_000)throw new Error('This save is too large. Please choose a Tidebound JSON export under 5 MB.');
  const raw=await file.text();const imported=parseSave(raw);pendingImport=raw;
  openPanel('import-confirm');
  $('#modal').innerHTML=`<section class="modal-sheet compact" role="dialog" aria-modal="true" aria-label="Import saved voyage">${panelHeader('A VOYAGE FROM ANOTHER SHORE','Replace the active voyage?',`World ${esc(imported.seed)}, day ${Math.floor(imported.time/120)+1}. Confirm to replace your active world and automatic save. Save a separate checkpoint first if you need your current progress.`)}<div class="button-row"><button class="primary" data-action="confirm-import">Import this voyage</button><button class="secondary" data-action="panel" data-panel="settings">Cancel import</button></div></section>`;focusConfirmation();
 }catch(error){toast(error instanceof Error?error.message:'This save could not be imported.','warning');}finally{input.value='';}
});
document.addEventListener('keydown',event=>{
 if(library.isOpen||switching)return;
 if((event.key==='Enter'||event.key===' ')&&(event.target as HTMLElement).matches('.map-island')){event.preventDefault();(event.target as HTMLElement).dispatchEvent(new MouseEvent('click',{bubbles:true}));return;}
 if(event.key==='Tab'&&activePanel){const focusable=Array.from($('#modal').querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,select,summary,a[href]'));if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}return;}
 if(event.key==='Escape'){if(activePanel)closePanel();else if(placement)choosePlacement(null);return;}
 if((event.target as HTMLElement).matches('input,select,textarea')||activePanel)return;
 if(event.key===' '){event.preventDefault();$('#pause-button').click();}
 if(event.key.toLowerCase()==='b')$('.build-dock').classList.toggle('collapsed');
 if(event.key.toLowerCase()==='r')world.rotate(1);
 if(event.key.toLowerCase()==='h')goHome();
 if(event.key==='+'||event.key==='=')world.zoom(1);if(event.key==='-')world.zoom(-1);
});
// Do not claim that asynchronous storage can finish during page teardown.
window.addEventListener('beforeunload',event=>{if(switching){event.preventDefault();}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)save('autosave',true);});
document.documentElement.classList.toggle('reduced-motion',state.settings.reducedMotion);
renderBuild();renderHud(true);
if(recoveryMessage)toast(recoveryMessage,'warning');
let previous=performance.now(),accumulator=0;
function frame(now:number){
 const delta=Math.min((now-previous)/1000,.15);previous=now;
 if(!document.hidden&&!switching){accumulator+=delta*state.speed;while(accumulator>=.25){tick(state,.25);accumulator-=.25;}world.update(state,delta);}
 frames++;if(now-frameClock>=1000){fps=frames*1000/(now-frameClock);frames=0;frameClock=now;}
 if(now-lastUI>800){renderHud();lastUI=now;}
 if(now-lastPanelRefresh>2500&&activePanel&&['colony','building','economy','research','journal','objectives','victory'].includes(activePanel)){
  const scroll=$('.modal-sheet').scrollTop,focused=document.activeElement as HTMLElement,action=focused?.dataset.action,id=focused?.dataset.id;
  renderModal();$('.modal-sheet').scrollTop=scroll;
  if(action){const match=$('#modal').querySelector<HTMLElement>(`[data-action="${CSS.escape(action)}"]${id?`[data-id="${CSS.escape(id)}"]`:''}`);match?.focus({preventScroll:true});}
  lastPanelRefresh=now;
 }
 if(now-lastAutosave>30000){save('autosave',true);lastAutosave=now;}
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

}
void start().catch(error => { console.error(error); const app=document.querySelector('#app'); if(app)app.textContent='Tidebound could not start. Check WebGL2 support and reload. Existing saves were not cleared.'; });
