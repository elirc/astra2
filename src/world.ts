import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingType, GameState, Island } from './types';

type Callbacks = { onTile:(islandId:string,x:number,z:number)=>void; onIsland:(id:string)=>void; onBuilding:(islandId:string,buildingId:string)=>void };
type IslandScene = { group:THREE.Group; nature:THREE.Group; buildings:THREE.Group; key:string; terrainKey:string; tiles:Island['tiles']; island:Island };
const UP = new THREE.Vector3(0,1,0);
const LAND_Y = .68;
const palette = { plaster:0xf2e4c2, roof:0xc47345, darkRoof:0x536964, timber:0x785e42, stone:0xadb4a2, sand:0xe5d5a4, leaf:0x4e7950, leafLight:0x7b994d };

function seeded(seed:string) { let n=2166136261; for(const c of seed)n=Math.imul(n^c.charCodeAt(0),16777619); return ()=>{ n+=0x6D2B79F5; let t=n; t=Math.imul(t^t>>>15,t|1); t^=t+Math.imul(t^t>>>7,t|61); return ((t^t>>>14)>>>0)/4294967296; }; }
const materials = new Map<string,THREE.MeshStandardMaterial>();
let liveWorlds=0;
function mat(color:number|string, roughness=.86) { const key=String(color)+roughness; let m=materials.get(key); if(!m){m=new THREE.MeshStandardMaterial({color,roughness,flatShading:true});materials.set(key,m);}return m; }
function mesh(geometry:THREE.BufferGeometry,color:number|string,parent:THREE.Object3D,x=0,y=0,z=0) { const m=new THREE.Mesh(geometry,mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m; }
function box(parent:THREE.Object3D,w:number,h:number,d:number,color:number|string,x=0,y=h/2,z=0){return mesh(new THREE.BoxGeometry(w,h,d),color,parent,x,y,z);}
function cyl(parent:THREE.Object3D,rt:number,rb:number,h:number,color:number|string,x=0,y=h/2,z=0,sides=8){return mesh(new THREE.CylinderGeometry(rt,rb,h,sides),color,parent,x,y,z);}
function roof(parent:THREE.Object3D,w:number,h:number,d:number,color:number|string,y:number){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-w/2,0,-d/2,w/2,0,-d/2,0,h,-d/2,-w/2,0,d/2,0,h,d/2,w/2,0,d/2,-w/2,0,-d/2,0,h,-d/2,0,h,d/2,-w/2,0,-d/2,0,h,d/2,-w/2,0,d/2,w/2,0,-d/2,w/2,0,d/2,0,h,d/2,w/2,0,-d/2,0,h,d/2,0,h,-d/2],3));g.setIndex([0,2,1,3,5,4,6,8,7,9,11,10,12,14,13,15,17,16]);g.computeVertexNormals();return mesh(g,color,parent,0,y,0);}
function terrainKey(island:Island){return `${island.biome}:${island.x}:${island.z}:${island.radius}:${island.settled}:${island.npc}`;}
function cottage(parent:THREE.Group,color=palette.roof,scale=1){const g=new THREE.Group();g.scale.setScalar(scale);parent.add(g);box(g,1.22,.9,1.13,palette.plaster);roof(g,1.52,.6,1.4,color,.9);box(g,.21,.43,.04,0x665345,0,.215,.58);for(const x of [-.4,.4]){box(g,.22,.23,.035,0x537e85,x,.52,.59);box(g,.26,.035,.06,palette.timber,x,.39,.6);}box(g,.21,.52,.22,palette.stone,.4,1.2,-.28);return g;}

/** Procedural, asset-free world renderer. Simulation remains entirely outside Three.js. */
export class WorldView {
  private scene=new THREE.Scene();
  private camera:THREE.OrthographicCamera;
  private renderer:THREE.WebGLRenderer;
  private controls:OrbitControls;
  private islands=new Map<string,IslandScene>();
  private ships=new Map<string,THREE.Group>();
  private callbacks:Callbacks;
  private container:HTMLElement;
  private state:GameState|null=null;
  private raycaster=new THREE.Raycaster();
  private pointer=new THREE.Vector2();
  private water:THREE.Mesh;
  private sun:THREE.DirectionalLight;
  private ambient:THREE.HemisphereLight;
  private placement:BuildingType|null=null;
  private valid?: (id:string,x:number,z:number)=>boolean;
  private ghost=new THREE.Group();
  private grid=new THREE.Group();
  private hover: {island:Island;x:number;z:number}|null=null;
  private down={x:0,y:0};
  private resizeObserver:ResizeObserver;
  private elapsed=0;
  private focused='';
  private moveTarget:THREE.Vector3|null=null;
  private birds:THREE.Group[]=[];
  private clouds:THREE.Group[]=[];
  private flags:THREE.Mesh[]=[];
  private disposed=false;
  private worldSeed:string|null=null;
  private rain:THREE.LineSegments|null=null;

  constructor(container:HTMLElement, callbacks:Callbacks){
    this.container=container;this.callbacks=callbacks;
    const aspect=Math.max(1,container.clientWidth)/Math.max(1,container.clientHeight);
    this.camera=new THREE.OrthographicCamera(-31*aspect,31*aspect,31,-31,.1,500);
    this.camera.position.set(38,47,47);
    this.scene.background=new THREE.Color(0x397f86);
    this.scene.fog=new THREE.Fog(0x72a6a6,105,270);
    this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    liveWorlds++;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.65));
    this.renderer.setSize(container.clientWidth,container.clientHeight);
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate=false;
    this.renderer.shadowMap.needsUpdate=true;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.28;
    this.renderer.domElement.setAttribute('aria-label','Interactive three-dimensional archipelago. Right drag to rotate; scroll to zoom; click an island or building.');
    this.renderer.domElement.style.touchAction='none';
    container.appendChild(this.renderer.domElement);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=true;this.controls.dampingFactor=.075;
    this.controls.minZoom=.35;this.controls.maxZoom=3.6;
    this.controls.minPolarAngle=.3;this.controls.maxPolarAngle=1.12;
    this.controls.maxDistance=150;this.controls.target.set(0,0,0);
    this.controls.mouseButtons={LEFT:null as unknown as THREE.MOUSE,MIDDLE:THREE.MOUSE.PAN,RIGHT:THREE.MOUSE.ROTATE};
    this.controls.touches={ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_ROTATE};
    this.ambient=new THREE.HemisphereLight(0xe8f3de,0x365650,2.2);this.scene.add(this.ambient);
    this.sun=new THREE.DirectionalLight(0xffebc9,3.0);this.sun.position.set(-25,55,25);this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(1024,1024);Object.assign(this.sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40,near:1,far:150});this.sun.shadow.bias=-.0005;this.sun.shadow.normalBias=.04;this.sun.shadow.radius=2;this.scene.add(this.sun);this.scene.add(this.sun.target);
    const waterMaterial=new THREE.ShaderMaterial({uniforms:{uTime:{value:0},uStorm:{value:0},uDay:{value:.86}},vertexShader:`varying vec3 vWorld; void main(){vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,fragmentShader:`precision highp float; varying vec3 vWorld; uniform float uTime; uniform float uStorm; uniform float uDay; void main(){vec2 p=vWorld.xz;float broad=sin(p.x*.031+p.y*.023)*.5+.5;vec3 c=mix(vec3(.105,.31,.335),vec3(.16,.405,.413),broad);float a=sin(p.x*1.3+p.y*.85+uTime*.42);float b=sin(p.x*.83-p.y*.7-uTime*.27);float crest=smoothstep(.94,1.,a*b)*.075;float swell=sin(p.x*.15+p.y*.1+uTime*.25)*.018;c+=crest+swell;c=mix(c,c*.75,uStorm*.65);c*=.66+.34*uDay;gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>}`});
    this.water=new THREE.Mesh(new THREE.PlaneGeometry(1600,1600),waterMaterial);this.water.rotation.x=-Math.PI/2;this.water.position.y=-.07;this.scene.add(this.water);
    this.ghost.visible=false;this.scene.add(this.ghost);this.scene.add(this.grid);
    this.makeAtmosphere();
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);
    this.renderer.domElement.addEventListener('pointerdown',this.onDown);
    this.renderer.domElement.addEventListener('pointermove',this.onMove);
    this.renderer.domElement.addEventListener('pointerup',this.onUp);
    this.renderer.domElement.addEventListener('pointerleave',this.onLeave);
    this.renderer.domElement.addEventListener('contextmenu',this.onContext);
    this.controls.update();
  }

  private resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;const half=26;this.camera.left=-half*w/h;this.camera.right=half*w/h;this.camera.top=half;this.camera.bottom=-half;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h);}
  private onContext=(e:Event)=>e.preventDefault();
  private onDown=(e:PointerEvent)=>{this.down={x:e.clientX,y:e.clientY};};
  private onLeave=()=>{this.hover=null;this.ghost.visible=false;};
  private onMove=(e:PointerEvent)=>{this.setPointer(e);this.hover=this.pickTile();this.updateGhost();this.renderer.domElement.style.cursor=this.placement?(this.hover?'crosshair':'default'):(this.hover?'pointer':'grab');};
  private onUp=(e:PointerEvent)=>{
    if(e.button!==0||Math.hypot(e.clientX-this.down.x,e.clientY-this.down.y)>7)return;
    this.setPointer(e);
    if(!this.placement){
      const intersection=this.raycaster.intersectObjects([...this.islands.values()].map(info=>info.buildings),true)[0];
      let object:THREE.Object3D|null=intersection?.object??null;
      while(object){if(object.userData.buildingId){this.callbacks.onBuilding(object.userData.islandId,object.userData.buildingId);return;}object=object.parent;}
    }
    const hit=this.pickTile();if(!hit)return;
    if(this.placement){this.callbacks.onTile(hit.island.id,hit.x,hit.z);return;}
    const building=hit.island.buildings.find(b=>b.x===hit.x&&b.z===hit.z);
    if(building)this.callbacks.onBuilding(hit.island.id,building.id);else this.callbacks.onIsland(hit.island.id);
  };
  private setPointer(e:PointerEvent){const r=this.renderer.domElement.getBoundingClientRect();this.pointer.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);}
  private pickTile(){if(!this.state)return null;const at=new THREE.Vector3();if(!this.raycaster.ray.intersectPlane(new THREE.Plane(UP,-LAND_Y),at))return null;for(const island of this.state.islands){if(!island.discovered)continue;const x=Math.round((at.x-island.x)/2),z=Math.round((at.z-island.z)/2);if(island.tiles.some(t=>t.x===x&&t.z===z))return {island,x,z};}return null;}

  setPlacement(type:BuildingType|null,valid?:(id:string,x:number,z:number)=>boolean){
    this.placement=type;this.valid=valid;this.clearGroup(this.ghost);this.clearGroup(this.grid);
    if(type){
      const g=this.makeBuilding(type);this.batchStaticGeometry(g);const ghostMaterial=new THREE.MeshStandardMaterial({color:0xb7e7b8,transparent:true,opacity:.65,depthWrite:false});
      const shared=new Set(materials.values()),replaced=new Set<THREE.Material>();
      g.traverse(o=>{if(o instanceof THREE.Mesh){for(const m of Array.isArray(o.material)?o.material:[o.material])if(!shared.has(m as THREE.MeshStandardMaterial))replaced.add(m);o.material=ghostMaterial;o.castShadow=false;}if(o instanceof THREE.Light)o.intensity=0;});
      for(const material of replaced)material.dispose();
      this.ghost.add(g);
      const plane=new THREE.Mesh(new THREE.PlaneGeometry(1.94,1.94),new THREE.MeshBasicMaterial({color:0xb7e7b8,transparent:true,opacity:.28,side:THREE.DoubleSide,depthWrite:false}));plane.rotation.x=-Math.PI/2;plane.position.y=.025;this.ghost.add(plane);this.rebuildGrid();
    }
    this.updateGhost();
  }
  private rebuildGrid(){this.clearGroup(this.grid);if(!this.placement||!this.state)return;const lines:number[]=[];for(const island of this.state.islands){if(!island.settled)continue;for(const t of island.tiles){const x=island.x+t.x*2,z=island.z+t.z*2,y=LAND_Y+.026;lines.push(x-1,y,z-1,x+1,y,z-1,x+1,y,z-1,x+1,y,z+1,x+1,y,z+1,x-1,y,z+1,x-1,y,z+1,x-1,y,z-1);}}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));this.grid.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0xdce9bf,transparent:true,opacity:.2,depthWrite:false})));}
  private updateGhost(){this.ghost.visible=!!this.placement&&!!this.hover;if(!this.hover||!this.placement)return;const h=this.hover;this.ghost.position.set(h.island.x+h.x*2,LAND_Y+.03,h.island.z+h.z*2);this.ghost.rotation.y=['harbor','fishery','shipyard'].includes(this.placement)?Math.atan2(h.x,h.z):0;const good=this.valid?.(h.island.id,h.x,h.z)??true;this.ghost.traverse(o=>{if(o instanceof THREE.Mesh){const m=o.material as THREE.MeshStandardMaterial;m.color.set(good?0xa8e9a3:0xeb7967);}});}

  focusIsland(id:string){const info=this.islands.get(id);if(!info)return;this.focused=id;this.moveTarget=new THREE.Vector3(info.island.x,0,info.island.z);}
  rotate(direction:number){const offset=this.camera.position.clone().sub(this.controls.target);offset.applyAxisAngle(UP,direction*Math.PI/4);this.camera.position.copy(this.controls.target).add(offset);this.controls.update();}
  zoom(direction:number){this.camera.zoom=THREE.MathUtils.clamp(this.camera.zoom*(direction>0?1.2:1/1.2),.35,3.6);this.camera.updateProjectionMatrix();}
  resetCamera(){const island=this.islands.get(this.focused)?.island??this.state?.islands[0];const x=island?.x??0,z=island?.z??0;this.controls.target.set(x,0,z);this.camera.position.set(x+38,47,z+47);this.camera.zoom=1;this.camera.updateProjectionMatrix();this.controls.update();}

  update(state:GameState,deltaSeconds:number){
    if(this.disposed)return;
    if(this.worldSeed!==state.seed){for(const info of this.islands.values()){this.clearGroup(info.group);this.scene.remove(info.group);}this.islands.clear();for(const ship of this.ships.values()){this.clearGroup(ship);this.scene.remove(ship);}this.ships.clear();this.focused='';this.worldSeed=state.seed;this.flags=[];}
    if(this.state!==state){this.hover=null;this.ghost.visible=false;}this.state=state;this.elapsed+=Math.min(deltaSeconds,.08)*(state.settings.reducedMotion?0:1);
    const active=new Set(state.islands.filter(i=>i.discovered).map(i=>i.id));
    for(const [id,info]of this.islands)if(!active.has(id)){this.clearGroup(info.group);this.scene.remove(info.group);this.islands.delete(id);}
    for(const island of state.islands){if(!island.discovered)continue;let info=this.islands.get(island.id);if(info&&(info.terrainKey!==terrainKey(island)||info.tiles!==island.tiles)){this.clearGroup(info.group);this.scene.remove(info.group);this.islands.delete(island.id);info=undefined;}if(!info){info=this.makeIsland(island);this.islands.set(island.id,info);this.scene.add(info.group);if(!this.focused){this.focused=island.id;this.resetCamera();}if(this.placement)this.rebuildGrid();}info.island=island;const key=island.buildings.map(b=>b.id+':'+b.type+':'+b.x+':'+b.z).join('|');if(info.key!==key){info.key=key;this.clearGroup(info.buildings);for(const building of island.buildings){const g=this.makeBuilding(building.type);g.position.set(building.x*2,LAND_Y,building.z*2);if(['harbor','fishery','shipyard'].includes(building.type))g.rotation.y=Math.atan2(building.x,building.z);g.userData={buildingId:building.id,islandId:island.id};this.batchStaticGeometry(g);info.buildings.add(g);}this.makeNature(info);this.batchStaticGeometry(info.nature);this.renderer.shadowMap.needsUpdate=true;}}
    const shipIds=new Set(state.ships.map(s=>s.id));for(const [id,g]of this.ships)if(!shipIds.has(id)){this.scene.remove(g);this.clearGroup(g);this.ships.delete(id);}
    for(const ship of state.ships){let g=this.ships.get(ship.id);if(!g){g=this.makeShip();this.batchStaticGeometry(g);g.traverse(object=>{if(object instanceof THREE.Mesh)object.castShadow=false;});this.ships.set(ship.id,g);this.scene.add(g);g.position.set(ship.x,.15,ship.z);}const dx=ship.x-g.position.x,dz=ship.z-g.position.z;if(Math.hypot(dx,dz)>.02)g.rotation.y=THREE.MathUtils.lerp(g.rotation.y,Math.atan2(dx,dz),.07);g.position.set(ship.x,.18+Math.sin(this.elapsed*1.7+ship.id.length)*.055,ship.z);g.rotation.z=Math.sin(this.elapsed*1.4+ship.id.length)*.025;}
    const storm=state.events.some(e=>e.type==='storm')?1:0;
    const wm=this.water.material as THREE.ShaderMaterial;wm.uniforms.uTime.value=this.elapsed;wm.uniforms.uStorm.value=THREE.MathUtils.lerp(wm.uniforms.uStorm.value,storm,.015);
    // Match the HUD's 120-second calendar: dusk at 85, night 95–115, then dawn.
    const clock=((state.time%120)+120)%120;
    const day=clock<70?.86+.14*Math.sin(clock/70*Math.PI):clock<95?.86*(1-THREE.MathUtils.smoothstep(clock,70,95)):clock<115?0:THREE.MathUtils.smoothstep(clock,115,120)*.86;
    wm.uniforms.uDay.value=day;this.sun.intensity=.45+day*2.8-storm*.3;this.ambient.intensity=.85+day*1.4-storm*.12;this.sun.color.setRGB(1,.76+day*.18,.54+day*.31);
    if(this.rain){const material=this.rain.material as THREE.LineBasicMaterial;material.opacity=THREE.MathUtils.lerp(material.opacity,storm*.35,.025);this.rain.visible=material.opacity>.005;this.rain.position.set(this.controls.target.x,0,this.controls.target.z);if(this.rain.visible&&!state.settings.reducedMotion){const p=this.rain.geometry.getAttribute('position');for(let i=0;i<p.count;i+=2){let y=p.getY(i)-deltaSeconds*16;if(y<0)y=35;p.setY(i,y);p.setY(i+1,y-1.2);}p.needsUpdate=true;}}
    if(this.renderer.shadowMap.enabled!==state.settings.shadows){this.renderer.shadowMap.enabled=state.settings.shadows;this.renderer.shadowMap.needsUpdate=true;}
    for(let i=0;i<this.birds.length;i++){const b=this.birds[i],a=this.elapsed*.065+i*1.9;b.position.set(Math.cos(a)*22,7+Math.sin(a*2+i)*1.2,Math.sin(a)*16);b.rotation.y=-a;for(let j=0;j<b.children.length;j++)b.children[j].rotation.z=(j===0?-1:1)*(.15+Math.sin(this.elapsed*5+i)*.23);}
    for(let i=0;i<this.clouds.length;i++){const c=this.clouds[i];c.position.x=c.userData.origin+Math.sin(this.elapsed*.006+i)*8;}
    for(const f of this.flags)f.rotation.y=Math.sin(this.elapsed*2.2+f.position.y)*.13;
    if(this.moveTarget){const diff=this.moveTarget.clone().sub(this.controls.target).multiplyScalar(.08);this.controls.target.add(diff);this.camera.position.add(diff);this.sun.position.set(this.controls.target.x-25,55,this.controls.target.z+25);this.sun.target.position.copy(this.controls.target);this.renderer.shadowMap.needsUpdate=true;if(diff.length()<.015)this.moveTarget=null;}
    if(this.placement&&this.hover)this.updateGhost();this.controls.update();this.renderer.render(this.scene,this.camera);
  }

  private makeIsland(island:Island):IslandScene {
    const group=new THREE.Group();group.position.set(island.x,0,island.z);const rand=seeded(island.id+'coast');
    const points:THREE.Vector2[]=[];const count=64;
    for(let i=0;i<count;i++){const a=i/count*Math.PI*2;let radius=0;for(const tile of island.tiles){const angle=Math.atan2(tile.z,tile.x);const d=Math.abs(Math.atan2(Math.sin(angle-a),Math.cos(angle-a)));if(d<.16)radius=Math.max(radius,Math.hypot(tile.x,tile.z)*2+1.1);}if(radius<2)radius=island.radius;points.push(new THREE.Vector2(Math.cos(a)*radius,Math.sin(a)*radius));}
    const surface=(scale:number,y:number,color:number,depth:number)=>{const shape=new THREE.Shape(points.map(p=>new THREE.Vector2(p.x*scale,-p.y*scale)));const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:1});geo.rotateX(-Math.PI/2);const m=mesh(geo,color,group,0,y,0);m.receiveShadow=true;return m;};
    surface(1.06,.06,palette.sand,.18);surface(1,LAND_Y-.25,island.biome==='volcanic'?0x76846a:island.biome==='tropical'?0x8d9d55:0x91a166,.25);
    // Broad submerged sand shelves create clear turquoise shallows around each coast.
    for(let i=5;i>=1;i--){const shape=new THREE.Shape(points.map(p=>new THREE.Vector2(p.x*(1.05+i*.032),-p.y*(1.05+i*.032))));const geo=new THREE.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:i%2===0?0x61b3ab:0x70bfb0,transparent:true,opacity:.1+i*.019,depthWrite:false}));m.position.y=-.045+(6-i)*.004;group.add(m);}
    const edgePts=points.map(p=>new THREE.Vector3(p.x*1.065,.26,p.y*1.065));edgePts.push(edgePts[0].clone());const foam=new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePts),new THREE.LineBasicMaterial({color:0xf3efce,transparent:true,opacity:.49}));group.add(foam);
    const nature=new THREE.Group(),buildings=new THREE.Group();group.add(nature,buildings);
    // A few geological landmarks provide a silhouette without obscuring the buildable center.
    const sorted=[...island.tiles].sort((a,b)=>(a.z+a.x*.3)-(b.z+b.x*.3));
    for(let i=0;i<Math.min(island.npc?3:2,sorted.length);i++){const tile=sorted[i*3];if(!tile)continue;const rock=mesh(new THREE.DodecahedronGeometry(1.8+rand()*1.6,0),island.biome==='volcanic'?0x586663:0x8e9984,group,tile.x*1.6,1.15,tile.z*1.65);rock.scale.set(1,.65+rand()*.5,.8);rock.rotation.set(rand(),rand(),rand());}
    // Settlement paths use low-key, warm gravel.
    if(island.settled){box(group,Math.min(12,island.radius*2),.025,.43,0xc7b98b,0,LAND_Y+.013,1);box(group,.44,.028,Math.min(9,island.radius*1.5),0xc7b98b,-1,LAND_Y+.015,1.5);}
    const info={group,nature,buildings,key:'~',terrainKey:terrainKey(island),tiles:island.tiles,island};return info;
  }

  private makeNature(info:IslandScene){
    this.clearGroup(info.nature);const island=info.island,random=seeded(island.id+'trees');
    const trunks:THREE.Matrix4[]=[],tops:THREE.Matrix4[]=[],topColors:THREE.Color[]=[],rocks:THREE.Matrix4[]=[];const dummy=new THREE.Object3D();
    for(const tile of island.tiles){const occupied=island.buildings.some(b=>Math.abs(b.x-tile.x)<1.05&&Math.abs(b.z-tile.z)<1.05);const r=random();if(occupied||tile.kind==='sand'||(island.settled&&Math.abs(tile.z)<1.6)||r>.57)continue;
      const x=tile.x*2+(random()-.5)*.85,z=tile.z*2+(random()-.5)*.85,scale=.65+random()*.75;
      if(tile.kind==='rock'||random()<.15){dummy.position.set(x,LAND_Y+.2,z);dummy.rotation.set(random(),random(),random());dummy.scale.set(.35+random()*.6,.35+random()*.55,.4+random()*.4);dummy.updateMatrix();rocks.push(dummy.matrix.clone());continue;}
      dummy.rotation.set(0,random()*6.28,0);dummy.position.set(x,LAND_Y+scale*.55,z);dummy.scale.set(scale*.13,scale*1.1,scale*.13);dummy.updateMatrix();trunks.push(dummy.matrix.clone());
      dummy.position.y=LAND_Y+scale*1.35;dummy.scale.set(scale*.8,scale*(island.biome==='tropical'?.63:1.06),scale*.8);dummy.updateMatrix();tops.push(dummy.matrix.clone());topColors.push(new THREE.Color().setHex(random()>.5?0x5c844c:0x3f7050));
      if(island.biome==='tropical'&&random()>.6){const palm=new THREE.Group();palm.position.set(x,LAND_Y,z);cyl(palm,.065,.12,2.1,0x94754e,0,1.05,0,5);for(let i=0;i<5;i++){const leaf=mesh(new THREE.ConeGeometry(.23,1.55,3),0x4f8453,palm,Math.sin(i*1.257)*.45,2.1,Math.cos(i*1.257)*.45);leaf.rotation.set(Math.cos(i*1.257)*1.3,0,Math.sin(i*1.257)*1.3);}info.nature.add(palm);}
    }
    const instance=(geo:THREE.BufferGeometry,color:number,transforms:THREE.Matrix4[],colors?:THREE.Color[])=>{if(!transforms.length){geo.dispose();return;}const m=new THREE.InstancedMesh(geo,mat(color),transforms.length);transforms.forEach((t,i)=>{m.setMatrixAt(i,t);if(colors)m.setColorAt(i,colors[i]);});m.castShadow=true;m.receiveShadow=true;info.nature.add(m);};
    instance(new THREE.CylinderGeometry(.65,1,1,5),palette.timber,trunks);instance(new THREE.IcosahedronGeometry(1,0),0xffffff,tops,topColors);instance(new THREE.DodecahedronGeometry(1,0),0x989e89,rocks);
    // Small flower patches and low bushes add detail at the edge of the settlement.
    const grass:THREE.Matrix4[]=[];for(let i=0;i<island.tiles.length/3;i++){const t=island.tiles[Math.floor(random()*island.tiles.length)];if(island.buildings.some(b=>b.x===t.x&&b.z===t.z))continue;dummy.position.set(t.x*2+(random()-.5)*1.5,LAND_Y+.1,t.z*2+(random()-.5)*1.5);dummy.scale.set(.13+random()*.15,.1+random()*.15,.15);dummy.rotation.set(0,random()*6,0);dummy.updateMatrix();grass.push(dummy.matrix.clone());}instance(new THREE.IcosahedronGeometry(1,0),0xb5b677,grass);
  }

  // Static pieces sharing a material become one draw call. Keep each building's
  // parent group intact so roof raycasts still resolve its original building ID.
  private batchStaticGeometry(group:THREE.Group){
    group.updateWorldMatrix(true,true);
    const inverse=new THREE.Matrix4().copy(group.matrixWorld).invert();
    const animated=new Set(this.flags);
    const buckets=new Map<THREE.Material,{meshes:THREE.Mesh[];geometries:THREE.BufferGeometry[]}>();
    group.traverse(object=>{
      if(!(object instanceof THREE.Mesh)||object instanceof THREE.InstancedMesh||Array.isArray(object.material)||object.material.transparent||animated.has(object))return;
      let bucket=buckets.get(object.material);if(!bucket){bucket={meshes:[],geometries:[]};buckets.set(object.material,bucket);}
      const geometry=object.geometry.index?object.geometry.toNonIndexed():object.geometry.clone();
      for(const attribute of Object.keys(geometry.attributes))if(attribute!=='position'&&attribute!=='normal')geometry.deleteAttribute(attribute);
      if(!geometry.getAttribute('normal'))geometry.computeVertexNormals();
      geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld));
      bucket.meshes.push(object);bucket.geometries.push(geometry);
    });
    const oldGeometry=new Set<THREE.BufferGeometry>();
    for(const [material,bucket] of buckets){
      if(bucket.meshes.length<2){bucket.geometries.forEach(geometry=>geometry.dispose());continue;}
      const geometry=mergeGeometries(bucket.geometries,false);
      bucket.geometries.forEach(part=>part.dispose());if(!geometry)continue;
      const combined=new THREE.Mesh(geometry,material);
      combined.castShadow=bucket.meshes.some(mesh=>mesh.castShadow);
      combined.receiveShadow=bucket.meshes.some(mesh=>mesh.receiveShadow);
      bucket.meshes.forEach(mesh=>{oldGeometry.add(mesh.geometry);mesh.removeFromParent();});
      group.add(combined);
    }
    oldGeometry.forEach(geometry=>geometry.dispose());
    const empty:THREE.Group[]=[];group.traverse(object=>{if(object instanceof THREE.Group&&object!==group&&!object.children.length)empty.push(object);});empty.forEach(object=>object.removeFromParent());
  }

  private makeBuilding(type:BuildingType){
    const g=new THREE.Group();box(g,1.78,.08,1.72,0xb8b29a,0,.04,0);
    switch(type){
      case 'cottage':cottage(g);break;
      case 'lumberyard':{cottage(g,palette.darkRoof,.73).position.set(-.35,.04,-.25);for(let i=0;i<5;i++){const log=cyl(g,.12,.12,.9,palette.timber,.3+i%2*.24,.2+Math.floor(i/2)*.19,.44);log.rotation.x=Math.PI/2;}break;}
      case 'quarry':case 'ironmine':{for(let i=0;i<5;i++){const rock=mesh(new THREE.DodecahedronGeometry(.5,0),type==='ironmine'?0x687879:0xb6b6a3,g,Math.sin(i*2)*.55,.28+Math.floor(i/3)*.3,Math.cos(i*2)*.5);rock.scale.y=.7;}box(g,.8,.8,.22,palette.timber,0,.4,-.4);box(g,.54,.54,.23,0x3f4843,0,.27,-.24);roof(g,1,.28,.7,palette.darkRoof,.8);break;}
      case 'farm':{box(g,1.58,.06,1.58,0x8b7950,0,.1,0);for(let x=-3;x<=3;x++)for(let z=-3;z<=3;z++){cyl(g,.015,.025,.35,0xc0a54f,x*.21,.28,z*.21,3);mesh(new THREE.ConeGeometry(.055,.14,4),0xe5c366,g,x*.21,.48,z*.21);}for(const x of [-.8,.8])box(g,.055,.2,1.7,0xcbb888,x,.2,0);break;}
      case 'fishery':case 'harbor':case 'shipyard':{box(g,1.8,.13,2.25,0xaa895b,0,.15,.35);for(let i=-3;i<=3;i++)box(g,1.78,.03,.035,0x765d41,0,.23,.35+i*.29);for(const x of [-.78,.78])for(const z of [-.5,1.3])cyl(g,.065,.08,.6,0x7d6140,x,.13,z,6);cottage(g,type==='fishery'?0x607e7e:0xbd784d,type==='shipyard'?.76:.62).position.set(0,.23,-.35);if(type==='shipyard'){const boat=this.makeShip(.43);boat.position.set(0,.25,.8);g.add(boat);}else{cyl(g,.14,.14,.26,0x997444,.65,.38,.6);cyl(g,.14,.14,.26,0x997444,.36,.38,.85);}break;}
      case 'warehouse':{box(g,1.5,1,1.38,0xc8bea0);roof(g,1.7,.55,1.63,palette.darkRoof,1);box(g,.68,.7,.035,palette.timber,0,.35,.7);box(g,.04,.7,.055,0xc6b18c,0,.35,.73);for(const x of [-.62,.62])box(g,.07,1,1.42,palette.timber,x,.5,0);break;}
      case 'sawmill':{cottage(g,0x737d69,.95);const wheel=cyl(g,.45,.45,.15,palette.timber,.82,.56,0,12);wheel.rotation.z=Math.PI/2;for(let i=0;i<8;i++){const spoke=box(g,.17,.09,.88,0xc4ac75,.86,.56,0);spoke.rotation.x=i*Math.PI/4;}break;}
      case 'brickworks':case 'toolsmith':{box(g,1.35,.83,1.2,type==='brickworks'?0xbb8462:0xadac98);roof(g,1.56,.43,1.4,0x677576,.83);box(g,.32,1.8,.32,0x927766,.48,.9,-.38);box(g,.4,.4,.04,0x5a5046,0,.24,.62);if(type==='brickworks')for(let i=0;i<5;i++)box(g,.28,.1,.15,0xc18661,-.56+(i%2)*.31,.1+Math.floor(i/2)*.12,.82);break;}
      case 'weaver':{cottage(g,0x6e8591,.95);box(g,1.35,.045,.5,0xf0e5c5,0,.84,.69).rotation.x=.22;for(const x of [-.58,.58])cyl(g,.025,.025,.8,palette.timber,x,.4,.9,5);box(g,.31,.3,.28,0x9d7972,.48,.15,.82);break;}
      case 'teahouse':{cottage(g,0x50776b,.9);roof(g,1.7,.22,1.6,0x547568,.94);cyl(g,.33,.33,.48,palette.timber,-.55,.24,.8);cyl(g,.43,.43,.05,0xcaba92,-.55,.5,.8);cyl(g,.09,.09,.13,0xe5dfbc,-.5,.58,.8);break;}
      case 'market':{for(const x of [-.64,.64])for(const z of [-.57,.57])box(g,.07,1.05,.07,palette.timber,x,.55,z);for(let i=0;i<6;i++){const r=box(g,.24,.07,1.4,i%2?0xe9d7ad:0xc87552,-.6+i*.24,1.12,0);r.rotation.x=.08;}box(g,1.3,.5,.56,palette.timber,0,.25,.4);for(let i=0;i<8;i++)mesh(new THREE.IcosahedronGeometry(.105,0),i%2?0xd5bd5b:0x739a4b,g,-.5+i*.145,.6,.42);break;}
      case 'school':{cottage(g,0x70828c,1.05);const tower=new THREE.Group();tower.position.set(0,0,-.32);box(tower,.43,1.9,.43,palette.plaster);roof(tower,.6,.4,.6,0x70828c,1.9);box(tower,.15,.24,.035,0x597378,0,1.6,.23);g.add(tower);break;}
      case 'lighthouse':{cyl(g,.36,.57,2.6,0xe9e2c9,0,1.35,0,12);cyl(g,.45,.48,.4,0xbe7558,0,1.75,0,12);cyl(g,.53,.53,.13,0x5c6e6c,0,2.7,0,12);cyl(g,.34,.34,.48,0xe9c679,0,3,0,8);mesh(new THREE.ConeGeometry(.57,.38,12),0x607879,g,0,3.43,0);const lamp=new THREE.PointLight(0xffd894,2,9);lamp.position.y=3;g.add(lamp);break;}
      case 'monument':{box(g,1.55,.2,1.55,0xcac7ac,0,.1,0);box(g,1.15,.24,1.15,0xcac7ac,0,.32,0);cyl(g,.38,.54,1.35,0xe1d9b7,0,1.08,0,6);const ring=mesh(new THREE.TorusGeometry(.53,.09,6,24),0xd7b96f,g,0,2,0);ring.rotation.y=.55;mesh(new THREE.OctahedronGeometry(.26),0xe4c678,g,0,2,0);break;}
    }
    if(['harbor','market','school'].includes(type)){cyl(g,.022,.035,2.05,0x785e42,.8,1.05,-.7,5);const flag=box(g,.49,.24,.015,0xeacb75,1.02,1.9,-.7);this.flags.push(flag);}
    return g;
  }

  private makeShip(scale=1){const g=new THREE.Group();g.scale.setScalar(scale);const hull=mesh(new THREE.CylinderGeometry(.48,.34,2.4,6,1),0x745d43,g,0,.23,0);hull.rotation.x=Math.PI/2;hull.scale.z=.63;box(g,.71,.12,1.65,0xc2a878,0,.45,0);box(g,.66,.37,.64,0xe3d6b5,0,.63,-.56);roof(g,.76,.28,.78,0x647775,.8).position.z=-.56;cyl(g,.033,.065,3,0x795c39,0,1.8,.12,7);const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([.04,2.95,.12,.04,1.14,.12,1.05,1.25,.15,.04,2.95,.12,1.05,1.25,.15,.64,2.28,.31],3));geometry.computeVertexNormals();const sail=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0xf4e8c7,side:THREE.DoubleSide,roughness:.9}));sail.castShadow=true;g.add(sail);const sail2=sail.clone();sail2.scale.set(-.75,.85,1);sail2.position.y=.2;g.add(sail2);const wake=new THREE.Mesh(new THREE.PlaneGeometry(.16,3.5),new THREE.MeshBasicMaterial({color:0xc4e5d5,transparent:true,opacity:.24,depthWrite:false}));wake.rotation.x=-Math.PI/2;wake.position.set(0,-.08,-2.1);g.add(wake);return g;}

  private makeAtmosphere(){
    const rainRandom=seeded('rain');const rainPositions:number[]=[];for(let i=0;i<420;i++){const x=(rainRandom()-.5)*85,z=(rainRandom()-.5)*85,y=rainRandom()*35;rainPositions.push(x,y,z,x-.2,y-1.2,z+.08);}const rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute('position',new THREE.Float32BufferAttribute(rainPositions,3));this.rain=new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0xb7d9d6,transparent:true,opacity:0,depthWrite:false}));this.rain.visible=false;this.scene.add(this.rain);
    for(let i=0;i<7;i++){const b=new THREE.Group();for(const s of [-1,1]){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,s*.43,.06,.07,s*.72,-.04,-.04,s*.43,.06,.07,s*.35,.04,-.08,0,0,0],3));geo.computeVertexNormals();const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xf4f0da,side:THREE.DoubleSide}));b.add(m);}this.birds.push(b);this.scene.add(b);}
    const random=seeded('clouds');for(let i=0;i<9;i++){const c=new THREE.Group();c.position.set((random()-.5)*145,18+random()*9,-45-random()*50);c.userData.origin=c.position.x;for(let j=0;j<5;j++){const m=mesh(new THREE.IcosahedronGeometry(2.3,1),0xcbded4,c,j*2.1-4,random()*.65,random());m.scale.set(1.5,.55,1);m.castShadow=false;m.material=new THREE.MeshStandardMaterial({color:0xd6e6da,transparent:true,opacity:.24,depthWrite:false});}this.clouds.push(c);this.scene.add(c);}
  }
  private clearGroup(group:THREE.Object3D){const geometries=new Set<THREE.BufferGeometry>(),ownedMaterials=new Set<THREE.Material>(),objects=new Set<THREE.Object3D>();const shared=new Set(materials.values());group.traverse(o=>{objects.add(o);if(o instanceof THREE.Mesh||o instanceof THREE.Line){geometries.add(o.geometry);const list=Array.isArray(o.material)?o.material:[o.material];for(const m of list)if(!shared.has(m as THREE.MeshStandardMaterial))ownedMaterials.add(m);if(o instanceof THREE.InstancedMesh)o.dispose();}});for(const geometry of geometries)geometry.dispose();for(const material of ownedMaterials)material.dispose();this.flags=this.flags.filter(flag=>!objects.has(flag));group.clear();}
  dispose(){if(this.disposed)return;this.disposed=true;this.resizeObserver.disconnect();this.controls.dispose();const el=this.renderer.domElement;el.removeEventListener('pointerdown',this.onDown);el.removeEventListener('pointermove',this.onMove);el.removeEventListener('pointerup',this.onUp);el.removeEventListener('pointerleave',this.onLeave);el.removeEventListener('contextmenu',this.onContext);this.clearGroup(this.scene);this.sun.shadow.dispose();this.islands.clear();this.ships.clear();this.flags=[];this.birds=[];this.clouds=[];this.state=null;liveWorlds--;if(liveWorlds===0){for(const material of materials.values())material.dispose();materials.clear();}this.renderer.dispose();el.remove();}
}






