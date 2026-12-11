export const WIDTH = 1440;
export const HEIGHT = 660;
export const FLOOR = 542;
export const STEP = 1 / 60;
export const DURATION = 180;
export const BEAR_HP = 150;
export const DUCK_RELOAD = 4.5;
export const DEFAULT_MAP = 'glacier-bay';
export const MAPS = {
  'glacier-bay': { name: 'Glacier Bay', stations: [[391, 523], [357, 447], [311, 371], [261, 295]] },
  'sunbreak-strait': { name: 'Sunbreak Strait', stations: [[404, 524], [371, 462], [335, 398], [292, 326]] },
  'moonlit-fjord': { name: 'Moonlit Fjord', stations: [[376, 531], [343, 443], [300, 355], [249, 270]] },
};
export const isMap = map => Object.hasOwn(MAPS, map);
export const SIDES = ['west', 'east'];
export const COLORS = {
  coral: { name: 'Coral', hex: '#ff8567' },
  gold: { name: 'Gold', hex: '#ffd369' },
  lime: { name: 'Lime', hex: '#c0ec72' },
  mint: { name: 'Mint', hex: '#64f0ad' },
  aqua: { name: 'Aqua', hex: '#61e8f6' },
  sapphire: { name: 'Sapphire', hex: '#86a4ff' },
  violet: { name: 'Violet', hex: '#cb96ff' },
  rose: { name: 'Rose', hex: '#ff8bc9' },
};
export const COLOR_KEYS = Object.keys(COLORS);
export const SLOTS = [0, 1, 2, 3];

export const TOOLS = {
  snow: { name: 'Polar Bear', move: 'Snowball', hint: 'A clean hit takes 34 HP.', cooldown: 3, radius: 13 },
  penguin: { name: 'Penguin Trio', move: 'Triple split', hint: 'Tap in flight to spread three hits across the other team.', cooldown: 9, radius: 16 },
  seal: { name: 'Bouncy Seal', move: 'Ice ricochet', hint: 'Skips off the ice and hits every bear it bowls into.', cooldown: 12, radius: 19 },
  walrus: { name: 'Mighty Walrus', move: 'Ground slam', hint: 'Tap above opponents for a blast that hits nearby bears.', cooldown: 15, radius: 24 },
};

const GRAVITY = 620;
const EDGE = 423;
const MATERIALS = { snow: 43, ice: 72, clear: 38, wood: 106 };
const DAMAGE = {
  snow: { snow: 49, ice: 28, clear: 32, wood: 14 },
  penguin: { snow: 25, ice: 30, clear: 60, wood: 18 },
  seal: { snow: 56, ice: 48, clear: 42, wood: 111 },
  walrus: { snow: 65, ice: 53, clear: 65, wood: 125 },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const opposite = team => team === 'west' ? 'east' : 'west';
export const direction = team => team === 'west' ? 1 : -1;
export const playerLabel = player => player.bot ? 'AI' : 'P' + (player.team === 'west' ? player.slot + 1 : player.slot + 5);
export const isStanding = player => (player?.hp ?? 0) > 0;
export const isDucking = (player, time) => player.duckUntil > time;

export function createFort(team, map = DEFAULT_MAP) {
  const pieces = [];
  const heightScale = (FLOOR - MAPS[map].stations.at(-1)[1]) / (FLOOR - MAPS[DEFAULT_MAP].stations.at(-1)[1]);
  const add = (x, y, w, h, material, parents = [], trim = '') => {
    const id = pieces.length;
    const scaledY = FLOOR + (y - FLOOR) * heightScale;
    pieces.push({ id, x: team === 'west' ? x : WIDTH - x - w, y: scaledY, w, h: h * heightScale, material, parents, trim, hp: MATERIALS[material], max: MATERIALS[material] });
    return id;
  };
  const outer = add(135, 502, 71, 40, 'ice');
  const post = add(209, 495, 89, 47, 'wood');
  const inner = add(300, 501, 65, 41, 'ice');
  const step = add(367, 516, 35, 26, 'snow');
  const leftWall = add(143, 458, 70, 42, 'ice', [outer], 'window');
  const rightWall = add(269, 458, 89, 41, 'ice', [inner, post], 'window');
  const center = add(215, 455, 52, 40, 'clear', [post]);
  const roof = add(151, 436, 197, 20, 'wood', [leftWall, center, rightWall]);
  const tallLeft = add(181, 390, 67, 46, 'ice', [roof], 'window');
  const tallRight = add(250, 390, 65, 46, 'clear', [roof]);
  const crown = add(173, 366, 150, 25, 'ice', [tallLeft, tallRight], 'crown');
  add(220, 320, 60, 47, 'snow', [crown], 'flag');
  add(340, 477, 44, 38, 'clear', [rightWall, step]);
  add(107, 514, 26, 28, 'snow');
  return pieces;
}

export function station(player) {
  const [x, y] = MAPS[player.map ?? DEFAULT_MAP].stations[player.slot];
  return { x: player.team === 'west' ? x : WIDTH - x, y };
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

export function createMatch(humans, active = true, map = DEFAULT_MAP) {
  if (!isMap(map)) map = DEFAULT_MAP;
  return {
    phase: active ? 'playing' : 'lobby',
    map, time: 0, overtime: false, winner: null, serial: 0, events: [], projectiles: [],
    players: roster(humans).map(player => ({
      ...player, map, hp: BEAR_HP, hitAt: null, koAt: null, duckUntil: 0, duckReady: 0,
      aim: null, action: null, ready: { snow: 0, penguin: 4, seal: 7, walrus: 11 }, next: 0,
      aiTime: 2.2 + player.slot * .64 + (player.team === 'east' ? .37 : 0),
    })),
    forts: { west: createFort('west', map), east: createFort('east', map) },
  };
}

export function readPull(power, lift) {
  if (!Number.isFinite(power) || !Number.isFinite(lift)) return null;
  return { power: clamp(power, 0, 1), lift: clamp(lift, 0, 1) };
}

export function velocity(team, tool, aim) {
  const multiplier = { snow: 1, penguin: 1.04, seal: 1.12, walrus: .92 }[tool];
  const height = { snow: 0, penguin: 38, seal: -105 }[tool];
  const vy = tool === 'walrus' ? -450 - aim.lift * 320 : -110 - aim.lift * 560 - height;
  return { vx: (310 + aim.power * 710) * multiplier * direction(team), vy };
}

export function shotGeometry(player, tool, aim) {
  const { x, y } = station(player);
  const dir = direction(player.team);
  const { vx, vy } = velocity(player.team, tool, aim);
  const angle = Math.atan2(vy, Math.abs(vx));
  if (tool === 'snow') return { x: x + 9 * dir, y: y - 48, vx, vy, angle };
  return { x: x + (3 + 38 * Math.cos(angle)) * dir, y: y - 22 + 38 * Math.sin(angle), vx, vy, angle };
}

export function aimPreview(match, player, tool, aim) {
  const p = { ...shotGeometry(player, tool, aim), team: player.team, map: match.map, tool, age: 0, slide: false, bounces: 0 };
  const opponents = match.players.filter(other => other.team !== player.team && isStanding(other));
  const points = [];
  for (let tick = 1; tick <= 160; tick++) {
    const ground = moveProjectile(p, STEP);
    const target = opponents.find(other => overlapsBear(p, other, match.time + p.age));
    if (target) return { points, target };
    if (tick >= 6 && tick % 4 === 2) points.push([p.x, p.y]);
    if (p.x < 0 || p.x > WIDTH || (ground !== null && !landProjectile(p, ground))) break;
  }
  return { points, target: null };
}

export function incomingHit(match, player) {
  for (const current of match.projectiles) {
    if (current.team === player.team || current.hitBears.includes(player.id) || Math.abs(current.x - station(player).x) > 720) continue;
    const p = { ...current };
    for (let tick = 1; tick <= 23; tick++) {
      const ground = moveProjectile(p, 2 * STEP);
      if (overlapsBear(p, player, match.time + tick * 2 * STEP)) return true;
      if (ground !== null && !landProjectile(p, ground)) break;
    }
  }
  return false;
}

export function setAim(match, player, tool, aim) {
  if (match.phase !== 'playing' || !player?.connected || !isStanding(player) || isDucking(player, match.time)) return;
  if (!aim || !Object.hasOwn(TOOLS, tool)) {
    player.aim = null;
    return;
  }
  const since = player.aim?.tool === tool ? player.aim.since : match.time;
  player.aim = { tool, ...aim, since };
}

export function canFire(match, player, tool) {
  return match.phase === 'playing' && player?.connected && Object.hasOwn(TOOLS, tool) &&
    isStanding(player) && !isDucking(player, match.time) && match.time >= player.next && match.time >= player.ready[tool];
}

export function canDuck(match, player) {
  return match.phase === 'playing' && player?.connected && isStanding(player) &&
    match.time >= player.duckReady && (!player.action || player.action.launched);
}

export function duck(match, player) {
  if (!canDuck(match, player)) return false;
  player.aim = null;
  player.duckUntil = match.time + .74;
  player.duckReady = match.time + DUCK_RELOAD;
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
  const pace = match.overtime ? .55 : 1;
  player.next = at + (tool === 'snow' ? TOOLS.snow.cooldown : .8) * pace;
  player.ready[tool] = at + TOOLS[tool].cooldown * pace;
  return true;
}

function launch(match, player, action) {
  action.launched = true;
  const p = {
    id: ++match.serial, owner: player.id, team: player.team, map: match.map, tool: action.tool, color: player.color,
    ...shotGeometry(player, action.tool, action),
    age: 0, bounces: 0, slide: false, used: false, slam: false, hit: [], hitBears: [],
  };
  match.projectiles.push(p);
  event(match, 'launch', p.x, p.y, p.owner, p.tool);
}

export function activeTool(match, playerId) {
  return match.projectiles.findLast(p => p.owner === playerId && !p.used && !p.slide &&
    (p.tool === 'penguin' || p.tool === 'walrus'));
}

export function trigger(match, player) {
  if (match.phase !== 'playing' || !player?.connected || !isStanding(player)) return false;
  const p = activeTool(match, player.id);
  if (!p) return false;
  p.used = true;
  if (p.tool === 'penguin') {
    for (const [speed, offset] of [[.88, 84], [1.09, -86]]) {
      match.projectiles.push({
        ...p, id: ++match.serial, hit: [...p.hit], hitBears: [...p.hitBears],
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

function hurt(match, blocks, block, amount, p) {
  if (block.hp <= 0) return;
  block.hp = Math.max(0, block.hp - amount);
  const x = block.x + block.w / 2;
  const y = block.y + block.h / 2;
  if (block.hp > 0) {
    event(match, 'puff', x, y, p.owner, block.material);
    return;
  }
  event(match, 'break', x, y, p.owner, block.material);
  for (const other of blocks) {
    if (other.hp && other.parents.includes(block.id) && other.parents.every(id => blocks[id].hp <= 0)) {
      hurt(match, blocks, other, other.hp, p);
    }
  }
}

function shockwave(match, blocks, p) {
  event(match, 'slam', p.x, p.y, p.owner, 'wood');
  for (const player of match.players) {
    if (player.team === p.team || !isStanding(player)) continue;
    const target = bearTarget(player, match.time);
    const distance = Math.hypot(target.x - p.x, target.y - p.y);
    if (distance < (p.slam ? 126 : 90)) {
      const damage = p.slam ? (distance < 62 ? 56 : 30) : (distance < 57 ? 39 : 22);
      hitBear(match, player, p, damage);
    }
  }
  for (const block of blocks) {
    const dx = Math.max(block.x - p.x, p.x - block.x - block.w, 0);
    const dy = Math.max(block.y - p.y, p.y - block.y - block.h, 0);
    const distance = Math.hypot(dx, dy * .85);
    if (distance < 120) {
      const damage = DAMAGE.walrus[block.material] * (distance < 66 ? 1 : .60);
      hurt(match, blocks, block, damage, p);
    }
  }
}

function hitBear(match, player, p, damage) {
  const { x, y } = bearTarget(player, match.time);
  const amount = Math.min(player.hp, Math.round(damage * (match.overtime ? 1.4 : 1)));
  player.hp -= amount;
  player.hitAt = match.time;
  if (!isStanding(player)) {
    player.koAt = match.time;
    player.aim = null;
    player.action = null;
  }
  event(match, player.hp ? 'hit' : 'ko', x, y, p.owner, p.tool, { target: player.id, amount });
}

function projectileRadius(p) {
  return p.tool === 'penguin' && p.used ? 12 : TOOLS[p.tool].radius;
}

function overlapsBear(p, player, time) {
  const target = bearTarget(player, time);
  const dx = Math.max(0, Math.abs(p.x - target.x) - target.halfWidth);
  const dy = Math.max(0, Math.abs(p.y - target.y) - target.halfHeight);
  return Math.hypot(dx, dy) <= projectileRadius(p);
}

function moveProjectile(p, dt) {
  const oldX = p.x;
  const oldY = p.y;
  const radius = projectileRadius(p);
  p.age += dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt + (p.slide ? 0 : .5 * GRAVITY * dt * dt);
  if (p.slide) {
    p.vx *= Math.pow(.64, dt);
    return null;
  }
  p.vy += GRAVITY * dt;
  const ground = surface(p.x);
  if (p.tool === 'seal' && surface(oldX) > ground && p.y + radius >= ground) {
    p.y = ground - radius - 1;
    return ground;
  }
  if (p.vy < 0) return null;
  if (p.tool !== 'snow') {
    const offsetX = p.team === 'west' ? WIDTH - p.x : p.x;
    for (const [x, y] of MAPS[p.map].stations) {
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
  const ground = moveProjectile(p, dt);
  if (p.x < -65 || p.x > WIDTH + 65 || p.age > 7 || (p.slide && Math.abs(p.vx) <= 45)) return false;
  const blocks = match.forts[opposite(p.team)];
  for (const player of match.players) {
    if (player.team === p.team || !isStanding(player) || p.hitBears.includes(player.id) || !overlapsBear(p, player, match.time)) continue;
    if (p.tool === 'walrus') {
      shockwave(match, blocks, p);
      return false;
    }
    const damage = p.tool === 'snow' ? 34 : p.tool === 'seal' ? 43 : p.used ? 18 : 27;
    hitBear(match, player, p, damage);
    if (p.tool !== 'seal') return false;
    p.hitBears.push(player.id);
  }
  const radius = projectileRadius(p);
  for (const block of blocks) {
    if (!block.hp || p.hit.includes(block.id)) continue;
    const nearestX = clamp(p.x, block.x, block.x + block.w);
    const nearestY = clamp(p.y, block.y, block.y + block.h);
    if (Math.hypot(p.x - nearestX, p.y - nearestY) >= radius) continue;
    hurt(match, blocks, block, DAMAGE[p.tool][block.material], p);
    p.hit.push(block.id);
  }
  if (ground === null) return true;
  if (p.tool === 'seal') event(match, 'skip', p.x, ground, p.owner, 'clear');
  if (landProjectile(p, ground)) return true;
  if (p.tool === 'walrus') shockwave(match, blocks, p);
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
    player.aiTime = match.time + (match.overtime ? 3.3 : 5.1) + Math.random() * 2.8;
    return;
  }
  const opponents = match.players.filter(other => other.team !== player.team && isStanding(other));
  const choices = Object.keys(TOOLS).filter(tool => canFire(match, player, tool));
  if (!opponents.length || !choices.length) return;
  const tool = choices.includes('snow') && Math.random() < .67 ? 'snow' : choices[Math.floor(Math.random() * choices.length)];
  const target = bearTarget(opponents[Math.floor(Math.random() * opponents.length)], match.time);
  const spread = match.overtime ? 88 : 165;
  const targetY = target.y + (Math.random() - .5) * spread - (tool === 'walrus' ? 130 : 0);
  const power = .76 + Math.random() * .24;
  let lower = .02;
  let upper = .97;
  for (let i = 0; i < 7; i++) {
    const entry = shotGeometry(player, tool, { power, lift: (lower + upper) / 2 });
    const flight = Math.abs((target.x - entry.x) / entry.vx);
    const y = entry.y + entry.vy * flight + .5 * GRAVITY * flight * flight;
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
    if (player.bot) ai(match, player);
  }
  match.projectiles = match.projectiles.filter(p => stepProjectile(match, p, dt));
  const west = standing(match, 'west');
  const east = standing(match, 'east');
  if (!west || !east) {
    match.winner = west === east ? 'draw' : west > east ? 'west' : 'east';
    match.phase = 'result';
    for (const player of match.players) player.aim = null;
  }
}
