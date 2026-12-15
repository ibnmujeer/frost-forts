import {drawArena,landscape,arenaBackdrop} from './render.js';
import {encodeFrame,decodeFrame} from './frames.js';
import {MAPS} from './physics.js';
import {modes} from './catalog.js';

let ctx, muted=false, beatAt=0;
export function enableAudio(recording=false){
  if(muted&&!recording)return;
  try {
    ctx??=new (window.AudioContext||window.webkitAudioContext)();
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  }catch{}
}
export function toggleAudio(){
  muted=!muted;
  if(!muted){enableAudio();tone(523,.15);}
  return muted;
}
function tone(hz,len,at=0,type='sine',out=ctx?.destination){
  if(!ctx||!out)return;
  const osc=ctx.createOscillator(),gain=ctx.createGain(),start=ctx.currentTime+at;
  osc.type=type;osc.frequency.setValueAtTime(hz,start);
  osc.frequency.exponentialRampToValueAtTime(hz*.86,start+len);
  gain.gain.setValueAtTime(.0001,start);gain.gain.linearRampToValueAtTime(.062,start+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,start+len);
  osc.connect(gain);gain.connect(out);osc.start(start);osc.stop(start+len+.01);
}
let moments={},deficit=[0,0];
let history=[],round,last=-5,highest=0,best=[],serial=0,until=0,ended=false,caption='';
export function observe(m){
  if(m.phase==='lobby')return;
  if(round!==m.round){
    round=m.round;history=[];moments={};deficit=[0,0];last=-5;highest=serial=until=beatAt=0;best=[];ended=false;
  }
  if(ended||m.phase==='playing'&&m.time-last<.064)return;
  if(!muted&&m.time>=beatAt&&m.world.duel){
    beatAt=m.time+.26;tone([147,196,220,294][Math.floor(m.time*4)%4],.23,0,'triangle');
  }
  if(!muted&&m.time<0&&Math.floor(last)!==Math.floor(m.time))tone(530,.14);
  if(m.time<0){last=m.time;return;}
  last=m.time;
  // Only bounded state snapshots. No screen, microphone or camera capture.
  const packet=m.received?m:decodeFrame(JSON.parse(JSON.stringify(encodeFrame(m))));
  if(m.mode!=='solo8'){
    const hp=[0,0];
    m.players.forEach((p,i)=>hp[i>>2]+=p.hp);
    for(let i=0;i<2;i++)deficit[i]=Math.max(deficit[i],hp[1-i]-hp[i]);
  }
  history.push(packet);
  if(history.length>53)history.shift();
  if(m.time<until)best.push(packet);
  for(const item of Object.values(moments)) if(m.time<item.until)item.frames.push(packet);
  if(['combo','avalanche'].includes(m.world.notice?.kind)&&!moments.combo)moments.combo={frames:history.slice(),title:'Team combo!',until:m.time+1.45};
  for(const e of m.events){
    if(e.id<=serial)continue;
    serial=e.id;
    const rank=e.kind==='ko'?200:e.kind==='power'?79:e.kind==='hit'?e.amount:e.kind==='puff'?2:0;
    if(e.kind==='puff'&&!moments.miss)moments.miss={frames:history.slice(),title:'Into the drink!',until:m.time+.8};
    if(rank>highest){
      highest=rank;best=history.slice();until=m.time+.85;
      caption=e.kind==='ko'?'Knockout!':e.kind==='power'?'Power play!':e.kind==='puff'?'Splash!':'Big hit • '+e.amount+' HP';
    }
    if(!muted){
      if(e.kind==='launch')tone(322,.11);
      if(e.kind==='hit')tone(125,.15,0,'triangle');
      if(e.kind==='ko'||e.kind==='power') [392,494,587].forEach((f,i)=>tone(f,.21,i*.08));
    }
  }
  if(m.phase==='result'){
    ended=true;
    if(['west','east'].includes(m.winner)&&deficit[m.winner==='west'?0:1]>240)
      moments.comeback={frames:history.slice(),title:'Comeback win!',until:0};
    if(!muted)[392,523,659,784].forEach((v,i)=>tone(v,.34,i*.13));
  }
}
let running=0,blob,url;
export function openReplay(m){
  const dlg=document.getElementById('highlights');
  const status=dlg.querySelector('p');
  const play=dlg.querySelector('#watch-clip'),save=dlg.querySelector('#save-clip'),share=dlg.querySelector('#share-clip');
  if(!history.length)return;
  const canvas=dlg.querySelector('canvas'),g=canvas.getContext('2d');
  const source=document.createElement('canvas');source.width=1080;source.height=495;
  Object.defineProperties(source,{clientWidth:{value:1080},clientHeight:{value:495}});
  save.hidden=share.hidden=true;
  if(url)URL.revokeObjectURL(url);
  const canRecord=!!(window.MediaRecorder&&canvas.captureStream);
  const clips=[{frames:history.slice(),title:'Final moments'}];
  if(best.length)clips.push({frames:best.slice(),title:caption});
  clips.push(...Object.values(moments));
  const picker=dlg.querySelector('select');
  picker.replaceChildren(...clips.map((clip,i)=>new Option(clip.title,i)));
  enableAudio(true);
  const scene=landscape(m.map);
  dlg.showModal();
  dlg.onclose=()=>{running++;};
  async function run(record){
    const token=++running;
    save.hidden=share.hidden=true;play.disabled=true;
    const clip=clips[+dlg.querySelector('select').value]||clips[0];
    const frames=clip.frames.map(s=>({...s,replay:true}));
    const image=await scene;
    let back;
    if(image){
      back=document.createElement('canvas');
      back.width=1080;back.height=495;
      back.getContext('2d').drawImage(image,...arenaBackdrop(image,m.map),0,0,1080,495);
    }
    if(token!==running)return;
    const cache=frames.at(-1),start=frames[0].time,span=cache.time-start;
    const length=Math.max(3,span*1.45+1.85);
    let rec,stream,audio;
    status.textContent=record?'Preparing your vertical clip…':'Slow motion replay';
    if(record&&canRecord)try{
      enableAudio();
      stream=canvas.captureStream(24);
      if(ctx){
        audio=ctx.createMediaStreamDestination();
        stream.addTrack(audio.stream.getAudioTracks()[0]);
      }
      const mimeType=['video/mp4','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
      rec=new MediaRecorder(stream,mimeType?{mimeType,videoBitsPerSecond:2300000}:undefined);
      const chunks=[];
      rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      rec.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        if(token!==running||!chunks.length)return;
        blob=new File(chunks,'Frost-Forts.'+(rec.mimeType.includes('mp4')?'mp4':'webm'),{type:rec.mimeType.split(';')[0]});
        if(url)URL.revokeObjectURL(url);
        url=URL.createObjectURL(blob);save.href=url;save.download=blob.name;
        save.hidden=false;share.hidden=!navigator.canShare?.({files:[blob]});
        status.textContent='Your clip is ready • '+(blob.size/1e6).toFixed(1)+' MB';
      };
      rec.start();
      if(audio)for(let n=0;n<length*4;n++)tone([262,330,392,523,392,330,294,196][n%8],.18,n*.25,'triangle',audio);
    }catch{stream?.getTracks().forEach(t=>t.stop());rec=null;}
    const began=performance.now();
    let previous=-1,idx=0;
    function next(now){
      const age=(now-began)/1000;
      if(token!==running||age>length){
        if(rec?.state==='recording')rec.stop();
        if(token===running){
          play.disabled=false;
          if(!rec)status.textContent='Replay available • video export unavailable in this browser';
        }
        return;
      }
      requestAnimationFrame(next);
      if(age-previous<.033)return;
      previous=age;
      const pos=start+age/1.45;
      while(idx<frames.length-1&&frames[idx+1].time<=pos)idx++;
      const f=frames[idx];
      const tail=Math.max(0,pos-cache.time);
      const state={...f,phase:'playing',time:f.time+tail};
      drawArena(source,state,now);
      const grad=g.createLinearGradient(0,0,0,960);grad.addColorStop(0,'#081e37');grad.addColorStop(1,'#174465');
      g.fillStyle=grad;g.fillRect(0,0,540,960);
      function text(s,y,size,color='#fff'){
        g.fillStyle=color;g.font='italic 900 '+size+'px Barlow, sans-serif';g.textAlign='center';g.fillText(s,270,y,505);
      }
      text('FROST FORTS',100,76,'#93faef');text(modes[m.mode][0].toUpperCase(),146,32);
      if(back)g.drawImage(back,0,195,540,248);
      g.drawImage(source,0,195,540,248);
      const hit=[...cache.events].reverse().find(e=>['hit','ko','power'].includes(e.kind));
      const x=Math.min(720,Math.max(0,(hit?.x??720)*.75-180));
      const y=Math.min(270,Math.max(0,(hit?.y??390)*.75-115));
      if(back)g.drawImage(back,x/1080*back.width,y/495*back.height,back.width/3,225/495*back.height,0,460,540,338);
      g.drawImage(source,x,y,360,225,0,460,540,338);
      text(clip.title.toUpperCase(),866,49,'#ffda7e');text(MAPS[m.map].name,913,28);
    }
    requestAnimationFrame(next);
  }
  picker.hidden=clips.length===1;
  dlg.querySelector('select').value='0';
  dlg.querySelector('select').onchange=play.onclick=()=>run(true);
  share.onclick=()=>navigator.share({files:[blob],title:'Frost Forts'}).catch(()=>{});
  run(true);
}
