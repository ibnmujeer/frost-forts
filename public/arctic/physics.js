import { animals, themes, profile, config, coop, hostile, defaultStats, powers, loot, reactions, weather, has, display } from './catalog.js';
export const WIDTH = 1440;
export const HEIGHT = 660;
export const FLOOR = 542;
export const STEP = 1 / 60;
export const DURATION = 180;
export const BEAR_HP = 480;
export const DUCK_RELOAD = 4.5;
export const DEFAULT_MAP = 'glacier-bay';
export const MAPS = {
  'glacier-bay': { name: 'Glacier Bay', stations: [[295, 523], [261, 447], [215, 371], [165, 295]] },
  'sunbreak-strait': { name: 'Sunbreak Strait', stations: [[308, 524], [275, 462], [239, 398], [196, 326]] },
  'moonlit-fjord': { name: 'Moonlit Fjord', stations: [[280, 531], [247, 443], [204, 355], [153, 270]] },
};
for (const [key,[name,hint,base]] of Object.entries(themes)) MAPS[key]={name,hint,base,stations:MAPS[base].stations};
export const isMap = map => Object.prototype.hasOwnProperty.call(MAPS, map);
export const SIDES = ['west', 'east'];
export const COLORS = {
  coral: { name: 'Red', hex: '#ff223c' },
  gold: { name: 'Orange', hex: '#ff8200' },
  lime: { name: 'Yellow', hex: '#ffe500' },
  mint: { name: 'Green', hex: '#00df55' },
  aqua: { name: 'Cyan', hex: '#00eaff' },
  sapphire: { name: 'Blue', hex: '#155aff' },
  violet: { name: 'Purple', hex: '#9b35ff' },
  rose: { name: 'Pink', hex: '#ff18ae' },
};
export const COLOR_KEYS = Object.keys(COLORS);
export const SLOTS = [0, 1, 2, 3];

export const TOOLS = {
  snow: { name: 'Polar Bear', move: 'Snowball', hint: 'A clean hit takes 20 HP.', cooldown: 3, radius: 13 },
  penguin: { name: 'Penguin Trio', move: 'Triple split', hint: 'Tap in flight to spread three hits across the other team.', cooldown: 9, radius: 16 },
  seal: { name: 'Bouncy Seal', move: 'Ice ricochet', hint: 'Skips off the ice and hits every bear it bowls into.', cooldown: 12, radius: 19 },
  walrus: { name: 'Mighty Walrus', move: 'Ground slam', hint: 'Tap above opponents for a blast that hits nearby bears.', cooldown: 15, radius: 24 },
};

for(const [key,[name,move,hint,cooldown,radius]] of Object.entries(animals)) TOOLS[key]={name,move,hint,cooldown,radius};
const GRAVITY = 620;
const EDGE = 327;
export const SPLASH_AT = .81;
export const RECOVERY = 2.75;
export const isSliding = (p, time) => p.hitAt != null && time - p.hitAt < RECOVERY;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const opposite = team => team === 'west' ? 'east' : 'west';
export const direction = team => team === 'west' ? 1 : -1;
export const playerLabel = player => player.bot ? 'AI' : 'P' + (player.team === 'west' ? player.slot + 1 : player.slot + 5);
export const isStanding = player => (player?.hp ?? 0) > 0;
export const isDucking = (player, time) => time>=0 && player.duckUntil > time;

export function station(player) {
  const [x, y] = MAPS[player.map ?? DEFAULT_MAP].stations[player.slot];
  return { x: player.team === 'west' ? x : WIDTH - x, y:y+(player.drop||0) };
}

export function bearTarget(player, time) {
  const { x, y } = station(player);
  const height = isDucking(player, time) ? 29 : 62;
  return { x: x - 24 * direction(player.team), y: y - height / 2, halfHeight: height / 2, halfWidth: 25 };
}

function roster(humans) {
  const freeColors = COLOR_KEYS.filter(color => !humans.some(player => player.color === color));
  return SIDES.flatMap(team => SLOTS.map(slot => humans.find(p => p.team === team && p.slot === slot) || {
    id: 'ai-' + team + '-' + slot, team, slot, color: freeColors.shift(), bot: true, connected: true,
  }));
}

export function createMatch(humans, active = true, map = DEFAULT_MAP, settings = {}) {
  if (!isMap(map)) map = DEFAULT_MAP;
  const options=config(settings);
  const boss=options.mode==='boss';
  const match={
    ...options, eventsOn:options.events, round:settings.round||Date.now(), score:[...(settings.score||[0,0])],
    world:{hold:[0,0],holder:null,gold:0,pass:8,wave:1,hp:boss?4400:460,max:boss?4400:460,
      sky:'',until:0,notice:null,weatherAt:18,forecast:'',supply:null,duel:null,combo:[],danger:null,raid:6},
    nextDrop:8,nextSea:13,
    phase: active ? 'playing' : 'lobby',
    map, time: 0, overtime: false, winner: null, serial: 0, events: [], projectiles: [],
    players: roster(humans).map(player => ({
      id:player.id,team:player.team,slot:player.slot,color:player.color,bot:player.bot,connected:true,
      ...profile(player), map, hp:player.job==='tank'?600:BEAR_HP, maxHP:player.job==='tank'?600:BEAR_HP,
      stats:defaultStats(), charge:0,shield:0,ice:0,blind:0,boost:0,catchAt:-10,rescueAt:-20,blink:0,
      drop:0,cracks:0,emote:null,dance:0,buff:'',bonus:0,mark:-1,readyUp:false,vote:'',arrived:0, hitAt: null, koAt: null, duckUntil: 0, duckReady: 0,
      aim: null, action: null, ready: { snow: 0, penguin: 4, seal: 7, walrus: 11,...Object.fromEntries(Object.keys(animals).map(k=>[k,6])) }, next: 0,
      aiTime: 2.2 + player.slot * .64 + (player.team === 'east' ? .37 : 0),
    })),
  };
  for(const p of match.players) p.mark=(match.players.indexOf(p)+4)%8;
  if(active && settings.countdown) match.time=-3;
  return match;
}

export function readPull(power, lift) {
  if (!Number.isFinite(power) || !Number.isFinite(lift)) return null;
  return { power: clamp(power, 0, 1), lift: clamp(lift, 0, 1) };
}

export function velocity(team, tool, aim) {
  const multiplier = { snow: 1, penguin: 1.23, seal: 1.36, walrus: 1.08 }[tool] ?? 1.22;
  const height = { snow: 0, penguin: 38, seal: -105 }[tool] ?? 0;
  const vy = tool === 'walrus' ? -450 - aim.lift * 320 : -110 - aim.lift * 560 - height;
  return { vx: (240 + aim.power * 510) * multiplier * direction(team), vy };
}

export function shotGeometry(player, tool, aim) {
  const { x, y } = station(player);
  const dir = direction(player.team);
  let { vx, vy } = velocity(player.team, tool, aim);
  if(player.job==='sniper') vx*=1.09;
  if(player.map==='moon' && tool==='walrus') vy*=.74;
  if(tool==='owl') vy-=90;
  const angle = Math.atan2(vy, Math.abs(vx));
  if (tool === 'snow') return { x: x + 9 * dir, y: y - 48, vx, vy, angle };
  return { x: x + (3 + 38 * Math.cos(angle)) * dir, y: y - 22 + 38 * Math.sin(angle), vx, vy, angle };
}

export function aimPreview(match, player, tool, aim) {
  const p = { ...shotGeometry(player, tool, aim), team: player.team, map: match.map, tool, age: 0, slide: false, bounces: 0 };
  prepareShot(match,player,p);
  const opponents = match.players.filter(other => hostile(match,player,other) && isStanding(other));
  const points = [];
  for (let tick = 1; tick <= 240; tick++) {
    const ground = moveProjectile(p, STEP,match);
    if(p.heart!=null){if(p.age>=1.35)break;if(tick%2)points.push([p.x,p.y]);continue;}
    if (objectiveHit(match,p)) return {points,target:null,end:{x:p.x,y:p.y},objective:true};
    const target = opponents.find(other => (!p.returning || (p.age>.76 && match.players[p.mark]===other)) && !isSliding(other, match.time + p.age) && overlapsBear(p, other, match.time + p.age));
    if (target) return { points, target, end: bearTarget(target, match.time + p.age) };
    if (tick >= 3 && tick % 2 === 1) points.push([p.x, p.y]);
    if (p.x < 0 || p.x > WIDTH) break;
    if (ground !== null && !landProjectile(p, ground)) {
      if (tool === 'walrus') {
        const target = opponents.find(other => {
          const spot = bearTarget(other,match.time+p.age);
          return !isSliding(other, match.time+p.age) && Math.hypot(spot.x-p.x,spot.y-p.y)<106;
        });
        if (target) return {points,target,end:bearTarget(target,match.time+p.age)};
      }
      break;
    }
  }
  return { points, target: null, end: { x: clamp(p.x, 22, WIDTH-22), y: clamp(p.y, 22, HEIGHT-22) } };
}

export function incomingHit(match, player) {
  for (const current of match.projectiles) {
    if ((!current.hazard && !hostile(match,current,player)) || current.hitBears.includes(player.id) || Math.abs(current.x - station(player).x) > 720) continue;
    const p = { ...current };
    for (let tick = 1; tick <= 23; tick++) {
      const ground = moveProjectile(p, 2 * STEP,match);
      if (overlapsBear(p, player, match.time + tick * 2 * STEP)) return true;
      if (ground !== null && !landProjectile(p, ground)) break;
    }
  }
  return match.world.danger?.at-match.time<.8 && match.world.danger.targets.includes(match.players.indexOf(player));
}

export function setAim(match, player, tool, aim) {
  if (match.time<0 || player?.ice>match.time || match.phase !== 'playing' || !player?.connected || !isStanding(player) || isSliding(player, match.time) || isDucking(player, match.time)) return;
  if (!aim || !(tool==='snow'||player.picks.includes(tool))) {
    player.aim = null;
    return;
  }
  const since = player.aim?.tool === tool ? player.aim.since : match.time;
  player.aim = { tool, ...aim, since };
}

export function canFire(match, player, tool) {
  return match.time>=0 && player?.ice<=match.time && match.phase === 'playing' && player?.connected && (tool==='snow'||player.picks.includes(tool)) &&
    isStanding(player) && !isSliding(player, match.time) && !isDucking(player, match.time) && match.time >= player.next && match.time >= player.ready[tool];
}

export function canDuck(match, player) {
  return match.time>=0 && player?.ice<=match.time && match.phase === 'playing' && player?.connected && isStanding(player) && !isSliding(player, match.time) &&
    match.time >= player.duckReady && (!player.action || player.action.launched);
}

export function duck(match, player) {
  if (!canDuck(match, player)) return false;
  player.aim = null;
  player.duckUntil = match.time + .74;
  player.duckReady = match.time + DUCK_RELOAD*(player.job==='ninja'?.5:1);
  return true;
}

function event(match, kind, x, y, owner, material, impact) {
  match.events.push({ id: ++match.serial, at: match.time, kind, x, y, owner, material, ...impact });
}

export function fire(match, player, tool, aim) {
  if (!aim || aim.power < .09 || !canFire(match, player, tool)) return false;
  const since = player.aim?.tool === tool ? player.aim.since : match.time;
  const at = tool === 'snow' ? Math.max(match.time + .075, since + .32) : match.time + .10;
  player.aim = null;
  player.action = { tool, power: aim.power, lift: aim.lift, since, at, launched: false };
  const pace = (match.overtime ? .55 : 1)*(player.job==='speed'?.8:1);
  const wait = (tool==='snow' && match.mode==='frenzy'?.5:TOOLS[tool].cooldown)*pace*(tool!=='snow'&&player.job==='wizard'?.7:1);
  player.next = at + (tool==='snow'?wait:.8*pace);
  player.ready[tool] = at + wait;
  return true;
}

function launch(match, player, action) {
  action.launched = true;
  const p = {
    id: ++match.serial, owner: player.id, team: player.team, map: match.map, tool: action.tool, color: player.color,
    ...shotGeometry(player, action.tool, action),
    age: 0, bounces: 0, slide: false, used: false, slam: false, hitBears: [],
  };
  prepareShot(match,player,p);
  player.stats.shots++;
  player.lastThrow=match.time;
  if(p.gold) passGold(match);
  if (p.tool==='wolf') for(const ally of friends(match,player)) ally.boost=match.time+6;
  if (p.tool==='pup') {
    const ally=weakest(match,player);
    heal(match,player,ally,68);
    p.heart=match.players.indexOf(ally);
  }
  match.projectiles.push(p);
  if(player.buff==='triple' && p.tool==='snow') for(const n of [-1,1])match.projectiles.push({...p,id:++match.serial,vy:p.vy+55*n,hitBears:[]});
  event(match, 'launch', p.x, p.y, p.owner, p.tool);
}

export function activeTool(match, playerId) {
  for (let i = match.projectiles.length - 1; i >= 0; i--) {
    const p = match.projectiles[i];
    if (p.owner === playerId && !p.used && !p.slide && (p.tool === 'penguin' || p.tool === 'walrus')) return p;
  }
}

export function trigger(match, player) {
  if (match.phase !== 'playing' || !player?.connected || !isStanding(player)) return false;
  const p = activeTool(match, player.id);
  if (!p) return false;
  p.used = true;
  if (p.tool === 'penguin') {
    for (const [speed, offset] of [[.94, 104], [1.06, -104]]) {
      match.projectiles.push({
        ...p, id: ++match.serial, hitBears: [...p.hitBears],
        vx: p.vx * speed, vy: p.vy + offset, x: p.x + 8 * direction(p.team), y: p.y + offset * .07,
      });
    }
    event(match, 'split', p.x, p.y, p.owner, 'clear');
  } else {
    p.slam = true;
    p.vx = 0;
    p.vy = Math.max(740, p.vy);
    event(match, 'drop', p.x, p.y, p.owner, 'wood');
  }
  return true;
}

const surface = x => x <= EDGE || x >= WIDTH - EDGE ? FLOOR : 579;

function shockwave(match, p) {
  event(match, 'slam', p.x, p.y, p.owner, 'wood');
  for (const player of match.players) {
    if (!hostile(match,p,player) || !isStanding(player) || isSliding(player, match.time)) continue;
    const target = bearTarget(player, match.time);
    const distance = Math.hypot(target.x - p.x, target.y - p.y);
    if (distance < (p.combo==='walrus/walrus'?245:p.slam ? 154 : 106)) {
      const damage = p.slam ? (distance < 83 ? 64 : 32) : (distance < 65 ? 50 : 26);
      hitBear(match, player, p, damage);
    }
  }
}

function hitBear(match, player, p, damage) {
  const { x, y } = bearTarget(player, match.time);
  if(!isStanding(player)||isSliding(player,match.time)) return;
  const owner=match.players.find(q=>q.id===p.owner);
  if(player.shield>match.time && p.tool!=='narwhal') return;
  if(p.tool==='narwhal') player.shield=0;
  if(p.tool==='snow' && player.caughtAt!==player.catchAt && match.time-player.catchAt<.44 && !p.hazard && owner && !p.returned) {
    player.stats.blocks++;
    player.caughtAt=player.catchAt;
    lob(match,player,owner,38,'snow');
    announce(match,display(player)+' caught it!');
    return;
  }
  if(owner && !p.hazard) damage*=strength(match,owner,p,player);
  const amount = Math.min(player.hp, Math.round(damage * (match.overtime ? 1.4 : 1)));
  player.hp -= amount;
  player.stats.taken+=amount;
  if(owner && !p.hazard) {
    credit(match,owner,p,amount);
    if(p.tool==='octopus') {player.ice=match.time+2;player.aim=null;}
    if(match.mode==='solo8' && player.hp===0) owner.mark=nextTarget(match,owner);
  }
  if(damage>=45 || p.slam) fracture(match,player);
  // Light hits cause a flinch. Only heavy hits and knockouts interrupt play.
  const falls = !player.hp || damage >= 45;
  event(match, player.hp ? 'hit' : 'ko', x, y, p.owner, p.tool, { target: player.id, amount });
  if (!falls) return;
  player.stats.swims++;
  player.hitAt = match.time;
  player.aim = null;
  player.duckUntil = 0;
  if (player.action && !player.action.launched) {
    player.ready[player.action.tool] = match.time;
    player.next = match.time;
  }
  player.action = null;
  if (!player.hp) player.koAt = match.time;
}

function projectileRadius(p) {
  if(p.giant || p.gold) return 28;
  return p.tool === 'penguin' && p.used ? 12 : TOOLS[p.tool].radius;
}

function overlapsBear(p, player, time) {
  const target = bearTarget(player, time);
  const dx = Math.max(0, Math.abs(p.x - target.x) - target.halfWidth);
  const dy = Math.max(0, Math.abs(p.y - target.y) - target.halfHeight);
  return Math.hypot(dx, dy) <= projectileRadius(p);
}

export const bridgeHeight=time=>435+65*Math.sin(time*1.6);

function moveProjectile(p, dt, match) {
  const oldX = p.x;
  const oldY = p.y;
  const radius = projectileRadius(p);
  p.age += dt;
  if ((p.returning || p.heart!=null)&&p.startX!=null) {
    const b=match.players[p.heart??p.mark];
    const target=bearTarget(b,match.time);
    const t=Math.min(1,p.age/1.35);
    p.x=p.startX+(target.x-p.startX)*t+direction(p.team)*p.bend*Math.sin(t*Math.PI);
    p.y=p.startY+(target.y-p.startY)*t-p.lobHeight*Math.sin(t*Math.PI);
    if(t===1)return p.y;
    return null;
  }
  const gravity=match.map==='moon'?410:GRAVITY;
  if(match.world.sky==='wind' && !p.slam)p.vx+=match.world.wind*dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt + (p.slide ? 0 : .5 * gravity * dt * dt);
  if (p.slide) {
    p.vx *= Math.pow(.64, dt);
    return null;
  }
  p.vy += gravity * dt;
  if(!p.slam && !p.ricochet && Math.abs(p.x-720)<45) {
    const key=match.map;
    const bridge=bridgeHeight(match.time+(p.preview?p.age:0));
    if ((key==='volcano' && p.y>275) || (key==='village' && Math.abs(p.y-bridge)<24) || (key==='crystal' && p.y>370) || key==='city') {
      p.vy=key==='city'?p.vy-155:key==='volcano'?p.vy-310:-Math.max(145,Math.abs(p.vy)*.69);
      p.ricochet=true;
    }
  }
  const ground = surface(p.x)===FLOOR?FLOOR:match.world.sky==='tide'?495:match.world.sky==='ice'?535:579;
  if (p.y+radius>=ground && p.vy>0 && !p.slam && (match.map==='candy'||match.world.sky==='ice') && !p.jelly) {
    p.vy=-Math.abs(p.vy)*.65;
    p.jelly=true;
    p.y=ground-radius-1;
    return null;
  }
  if (p.tool === 'seal' && surface(oldX) > ground && p.y + radius >= ground) {
    p.y = ground - radius - 1;
    return ground;
  }
  if (p.vy < 0) return null;
  if (p.tool !== 'snow' && !p.returned) {
    const offsetX = p.team === 'west' ? WIDTH - p.x : p.x;
    for (let slot=0;slot<4;slot++) {
      const [x,base] = MAPS[p.map].stations[slot];
      const rival=match.players[(p.team==='west'?4:0)+slot];
      const y=base+rival.drop;
      if (offsetX >= x - 50 && offsetX <= x + 33 && oldY + radius < y && p.y + radius >= y) return y;
    }
  }
  return p.y + radius >= ground ? ground : null;
}

function landProjectile(p, ground) {
  if (p.tool === 'seal') {
    p.y = ground - projectileRadius(p) - 1;
    p.bounceAt = p.age;
    if (ground === FLOOR || p.bounces >= 3) {
      p.vy = 0;
      p.slide = true;
    } else {
      p.bounces++;
      p.vy = -Math.max(170, Math.min(300, p.vy * .72));
      p.vx *= .91;
    }
    return true;
  }
  if (p.tool === 'penguin' && ground <= FLOOR) {
    p.y = ground - projectileRadius(p) - 1;
    p.vy = 0;
    p.vx *= .58;
    p.slide = true;
    return true;
  }
  return false;
}

function stepProjectile(match, p, dt) {
  const ground = moveProjectile(p, dt,match);
  if(interact(match,p))return false;
  if (p.x < -65 || p.x > WIDTH + 65 || p.age > 7 || (p.slide && Math.abs(p.vx) <= 45)) return false;
  for (const player of match.players) {
    if ((!p.hazard && !hostile(match,p,player)) || (p.hazard && player.id!==p.victim) || (p.returning && (match.players[p.mark]!==player||p.age<.76)) || !isStanding(player) || isSliding(player, match.time) || p.hitBears.includes(player.id) || !overlapsBear(p, player, match.time)) continue;
    if (p.tool === 'walrus') {
      shockwave(match, p);
      return false;
    }
    const damage = p.damage??({snow:20,seal:48,orca:39,fox:40,owl:24,mammoth:57,octopus:33,pup:0,wolf:24,narwhal:42}[p.tool]??(p.used?23:37));
    hitBear(match, player, p, damage);
    if(p.tool==='fox' || p.tool==='mammoth') ripple(match,p,player);
    if (!['seal','narwhal'].includes(p.tool)) return false;
    p.hitBears.push(player.id);
  }
  if (ground === null) return true;
  if(p.returning)return false;
  if (p.tool === 'seal') event(match, 'skip', p.x, ground, p.owner, 'clear');
  if(p.tool==='mammoth'&&Math.abs(p.x-720)>305) ripple(match,p);
  if (landProjectile(p, ground)) return true;
  if (p.tool === 'walrus') shockwave(match, p);
  else event(match, 'puff', p.x, ground, p.owner, 'snow');
  return false;
}

export function standing(match, team) {
  return match.players.filter(player => player.team === team && isStanding(player)).length;
}

function ai(match, player) {
  const active = activeTool(match, player.id);
  if (active) {
    const dir = direction(player.team);
    const distance = (player.aiTargetX - active.x) * dir;
    if (active.tool === 'walrus' ? Math.abs(distance) < 17 : distance < 165) trigger(match, player);
  }
  if (match.time < player.aiTime) return;
  if (player.aim) {
    fire(match, player, player.aim.tool, player.aim);
    player.aiTime = match.time + (match.overtime ? 2.8 : 5.5) + Math.random() * 2.4;
    return;
  }
  const opponents = match.players.filter(other => hostile(match,player,other) && isStanding(other));
  const mission=coop(match)|| (match.mode==='hill' && match.world.holder!==player.team && Math.random()<.6);
  if(mission) opponents.push(null);
  const choices = Object.keys(TOOLS).filter(tool => canFire(match, player, tool));
  if (!opponents.length || !choices.length) return;
  const tool = choices.includes('snow') && Math.random() < .44 ? 'snow' : choices[Math.floor(Math.random() * choices.length)];
  const victim=opponents[Math.floor(Math.random()*opponents.length)];
  const target = victim?bearTarget(victim,match.time):objective(match);
  if(match.mode==='solo8') player.mark=match.players.indexOf(victim);
  if(player.charge>=100 && Math.random()<.62) talent(match,player,'ultimate');
  const spread = match.overtime ? 78 : 142;
  const targetY = target.y + (Math.random() - .5) * spread - (tool === 'walrus' ? 130 : 0);
  const power = tool === 'snow' ? .91 + Math.random() * .09 : .68 + Math.random() * .32;
  let lower = .02;
  let upper = .97;
  for (let i = 0; i < 7; i++) {
    const entry = shotGeometry(player, tool, { power, lift: (lower + upper) / 2 });
    const flight = Math.abs((target.x - entry.x) / entry.vx);
    const y = entry.y + entry.vy * flight + .5 * (match.map==='moon'?410:GRAVITY) * flight * flight;
    if (y > targetY) lower = (lower + upper) / 2;
    else upper = (lower + upper) / 2;
  }
  const lift = (lower + upper) / 2;
  player.aiTargetX = target.x;
  setAim(match, player, tool, { power, lift });
  player.aiTime = match.time + .51 + Math.random() * .24;
}

export function advance(match, dt = STEP) {
  if (match.phase !== 'playing') return;
  match.time += dt;
  if(match.time<0)return;
  worldTick(match,dt);
  if (!match.overtime && match.time >= DURATION) {
    match.overtime = true;
    for (const player of match.players) {
      player.next = Math.min(player.next, match.time + .5);
      for (const tool of Object.keys(TOOLS)) player.ready[tool] = Math.min(player.ready[tool], match.time + 1);
    }
  }
  const forget = match.events.findIndex(entry => entry.at >= match.time - .9);
  if (forget < 0) match.events.length = 0;
  else if (forget > 0) match.events.splice(0, forget);
  for (const player of match.players) {
    if (!isStanding(player)) continue;
    if (player.action && !player.action.launched && match.time >= player.action.at) launch(match, player, player.action);
    if (player.bot && player.ice<=match.time && !isSliding(player, match.time)) ai(match, player);
  }
  combineShots(match);
  const moving=match.projectiles;
  match.projectiles=[];
  for(const p of moving) if(stepProjectile(match,p,dt)) match.projectiles.push(p);
  if(resolveMode(match))return;
  const west = standing(match, 'west');
  const east = standing(match, 'east');
  if (!west || !east) {
    finish(match,west === east ? 'draw' : west > east ? 'west' : 'east');
  }
}

function friends(m,p){return m.players.filter(q=>isStanding(q)&&!hostile(m,p,q))}
function weakest(m,p){return friends(m,p).sort((a,b)=>a.hp/a.maxHP-b.hp/b.maxHP)[0]}
function heal(m,p,q,amount){
  if(!isStanding(q))return;
  const n=Math.min(amount,q.maxHP-q.hp);
  q.hp+=n;
  if(n>0){
    if(p!==q)p.stats.saves++;
    const s=station(q);
    event(m,'heal',s.x,s.y-60,p.id,'pup',{amount:n,target:q.id});
  }
}
function announce(m,title,kind='',side=''){
  m.world.notice={title,kind,side,at:m.time};
}
function nextTarget(m,p){
  for(let i=1;i<=8;i++){
    const j=(p.mark+i)%8;
    if(m.players[j]!==p&&isStanding(m.players[j]))return j;
  }
  return p.mark;
}
function passGold(m){
  const w=m.world;
  for(let i=0;i<8;i++){
    w.gold=(w.gold+5)%8;
    if(isStanding(m.players[w.gold]))break;
  }
  w.pass=m.time+8;
}
function prepareShot(m,owner,p){
  p.owner=owner.id;
  p.preview=!p.id;
  p.giant=owner.buff==='giant';
  p.gold=m.mode==='gold'&&m.players[m.world.gold]===owner;
  p.mark=owner.mark;
  p.startX=p.x;p.startY=p.y;
  p.bend=Math.abs(p.vx)*.53;
  p.lobHeight=-p.vy*.52;
  p.returning=m.mode==='solo8' && owner.team===m.players[owner.mark]?.team;
  if(p.tool==='pup')p.heart=m.players.indexOf(weakest(m,owner));
}
function strength(m,owner,p,target){
  const close=target&&Math.abs(station(owner).x-station(target).x)<990;
  return (p.mult||1)*(p.gold?4:p.giant?1.6:1)*(owner.boost>m.time?1.3:1)*
    (owner.buff==='double'?2:1)*(owner.job==='bruiser'&&close?1.35:1);
}
function credit(m,owner,p,amount){
  const s=owner.stats;
  s.damage+=amount;s.hits++;
  if(p.tool==='penguin')s.penguins++;
  s.best=Math.max(s.best,amount);
  owner.charge=Math.min(100,owner.charge+Math.ceil(amount/2.6));
  owner.dance=m.time+.5;
  if(m.mode==='solo8'||coop(m)||p.combo)return;
  const w=m.world;
  const i=m.players.indexOf(owner);
  w.combo=w.combo.filter(([n,t])=>m.time-t<1.2&&n!==i);
  w.combo.push([i,m.time]);
  if(w.combo.filter(([n])=>m.players[n].team===owner.team).length===4){
    w.combo=[];
    announce(m,'Four-hit avalanche!','avalanche',owner.team);
    for(const q of friends(m,owner))q.stats.combos++;
    for(const q of m.players)if(hostile(m,owner,q))lob(m,owner,q,42,'snow');
  }
}
function fracture(m,p){
  if(p.cracks>=4)return;
  p.cracks++;
  if(p.cracks===2||p.cracks===4){
    // Timber docks stay anchored when a heavy hit cracks their snow cover.
    if(m.map!=='pirate')p.drop+=p.slot?19:6;
    const {x,y}=station(p);
    event(m,'crack',x,y,p.id,'clear');
    if(p.slot>0){
      const below=m.players.find(q=>q.team===p.team&&q.slot===p.slot-1);
      if(below.hp && !isSliding(below,m.time)){
        below.blink=m.time+.55;
        event(m,'crack',station(below).x,station(below).y-58,p.id,'clear');
      }
    }
  }
}
function lob(m,owner,target,damage,tool){
  const {x,y}=bearTarget(target,m.time);
  const a=station(owner);
  const flight=1.18;
  const start=tool==='mammoth'||damage===38?a.x:x;
  const top=tool==='mammoth'||damage===38?a.y-32:26;
  m.projectiles.push({id:++m.serial,team:owner.team,owner:owner.id,map:m.map,tool,
    x:start,y:top,vx:(x-start)/flight,vy:(y-top)/flight-.5*(m.map==='moon'?410:GRAVITY)*flight,
    hitBears:[],age:0,bounces:0,damage,returned:true,combo:true,giant:true,slam:true});
}
function ripple(m,p,first){
  const targets=m.players.filter(q=>hostile(m,p,q)&&q!==first&&isStanding(q)&&!isSliding(q,m.time))
    .sort((a,b)=>Math.abs(station(a).y-p.y)-Math.abs(station(b).y-p.y));
  for(const q of targets.slice(0,p.tool==='fox'?1:2)){
    const s=station(q);
    event(m,p.tool==='fox'?'dash':'crack',s.x,s.y-30,p.owner,p.tool);
    hitBear(m,q,p,p.tool==='fox'?33:17);
  }
}
export function objective(m,time=m.time){
  if(m.mode==='hill')return {x:720,y:252,r:65};
  const boss=m.mode==='boss';
  return {x:720+(boss?45:115)*Math.sin(time*.8),y:348+Math.sin(time*1.5)*(boss?32:75),r:boss?127:80};
}
function objectiveHit(m,p){
  if(!(coop(m)||m.mode==='hill')||p.heart!=null)return false;
  const b=objective(m,m.time+(p.preview?p.age:0));
  return Math.hypot(p.x-b.x,p.y-b.y)<b.r+projectileRadius(p);
}
function interact(m,p){
  const w=m.world;
  const owner=m.players.find(q=>q.id===p.owner);
  if(p.heart!=null)return p.age>=1.35;
  if(p.removed)return true;
  if(w.supply&&Math.hypot(p.x-w.supply.x,p.y-w.supply.y)<52){
    const key=w.supply.key;
    w.supply=null;
    if(key==='health')heal(m,owner,owner,100);
    else if(key==='reload'){owner.next=0;for(const k of Object.keys(owner.ready))owner.ready[k]=0;}
    else if(key==='safe')owner.shield=m.time+6;
    else {owner.buff=key;owner.bonus=m.time+10;}
    announce(m,display(owner)+' • '+loot[key],'gift');
    event(m,'gift',p.x,p.y,p.owner,'wood');
    return true;
  }
  if(w.sea && w.sea.kind==='orca' && m.time-w.sea.at>1 && m.time-w.sea.at<2.4 &&
    Math.abs(p.x-720)<68&&p.y>455 && !p.slam){
    event(m,'skip',p.x,p.y,p.owner,'clear');return true;
  }
  if(objectiveHit(m,p)){
    if(m.mode==='hill'){
      if(w.holder!==p.team)announce(m,display(owner)+' captured the summit!');
      w.holder=p.team;
    }else{
      const n=Math.round((p.tool==='snow'?27:p.slam?95:p.used?32:66)*strength(m,owner,p));
      w.hp=Math.max(0,w.hp-n);credit(m,owner,p,n);
      event(m,'hit',p.x,p.y,p.owner,p.tool,{amount:n});
    }
    return true;
  }
  if(p.tool==='owl'&&!p.dropped&&!coop(m)&&p.age>.5&&Math.abs(p.x-720)>340){
    p.dropped=true;
    for(const q of m.players)if(hostile(m,p,q)&&isStanding(q)&&q.slot%2===0)lob(m,owner,q,19,'snow');
  }
  if(p.tool==='orca'&&p.age>.15&&(p.y>528||Math.abs(p.x-720)>360&&p.age>.74)){
    if(!coop(m)){
      for(const q of m.players)if(hostile(m,p,q)&&q.slot<2)hitBear(m,q,p,39);
      announce(m,'Tidal wave!','wave',p.team);return true;
    }
  }
  return false;
}
function combineShots(m){
  if(m.mode==='solo8')return;
  const all=m.projectiles;
  for(let i=0;i<all.length;i++){
    const a=all[i];
    if(a.removed||a.combo||a.returned||a.heart!=null)continue;
    for(let j=i+1;j<all.length;j++){
      const b=all[j];
      if(b.removed||b.combo||b.returned||a.owner===b.owner||a.team!==b.team||Math.hypot(a.x-b.x,a.y-b.y)>54)continue;
      const duo=[a.tool,b.tool].sort().join('/');
      const tag={'snow/snow':'Mega snowball!','penguin/seal':'Penguin riders!','walrus/walrus':'Double slam!'}[duo];
      if(!tag)continue;
      b.removed=true;a.combo=duo;a.giant=true;a.mult=1.65;
      if(duo==='penguin/seal')a.tool='seal';
      if(a.tool==='walrus')a.slam=true;
      for(const q of m.players)if(q.id===a.owner||q.id===b.owner)q.stats.combos++;
      announce(m,tag,'combo',a.team);
      break;
    }
  }
}
export function talent(m,p,kind,arg){
  if(!p||!isStanding(p)||m.phase!=='playing'||m.time<0)return false;
  const t=m.time,w=m.world;
  if(kind==='emote'&&has(reactions,arg)&&(!p.emote||t-p.emote.at>=3)){
    p.emote={key:arg,at:t};return true;
  }
  if(p.ice>t||isSliding(p,t))return false;
  if(kind==='mark'&&m.mode==='solo8'){
    p.mark=nextTarget(m,p);return true;
  }
  if(kind==='catch'&&t-p.catchAt>=3&&!isDucking(p,t)){
    p.catchAt=t;return true;
  }
  if(kind==='rescue'&&t-p.rescueAt>=10){
    const ally=friends(m,p).find(q=>q!==p&&isSliding(q,t));
    if(!ally)return false;
    p.rescueAt=t;
    ally.hitAt=Math.min(ally.hitAt,t-1.93);
    const before=p.stats.saves;
    heal(m,p,ally,42);p.stats.saves=before+1;
    announce(m,display(p)+' saved '+display(ally),'rescue',p.team);
    const spot=station(ally);
    event(m,'buoy',spot.x,spot.y,p.id,'pup',{target:ally.id});return true;
  }
  if(kind!=='ultimate'||p.charge<100)return false;
  p.charge=0;
  announce(m,display(p)+' • '+powers[p.power][0],p.power,p.team);
  event(m,'power',station(p).x,station(p).y-50,p.id,p.power);
  if(p.power==='shield'){
    for(const q of friends(m,p))q.shield=t+6;
  }else if(coop(m)){
    w.hp=Math.max(0,w.hp-185);
    if(p.power==='storm'||p.power==='freeze'){w.raid+=5;w.danger=null;}
    p.stats.damage+=185;
  }else for(const q of m.players){
    if(!isStanding(q)||!hostile(m,p,q)||q.shield>t)continue;
    if(p.power==='storm')q.blind=t+6;
    if(p.power==='freeze'){q.ice=t+2;q.aim=null;}
    if(p.power==='rain'||p.power==='stampede')lob(m,p,q,p.power==='rain'?36:42,p.power==='rain'?'snow':'mammoth');
  }
  return true;
}


const pick = obj=>Object.keys(obj)[Math.floor(Math.random()*Object.keys(obj).length)];
function worldTick(m,dt){
  const w=m.world,t=m.time;
  if(w.notice&&t-w.notice.at>2.35)w.notice=null;
  if(m.mode==='gold'&&(t>=w.pass||!m.players[w.gold].hp))passGold(m);
  if(m.mode==='hill'&&w.holder)w.hold[SIDES.indexOf(w.holder)]+=dt;
  for(const p of m.players){
    if(!p.hp)continue;
    if(p.buff&&p.bonus<t)p.buff='';
    if(p.emote&&t-p.emote.at>1.65)p.emote=null;
    if(m.mode==='solo8'&&!m.players[p.mark].hp)p.mark=nextTarget(m,p);
    if(w.sky==='lights')for(const tool of p.picks)p.ready[tool]=Math.max(0,p.ready[tool]-dt);
    if(p.job==='medic'&&t>=(p.passive??12)){heal(m,p,weakest(m,p),26);p.passive=t+12;}
    if(p.job==='guardian'&&t>=(p.passive??20)){for(const q of friends(m,p))q.shield=Math.max(q.shield,t+2);p.passive=t+20;}
  }
  if(m.eventsOn){
    if(t>w.weatherAt-3&&!w.forecast){
      w.forecast=pick(weather);
      announce(m,weather[w.forecast]+' in 3s • '+(w.forecast==='slide'?'Duck!':'Get ready'));
    }
    if(t>=w.weatherAt){
      w.sky=w.forecast;w.forecast='';w.weatherAt=t+25;w.until=t+9;w.wind=Math.random()>.5?135:-135;
      if(w.sky==='slide')w.danger={targets:m.players.map((_,i)=>i),at:t+1.4,storm:true};
    }
    if(w.sky&&t>w.until)w.sky='';
    if(t>=m.nextDrop){
      m.nextDrop=t+20;
      w.supply={x:410,y:220,at:t,key:pick(loot)};
    }
    if(w.supply){
      const age=t-w.supply.at;
      Object.assign(w.supply,{x:410+age*49,y:230+Math.sin(age*1.3)*49});
      if(age>12.5)w.supply=null;
    }
    if(t>=m.nextSea){
      m.nextSea=t+31;w.sea={at:t,kind:'orca'};
      announce(m,'Orca jump! Aim high');
    }
    if(w.sea && t-w.sea.at>3)w.sea=null;
  }
  if(coop(m)&&t>=w.raid&&!w.danger){
    const count=m.mode==='boss'?4:w.wave+1;
    const first=Math.floor(Math.random()*8);
    w.danger={targets:Array.from({length:count},(_,i)=>(first+i*3)%8),at:t+1.55};
    w.raid=t+(m.mode==='boss'?5.1:6.6-w.wave*.56);
  }
  if(w.danger&&t>=w.danger.at){
    for(const i of w.danger.targets){
      const q=m.players[i];
      if(!isDucking(q,t))hitBear(m,q,{tool:'ice',hazard:true},w.danger.storm?32:m.mode==='boss'?54:23+w.wave*8);
    }
    w.danger=null;
  }
}
function finish(m,winner){
  m.winner=winner;m.phase='result';
  for(const p of m.players)p.aim=null;
  if(m.mode==='cup'&&SIDES.includes(winner))m.score[SIDES.indexOf(winner)]++;
}
export const seriesDone=m=>m.mode==='cup'&&Math.max(...m.score)>m.best/2;
function resolveMode(m){
  const w=m.world;
  const left=m.players.filter(isStanding);
  if(coop(m)){
    if(w.hp<=0){
      if(m.mode==='survival'&&w.wave<5){
        w.wave++;w.max=w.hp=320+125*w.wave;
        announce(m,'Wave '+w.wave+' • Incoming!');w.raid=m.time+4;w.danger=null;
      }else finish(m,'bears');
    }else if(!left.length||m.time>=DURATION)finish(m,'ice');
    return true;
  }
  if(m.mode==='king'&&(!m.players[3].hp||!m.players[7].hp)){
    finish(m,m.players[3].hp?'west':m.players[7].hp?'east':'draw');return true;
  }
  if(m.mode==='hill'&&Math.max(...w.hold)>=40){finish(m,w.holder);return true;}
  if(left.length===2&&!w.duel&&(m.mode==='solo8'||left[0].team!==left[1].team)){
    w.duel=m.time;announce(m,'FINAL DUEL!','duel');
  }
  if(m.mode==='solo8'){
    if(left.length<=1)finish(m,left.length?'seat'+m.players.indexOf(left[0]):'draw');
    return true;
  }
  return false;
}

