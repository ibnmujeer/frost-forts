import { WIDTH, HEIGHT, FLOOR, BEAR_HP, MAPS, TOOLS, SIDES, COLORS, COLOR_KEYS, aimPreview, bearTarget, direction, isDucking, isStanding, station, shotGeometry, playerLabel } from './physics.js';

const FORT = { west: '#f3cc87', east: '#b1d4f6' };
const SHOT_COLORS = { snow: '#d8f7ff', penguin: '#e4cbff', seal: '#97ffde', walrus: '#ffca83' };
const POSES = ['idle', 'scoop', 'windup', 'throw', 'recoil'];
const resultTimestamps = new WeakMap();
const sprites = {};
for (const name of ['bear-red', 'bear-moves', 'bear-knockout', 'penguin', 'seal', 'walrus', 'penguin-slide', 'seal-bounce', 'walrus-dive', 'cannon-barrel', 'beluga', 'orca', 'puffin', 'fish-shoal']) {
  sprites[name] = new Image();
  sprites[name].src = '/arctic/assets/' + name + '.webp';
}

export function bearIcon(color) {
  return COLOR_KEYS.indexOf(color) / (COLOR_KEYS.length - 1) * 100 + '% 0%';
}

function path(ctx, points, fill, stroke, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function ellipse(ctx, x, y, rx, ry, fill, stroke, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function rounded(ctx, x, y, w, h, r, fill, line, weight = 1) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) { ctx.lineWidth = weight; ctx.strokeStyle = line; ctx.stroke(); }
}

function art(ctx, key, x, y, height, flip = false) {
  const sprite = sprites[key];
  if (!sprite?.naturalWidth) return;
  const width = height * sprite.naturalWidth / sprite.naturalHeight;
  ctx.save();
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(sprite, -width / 2, -height, width, height);
  ctx.restore();
}

function snowball(ctx, x, y, radius) {
  const glow = ctx.createRadialGradient(x - radius * .35, y - radius * .45, 1, x, y, radius);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(.57, '#f0fbff');
  glow.addColorStop(1, '#91d3ed');
  ellipse(ctx, x, y, radius, radius * .98, glow, '#d3f4ff', 1.5);
  ellipse(ctx, x + radius * .36, y + radius * .31, radius * .16, radius * .11, '#8ec9e84f');
}

function bearArt(ctx, player, pose, x, y, height, flip) {
  const sheet = sprites['bear-moves'];
  const col = Math.max(0, COLOR_KEYS.indexOf(player.color));
  const row = POSES.indexOf(pose);
  if (!sheet.naturalWidth) return art(ctx, 'bear-red', x, y, height, flip);
  const size = sheet.naturalWidth / COLOR_KEYS.length;
  ctx.save();
  ctx.translate(x,y + height * 6 / size);
  if (flip) ctx.scale(-1,1);
  ctx.drawImage(sheet, col*size, row*size, size, size, -height/2, -height, height, height);
  ctx.restore();
}

function cannon(ctx, x, y, scale, flip, tint, angle, recoil) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);
  path(ctx, [[-17,18],[-10,0],[11,1],[20,17]], '#a46b52', '#263b53', 2);
  ctx.save();
  ctx.rotate(angle - .13 * recoil);
  ctx.translate(-10 * recoil, 0);
  const barrel = sprites['cannon-barrel'];
  if (barrel.naturalWidth) ctx.drawImage(barrel,-16,-16,55,32);
  else rounded(ctx,-16,-11,55,22,7,'#6babcb','#152f49',2.5);
  ellipse(ctx,-8,3,3,3,tint,'#152f49',1);
  ctx.restore();
  ellipse(ctx,-7,13,9,9,'#bd8056','#263b53',2.4);
  ellipse(ctx,-7,13,3,3,'#ffda94','#684555',1);
  ctx.restore();
}

function drawFlag(ctx, cx, y, team, time) {
  const flip = -direction(team);
  ctx.save();
  ctx.translate(cx, y);
  ctx.scale(flip, 1);
  ctx.beginPath();
  ctx.moveTo(0, 11);
  ctx.lineTo(0, -50);
  ctx.strokeStyle = '#183957';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = '#ddac71';
  ctx.lineWidth = 3;
  ctx.stroke();
  ellipse(ctx, 0, -53, 5, 5, '#ffd38e', '#183957', 2);
  const wave = Math.sin(time * 3) * 5;
  path(ctx, [[3,-48],[22,-51+wave],[54,-47-wave],[43,-34-wave],[56,-21-wave],[24,-26+wave],[3,-23]], team === 'west' ? '#9d7150' : '#4c78a1', '#153958', 2);
  path(ctx, [[5,-45],[24,-48+wave],[49,-45-wave],[24,-43+wave],[5,-40]], FORT[team]);
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = '#fff6ec';
  ctx.textAlign = 'center';
  ctx.fillText('✦', 24, -31 + wave);
  ctx.restore();
}

function drawBlock(ctx, b, team) {
  if (b.hp <= 0) return;
  const { x, y, w, h, material, trim } = b;
  const bevel = Math.min(8, w / 6);
  const depth = 9;
  const bright = material === 'clear' ? '#b9f6ff' : material === 'snow' ? '#f4fcff' : material === 'wood' ? '#e1a56e' : '#a3ddf6';
  const dark = material === 'clear' ? '#66c4e7' : material === 'snow' ? '#b9e7f6' : material === 'wood' ? '#9f684f' : '#559ac7';
  const side = material === 'wood' ? '#764956' : '#4380ae';
  const grad = ctx.createLinearGradient(x, y, x + w * .75, y + h);
  grad.addColorStop(0, bright);
  grad.addColorStop(1, dark);
  path(ctx, [[x,y+5],[x+depth,y-4],[x+w+depth,y-4],[x+w+depth,y+h-6],[x+w-2,y+h+1],[x+4,y+h+1]], side, '#284e72', 2);
  path(ctx, [[x,y+5],[x+depth,y-4],[x+w+depth,y-4],[x+w,y+6]], bright, '#588eb0', 1.4);
  path(ctx, [[x,y+bevel],[x+bevel,y],[x+w-bevel,y],[x+w,y+bevel],[x+w,y+h-bevel],[x+w-bevel,y+h],[x+bevel,y+h],[x,y+h-bevel]], grad, material === 'wood' ? '#513951' : '#356b97', 2.3);
  if (material === 'wood') {
    for (const f of [.28, .46, .73]) {
      ctx.beginPath();
      ctx.moveTo(x+9, y+h*f);
      ctx.bezierCurveTo(x+w*.33,y+h*f-6,x+w*.56,y+h*f+5,x+w-9,y+h*f-3);
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = '#77475599';
      ctx.stroke();
    }
    for (const cx of [x + 9, x + w - 9]) ellipse(ctx, cx, y+h/2, 3, 3, '#6c5762', '#f5c287', 1);
  } else {
    path(ctx, [[x+4,y+bevel],[x+bevel,y+3],[x+w-8,y+3],[x+w-14,y+7],[x+9,y+9],[x+5,y+h-8]], '#f5fdffb0');
    path(ctx, [[x+w*.17,y+h*.8],[x+w*.44,y+h*.22],[x+w*.61,y+h*.22],[x+w*.39,y+h*.8]], '#e8faff70');
    path(ctx, [[x+w*.63,y+h*.72],[x+w*.8,y+h*.35],[x+w*.87,y+h*.35],[x+w*.73,y+h*.72]], '#ebfcff78');
    path(ctx, [[x+6,y+h-5],[x+w-7,y+h-6],[x+w-4,y+h-13],[x+w-4,y+h-5],[x+w-9,y+h-2]], '#246fa74a');
  }
  if (trim === 'window') {
    const mid = x + w * .52;
    rounded(ctx, mid - 10, y + 11, 22, h - 15, [12,12,3,3], '#25557d', '#ccf4ff', 1.6);
    rounded(ctx, mid - 6, y + 14, 13, h - 19, [8,8,2,2], '#153858');
  }
  if (trim === 'crown') {
    for (const fraction of [.07, .38, .70]) {
      rounded(ctx, x + w*fraction, y-13, w*.22, 22, [4,4,3,3], '#8cd2ed', '#396d9c', 2);
      rounded(ctx, x + w*fraction+2, y-14, w*.22-2, 6, [4,4,2,2], '#ecfbff');
    }
  }
  if (trim === 'flag') {
    const sign = team === 'west' ? '#795335' : '#3d668f';
    rounded(ctx, x+w/2-15, y+h*.38, 30, 20, [4,4,7,7], sign, '#d6f7ff', 1.2);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✧', x+w/2, y+h*.38+14);
  }
  if (b.hp < b.max * .73) {
    path(ctx, [[x+w*.66,y+3],[x+w*.54,y+h*.34],[x+w*.68,y+h*.51],[x+w*.45,y+h-3]], null, '#21476595', 1.8);
  }
}

function drawLedge(ctx, { x, y }, dir) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(dir,1);
  path(ctx, [[-50,2],[32,2],[25,12],[-3,17],[-14,22],[-20,14],[-40,13]], '#4389b4', '#264f72', 2);
  path(ctx, [[-50,2],[-41,-6],[22,-6],[33,1],[24,6],[-35,7]], '#d9f7ff', '#6eafcf', 1.4);
  path(ctx, [[-37,7],[-9,8],[-18,16],[-27,15]], '#67bbde');
  ctx.restore();
}

function bearMotion(player, time, aim = player.aim) {
  if (isDucking(player, time)) return { pose: 'scoop', recoil: 0, gun: null };
  if (player.hitAt !== null && time - player.hitAt < .22) {
    return { pose: 'recoil', recoil: 1 - (time - player.hitAt)/.22, gun: null };
  }
  const move = player.action;
  const release = move ? time - move.at : Infinity;
  if (move?.tool !== 'snow' && release >= 0 && release < .32) {
    return { pose: 'recoil', recoil: 1 - release/.32, gun: move };
  }
  if (move?.tool === 'snow' && release >= 0 && release < .28) {
    return { pose: 'throw', recoil: 0, gun: null };
  }
  const windup = release < 0 ? move : aim;
  if (windup?.tool === 'snow') {
    return { pose: time - windup.since < .16 ? 'scoop' : 'windup', recoil: 0, gun: null };
  }
  return { pose: 'idle', recoil: 0, gun: windup };
}

function downedBear(ctx, player, x, y, size, dir, time) {
  const age = Math.max(0, time - player.koAt);
  const settled = age >= .21;
  const sheet = sprites['bear-knockout'];
  const col = COLOR_KEYS.indexOf(player.color);
  const frame = sheet.naturalWidth / COLOR_KEYS.length;
  ctx.save();
  ctx.translate(x-dir*(settled ? 8 : age*26),y + size*.035);
  ctx.scale(dir, 1);
  if (frame) ctx.drawImage(sheet,col*frame,settled ? frame : 0,frame,frame,-size*.54,-size,size*1.08,size);
  else bearArt(ctx,player,'scoop',0,0,size,false);
  if (settled && age < 1.45) {
    ctx.globalAlpha = 1 - (age - .21)/1.24;
    for (let i = 0; i < 3; i++) {
      const turn = age*5 + i*2.09;
      const sx = size*.18 + Math.cos(turn)*size*.23;
      const sy = -size*.52 + Math.sin(turn)*size*.07;
      path(ctx,[[sx-4,sy],[sx-1,sy-1],[sx,sy-4],[sx+1,sy-1],[sx+4,sy],[sx+1,sy+1],[sx,sy+4],[sx-1,sy+1]],'#ffdc86');
    }
  }
  ctx.restore();
}

function bearBadge(ctx, p, x, y, tint) {
  ctx.font = 'bold 11px Space, sans-serif';
  ctx.textAlign = 'center';
  rounded(ctx, x-24, y-48, 48, 23, 5, '#132744ef', isStanding(p) ? tint : '#698099', 1);
  ctx.fillStyle = isStanding(p) ? tint : '#d1d9e4';
  ctx.fillText(isStanding(p) ? playerLabel(p) : 'OUT', x, y-37);
  rounded(ctx,x-19,y-33,38,4,2,'#334359');
  if (isStanding(p)) {
    const ratio = p.hp / BEAR_HP;
    const color = ratio > 2/3 ? '#83f7af' : ratio > 1/3 ? '#ffd184' : '#ff809a';
    rounded(ctx,x-19,y-33,38*ratio,4,2,color);
  }
}

function drawBear(ctx, p, time, matchTime, idle) {
  const { x, y } = station(p);
  const dir = direction(p.team);
  const tint = COLORS[p.color].hex;
  drawLedge(ctx, { x,y }, dir);
  ellipse(ctx, x - dir*20, y+1, 28, 5, '#21426155');
  const badgeX = x + dir*57;
  if (!isStanding(p)) {
    downedBear(ctx, p, x-dir*24, y, 78, dir, matchTime);
    bearBadge(ctx,p,badgeX,y,tint);
    return;
  }
  const { pose, recoil, gun } = bearMotion(p, matchTime);
  const angle = gun ? shotGeometry(p, gun.tool, gun).angle : -.22;
  const size = isDucking(p,matchTime) ? 61 : 78 + Math.sin(time * 3 + p.slot) * 1.4;
  bearArt(ctx, p, pose, x - dir*(24 + 7*recoil), y, size, dir < 0);
  cannon(ctx, x + dir*3, y-22, gun ? 1 : .75, dir < 0, tint, angle, recoil);
  if (idle && p.bot) return;
  bearBadge(ctx,p,badgeX,y,tint);
}

function drawAim(ctx, match, player) {
  const { points, target } = aimPreview(match, player, player.aim.tool, player.aim);
  const color = COLORS[player.color].hex;
  for (const [i, [x, y]] of points.entries()) {
    if (y < 9) continue;
    ctx.globalAlpha = 1 - Math.min(.68, i * .022);
    ellipse(ctx, x, y, i < 4 ? 3.7 : 2.9, i < 4 ? 3.7 : 2.9, color, '#0a355bbb', .9);
  }
  ctx.globalAlpha = 1;
  if (target) {
    const spot = bearTarget(target,match.time);
    ellipse(ctx,spot.x,spot.y,33,spot.halfHeight+7,null,'#102b44',4);
    ellipse(ctx,spot.x,spot.y,33,spot.halfHeight+7,null,color,2);
    path(ctx,[[spot.x-5,spot.y-spot.halfHeight-13],[spot.x+5,spot.y-spot.halfHeight-13],[spot.x,spot.y-spot.halfHeight-6]],color);
  }
}

function drawProjectile(ctx, p, time, extra) {
  const options = TOOLS[p.tool];
  const radius = options.radius;
  const x = p.x + p.vx * extra;
  const y = p.y + p.vy * extra;
  const flip = direction(p.team) < 0;
  for (let i = 5; i > 0; i--) {
    const distance = i * .023;
    ctx.globalAlpha = .92 - i*.14;
    const drift = Math.sin(time*14 + i*2) * i;
    ellipse(ctx, x - p.vx * distance, y - p.vy * distance + drift, radius * (.55 - .063*i), radius * (.36 - .053*i), SHOT_COLORS[p.tool]);
  }
  ctx.globalAlpha = 1;
  if (p.tool === 'snow') snowball(ctx, x, y, radius);
  else {
    const bouncing = p.tool === 'seal' && p.bounceAt !== undefined && p.age - p.bounceAt < .3 && !p.slide;
    const sprite = p.slam ? 'walrus-dive' : bouncing ? 'seal-bounce' : p.tool === 'penguin' && (p.slide || p.used) ? 'penguin-slide' : p.tool;
    const height = p.tool === 'seal' ? 38 : p.tool === 'walrus' ? 66 : p.used ? 28 : 47;
    ctx.save();
    ctx.translate(x,y);
    const turn = p.slide || p.slam ? 0 : Math.min(.5, Math.max(-.5, p.vy / 1300));
    ctx.rotate(flip ? -turn : turn);
    if (p.slam) ctx.scale(.87,1.21);
    if (p.tool === 'seal' && p.bounceAt !== undefined) {
      const squash = Math.max(0, 1 - (p.age + extra - p.bounceAt)*7);
      ctx.scale(1 + .32*squash,1 - .25*squash);
    }
    art(ctx, sprite, 0, height * .48 + Math.sin(time * 12) * 1.6, height, flip);
    ctx.restore();
  }
}

function effect(ctx, e, age) {
  const bearImpact = e.kind === 'hit' || e.kind === 'ko';
  const lifetime = e.kind === 'ko' ? .88 : bearImpact || e.kind === 'slam' ? .66 : .53;
  const t = age / lifetime;
  if (t < 0 || t >= 1 || (e.kind === 'launch' && e.material === 'snow')) return;
  const palette = { snow: '#f1fbff', wood: '#f1b77c', ice: '#94dcff', clear: '#d1ffff', penguin: '#ffda84' };
  const fill = e.kind === 'split' ? SHOT_COLORS.penguin : e.kind === 'skip' ? SHOT_COLORS.seal : SHOT_COLORS[e.material] || palette[e.material] || '#effcff';
  ctx.save();
  ctx.globalAlpha = 1 - t;
  if (bearImpact) {
    const burst = e.kind === 'ko' ? 47 : 34;
    ellipse(ctx,e.x,e.y,7+t*burst,5+t*burst*.70,null,e.kind === 'ko' ? '#ffd590' : '#effaff',4*(1-t)+1);
  }
  if (e.kind === 'slam' || e.kind === 'skip') {
    const spread = e.kind === 'slam' ? 122 : 46;
    ellipse(ctx, e.x, e.y+2, 8 + t*spread, 4 + t*spread*.20, null, '#f8f1cc', 6*(1-t)+1);
    ellipse(ctx, e.x, e.y+4, 4 + t*spread*.75, 3 + t*spread*.10, null, fill, 2);
  }
  if (e.kind === 'launch') {
    const flare = 22 * Math.max(0, 1 - 3*t);
    if (flare > 0) {
      const rays = Array.from({length: 12}, (_,i) => {
        const angle = i*Math.PI/6 + t;
        const radius = i%2 ? flare*.45 : flare;
        return [e.x + Math.cos(angle)*radius, e.y+Math.sin(angle)*radius];
      });
      path(ctx, rays, '#fff6c9', fill, 2.5);
    }
    ellipse(ctx, e.x, e.y, 6+29*t, 5+17*t, null, fill, 2.6);
  }
  const chunks = e.kind === 'break' || e.kind === 'slam' || e.kind === 'ko';
  for (let i = 0; i < (chunks ? 10 : 6); i++) {
    const phase = i * 2.39 + e.id * .17;
    const travel = (chunks ? 18 : 10) + t * (22 + (i%4)*9);
    const x = e.x + Math.cos(phase) * travel;
    const y = e.y + Math.sin(phase) * travel + 17*t*t;
    const size = (chunks ? 9 : 11) * (1-t*.55) + i%3;
    if (chunks && i%2) path(ctx, [[x-size,y],[x,y-size],[x+size*.7,y-2],[x+size*.3,y+size],[x-3,y+size*.5]], fill, '#f2fbff', 1);
    else ellipse(ctx, x, y, size, size*.83, fill, '#f1fbff99', 1.5);
  }
  const exclamation = { split: 'TRIPLE!', skip: 'BOING!', slam: 'WHUMP!', hit: '−' + e.amount, ko: 'K.O.!' }[e.kind];
  if (exclamation) {
    ctx.font = 'italic 900 ' + (e.kind === 'slam' || e.kind === 'ko' ? 38 : 30) + 'px Barlow, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#142845';
    ctx.fillStyle = bearImpact ? '#ffe291' : fill;
    ctx.strokeText(exclamation,e.x,e.y-23-t*22);
    ctx.fillText(exclamation,e.x,e.y-23-t*22);
  }
  ctx.restore();
}

function fit(canvas, logicalWidth, logicalHeight) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.clientWidth * ratio));
  const h = Math.max(1, Math.round(canvas.clientHeight * ratio));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(w / logicalWidth, 0, 0, h / logicalHeight, 0, 0);
  return ctx;
}

function drawStationWall(ctx, team, map) {
  const [[base], [low, lowY], [high, highY], [top, topY]] = MAPS[map].stations;
  ctx.save();
  ctx.translate(team === 'west' ? 0 : WIDTH,0);
  ctx.scale(direction(team),1);
  path(ctx, [[206,541],[190,516],[top-57,highY+20],[top-41,highY+19],[top-45,topY+33],[top-22,topY+30],[top-17,topY+4],[top+21,topY-3],[top+23,highY-24],[high+10,highY-13],[high+14,lowY-38],[low+4,lowY-22],[low+8,lowY+33],[base+9,502],[base+6,538]], '#599cbb', '#316385', 2);
  path(ctx, [[215,535],[top-32,highY+39],[top-21,highY+24],[top-17,topY+27],[top+8,topY+13],[top+5,highY+8],[high-20,highY-3],[high-30,lowY+25],[low-20,lowY-27],[high+10,537]], '#88c4d8');
  ctx.restore();
}

const WATER = {
  'glacier-bay': { animal: 'beluga', glint: '#9cebd6', depth: '#69d5dd' },
  'sunbreak-strait': { animal: 'beluga', glint: '#ffd59b', depth: '#9de9ee' },
  'moonlit-fjord': { animal: 'orca', glint: '#d8c9ff', depth: '#9eb6ff' },
};

function swimmer(ctx, sprite, x, waterline, height, lift, flip, tint) {
  const tail = flip ? 1 : -1;
  ellipse(ctx, x + tail*13, waterline+3, height*.98, 5.5, null, tint + '85', 1.35);
  ellipse(ctx, x + tail*27, waterline+6, height*1.08, 6, null, tint + '45', 1.1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x-height*2, waterline-height*1.3, height*4, height*1.32);
  ctx.clip();
  art(ctx, sprite, x, waterline + height*(1-lift), height, flip);
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    ellipse(ctx,x + tail*(3 + i*9),waterline + i*1.5,5-i*.7,.9,tint + '88');
  }
}

function drawWater(ctx, map, time) {
  const { animal, glint, depth } = WATER[map];
  ctx.save();
  ctx.beginPath();
  ctx.rect(429, 567, WIDTH-858, HEIGHT-567);
  ctx.clip();
  for (let i = 0; i < 14; i++) {
    const x = 444 + ((i*67.4 + time*(4+i%3)) % 546);
    const y = 578 + (i*21.8) % 77 + Math.sin(time*1.8+i)*2;
    ctx.globalAlpha = .15 + .10*Math.sin(time+i);
    ellipse(ctx,x,y,6+i%5*3,.7,glint);
  }
  for (let i = 0; i < 2; i++) {
    const phase = time*(.27+i*.045)+i*2.3;
    const x = 711 + Math.sin(phase)*(218-i*53);
    const y = 638 + Math.sin(time*1.5+i)*4 - i*18;
    const flip = Math.cos(phase) < 0;
    ctx.globalAlpha = .37 - i*.09;
    art(ctx,'fish-shoal',x,y,28-i*7,flip);
    for (let j = 0; j < 4; j++) {
      const bubble = (time*.70+j*.24)%1;
      ctx.globalAlpha = .35*(1-bubble);
      ellipse(ctx,x+(flip?1:-1)*(28+j*5)+Math.sin(bubble*10)*4,y-6-bubble*25,1.6+j*.34,1.6+j*.34,null,depth,1);
    }
  }
  ctx.globalAlpha = 1;
  const whaleTravel = time*.33+.55;
  const surfacing = .18 + .81*Math.pow(.5+.5*Math.sin(time*.84+1),1.45);
  swimmer(ctx,animal,716+Math.sin(whaleTravel)*158,604+Math.sin(time*1.7)*3,40,surfacing,Math.cos(whaleTravel)<0,glint);
  const birdTravel = time*.34+2;
  swimmer(ctx,'puffin',713+Math.sin(birdTravel)*190,626+Math.sin(time*2.1)*3.5,29,.87,Math.cos(birdTravel)<0,glint);
  ctx.restore();
}

export function drawArena(canvas, match, now, extra = 0) {
  const ctx = fit(canvas, WIDTH, HEIGHT);
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const time = now / 1000;
  const drift = match.phase === 'playing' ? extra : 0;
  if (match.phase === 'result' && !resultTimestamps.has(match)) resultTimestamps.set(match,now);
  const afterRound = match.phase === 'result' ? (now - resultTimestamps.get(match)) / 1000 : 0;
  const displayTime = match.time + drift + afterRound;
  drawWater(ctx,match.map,time);
  for (let i = 0; i < 53; i++) {
    const x = ((i * 181.87 + time * (6+i%8)) % WIDTH);
    const y = ((i * 83.7 + time * (10+i%10)) % HEIGHT);
    ellipse(ctx, x, y, i%6 === 0 ? 2.6 : 1.3, i%6 === 0 ? 2.5 : 1.25, i%4 === 0 ? '#e8fcffba' : '#d8f7ff62');
  }
  for (const team of SIDES) {
    const fort = match.forts[team];
    const mid = team === 'west' ? 258 : WIDTH-258;
    ellipse(ctx, mid, FLOOR+1, 162, 13, '#345b8d66');
    if (team === 'west') {
      path(ctx, [[61,535],[71,514],[94,508],[108,528],[110,542],[68,547]], '#78badc', '#437ba2', 2);
      path(ctx, [[61,535],[71,514],[94,508],[108,528],[84,523]], '#dbf5ff');
    } else {
      path(ctx, [[WIDTH-61,535],[WIDTH-71,514],[WIDTH-94,508],[WIDTH-108,528],[WIDTH-110,542],[WIDTH-68,547]], '#78badc', '#437ba2', 2);
      path(ctx, [[WIDTH-61,535],[WIDTH-71,514],[WIDTH-94,508],[WIDTH-108,528],[WIDTH-84,523]], '#dbf5ff');
    }
    const signX = team === 'west' ? 163 : WIDTH - 163;
    drawStationWall(ctx, team, match.map);
    drawFlag(ctx, signX, MAPS[match.map].stations.at(-1)[1]+41, team, time);
    for (const block of fort) drawBlock(ctx, block, team);
    const players = match.players.filter(p => p.team === team);
    for (const p of players) drawBear(ctx, p, time, displayTime, match.phase === 'lobby');
  }
  for (const p of match.players) if (p.aim) drawAim(ctx, match, p);
  for (const p of match.projectiles) drawProjectile(ctx, p, time, drift);
  for (const e of match.events) effect(ctx, e, displayTime - e.at);
}

export function drawController(canvas, player, match, selected, aim, now) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const ctx = fit(canvas, w, h);
  ctx.clearRect(0, 0, w, h);
  const scale = Math.min(w / 315, h / 250, 1.65);
  const x = w * .50;
  const y = h * .77;
  if (!player) return;
  const flip = direction(player.team) < 0;
  const side = flip ? -1 : 1;
  const color = COLORS[player.color].hex;
  drawLedge(ctx, { x, y }, side);
  ellipse(ctx, x-side*25, y+1, 71*scale, 12*scale, '#0c152f54');
  if (!isStanding(player)) {
    downedBear(ctx,player,x-side*24*scale,y,111*scale,side,match.phase === 'result' ? match.time+.6 : match.time);
    return;
  }
  const aimed = aim ? { ...aim, tool: selected, since: player.aim?.since ?? match.time } : null;
  const { pose, recoil, gun } = bearMotion(player, match.time, aimed);
  const size = isDucking(player,match.time) ? 82*scale : 111*scale + Math.sin(now / 350)*1.3;
  bearArt(ctx, player, pose, x - side*(24 + 12*recoil)*scale, y, size, flip);
  const cannonVisible = selected !== 'snow' || gun;
  const setup = gun || { power: .7, lift: .22, tool: selected !== 'snow' ? selected : 'penguin' };
  const barrel = shotGeometry(player, setup.tool, setup);
  if (cannonVisible) cannon(ctx, x+side*3*scale, y-22*scale, scale, flip, color, barrel.angle, recoil);
  if (aim) {
    const start = shotGeometry(player, selected, aim);
    const anchorX = x + (selected === 'snow' ? 9 : 3 + 38*Math.cos(start.angle))*side*scale;
    const anchorY = y + (selected === 'snow' ? -48 : -22 + 38*Math.sin(start.angle))*scale;
    for (const [px, py] of aimPreview(match,player,selected,aim).points) {
      const xx = anchorX + (px - start.x)*scale*.25;
      const yy = anchorY + (py - start.y)*scale*.34;
      if (xx > 10 && xx < w - 10 && yy > 9 && yy < h - 5) ellipse(ctx, xx, yy, 3*scale, 3*scale, color, '#183553', 1);
    }
  }
}
