export const RESOURCES = ['wood','stone','fish','grain','planks','bricks','iron','tools','cloth','tea'] as const;
export type Resource = typeof RESOURCES[number];
export type Inventory = Record<Resource, number>;
export type Biome = 'temperate' | 'tropical' | 'volcanic';
export type BuildingType = 'cottage'|'lumberyard'|'quarry'|'fishery'|'farm'|'warehouse'|'sawmill'|'brickworks'|'ironmine'|'toolsmith'|'weaver'|'teahouse'|'market'|'school'|'shipyard'|'lighthouse'|'harbor'|'monument';
export interface Tile { x:number; z:number; height:number; kind:'grass'|'sand'|'rock'; }
export interface Building { id:string; type:BuildingType; x:number; z:number; enabled:boolean; progress:number; status:string; }
export interface Island { id:string; name:string; biome:Biome; x:number; z:number; radius:number; tiles:Tile[]; discovered:boolean; settled:boolean; npc:boolean; inventory:Inventory; buildings:Building[]; }
export interface BuildingDef { id:BuildingType; name:string; category:'homes'|'production'|'maritime'|'civic'; description:string; cost:Partial<Inventory>; gold:number; workers:number; duration:number; input?:Partial<Inventory>; output?:Partial<Inventory>; unlock?:string; coastal?:boolean; color:string; }
export interface Technology { id:string; name:string; description:string; cost:number; requires:string[]; }
export interface Ship { id:string; name:string; home:string; x:number; z:number; cargo:Inventory; capacity:number; routeId:string|null; status:string; }
export interface TradeRoute { id:string; shipId:string; from:string; to:string; resource:Resource; amount:number; returnResource:Resource|null; leg:'outbound'|'return'; progress:number; active:boolean; trips:number; }
export interface GameEvent { id:string; type:'storm'|'festival'|'drought'|'windfall'; title:string; description:string; remaining:number; }
export interface LogEntry { id:number; time:number; text:string; tone:'info'|'good'|'warning'; }
export interface GameState { version:1; seed:string; time:number; speed:0|1|2|4; gold:number; knowledge:number; islands:Island[]; ships:Ship[]; routes:TradeRoute[]; researched:string[]; events:GameEvent[]; log:LogEntry[]; nextId:number; nextEvent:number; victory:boolean; tutorialStep:number; settings:{ music:number; effects:number; reducedMotion:boolean; shadows:boolean }; }
export interface ActionResult { ok:boolean; message:string; }
export interface IslandStats { population:number; workers:number; employed:number; happiness:number; capacity:number; food:number; foodRate:number; }
export interface Objective { id:string; title:string; description:string; current:number; target:number; complete:boolean; }
