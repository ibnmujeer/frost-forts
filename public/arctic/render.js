import { animals, themes, display, coop, reactions, weather } from './catalog.js';
import { objective } from './physics.js';
import { WIDTH, HEIGHT, RECOVERY, SPLASH_AT, isSliding, BEAR_HP, MAPS, TOOLS, COLORS, COLOR_KEYS, aimPreview, direction, isDucking, isStanding, station, shotGeometry, playerLabel } from './physics.js';

const SHOT_COLORS = { snow: '#d8f7ff', penguin: '#e4cbff', seal: '#97ffde', walrus: '#ffca83' };
const POSES = ['idle', 'scoop', 'windup', 'throw', 'recoil'];
const resultTimestamps = new WeakMap();
const sprites = {};
for (const name of ['expressions','bear-red', 'bear-climb', 'bear-moves', 'bear-knockout', 'penguin', 'seal', 'walrus', 'penguin-slide', 'seal-bounce', 'walrus-dive', 'cannon-barrel', 'beluga', 'orca', 'puffin', 'fish-shoal']) {
  sprites[name] = new Image();
  sprites[name].src = '/arctic/assets/' + name + (['expressions','bear-climb'].includes(name) ? '.png' : '.webp');
}

// Build a small costume atlas once at load. Preserve all outlines, fur and fabric highlights.
const costumes = {};
for (const name of ['bear-moves','bear-knockout','bear-climb','expressions']) {
  const sheet = sprites[name];
  sheet.addEventListener('load', () => {
    const tile = 116, rows = {'bear-moves':5, 'bear-knockout':2, 'bear-climb':3,expressions:9}[name];
    const atlas = document.createElement('canvas');
    atlas.width = tile*COLOR_KEYS.length;
    atlas.height = tile*rows;
    const pen = atlas.getContext('2d');
    if(name==='expressions'){
      const w=sheet.naturalWidth/3,h=sheet.naturalHeight/3;
      for(let i=0;i<9;i++)pen.drawImage(sheet,w*(i%3),h*Math.floor(i/3),w,h,0,i*tile,tile,tile);
    }else if (name==='bear-climb') {
      const width = sheet.naturalWidth/3;
      for (let i=0;i<3;i++) pen.drawImage(sheet,i*width,0,width,sheet.naturalHeight,0,i*tile,tile,tile);
    } else pen.drawImage(sheet,0,0,sheet.naturalWidth/8,sheet.naturalHeight,0,0,tile,atlas.height);
    const base = pen.getImageData(0,0,tile,atlas.height);
    for (let col=0;col<COLOR_KEYS.length;col++) {
      const tint = COLORS[COLOR_KEYS[col]].hex.slice(1).match(/../g).map(n=>parseInt(n,16));
      const tileData = pen.createImageData(tile,atlas.height);
      const out = tileData.data;
      out.set(base.data);
      for (let i=0;i<out.length;i+=4) {
        const r=out[i], g=out[i+1], b=out[i+2];
        if (!out[i+3] || r-g<28 || r-b<38 || r<95) continue;
        const mix = Math.min(1,(r-g-28)/56);
        const shine = Math.max(0,(g-74)*.75);
        for (let k=0;k<3;k++) {
          out[i+k] += mix*(tint[k]*(r-shine)/235 + shine - out[i+k]);
        }
      }
      pen.putImageData(tileData,col*tile,0);
    }
    costumes[name] = atlas;
  });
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
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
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
  const sheet = costumes['bear-moves'] || sprites['bear-moves'];
  const col = Math.max(0, COLOR_KEYS.indexOf(player.color));
  const row = POSES.indexOf(pose);
  if (!sheet.width) return art(ctx, 'bear-red', x, y, height, flip);
  const size = sheet.width / COLOR_KEYS.length;
  ctx.save();
  ctx.translate(x,y + height * 6 / (sprites['bear-moves'].naturalWidth/8));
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
  const sheet = costumes['bear-knockout'] || sprites['bear-knockout'];
  const col = COLOR_KEYS.indexOf(player.color);
  const frame = sheet.width / COLOR_KEYS.length;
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

function bearBadge(ctx, p, x, y, tint, mine) {
  ctx.textAlign = 'center';
  const label = mine ? 'YOU' : p.nick||playerLabel(p);
  const dark = '#061631';
  rounded(ctx,x-32,y-20,64,40,11,dark,mine ? '#fff' : dark, mine ? 4 : 2);
  rounded(ctx,x-30,y-18,60,25,9,tint);
  ctx.fillStyle = ['sapphire','violet','coral','rose'].includes(p.color) ? '#fff' : dark;
  ctx.font = 'bold 20px Space, sans-serif';
  ctx.fillText(label,x,y+2,56);
  rounded(ctx,x-26,y+10,52,6,3,'#424d63');
  const ratio = p.hp / p.maxHP;
  rounded(ctx,x-26,y+10,52*ratio,6,3,ratio > .66 ? '#60ff9f' : ratio > .33 ? '#ffd444' : '#ff4058');
}

function slide(ctx, p, age) {
  const levels = MAPS[p.map].stations;
  const startX=levels[p.slot][0],startY=station(p).y;
  const finish = 379 + p.slot*30;
  const water = 598 + p.slot*9;
  const tint = COLORS[p.color].hex;
  const dir = direction(p.team);
  ctx.save();
  if (dir < 0) { ctx.translate(WIDTH,0); ctx.scale(-1,1); }
  if (age < SPLASH_AT) {
    const t = age / SPLASH_AT;
    const u = Math.max(0,(t-.19)/.81);
    const y = startY + (water-startY)*u*u - Math.sin(Math.min(1,t/.28)*Math.PI)*21;
    let x = startX + 36;
    if (t < .19) x = startX - 24 + 60*t/.19;
    else if (y > levels[0][1]) {
      x = levels[0][0]+36+(finish-levels[0][0]-36)*(y-levels[0][1])/(water-levels[0][1]);
    } else {
      for (let i=p.slot;i>0;i--) {
        const [ax,ay] = levels[i], [bx,by] = levels[i-1];
        if (y <= by) { x = ax+36+(bx-ax)*Math.max(0,(y-ay)/(by-ay)); break; }
      }
    }
    for (let i=1;i<6;i++) ellipse(ctx,x-i*8,y-i*(p.slot+1)*3,10-i,9-i,'#f4ffffd9');
    ctx.translate(x,y-21);
    ctx.rotate(Math.sin(t*10)*.20 + u*.44);
    downedBear(ctx, { ...p, koAt: 0 }, 0, 21, 88, 1, age);
    ellipse(ctx,0,-50,8,8,tint,'#0d2245',3);
  } else {
    const u = Math.min(1,(age-SPLASH_AT)/.57);
    ctx.globalAlpha = 1-u;
    ellipse(ctx,finish,water,22+u*64,5+u*10,null,'#ffffff',4);
    ellipse(ctx,finish,water,15+u*40,3+u*4,'#67e4ff',tint,3);
    for (let i=-5;i<=5;i++) {
      const x = finish + i*(3+u*13);
      const h = 58 + (i%2)*9 - Math.abs(i)*5;
      const y = water - Math.sin(Math.PI*(.13+.87*u))*h;
      ellipse(ctx,x,y,8-4*u,12-7*u,'#a1efff','#f8ffff',3);
      ellipse(ctx,x+i*3,y-20,3,4,'#fff');
    }
  }
  ctx.restore();
}

function climb(ctx, player, age) {
  const levels = MAPS[player.map].stations;
  const homeX=levels[player.slot][0],homeY=station(player).y;
  const water = 598 + player.slot*9;
  const start = SPLASH_AT + .28;
  const progress = Math.min(1,(age-start)/(RECOVERY-start));
  const hops = player.slot+2;
  const stride = progress*hops;
  const step = Math.min(hops-1, Math.floor(stride));
  const phase = stride-step;
  const point = i => {
    if (i<0) return [379+player.slot*30,water+16];
    if (i>player.slot) return [homeX-24,homeY];
    const [x,y] = levels[i];
    return [x+38,y+5];
  };
  const [x0,y0] = point(step-1);
  const [x1,y1] = point(step);
  const spring = Math.sin(Math.PI*phase);
  const x = x0+(x1-x0)*phase;
  const y = y0+(y1-y0)*phase - spring*23;
  const frame = phase<.2 ? 0 : phase<.62 ? 1 : 2;
  const size = 78;
  ctx.save();
  if (player.team==='east') {ctx.translate(WIDTH,0);ctx.scale(-1,1);}
  if (step===0) {
    ctx.beginPath();
    ctx.rect(0,0,WIDTH,water);
    ctx.clip();
  }
  for (let i=0;i<3;i++) {
    ellipse(ctx,x0+phase*(i*8-5),y0-phase*14+i*4,6*(1-phase),4*(1-phase),'#eefcff');
  }
  climbingPose(ctx,player,x,y,size,frame);
  ctx.restore();
}

function climbingPose(ctx,player,x,y,size,frame) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(-1,1);
  const atlas = costumes['bear-climb'];
  if (atlas) {
    const tile = atlas.height/3;
    ctx.drawImage(atlas,COLOR_KEYS.indexOf(player.color)*tile,frame*tile,tile,tile,-size/2,-size,size,size);
  } else bearArt(ctx,player,'scoop',0,0,size,false);
  ctx.restore();
}

function expression(p,m,t,hit){
  if(hit)return 3;
  if(m.phase==='result')return won(m,p)?7:5;
  if(p.emote)return ({laugh:1,dance:7,heart:0})[p.emote.key]??8;
  if(p.hitAt!=null&&t-p.hitAt<3.8)return 2;
  if(m.world.duel||p.hp<p.maxHP*.22)return 4;
  if(p.ice>t||m.world.danger?.targets.includes(m.players.indexOf(p)))return 5;
  if(p.dance>t||p.readyUp)return 0;
  if(t>12&&t-(p.lastThrow||0)>12)return 6;
  if(m.events.some(e=>e.kind==='puff'&&Math.abs(e.x-station(p).x)<140))return 1;
  return -1;
}
function drawBear(ctx, p, time, matchTime, idle, mine, aim, hit,m) {
  const { x, y } = station(p);
  const dir = direction(p.team);
  const tint = COLORS[p.color].hex;
  const age = p.hitAt == null ? Infinity : matchTime - p.hitAt;
  if (!isStanding(p)) return;
  if (age < RECOVERY) {
    bearBadge(ctx,p,x-dir*100,y-37,tint,mine);
    return;
  }
  const flinch = hit ? Math.sin(Math.PI*Math.min(1,Math.max(0,matchTime-hit.at)/.26)) : 0;
  const { pose, recoil, gun } = bearMotion(p, matchTime, mine ? aim : p.aim);
  const size = isDucking(p,matchTime) ? 62 : 84 + Math.sin(time * 3 + p.slot) * 1.4;
  ellipse(ctx,x-dir*23,y,37,7,'#12284a');
  ellipse(ctx,x-dir*23,y,34,5,tint);
  const face=pose==='idle'?expression(p,m,matchTime,hit):-1;
  const poses=costumes.expressions;
  if(poses && face>=0){
    const tile=poses.width/8;
    ctx.save();ctx.translate(x-dir*24+(face===2?Math.sin(time*35)*2:0),y-flinch*7);ctx.scale(dir,1);
    ctx.drawImage(poses,tile*COLOR_KEYS.indexOf(p.color),tile*face,tile,tile,-size*.5,-size*.95,size,size);
    ctx.restore();
  }else bearArt(ctx,p,flinch > .3 ? 'recoil' : pose,x-dir*(24+7*recoil+flinch*10),y-flinch*6,size,dir<0);
  if (gun) cannon(ctx,x+dir*3,y-22,1,dir<0,tint,shotGeometry(p,gun.tool,gun).angle,recoil);
  if (!idle || !p.bot) bearBadge(ctx,p,x-dir*100,y-37,tint,mine);
}

// Compress only the upper sky so even a high walrus launch stays in view.
const skyY = y => y < 170 ? 24 + 146*Math.exp((y-170)/146) : y;
const previews = new Map();
function drawAim(ctx, match, player, aim, ringOnly, occupied) {
  const color = COLORS[player.color].hex;
  const key = [match.round,player.map,player.team,player.slot,player.mark,aim.tool,aim.power,aim.lift].join('/');
  let preview = previews.get(player.color);
  if (!preview || preview.key !== key || preview.until < match.time || preview.time > match.time) {
    preview = { ...aimPreview(match,player,aim.tool,aim), key, time: match.time, until: match.time+.05 };
    previews.set(player.color,preview);
  }
  const { points, target, end } = preview;
  const ink = '#091535';
  if (!ringOnly) {
    ctx.beginPath();
    let last;
    for (const [x,py] of points) {
      const y = skyY(py);
      if (y < 8 || (last && Math.hypot(last[0]-x,last[1]-y)<25)) continue;
      ctx.moveTo(x+7,y);
      ctx.arc(x,y,7,0,Math.PI*2);
      last = [x,y];
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  }
  if(!ringOnly&&player.job==='sniper'&&target){
    const spot=bearTarget(target,match.time);
    ctx.save();ctx.setLineDash([6,6]);ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(spot.x,spot.y-90);ctx.lineTo(spot.x,spot.y+75);ctx.stroke();ctx.restore();
  }
  const n = target ? occupied.get(target.id) || 0 : 0;
  if (target) occupied.set(target.id,n+1);
  const r = target ? 40+10*n : 19;
  ellipse(ctx,end.x,skyY(end.y),r,r,null,'#fff',12);
  ellipse(ctx,end.x,skyY(end.y),r,r,null,ink,10);
  ellipse(ctx,end.x,skyY(end.y),r,r,null,color,6);
}

function drawProjectile(ctx, p, time, extra) {
  const options = TOOLS[p.tool];
  const radius = p.giant||p.gold?27:options.radius;
  if(p.returning||p.heart!=null)extra=0;
  const x = p.x + p.vx * extra;
  const y = skyY(p.y + p.vy * extra);
  const flip = direction(p.team) < 0;
  for (let i = 5; i > 0; i--) {
    const distance = i * .023;
    ctx.globalAlpha = .92 - i*.14;
    const drift = Math.sin(time*14 + i*2) * i;
    ellipse(ctx, x - p.vx * distance, y - p.vy * distance + drift, radius * (.55 - .063*i), radius * (.36 - .053*i), SHOT_COLORS[p.tool]||'#8fffea');
  }
  ctx.globalAlpha = 1;
  if(p.gold)ellipse(ctx,x,y,radius+5,radius+5,'#ffd431','#fff3ab',4);
  if (p.tool === 'snow') snowball(ctx, x, y, radius);
  else if(animals[p.tool])wild(ctx,p.tool,x,y,p.giant?94:62,flip);
  else {
    const bouncing = p.tool === 'seal' && p.bounceAt !== undefined && p.age - p.bounceAt < .3 && !p.slide;
    const sprite = p.slam ? 'walrus-dive' : bouncing ? 'seal-bounce' : p.tool === 'penguin' && (p.slide || p.used) ? 'penguin-slide' : p.tool;
    if(p.combo==='penguin/seal')art(ctx,'penguin',x,y-14,44,flip);
    const height = p.giant?79:p.tool === 'seal' ? 38 : p.tool === 'walrus' ? 66 : p.used ? 28 : 47;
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
  const chunks = e.kind === 'slam' || e.kind === 'ko';
  for (let i = 0; i < (chunks ? 10 : 6); i++) {
    const phase = i * 2.39 + e.id * .17;
    const travel = (chunks ? 18 : 10) + t * (22 + (i%4)*9);
    const x = e.x + Math.cos(phase) * travel;
    const y = e.y + Math.sin(phase) * travel + 17*t*t;
    const size = (chunks ? 9 : 11) * (1-t*.55) + i%3;
    if (chunks && i%2) path(ctx, [[x-size,y],[x,y-size],[x+size*.7,y-2],[x+size*.3,y+size],[x-3,y+size*.5]], fill, '#f2fbff', 1);
    else ellipse(ctx, x, y, size, size*.83, fill, '#f1fbff99', 1.5);
  }
  const exclamation = { heal:'+'+e.amount, gift:'SURPRISE!',crack:'CRACK!',dash:'DASH!',split: 'TRIPLE!', skip: 'BOING!', slam: 'WHUMP!', hit: '−' + e.amount, ko: 'K.O.!' }[e.kind];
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
  const ratio = Math.min(2, window.devicePixelRatio || 1, (canvas.id==="phone-canvas"?1060:1440) / Math.max(1,canvas.clientWidth));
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

// The stage is static. Paint one snowy mountainside once and mirror it on the far shore.
let slope, slopeMap;
function mountains(ctx, map) {
  if (!slope || slopeMap !== map) {
    slope = document.createElement('canvas');
    slope.width = 440;
    slope.height = 570;
    slopeMap = map;
    const c = slope.getContext('2d');
    const levels = MAPS[map].stations.map(([x,y])=>[x+96,y]);
    const [[base,baseY],[low,lowY],[high,highY],[top,topY]] = levels;
    const [light, snow, ice, shade, rock, ink] = {
      'glacier-bay': ['#ffffff','#c4f3ff','#7ccfe9','#4b8fc2','#346296','#193c66'],
      'sunbreak-strait': ['#fffbed','#ffe1bb','#b6d5eb','#808ec0','#655a8e','#413960'],
      'moonlit-fjord': ['#faf9ff','#cbd7ff','#a297f3','#7671c9','#464682','#2b2b62'],
    }[map];
    const peak = top-121, summit = topY-132;
    c.lineJoin = 'round';
    const facet = (pts, color, width=0) => path(c,pts,color,width && ink,width);
    const ridge = [[-5,summit+103],[36,summit+68],[64,summit+78],[peak-8,summit+4],[peak+3,summit],
      [peak+31,summit+34],[peak+41,summit+35],[top-41,topY-38],[top+13,topY-3],
      [high+11,highY-11],[low+10,lowY-9],[base+19,baseY-1],[423,540],[399,551],[318,547],
      [260,554],[176,545],[98,551],[-5,546]];
    facet(ridge,ice,3);
    facet([[-5,summit+106],[35,summit+69],[61,summit+80],[10,topY+18],[-5,topY+23]],snow);
    facet([[peak,summit+5],[peak+42,summit+40],[top,topY],[high+10,highY],[low+9,lowY],[base+11,baseY],[263,522],[122,427],[peak+16,topY+5]],shade);
    facet([[peak,summit+5],[peak-17,topY-14],[peak-5,topY-31],[peak+9,topY+23],[peak-6,topY+56],[peak-46,topY+93],[peak-74,topY+15],[peak-56,topY-58]],snow);
    facet([[peak+17,summit+46],[top-39,topY-14],[top-66,topY-22],[top-32,highY-4],[peak+16,topY+6]],rock);
    facet([[-5,topY+44],[peak-67,topY-11],[peak-77,topY+48],[peak-25,topY+18],[top-130,highY+5],[top-73,highY-2],[low-21,lowY+24],[base-20,baseY+13],[-5,533]],shade);
    facet([[peak-74,summit+82],[peak-8,summit+4],[peak+3,summit],[peak+31,summit+34],[peak+41,summit+35],[top-51,topY-48],[peak+36,summit+58],[peak+29,summit+66],[peak+3,summit+29],[peak-13,summit+69],[peak-18,summit+52],[peak-58,topY-22],[peak-43,summit+67]],light);
    facet([[peak+3,summit+3],[peak+39,summit+39],[peak+29,summit+43],[peak+34,summit+58],[peak+3,summit+28]],snow);
    for (const [x,y] of levels.slice(1)) {
      facet([[x-150,y+46],[x-101,y-17],[x-83,y-13],[x-28,y-1],[x+9,y],[x+29,y+48],[x+18,y+76],[x-35,y+72],[x-77,y+48]],ice);
      facet([[x-138,y+58],[x-89,y+1],[x-95,y+23],[x-60,y+21],[x-121,y+64]],rock);
      facet([[x-68,y+10],[x+14,y+1],[x+32,y+53],[x+8,y+38],[x-20,y+29]],shade);
    }
    // Deep drifts and a bright continuous chute just beyond the players' feet.
    for (const [x,y] of [...levels].reverse()) {
      const bottom = x===base;
      const [nx,ny] = bottom ? [422,542] : levels[levels.findIndex(pair=>pair[0]===x)-1];
      c.beginPath();
      c.moveTo(x-126,y+14);
      c.quadraticCurveTo(x-84,y-18,x-39,y-8);
      c.bezierCurveTo(x+21,y-13,x+19,y-9,x+33,y+13);
      c.lineTo(nx+24,ny-6);
      c.lineTo(nx,ny+4);
      c.lineTo(x+6,y+18);
      c.quadraticCurveTo(x-12,y+9,x-31,y+15);
      c.lineTo(x-60,y+31);
      c.quadraticCurveTo(x-59,y+10,x-126,y+14);
      c.fillStyle = snow;
      c.fill();
      c.beginPath();
      c.moveTo(x-120,y+9);
      c.quadraticCurveTo(x-79,y-15,x-31,y-8);
      c.quadraticCurveTo(x+19,y-14,x+30,y+9);
      c.lineTo(nx+20,ny);
      c.lineTo(nx+6,ny);
      c.quadraticCurveTo(x+25,y+14,x+11,y+7);
      c.quadraticCurveTo(x+3,y+1,x-21,y+6);
      c.lineTo(x-45,y+14);
      c.quadraticCurveTo(x-56,y-5,x-120,y+9);
      c.fillStyle = light;
      c.fill();
    }
    // Snow-laden firs silhouetted against the glacier.
    for (const [x,y,h] of [[22,437,154],[94,440,102],[135,467,83],[59,501,170],[201,517,97],[157,527,136],[244,535,68]]) {
      for (let j=0;j<4;j++) {
        const r=h*(.28-.045*j), a=y-h*(.1+j*.21);
        facet([[x-r,a],[x,a-h*.38],[x+r,a],[x+5,a-4],[x,a+6],[x-9,a-3]],ink);
        facet([[x-r,a-4],[x-r*.5,a-h*.2],[x,a-h*.39],[x+r*.45,a-h*.19],[x+r,a-5],[x+r*.41,a-9],[x+2,a-3],[x-7,a-10]],snow);
        facet([[x-r,a-4],[x,a-h*.39],[x+r*.7,a-h*.12],[x,a-h*.2],[x-3,a-h*.12]],light);
      }
    }
    c.beginPath();
    c.moveTo(-4,475);
    c.bezierCurveTo(68,452,87,526,183,510);
    c.bezierCurveTo(263,496,268,545,417,532);
    c.lineTo(409,545);
    c.quadraticCurveTo(199,572,-4,540);
    c.fillStyle=snow;
    c.fill();
    c.beginPath();
    c.moveTo(-4,473);
    c.bezierCurveTo(78,451,60,516,183,504);
    c.bezierCurveTo(250,494,269,534,402,532);
    c.quadraticCurveTo(275,550,196,521);
    c.quadraticCurveTo(80,547,-4,517);
    c.fillStyle=light;
    c.fill();
    for (const [x,y,r] of [[37,499,32],[72,515,15],[168,527,20],[233,508,14],[300,537,23]]) {
      ellipse(c,x,y,r,r*.21,snow);
      ellipse(c,x-1,y-3,r*.75,r*.18,light);
    }
  }
  ctx.drawImage(slope,-96,0);
  ctx.save();
  ctx.translate(WIDTH,0);
  ctx.scale(-1,1);
  ctx.drawImage(slope,-96,0);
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

export function drawArena(canvas, match, now, extra = 0, viewer = null, aim = null) {
  const ctx = fit(canvas, WIDTH, HEIGHT);
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const time = now / 1000;
  const drift = match.phase === 'playing' ? extra : 0;
  if (match.phase === 'result' && !resultTimestamps.has(match)) resultTimestamps.set(match,now);
  const afterRound = match.phase === 'result' ? (now - resultTimestamps.get(match)) / 1000 : 0;
  const displayTime = Math.max(0,match.time + drift + afterRound*.59);
  const base=MAPS[match.map].base||match.map;
  if(match.world.duel && !match.replay){
    const zoom=Math.min(.048,(displayTime-match.world.duel)*.035);
    ctx.translate(-WIDTH*zoom/2,-HEIGHT*zoom/2);ctx.scale(1+zoom,1+zoom);
  }
  drawWater(ctx,base,time);
  mountains(ctx,base);
  scenery(ctx,match,time,displayTime);
  ctx.beginPath();
  for (let i = 0; i < 38; i++) {
    const x = (i * 181.87 + time * (6+i%8)) % WIDTH;
    const y = (i * 83.7 + time * (10+i%10)) % HEIGHT;
    const r = i%6 === 0 ? 2.6 : 1.4;
    ctx.moveTo(x+r,y);
    ctx.arc(x,y,r,0,Math.PI*2);
  }
  ctx.fillStyle = '#efffff99';
  ctx.fill();
  for (const p of match.players) {
    const idle=match.phase==='lobby';
    const hit=match.events.find(e=>e.target===p.id && ['hit','ko'].includes(e.kind) && displayTime-e.at<.26);
    const {x,y}=station(p),dir=direction(p.team);
    let arriving=idle&&!p.bot?Math.max(0,1-(performance.now()-(entrances.get(p.id)?.since??0))/850):0;
    if(idle&&!p.bot&&entrances.get(p.id)?.key!==p.arrived){arriving=1;entrances.set(p.id,{key:p.arrived,since:performance.now()});}
    if(entrances.size>32)entrances.clear();
    const bop=p.dance>displayTime||p.emote?.key==='dance'||(match.phase==='result'&&p.hp&&won(match,p));
    const shift=bop?-Math.abs(Math.sin(time*(p.gear==='disco'?16:10)))*13:p.ice>displayTime?Math.sin(time*42)*2:0;
    ctx.save();
    ctx.translate(-dir*arriving*arriving*240,shift-Math.sin(arriving*Math.PI)*38);
    if(arriving>0){
      rounded(ctx,x-22*dir-53,y,106,9,4,'#c94f38','#fff2bc',3);
      rounded(ctx,x-22*dir-50,y+14,101,6,3,'#ed9440','#643020',2);
      for(const n of [-30,30])rounded(ctx,x-22*dir+n,y+8,6,9,2,'#7c3627');
    }
    drawBear(ctx,p,time,displayTime,idle,p.id===viewer,aim,hit,match);
    if(isStanding(p)&&!isSliding(p,displayTime))costume(ctx,p,match,time,displayTime,hit);
    ctx.restore();
  }
  for (const p of match.players) {
    if (p.hitAt == null) continue;
    const age = displayTime-p.hitAt;
    if (age < SPLASH_AT+.57) slide(ctx,p,age);
    if (p.hp && age >= SPLASH_AT+.28 && age < RECOVERY) climb(ctx,p,age);
  }
  if(afterRound<.5)for (const p of match.projectiles) {
    drawProjectile(ctx,p,time,drift);
    const owner=match.players.find(b=>b.id===p.owner);
    if(owner?.gear==='star'||owner?.gear==='heart')label(ctx,owner.gear==='star'?'✦':'♥',p.x-direction(p.team)*48,skyY(p.y),23,'#ffdf6a');
  }
  for (const e of match.events) effect(ctx,e.y < 170 ? {...e,y:skyY(e.y)} : e,displayTime-e.at);
  overlays(ctx,match,viewer,match.time<0?match.time:displayTime);
  if (match.phase !== 'playing') return;
  const occupied = new Map();
  for (const p of match.players) {
    if (!isStanding(p) || isSliding(p,match.time)) continue;
    if (viewer === p.id && aim) drawAim(ctx,match,p,aim,false,occupied);
    else if (!viewer && p.aim?.ring) drawAim(ctx,match,p,p.aim,true,occupied);
  }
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
  if (isStanding(player) && isSliding(player,match.time) && match.time-player.hitAt >= SPLASH_AT+.28) {
    const progress = (match.time-player.hitAt-SPLASH_AT-.28)/(RECOVERY-SPLASH_AT-.28);
    const hop = progress*(player.slot+2)%1;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(side*scale,scale);
    climbingPose(ctx,player,65-89*progress,58*(1-progress)-Math.sin(hop*Math.PI)*21,111,hop<.2?0:hop<.62?1:2);
    ctx.restore();
    return;
  }
  if (!isStanding(player) || isSliding(player,match.time)) {
    downedBear(ctx,{...player,koAt:player.hitAt},x-side*24*scale,y,111*scale,side,match.phase === 'result' ? match.time+.6 : match.time);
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
}

const entrances=new Map();
const sheet=new Image();
sheet.src='/arctic/assets/wild.png';
const scenes=new Map();
export function landscape(map){
  if(scenes.has(map))return scenes.get(map);
  const idx=Object.keys(themes).indexOf(map);
  const img=new Image();
  const task=new Promise(resolve=>{
    img.onload=()=>{
      if(idx<0)return resolve(img);
      const c=document.createElement('canvas');
      c.width=img.width;c.height=Math.round(img.height/4);
      c.getContext('2d').drawImage(img,0,img.height*(idx%4)/4+2,img.width,img.height/4-4,0,0,c.width,c.height);
      resolve(c);
    };
    img.onerror=()=>resolve(null);
  });
  img.src='/arctic/assets/'+(idx<0?map+'.webp':'worlds'+(1+Math.floor(idx/4))+'.png');
  scenes.set(map,task);return task;
}
function wild(c,name,x,y,size,flip=false){
  if(!sheet.naturalWidth)return;
  const i=name==='yeti'?8:Object.keys(animals).indexOf(name);
  const w=sheet.width/3,h=sheet.height/3;
  c.save();c.translate(x,y);if(flip)c.scale(-1,1);
  c.drawImage(sheet,w*(i%3),h*Math.floor(i/3),w,h,-size/2,-size/2,size,size);c.restore();
}
function label(c,str,x,y,size=24,fill='white',max=900){
  c.save();c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
  c.font='bold '+size+'px Space, sans-serif';c.strokeStyle='#0b1934';c.lineWidth=Math.max(3,size*.17);
  c.strokeText(str,x,y,max);c.fillStyle=fill;c.fillText(str,x,y,max);c.restore();
}
function won(m,p){
  return m.winner===p.team||m.winner==='bears'||m.winner==='seat'+m.players.indexOf(p);
}
function costume(c,p,m,time,t,hit){
  const {x,y}=station(p),d=direction(p.team),cx=x-d*24,cy=y-(isDucking(p,t)?52:72);
  const i=m.players.indexOf(p);
  if(p.shield>t||p.ice>t||p.boost>t)ellipse(c,cx,y-36,49,53,p.ice>t?'#5bdfffaa':'#61e6ff30',p.boost>t?'#ffe353':'#afffff',4);
  if(p.suit==='shades')rounded(c,cx+5*d-15,cy+21,30,10,4,'#131433','#64f7ff',2);
  if(p.suit==='hero')path(c,[[cx-12*d,cy+30],[cx-51*d,cy+38+Math.sin(time*8)*7],[cx-28*d,y-6]],'#fa274b','#69113e',2);
  if(p.suit==='tuft')label(c,'✷',cx,cy,28,'#f751ac');
  if(p.suit==='aurora')for(let j=0;j<4;j++)label(c,'✦',cx+37*Math.cos(time*3+j*1.57),y-34+37*Math.sin(time*3+j*1.57),20,'#61ffe2');
  if(p.suit==='crown'||(m.mode==='king'&&p.slot===3)) label(c,'♛',cx,cy-5,m.mode==='king'?42:26,'#ffe44d');
  if(p.gear==='gold'&&(p.aim?.tool||p.action?.tool)&& (p.aim||p.action).tool!=='snow'&&(p.aim||t-p.action.at<.32))
    ellipse(c,x+5*d,y-14,15,15,'#fec546','#774312',3);
  let say='';
  if(m.phase==='lobby'&&p.readyUp)say='✓';
  else if(m.mode==='gold'&&m.world.gold===i)say='GOLD';
  else if(p.emote)say=reactions[p.emote.key];
  else if(p.ice>t)say='❄';
  else if(p.charge>=100&&m.phase==='playing')say='⚡';
  else if(t-p.catchAt<.44&&t>=0)say='🧤';
  else if(hit)say='💢';
  else if(p.dance>t&&t>0)say='✦';
  else if(p.hp<p.maxHP*.22&&m.phase==='playing')say='😬';
  else if(t>10&&t-(p.lastThrow||0)>10&&Math.sin(time*2)>0)say='Zzz';
  else if(p.hitAt!=null&&t-p.hitAt<3.7)say='🥶';
  else if(m.events.some(e=>e.kind==='puff'&&Math.abs(e.x-x)<145))say='😂';
  if(say)label(c,say,cx+d*48,cy+6,25,'#ffe64f');
}
function scenery(c,m,time,t){
  const w=m.world;
  if(m.map==='pirate')for(const d of [1,-1]){
    c.save();c.translate(d===1?0:1440,Math.sin(t*1.7)*d*13);c.scale(d,1);
    path(c,[[0,526],[351,526],[295,598],[0,598]],'#8a4d38','#442536',6);
    for(let i=0;i<5;i++)ellipse(c,29+i*58,562,14,14,'#163c55','#ffbe5d',4);
    label(c,'☠',92,180,68);c.restore();
  }
  if(m.map==='city')for(const x of [0,1110]){
    rounded(c,x,535,330,126,3,'#203451','#5b8daf',4);
    for(let j=0;j<22;j++)c.fillStyle=j%3?'#ffe29b':'#537ebb',c.fillRect(x+10+(j%11)*29,558+Math.floor(j/11)*36,14,21);
  }
  if(m.map==='village'){
    const y=435+65*Math.sin(t*1.6);
    rounded(c,641,y,158,13,5,'#bf4632','#391f33',4);
    for(let i=0;i<5;i++)rounded(c,650+32*i,y-25,6,26,3,'#a32e37');
    rounded(c,640,y-25,158,5,2,'#f29960');
  }
  if(m.map==='crystal')path(c,[[675,577],[690,425],[720,370],[752,421],[765,577]],'#58faff88','#d4faff',4);
  if(m.map==='volcano'||m.map==='city')for(let i=0;i<12;i++){
    const k=(i/12+time*.58)%1;
    ellipse(c,720+30*Math.cos(i*19),570-300*k,8+k*20,6+k*11,'rgba(255,255,255,'+(.55-.55*k)+')');
  }
  if(m.map==='candy')for(let x=370;x<1110;x+=94)ellipse(c,x,580,49,17,'#ec5ba7','#ffccfa',4);
  if(w.sky==='ice'||w.sky==='tide'){
    const y=w.sky==='ice'?535:495;
    c.fillStyle=w.sky==='ice'?'#c7fdffda':'#35abc697';c.fillRect(315,y,810,600-y);
  }
  for(const p of m.players){
    const {x,y}=station(p),d=direction(p.team);
    if(p.cracks||p.rock){
      if(p.drop)ellipse(c,x-d*19,y-p.drop,40,11,'#3171a7');
      drawLedge(c,{x:x-21*d,y},d);
      path(c,[[x-31,y],[x-18,y-6],[x-22,y+5],[x+4,y-3]],'#225185','#335276',2);
    }
    if(p.blink>t)ellipse(c,x,y-55,22,20,'#f8fdff');
    if(!p.hp&&t-p.koAt>1.28){
      const fx=720-d*(63+86*p.slot+Math.sin(time+p.slot)*10),fy=620+Math.sin(time*3+p.slot)*7;
      ellipse(c,fx,fy,34,10,COLORS[p.color].hex,'#fff',3);
      downedBear(c,p,fx,fy,49,d,t);
    }
  }
  if(w.sea)wild(c,'orca',720,640-164*Math.sin(Math.PI*(t-w.sea.at)/3),158);
  const k=time%30;
  if(k<5)wild(c,'octopus',895,684-80*Math.sin(Math.PI*k/5),94);
  if(k>=6&&k<11)for(let i=0;i<3;i++)art(c,'penguin-slide',367+(k-6)*131+i*37,604+i*7,31);
  if(k>12&&k<17){
    const x=940-(k-12)*99;
    art(c,'seal',x,632,45,true);snowball(c,x-19,590,9);
  }
  if(k>21&&k<25)for(let i=0;i<12;i++){
    const u=(time*1.5+i*.17)%1;
    ellipse(c,715+u*(i-6)*10,610-83*Math.sin(Math.PI*u),4,7,'#baf6ff');
  }
  if(m.phase!=='result'&&(coop(m)||m.mode==='hill')){
    const b=objective(m);
    if(m.mode==='hill'){
      path(c,[[651,b.y+41],[720,b.y-41],[789,b.y+41],[720,b.y+67]],'#a8faff','#214f8c',5);
      label(c,'⚑',720,b.y-37,71,w.holder==='west'?'#ffa871':w.holder?'#7ccaff':'#ffe44a');
    }else{
      wild(c,'yeti',b.x,b.y,b.r*2);
      rounded(c,b.x-102,b.y-b.r-18,204,16,8,'#091533');
      rounded(c,b.x-98,b.y-b.r-15,196*w.hp/w.max,10,5,'#ff607a');
    }
  }
  if(w.supply){
    const {x,y}=w.supply;
    ellipse(c,x,y-52,34,39,m.map==='christmas'?'#ff384e':'#f9a13a','#6e3237',4);
    ellipse(c,x,y-52,15,39,'#fff1c7');rounded(c,x-24,y-20,48,43,7,'#fba144','#603344',4);
    label(c,'?',x,y,30);
  }
}

function overlays(c,m,viewer,t){
  const w=m.world,me=m.players.find(p=>p.id===viewer);
  if(t>=0&&(w.sky==='snow'||me?.blind>t)){
    c.fillStyle=me?.blind>t?'#e5ffffa1':'#f0ffff56';c.fillRect(0,0,WIDTH,HEIGHT);
    for(let i=0;i<96;i++)ellipse(c,(i*117+t*600)%WIDTH,(i*91+t*158)%HEIGHT,8,4,'#fff');
  }
  if(w.sky==='lights')for(let i=0;i<50;i++)ellipse(c,20+i*30,95+20*Math.sin(i*.3+t),26,54,'#66ffcb32');
  if(w.danger)for(const i of w.danger.targets){
    const q=m.players[i],s=station(q);
    if(!q.hp)continue;
    label(c,'▼',s.x,s.y-97,36,'#ff365d');
    const u=Math.min(1,Math.max(0,1-(w.danger.at-t)/1.45));
    snowball(c,s.x,25+(s.y-73)*u*u,19);
  }
  for(const e of m.events){
    if(e.kind==='dash')wild(c,'fox',e.x,e.y,60);
    if(e.kind==='buoy'){const a=station(m.players.find(p=>p.id===e.owner));const u=Math.min(1,(t-e.at)*1.5);ellipse(c,a.x+(e.x-a.x)*u,a.y+(e.y-a.y)*u-120*Math.sin(Math.PI*u),23,12,null,'#ff6526',8);}
  }
  if(m.phase!=='playing')return;
  if(t<0){label(c,Math.ceil(-t),720,319,154,'#ffec84');return;}
  const banner=w.notice;
  if(banner){
    const age=t-banner.at;
    if(banner.kind==='wave')for(let i=0;i<10;i++)ellipse(c,720+direction(banner.side)*(age*410-i*21),535,48,133-i*10,'#57d9ffcc','#fff',4);
    if(banner.kind==='stampede')wild(c,'mammoth',720+direction(banner.side)*(age-1)*530,470,188,banner.side==='east');
    if(['rain','storm','freeze','shield','avalanche'].includes(banner.kind)&&age<1.4)
      for(let i=0;i<16;i++)label(c,banner.kind==='shield'?'⬡':'❄',360+i*48,108+age*age*(150+i%4*45),31,'#91efff');
    label(c,banner.title,720,183,banner.kind==='duel'?72:34,'#ffed91',670);
  }
  if(m.replay)return;
  let info=w.sky?weather[w.sky]+(w.sky==='wind'?(w.wind>0?' →':' ←'):''):'';
  if(m.mode==='survival')info+='   Wave '+w.wave+'/5';
  if(m.mode==='hill')info+='  Summit • '+w.hold.map(v=>Math.floor(v)+'s').join(' / ');
  if(m.mode==='cup')info+='   Series '+m.score.join(' – ');
  if(m.mode==='gold')info+='   Gold • '+display(m.players[w.gold]);
  if(info)label(c,info,720,125,26);
}

