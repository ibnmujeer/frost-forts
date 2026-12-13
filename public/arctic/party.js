import {modes,animals,classes,profile,powers,gear,outfits,reactions,display,awards,coop,loot,hostile} from './catalog.js';
import {MAPS,TOOLS,COLORS,isSliding,seriesDone,talent} from './physics.js';
import {enableAudio,openReplay,toggleAudio} from './replay.js';
import {bearIcon,paintIcon} from './render.js';
const $=id=>document.getElementById(id);
function text(id,str){if($(id).textContent!==str)$(id).textContent=str}
function get(k){try{return JSON.parse(localStorage.getItem('ff-'+k))}catch{return null}}
function store(k,v){try{localStorage.setItem('ff-'+k,JSON.stringify(v))}catch{}}
export let look=profile(get('bear')||{});
export let soloOptions={mode:'classic',best:3,events:true};
export function icon(tool){
  const i=Object.keys(animals).indexOf(tool);
  return i<0?'<img alt="" draggable="false" src="/arctic/assets/'+tool+'.webp">':
    '<span class="wild-icon" style="background-position:'+((i%3)*50)+'% '+(Math.floor(i/3)*50)+'%"></span>';
}
export function goal(m){return modes[m.mode][1]+' '+(MAPS[m.map].hint||'')}
export function title(m){
  if(m.winner==='draw')return 'It’s a draw!';
  if(m.winner==='bears')return 'Bears win!';
  if(m.winner==='ice')return 'Ice wins!';
  if(m.winner?.startsWith('seat'))return display(m.players[+m.winner.slice(4)])+' wins!';
  const side=m.winner==='west'?'West Peak':'East Peak';
  return side+(seriesDone(m)?' takes the cup!':' wins!');
}
const show=(id,v)=>$(id).hidden=!v;
function choices(id,options,level){
  $(id).replaceChildren();
  for(const [key,[name,min]] of Object.entries(options)){
    const locked=level!=null&&min>level;
    const op=new Option(name+(locked?' • '+min+' games':''),key);
    op.disabled=locked;$(id).add(op);
  }
}
export function setup({phone,game,player,send,solo,update}){
  let chosen=[],options,local=false,past='',deckRound,autoMotion=false;
  const sound=document.createElement('button');sound.className='header-button audio-switch';sound.type='button';sound.textContent='♪';
  sound.title='Toggle sound';sound.onclick=()=>sound.textContent=toggleAudio()?'Off':'♪';
  if(phone&&toggleAudio())sound.textContent='Off';
  document.querySelector(phone?'.phone-header':'.header-actions').prepend(sound);
  document.addEventListener('pointerdown',()=>enableAudio(),{once:true});
  document.addEventListener('keydown',()=>enableAudio(),{once:true});
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  const parent=phone?$('touch-zone'):$('arena');
  parent.append($('skills'),$('wheel'));
  choices('job',classes);choices('power',powers);
  const describe=()=>{
    text('job-note',classes[$('job').value][1]);text('power-note',powers[$('power').value][1]);
  };
  $('job').onchange=$('power').onchange=describe;
  for(const [k,item] of Object.entries(TOOLS)){
    if(k==='snow')continue;
    const b=document.createElement('button');b.type='button';b.dataset.pick=k;
    b.innerHTML='<span class="card-icon">'+icon(k)+'</span><span>'+item.name+'</span>';
    b.title=item.hint;
    b.onclick=()=>{
      if(chosen.includes(k))chosen=chosen.filter(t=>t!==k);
      else if(chosen.length<3)chosen.push(k);
      else {text('pack-note','Tap a selected animal to free a spot.');return;}
      paintPicks();text('pack-note',item.hint);
    };
    $('pack').append(b);
  }
  function paintPicks(){
    for(const b of $('pack').children)b.setAttribute('aria-pressed',String(chosen.includes(b.dataset.pick)));
    $('equip').disabled=chosen.length!==3;
    text('equip',chosen.length===3?'Save bear':'Pick '+(3-chosen.length)+' more');
  }
  function locker(){
    const n=get('games')||0;
    choices('suit',outfits,n);choices('gear',gear,n);
    text('collection',n+' rounds played • Finish games to unlock styles on this device.');
    for(const k of ['nick','job','power','gear','suit'])$(k).value=look[k];
    chosen=[...look.picks];paintPicks();describe();
    $('portrait').style.backgroundPosition=bearIcon(document.querySelector((phone?'#join-form':'#solo-form')+' input[name=color]:checked')?.value||'coral');
    text('pack-note','Tap a selected animal to swap it out.');
    $('locker').showModal();
  }
  $('join-look').onclick=$('solo-look').onclick=locker;
  $('equip').onclick=()=>{
    look=profile({...Object.fromEntries(['nick','job','power','gear','suit'].map(k=>[k,$(k).value])),picks:chosen});
    store('bear',look);$('locker').close();
    text('join-look',look.nick||'My bear ✓');
  };
  for(const [k,map] of Object.entries(MAPS)){
    $('host-map').add(new Option(map.name,k));
    $('map-vote').add(new Option(map.name,k));
  }
  $('map-vote').add(new Option('Vote for map',''),0);
  function paintModes(){
    for(const b of $('mode-grid').children)b.setAttribute('aria-pressed',String(b.dataset.mode===options.mode));
    text('mode-note',modes[options.mode][1]);show('series',options.mode==='cup');
  }
  for(const [k,[name]] of Object.entries(modes)){
    const b=document.createElement('button');b.textContent=name;b.dataset.mode=k;
    b.onclick=()=>{options.mode=k;paintModes()};$('mode-grid').append(b);
  }
  function settings(single){
    const m=game();local=single;
    options=local?{...soloOptions}:{mode:m.mode,best:m.best,events:m.eventsOn};
    const allow=local||m.phase==='lobby';
    for(const id of ['mode-grid','mode-note','set-game'])show(id,allow);
    show('remote-map',phone&&allow);show('start-remote',phone&&m.phase!=='playing');
    show('remote-back',phone&&!allow);show('remote-qr',phone&&!allow);
    $('surprises').parentElement.hidden=!allow;
    $('surprises').checked=options.events;$('host-map').value=m.map;$('best').value=options.best;
    text('start-remote',m.phase==='result'?'Play again':'Start match');
    text('settings-title',phone?'Host controls':'Game mode');
    text('room-list',phone?m.players.filter(q=>!q.bot).map(q=>display(q)+(q.readyUp?' ✓':'')).join(' • '):'');
    paintModes();if(!allow)show('series',false);
    $('room-settings').showModal();
  }
  $('solo-rules').onclick=()=>settings(true);
  for(const id of ['rules','manage','remote'])$(id).onclick=()=>settings(false);
  function apply(){
    options.events=$('surprises').checked;options.best=+$('best').value;
    if(local){soloOptions={...options};text('solo-rules',modes[options.mode][0]);}
    else if(game().phase==='lobby'){
      send({type:'settings',...options});
      if(phone&&$('host-map').value!==game().map)send({type:'map',map:$('host-map').value});
    }
    $('room-settings').close();
  }
  $('set-game').onclick=apply;
  $('start-remote').onclick=()=>{apply();send({type:'start'});};
  $('remote-back').onclick=()=>{send({type:'lobby'});$('room-settings').close()};
  $('remote-qr').onclick=()=>{send({type:'qr'});$('room-settings').close();};
  $('map-vote').onchange=e=>send({type:'party',vote:e.target.value});
  $('ready-up').onclick=()=>send({type:'party',ready:!player().readyUp});
  let jumped=0;
  function jump(){
    if(!phone||!player()||game().phase!=='lobby'||Date.now()-jumped<1000)return;
    jumped=Date.now();send({type:'party',jump:true});
  }
  $('sled').onclick=async()=>{
    jump();
    try{
      if(!autoMotion&&window.DeviceMotionEvent?.requestPermission)await DeviceMotionEvent.requestPermission();
      autoMotion=true;
    }catch{}
  };
  if(phone)window.addEventListener('devicemotion',e=>{
    const v=e.acceleration||e.accelerationIncludingGravity;
    if(v&&Math.hypot(v.x,v.y,v.z)>21)jump();
  });
  function use(kind,arg){
    if(phone)send({type:'talent',kind,arg});
    else if(solo())talent(game(),player(),kind,arg);
    $('wheel').hidden=true;update();
  }
  for(const kind of ['ultimate','catch','rescue','target'])$(kind).onclick=()=>use(kind==='target'?'mark':kind);
  for(const logo of document.querySelectorAll('.logo, #react')){
    const icon=document.createElement('canvas');
    icon.width=icon.height=96;
    icon.style.cssText='width:24px;height:24px;pointer-events:none;display:block;margin:auto';
    paintIcon(icon,logo.id==='react'?'laugh':'flake');
    logo.replaceChildren(icon);
  }
  $('react').setAttribute('aria-label','Bear reactions');
  $('react').onclick=()=>$('wheel').hidden=!$('wheel').hidden;
  for(const key of Object.keys(reactions)){
    if(key==='jump')continue;
    const b=document.createElement('button');b.title=key;b.setAttribute('aria-label',key);
    const icon=document.createElement('canvas');
    icon.width=icon.height=96;
    icon.style.cssText='width:36px;height:36px;display:block;pointer-events:none';
    paintIcon(icon,key==='heart'?'love':key);
    b.append(icon);
    b.onclick=()=>use('emote',key);
    $('wheel').append(b);
  }
  function podium(){
    const m=game();if(m.phase!=='result')return;
    text('outcome',title(m)+' • '+modes[m.mode][0]);
    $('medals').replaceChildren();
    for(const [name,p,n] of awards(m)){
      const row=document.createElement('div');const who=document.createElement('b');
      who.style.borderColor=COLORS[p.color].hex;
      who.textContent=display(p);row.append(who,document.createTextNode(name+' · '+n+(name==='Sharpshooter'?'%':'')));
      $('medals').append(row);
    }
    $('winners').showModal();
  }
  $('podium').onclick=$('phone-podium').onclick=podium;
  $('replay').onclick=()=>openReplay(game());
  return function refresh(m,p){
    const lobby=m.phase==='lobby',playing=m.phase==='playing',result=m.phase==='result';
    const captain=phone&&p&&p.id===m.captain;
    if(m.phase!==past){
      past=m.phase;
      for(const k of ['highlights','winners','room-settings'])if($(k).open)$(k).close();
      $('wheel').hidden=true;
    }
    if(result&&deckRound!==m.round){
      deckRound=m.round;
      if(get('last')!==m.round&&(p||solo()||!phone)){
        store('games',(get('games')||0)+1);store('last',m.round);
      }
    }
    if(!phone){
      show('rules',lobby);text('rules',modes[m.mode][0]);
      text('goal',goal(m));
      if(result){
        text('result-score',m.mode==='cup'?'Series • '+m.score.join(' – '):coop(m)?'Team damage • '+m.players.reduce((a,b)=>a+b.stats.damage,0):m.mode==='solo8'?'Every bear for itself':$('result-score').textContent);
        text('rematch',m.mode==='cup'&&!seriesDone(m)?'Next round':'Play again');
      }
    }
    show('skills',!!p&&playing&&(p.hp>0||captain));
    if(!p)return;
    if(phone){
      show('phone-party',!playing);$('phone').classList.toggle('waiting',!playing);
      if(!playing){
        text('party-mode-name',result?title(m):modes[m.mode][0]+' • '+MAPS[m.map].name);
        const people=m.players.filter(q=>!q.bot);
        text('party-goal',result?'Round complete':goal(m)+' • '+people.filter(q=>q.readyUp).length+'/'+people.length+' ready');
        for(const k of ['map-vote','sled','ready-up'])show(k,lobby);
        show('manage',captain);show('phone-podium',result);
        text('ready-up',p.readyUp?'Ready ✓':'Ready');
        if(document.activeElement!==$('map-vote'))$('map-vote').value=p.vote;
      }
    }
    if(!playing)return;
    show('remote',captain);
    const can=p.hp>0&&!isSliding(p,m.time)&&m.time>=0&&p.ice<=m.time;
    show('target',m.mode==='solo8');
    if(m.mode==='solo8')text('target','↻ '+display(m.players[p.mark]));
    text('ultimate','⚡ '+(p.charge>=100?powers[p.power][0]:p.charge+'%'));
    $('ultimate').disabled=!can||p.charge<100;
    $('ultimate').classList.toggle('charged',p.charge>=100);
    const wait=3+p.catchAt-m.time;
    show('catch',!coop(m));$('catch').disabled=!can||wait>0;
    text('catch',wait>0?'Catch '+Math.ceil(wait):'Catch');
    show('rescue',can&&m.time-p.rescueAt>=10&&m.players.some(q=>q!==p&&q.hp&&!hostile(m,p,q)&&isSliding(q,m.time)));
    $('react').disabled=p.hp<=0||!!p.emote;
  }
}
