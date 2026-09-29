import type { GameState } from './types';
export class AudioBus {
 private context:AudioContext|null=null; private ambience:GainNode|null=null; private effects:GainNode|null=null; private started=false;
 start(state:GameState){
  if(this.started){ void this.context?.resume(); return; }
  try{
   this.context=new AudioContext(); this.started=true;
   this.ambience=this.context.createGain(); this.ambience.connect(this.context.destination);
   this.effects=this.context.createGain(); this.effects.connect(this.context.destination);
   const buffer=this.context.createBuffer(1,this.context.sampleRate*4,this.context.sampleRate); const data=buffer.getChannelData(0);
   let smooth=0; for(let i=0;i<data.length;i++){ smooth=(smooth+0.018*(Math.random()*2-1))/1.018; data[i]=smooth*3; }
   const source=this.context.createBufferSource(); source.buffer=buffer;source.loop=true;
   const filter=this.context.createBiquadFilter();filter.type='lowpass';filter.frequency.value=600; source.connect(filter);filter.connect(this.ambience);source.start();
   [130.81,196,261.63,329.63].forEach((frequency,index)=>{const oscillator=this.context!.createOscillator();const gain=this.context!.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;gain.gain.value=0.012;oscillator.connect(gain);gain.connect(this.ambience!);const lfo=this.context!.createOscillator();lfo.frequency.value=0.04+index*0.013;const depth=this.context!.createGain();depth.gain.value=0.008;lfo.connect(depth);depth.connect(gain.gain);lfo.start();oscillator.start();});
   this.update(state);
  }catch{this.started=false;}
 }
 update(state:GameState){if(!this.context)return;this.ambience?.gain.setTargetAtTime(state.settings.music*0.8,this.context.currentTime,.4);this.effects?.gain.setTargetAtTime(state.settings.effects*.2,this.context.currentTime,.1);}
 play(kind:'build'|'select'|'success'|'error'='select'){
  if(!this.context||!this.effects)return; const now=this.context.currentTime;
  const notes=kind==='success'?[523.25,659.25,783.99]:kind==='build'?[330,440]:kind==='error'?[180]:[660];
  notes.forEach((frequency,index)=>{const osc=this.context!.createOscillator(),gain=this.context!.createGain();osc.type=kind==='error'?'triangle':'sine';osc.frequency.value=frequency;const time=now+index*.085;gain.gain.setValueAtTime(0,time);gain.gain.linearRampToValueAtTime(.3,time+.008);gain.gain.exponentialRampToValueAtTime(.001,time+.22);osc.connect(gain);gain.connect(this.effects!);osc.start(time);osc.stop(time+.25);});
 }
}
