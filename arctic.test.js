import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BEAR_HP, DEFAULT_MAP, MAPS, RECOVERY, isMap, station, talent, seriesDone, STEP, advance, aimPreview, bearTarget, canDuck, canFire,
  createMatch, fire, isSliding, setAim, standing,
} from './public/arctic/physics.js';
import { encodeFrame, decodeFrame } from './public/arctic/frames.js';

function matchForPlayers(map) {
  const match = createMatch([], true, map);
  for (const p of match.players) p.bot = false;
  return match;
}

function hit(match, target, tool = 'snow') {
  const shooter = match.players.find(p => p.team !== target.team);
  match.projectiles.push({
    ...bearTarget(target,match.time), team: shooter.team, owner:shooter.id, tool,
    vx:0, vy:0, age:0, hitBears:[], map:match.map,
  });
  advance(match);
}

test('a splash interrupts the throw and prevents hits until the bear returns', () => {
  const match = matchForPlayers();
  const p = match.players[6];
  assert(fire(match,p,'snow',{power:.8,lift:.3}));
  hit(match,p);
  assert.equal(p.hp,BEAR_HP-20);
  assert(!isSliding(p,match.time));
  assert(p.action);
  hit(match,p,'seal');
  assert.equal(p.hp,BEAR_HP-68);
  assert(isSliding(p,match.time));
  assert(!canDuck(match,p));
  assert(!canFire(match,p,'snow'));
  hit(match,p);
  assert.equal(p.hp,BEAR_HP-68);
  assert.equal(p.action,null);
  while (match.time < RECOVERY+p.hitAt+STEP) advance(match);
  assert(canFire(match,p,'snow'));
  assert.equal(standing(match,'east'),4);
  assert(!match.projectiles.some(shot=>shot.owner===p.id));
});

test('only a final knockout ends the match, with no respawn', () => {
  const match = matchForPlayers();
  for (const p of match.players.slice(0,4)) {
    p.hp = 10;
    assert.equal(match.phase,'playing');
    hit(match,p);
    assert.equal(p.hp,0);
    assert.equal(match.events.at(-1).kind,'ko');
  }
  assert.equal(match.phase,'result');
  assert.equal(match.winner,'east');
  assert.equal(standing(match,'west'),0);
});

test('private previews stay local, joystick coordinates only appear on the TV', () => {
  const m = matchForPlayers();
  m.players.forEach((p,i)=>setAim(m,p,'snow',{power:.51+.01*i,lift:.36}));
  const packet = JSON.parse(JSON.stringify(encodeFrame(m)));
  const phone = decodeFrame(packet);
  assert(phone.players.every(p=>!p.aim.ring && p.aim.lift!==.36));
  const tv = decodeFrame({...packet,rings:[[2,.53,.36],[5,.56,.36]]});
  assert.deepEqual(tv.players.filter(p=>p.aim.ring).map(p=>p.color),[m.players[2].color,m.players[5].color]);
  assert.equal(tv.players[2].aim.power,.53);
});

test('each playable map has its own backdrop and a valid set of ledges', () => {
  for (const [key, map] of Object.entries(MAPS)) {
    assert(isMap(key));
    assert.equal(map.stations.length,4,key);
    if (map.base) assert(isMap(map.base),key);
    const header = readFileSync(new URL('./public/arctic/assets/'+key+'.webp',import.meta.url));
    assert.equal(header.toString('ascii',8,12),'WEBP',key);
  }
  assert(!isMap('christmas'));
  assert.equal(createMatch([],true,'christmas').map, DEFAULT_MAP);
});

test('Pirate Penguins keeps both docks fixed through waves, heavy hits and recovery', () => {
  const m=matchForPlayers('pirate');
  m.eventsOn=false;
  const docks=m.players.map(station);
  for(let tick=0;tick<300;tick++) {
    advance(m);
    assert.deepEqual(m.players.map(station),docks);
  }
  const target=m.players[6];
  for(let i=0;i<2;i++) {
    hit(m,target,'walrus');
    assert(isSliding(target,m.time));
    for(let tick=0;tick<=RECOVERY/STEP;tick++) advance(m);
    assert(!isSliding(target,m.time));
  }
  assert.equal(target.cracks,2);
  assert.deepEqual(m.players.map(station),docks);
  const client=decodeFrame(JSON.parse(JSON.stringify(encodeFrame(m))));
  assert.deepEqual(client.players.map(station),docks);
});

for (const map of Object.keys(MAPS)) test(map+' supports eight simultaneous throws', () => {
  const m = matchForPlayers(map);
  const aim = {power:.68,lift:.44};
  for (const p of m.players) {
    assert(aimPreview(m,p,'snow',aim).points.length>0);
    assert(fire(m,p,'snow',aim));
  }
  for (let i=0;i<21;i++) advance(m);
  const received = decodeFrame(JSON.parse(JSON.stringify(encodeFrame(m))));
  assert.equal(received.map,map);
  assert.equal(received.projectiles.length,8);
  assert.deepEqual(received.projectiles.map(p=>p.owner),m.players.map(p=>p.id));
  assert(received.players.every(p=>p.action.launched));
});


test('24 snowballs in regulation, with no fall before the knockout', () => {
  const match = matchForPlayers();
  const p = match.players[5];
  for (let n=1;n<=24;n++) {
    hit(match,p);
    assert.equal(p.hp,480-20*n);
    assert.equal(isSliding(p,match.time),n===24);
    assert.equal(p.koAt != null,n===24);
  }
  assert.equal(standing(match,'east'),3);
});

test('penguins flinch, heavy walrus hits topple, splash damage stays light', () => {
  const match = matchForPlayers();
  const p = match.players[5];
  hit(match,p,'penguin');
  assert.equal(p.hp,BEAR_HP-37);
  assert.equal(p.hitAt,null);
  hit(match,p,'walrus');
  assert.equal(p.hp,BEAR_HP-87);
  assert(isSliding(p,match.time));
  const nearby = match.players[4];
  assert.equal(nearby.hp,BEAR_HP-26);
  assert.equal(nearby.hitAt,null);
});

test('all four tools can reach every opponent from each ledge on all maps', () => {
  for (const map of Object.keys(MAPS)) {
    const match = matchForPlayers(map);
    for (const player of match.players.slice(0,4)) {
      for (const tool of ['snow','penguin','seal','walrus']) {
        const reached = new Set();
        for (let i=20;i>=5 && reached.size<4;i--) {
          for (let j=0;j<=50 && reached.size<4;j++) {
            const {target} = aimPreview(match,player,tool,{power:i/20,lift:j/50});
            if (target) reached.add(target.slot);
          }
        }
        assert.equal(reached.size,4,[map,player.slot,tool].join(' '));
      }
    }
  }
});

import { modes, animals, awards, profile } from './public/arctic/catalog.js';

test('a timed catch returns a snowball once and enforces the cooldown',()=>{
  const m=matchForPlayers(),p=m.players[4];
  assert(talent(m,p,'catch'));
  hit(m,p);
  assert.equal(p.hp,480);
  assert.equal(p.stats.blocks,1);
  assert(!talent(m,p,'catch'));
  hit(m,p);
  assert.equal(p.hp,460);
  for(let i=0;i<120;i++)advance(m);
  assert(m.players[0].hp<480);
});

test('fractures change ledge position and throwing height, rescues heal but never revive',()=>{
  const m=matchForPlayers(),p=m.players[6],buddy=m.players[5];
  const y=bearTarget(p,0).y;
  hit(m,p,'seal');
  assert(talent(m,buddy,'rescue'));
  assert.equal(p.hp,474);
  assert.equal(buddy.stats.saves,1);
  for(let n=0;n<60;n++)advance(m);
  assert(!isSliding(p,m.time));
  hit(m,p,'seal');
  assert(bearTarget(p,m.time).y>y);
  p.hp=0;
  assert(!talent(m,m.players[7],'rescue'));
});

test('only three equipped animals can be fired, including after frame decoding',()=>{
  const test=profile({nick:'Ice',job:'tank',power:'freeze',picks:['owl','wolf','fox']});
  const m=createMatch([{...test,team:'west',slot:0,color:'rose',id:'abc'}]);
  m.time=10;
  const p=decodeFrame(JSON.parse(JSON.stringify(encodeFrame(m)))).players[0];
  assert.equal(p.hp,600);
  assert.equal(p.nick,'Ice');
  assert(!canFire(m,p,'penguin'));
  assert(canFire(m,p,'fox'));
  assert.equal(profile({picks:['owl','owl','fox']}).picks.length,3);
  for(const k of Object.keys(animals)){
    const round=matchForPlayers();
    round.time=12;
    const player=round.players[0];player.picks=[k,'seal','penguin'];
    assert(fire(round,player,k,{power:.9,lift:.55}));
    for(let n=0;n<210;n++)advance(round);
    assert(round.players.every(p=>Number.isFinite(p.hp)));
  }
});

test('five charged powers spend their charge, freeze blocks actions, shields stop ordinary damage',()=>{
  for(const power of ['storm','shield','stampede','rain','freeze']){
    const m=matchForPlayers(),p=m.players[1],other=m.players[4];
    p.power=power;
    assert(!talent(m,p,'ultimate'));p.charge=100;
    assert(talent(m,p,'ultimate'));assert.equal(p.charge,0);
    if(power==='shield'){hit(m,p);assert.equal(p.hp,480);hit(m,p,'narwhal');assert.equal(p.hp,438);}
    if(power==='storm')assert(other.blind>0);
    if(power==='freeze')assert(!canFire(m,other,'snow'));
    if(power==='rain'||power==='stampede')assert.equal(m.projectiles.length,4);
  }
});

test('countdown prevents early throws, sudden death and team objectives resolve correctly',()=>{
  for(const mode of Object.keys(modes)){
    const m=createMatch([],true,'glacier-bay',{countdown:true,mode,events:false});
    for(const p of m.players)p.bot=false;
    assert(!canFire(m,m.players[0],'snow'));
    m.time=2;
    if(mode==='boss')m.world.hp=0;
    else if(mode==='survival'){m.world.wave=5;m.world.hp=0;}
    else if(mode==='hill'){m.world.hold[0]=40;m.world.holder='west';}
    else if(mode==='king')m.players[7].hp=0;
    else for(const p of m.players.slice(mode==='solo8'?1:4))p.hp=0;
    advance(m);
    assert.equal(m.phase,'result',mode);
    assert.equal(m.winner,mode==='boss'||mode==='survival'?'bears':mode==='solo8'?'seat0':'west');
    if(mode==='cup'){assert(!seriesDone(m));m.score[0]++;assert(seriesDone(m));}
    const packet=decodeFrame(JSON.parse(JSON.stringify(encodeFrame(m))));
    assert.equal(awards(packet).length,8);
  }
});

test('free for all can target bears on the same mountain and never the shooter',()=>{
  const m=matchForPlayers();m.mode='solo8';
  const p=m.players[0];p.mark=2;
  assert(fire(m,p,'snow',{power:.55,lift:.34}));
  for(let i=0;i<120;i++)advance(m);
  assert.equal(p.hp,480);assert.equal(m.players[2].hp,460);
});

test('on-field supplies and all three flying combos trigger once',()=>{
  for(const pair of [['snow','snow'],['seal','penguin'],['walrus','walrus']]){
    const m=matchForPlayers();m.time=14;m.nextDrop=99;
    for(const [i,tool] of pair.entries())fire(m,m.players[i],tool,{power:.84,lift:.5});
    for(let n=0;n<22;n++)advance(m);
    Object.assign(m.projectiles[1],{x:m.projectiles[0].x,y:m.projectiles[0].y});
    advance(m);
    assert.equal(m.projectiles.length,1);
    assert(m.projectiles[0].combo);
    const p=m.projectiles[0];p.x=410;p.y=230;
    m.world.supply={at:m.time,x:p.x,y:p.y,key:'triple'};
    advance(m);assert.equal(m.players[0].buff,'triple');
  }
});

