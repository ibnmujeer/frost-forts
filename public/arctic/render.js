import { animals, display, coop, weather } from './catalog.js';
import { objective, bearTarget, bridgeHeight, isMap, DEFAULT_MAP } from './physics.js';
import { WIDTH, HEIGHT, RECOVERY, SPLASH_AT, isSliding, BEAR_HP, MAPS, TOOLS, COLORS, COLOR_KEYS, aimPreview, direction, isDucking, isStanding, station, shotGeometry, playerLabel } from './physics.js';

const SHOT_COLORS = { snow: '#d8f7ff', penguin: '#e4cbff', seal: '#97ffde', walrus: '#ffca83' };
const POSES = ['idle', 'scoop', 'windup', 'throw', 'recoil'];
const resultTimestamps = new WeakMap();
const sprites = {};
const painted = ['cliff','wharf','lift-bridge','impacts','props','terrain','trimmings','stickers'];
for (const name of ['expressions','bear-red', 'bear-climb', 'bear-moves', 'bear-knockout', 'penguin', 'seal', 'walrus', 'penguin-slide', 'seal-bounce', 'walrus-dive', 'cannon-barrel', 'beluga', 'orca', 'puffin', 'fish-shoal', ...painted]) {
  sprites[name] = new Image();
  sprites[name].src = '/arctic/assets/' + name + (['expressions','bear-climb'].includes(name) ? '.png' : '.webp');
}

// Pixel bounds on the original transparent sheets, excluding neighboring frames.
const tiles = {};
function atlas(sheet, names, boxes) {
  names.split(' ').forEach((key,i) => {
    const [left,top,right,bottom] = boxes[i];
    tiles[key] = [sprites[sheet],left,top,right-left,bottom-top];
  });
}
atlas('props','snowball goldBall iceTrail starTrail wake powder wave flake shield frozen star heart buoy sled supply broken',[
  [21,26,298,292],[325,17,602,289],[631,84,939,239],[943,70,1253,234],
  [1,380,312,561],[315,384,624,556],[625,331,942,580],[962,304,1245,601],
  [6,620,309,918],[321,615,616,907],[631,619,927,903],[948,638,1245,902],
  [5,939,309,1239],[310,978,629,1204],[661,921,901,1246],[935,984,1250,1210]
]);
atlas('impacts','snow0 snow1 snow2 snow3 splash0 splash1 splash2 splash3 shards0 shards1 shards2 shards3 slam0 slam1 slam2 slam3',[
  [53,99,269,273],[287,12,625,303],[632,37,947,293],[960,87,1217,269],
  [48,440,253,588],[281,332,630,601],[633,371,942,596],[944,471,1243,606],
  [46,694,260,898],[285,629,616,918],[617,627,934,919],[967,685,1215,888],
  [27,1038,260,1223],[278,939,625,1228],[626,976,948,1226],[951,1015,1220,1225]
]);

// Downsample each painted frame once per display size, never filter full atlases per tick.
const frames=new Map();
function cachedFrame(key,image,sx,sy,sw,sh,span){
  const size=span<=32?32:span<=96?96:span<=192?192:448;
  const id=key+'-'+size;
  let frame=frames.get(id);
  if(frame)return frame;
  const ratio=Math.min(1,size/Math.max(sw,sh));
  frame=document.createElement('canvas');
  frame.width=Math.ceil(sw*ratio);
  frame.height=Math.ceil(sh*ratio);
  const ctx=frame.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,sx,sy,sw,sh,0,0,frame.width,frame.height);
  frames.set(id,frame);
  return frame;
}

function stamp(ctx,key,x,y,width,height,flip=false,opacity=1){
  const [image,sx,sy,sw,sh]=tiles[key];
  if(!image.naturalWidth||opacity<=0)return;
  const h=height??width*sh/sw;
  ctx.save();
  ctx.globalAlpha*=Math.min(1,opacity);
  ctx.translate(x,y);
  if(flip)ctx.scale(-1,1);
  const frame=cachedFrame(key,image,sx,sy,sw,sh,Math.max(width,h));
  ctx.drawImage(frame,-width/2,-h/2,width,h);
  ctx.restore();
}

// Use unmodified illustrated frames, with the waterline anchored at the bottom.
export function burst(ctx,series,t,x,y,size){
  if(t<0||t>=1)return;
  const frame=t<.12?0:t<.4?1:t<.68?2:3;
  const width=size*(frame===0?.44+t*3:.83+.43*t);
  const key=series+frame;
  const h=width*tiles[key][4]/tiles[key][3];
  const grounded=series==='splash'||series==='slam';
  stamp(ctx,key,x,y-(grounded?h*.39:t*16),width,h,false,(1-t)*3);
}
atlas('terrain','shelf candy ship village bridge crystal summit floe swell volcano',[
  [3,97,506,265],[519,42,1016,274],[17,319,505,600],[517,318,1022,599],
  [5,651,506,902],[558,623,976,913],[19,918,491,1210],[516,1000,1021,1164],
  [3,1250,507,1518],[536,1229,1004,1520]
]);
atlas('trimmings','crown shades cape tuft wheel goldWheel mitten bolt twinkle steam lights wind pow droplets flash confetti',[
  [19,21,313,297],[320,103,620,232],[620,38,936,310],[940,48,1253,293],
  [13,325,308,624],[316,318,621,626],[622,320,916,631],[989,322,1212,623],
  [19,640,287,903],[312,657,619,894],[620,634,939,921],[941,652,1252,902],
  [1,935,313,1231],[340,952,580,1216],[622,937,928,1230],[944,938,1254,1226]
]);
atlas('stickers','rasp tongue bye love dance laugh jump nervous cold',[
  [0,20,418,408],[424,24,815,406],[818,8,1254,408],
  [0,412,416,832],[417,409,814,832],[815,427,1254,824],
  [0,840,417,1254],[422,842,809,1254],[810,833,1254,1254]
]);

export function paintIcon(canvas,key){
  const ctx=canvas.getContext('2d');
  const [image,,,width,height]=tiles[key];
  const scale=.95*Math.min(canvas.width/width,canvas.height/height);
  const draw=()=>stamp(ctx,key,canvas.width/2,canvas.height/2,width*scale,height*scale);
  if(image.naturalWidth)draw();
  else image.addEventListener('load',draw,{once:true});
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

// The only rings in the arena are the player's targeting controls.
function aimRing(ctx,x,y,r,color,width){
  ctx.beginPath();
  ctx.ellipse(x,y,r,r,0,0,Math.PI*2);
  ctx.strokeStyle=color;
  ctx.lineWidth=width;
  ctx.stroke();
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

function snowball(ctx,x,y,radius){
  stamp(ctx,'snowball',x,y,radius*2.15);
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

function cannon(ctx, x, y, scale, flip, gear, angle, recoil) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flip ? -scale : scale, scale);
  ctx.save();
  ctx.rotate(angle - .13 * recoil);
  ctx.translate(-10 * recoil, 0);
  const barrel = sprites['cannon-barrel'];
  if (barrel.naturalWidth) ctx.drawImage(barrel,-16,-16,55,32);
  ctx.restore();
  stamp(ctx,gear==='gold'?'goldWheel':'wheel',-6,10,26);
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
      stamp(ctx,'star',sx,sy,12);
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

// The original panoramic paintings include a foreground shelf below the stairs.
function waterEntry(player){
  return (MAPS[player.map].base?427:478)+player.slot*26;
}

function slide(ctx, p, age) {
  const levels = MAPS[p.map].stations;
  const startX=levels[p.slot][0],startY=station(p).y;
  const finish = waterEntry(p);
  const water = 598 + p.slot*9;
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
    stamp(ctx,'powder',x-36,y-9,76,38,true);
    ctx.translate(x,y-21);
    ctx.rotate(Math.sin(t*10)*.20 + u*.44);
    downedBear(ctx, { ...p, koAt: 0 }, 0, 21, 88, 1, age);
  } else {
    const u = Math.min(1,(age-SPLASH_AT)/.57);
    burst(ctx,'splash',u,finish,water,151);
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
    if (i<0) return [waterEntry(player),water+16];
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
  stamp(ctx,step?'powder':'droplets',x0,y0-phase*21,45,27,false,1-phase);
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
  if(p.suit==='hero')stamp(ctx,'cape',x-dir*56,y-size*.41+3*Math.sin(time*8),50,41,dir<0);
  const face=pose==='idle'?expression(p,m,matchTime,hit):-1;
  const poses=costumes.expressions;
  if(poses && face>=0){
    const tile=poses.width/8;
    ctx.save();ctx.translate(x-dir*24+(face===2?Math.sin(time*35)*2:0),y-flinch*7);ctx.scale(dir,1);
    ctx.drawImage(poses,tile*COLOR_KEYS.indexOf(p.color),tile*face,tile,tile,-size*.5,-size*.95,size,size);
    ctx.restore();
  }else bearArt(ctx,p,flinch > .3 ? 'recoil' : pose,x-dir*(24+7*recoil+flinch*10),y-flinch*6,size,dir<0);
  costume(ctx,p,m,time,matchTime,hit,flinch>.3?'recoil':pose,size,flinch,recoil);
  if (gun) cannon(ctx,x+dir*3,y-22,1,dir<0,p.gear,shotGeometry(p,gun.tool,gun).angle,recoil);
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
  aimRing(ctx,end.x,skyY(end.y),r,'#fff',12);
  aimRing(ctx,end.x,skyY(end.y),r,ink,10);
  aimRing(ctx,end.x,skyY(end.y),r,color,6);
}

function drawProjectile(ctx, p, time, extra) {
  const options = TOOLS[p.tool];
  const radius = p.giant||p.gold?27:options.radius;
  if(p.returning||p.heart!=null)extra=0;
  const x = p.x + p.vx * extra;
  const y = skyY(p.y + p.vy * extra);
  const flip = direction(p.team) < 0;
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(Math.atan2(p.vy,p.vx));
  const length=Math.min(138,Math.hypot(p.vx,p.vy)*.12);
  stamp(ctx,p.gold?'starTrail':'iceTrail',-length*.51,0,length,radius*1.92,false,.88);
  ctx.restore();
  if (p.tool === 'snow') stamp(ctx,p.gold?'goldBall':'snowball',x,y,radius*2.15);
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
  const kind=e.kind;
  if(kind==='skip')burst(ctx,'splash',t,e.x,e.y,92);
  else if(kind==='slam'||kind==='ko')burst(ctx,'slam',t,e.x,e.y+22,kind==='ko'?146:214);
  else if(kind==='crack'||kind==='split')burst(ctx,'shards',t,e.x,e.y,123);
  else if(kind==='heal'||kind==='gift'||kind==='power'){
    stamp(ctx,kind==='heal'?'heart':kind==='gift'?'confetti':'twinkle',e.x,e.y-t*40,54+t*30,null,false,2*(1-t));
  }else if(kind==='launch'||kind==='drop'){
    stamp(ctx,kind==='launch'?'flash':'pow',e.x,e.y,42+52*t,null,false,1-1.6*t);
  }else if(kind!=='buoy')burst(ctx,'snow',t,e.x,e.y,bearImpact?108:81);
  ctx.globalAlpha=Math.min(1,3*(1-t));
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

// Match the four painted landings to the gameplay stations on each coast.
const coasts=new Map();
function mountains(ctx,map){
  const cliff=map==='pirate'?sprites.wharf:sprites.cliff;
  if(!cliff.naturalWidth)return;
  let coast=coasts.get(map);
  if(!coast){
    coast=document.createElement('canvas');
    coast.width=404;coast.height=HEIGHT;
    const paint=coast.getContext('2d');
    paint.imageSmoothingQuality='high';
    const levels=MAPS[map].stations;
    const top=levels[3][1],bottom=levels[0][1];
    const height=(bottom-top)*cliff.naturalHeight/(1100-410);
    const y=top-height*410/cliff.naturalHeight;
    const width=(levels[0][0]+49+(map==='sunbreak-strait'?24:0))*cliff.naturalWidth/1060;
    // Scale only the submerged base to reach the lower edge.
    const join=1260,edge=y+join*height/cliff.naturalHeight;
    paint.drawImage(cliff,0,0,cliff.naturalWidth,join,-2,y,width,edge-y);
    paint.drawImage(cliff,0,join-3,cliff.naturalWidth,cliff.naturalHeight-join+3,-2,edge-1,width,HEIGHT-edge+2);
    coasts.set(map,coast);
  }
  ctx.drawImage(coast,0,0);
  ctx.save();
  ctx.translate(WIDTH,0);
  ctx.scale(-1,1);
  ctx.drawImage(coast,0,0);
  ctx.restore();
}

function swimmer(ctx, sprite, x, waterline, height, lift, flip) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x-height*2, waterline-height*1.3, height*4, height*1.32);
  ctx.clip();
  art(ctx, sprite, x, waterline + height*(1-lift), height, flip);
  ctx.restore();
  stamp(ctx,'wake',x+(flip?8:-8),waterline+1,height*2.1,height*.4,flip,.86);
}

function drawWater(ctx, map, time) {
  const animal=map==='moonlit-fjord'?'orca':'beluga';
  ctx.save();
  ctx.beginPath();
  ctx.rect(429, 567, WIDTH-858, HEIGHT-567);
  ctx.clip();
  for (let i = 0; i < 2; i++) {
    const phase = time*(.27+i*.045)+i*2.3;
    const x = 711 + Math.sin(phase)*(218-i*53);
    const y = 638 + Math.sin(time*1.5+i)*4 - i*18;
    const flip = Math.cos(phase) < 0;
    ctx.globalAlpha = .37 - i*.09;
    art(ctx,'fish-shoal',x,y,28-i*7,flip);
    stamp(ctx,'droplets',x+(flip?31:-31),y-10,12,12,flip,.48);
  }
  ctx.globalAlpha = 1;
  const whaleTravel = time*.33+.55;
  const surfacing = .18 + .81*Math.pow(.5+.5*Math.sin(time*.84+1),1.45);
  swimmer(ctx,animal,716+Math.sin(whaleTravel)*158,604+Math.sin(time*1.7)*3,40,surfacing,Math.cos(whaleTravel)<0);
  const birdTravel = time*.34+2;
  swimmer(ctx,'puffin',713+Math.sin(birdTravel)*190,626+Math.sin(time*2.1)*3.5,29,.87,Math.cos(birdTravel)<0);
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
  mountains(ctx,match.map==='pirate'?'pirate':base);
  scenery(ctx,match,time,displayTime);
  for(let i=0;i<20;i++){
    const x=(i*181.87+time*(6+i%8))%WIDTH;
    const y=(i*83.7+time*(10+i%10))%HEIGHT;
    stamp(ctx,'flake',x,y,i%4?8:14,null,false,.42);
  }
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
    if(arriving>0)stamp(ctx,'sled',x-22*dir,y+8,112,52,dir>0);
    drawBear(ctx,p,time,displayTime,idle,p.id===viewer,aim,hit,match);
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
    if(owner?.gear==='star'||owner?.gear==='heart')stamp(ctx,owner.gear,p.x-direction(p.team)*48,skyY(p.y),26);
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
  stamp(ctx,'shelf',x-20*side*scale,y+17*scale,193*scale,58*scale,flip);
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
  if (cannonVisible) cannon(ctx, x+side*3*scale, y-22*scale, scale, flip, player.gear, barrel.angle, recoil);
}

const entrances=new Map();
const sheet=new Image();
sheet.src='/arctic/assets/wild.png';
const scenes=new Map();
export function landscape(map){
  // A map owns its backdrop. Menu order must never select a different painting.
  if(!isMap(map))map=DEFAULT_MAP;
  if(scenes.has(map))return scenes.get(map);
  const image=new Image();
  const task=new Promise(resolve=>{
    image.onload=()=>resolve(image);
    image.onerror=()=>{
      scenes.delete(map);
      resolve(map===DEFAULT_MAP?null:landscape(DEFAULT_MAP));
    };
  });
  scenes.set(map,task);
  image.src='/arctic/assets/'+map+'.webp';
  return task;
}
// Match the playable area's crop when showing an art preview or replay.
export function arenaBackdrop(image,map){
  const {width,height}=image;
  if(!MAPS[map].base||map==='pirate'||map==='village'){
    const h=Math.min(height,width*HEIGHT/WIDTH);
    return [0,(height-h)*.42,width,h];
  }
  const lunar=map==='moon';
  const w=lunar?height*WIDTH/HEIGHT:width/1.32;
  return [(width-w)*(lunar?.36:.5),0,w,height];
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
// Hat and eye anchors in the 180 px source poses, measured from each tile's top left.
const anchors={
  idle:[95,30,128,62],scoop:[107,67,125,119],windup:[87,18,121,54],
  throw:[78,38,110,63],recoil:[50,24,86,44]
};
function costume(c,p,m,time,t,hit,pose,size,flinch,recoil){
  const {x,y}=station(p),d=direction(p.team),cx=x-d*24,cy=y-(isDucking(p,t)?52:72);
  const i=m.players.indexOf(p);
  if(p.ice>t)stamp(c,'frozen',cx,y-39,97,92,false,.68);
  else if(p.shield>t)stamp(c,'shield',cx,y-40,108,104);
  if(p.boost>t||p.suit==='aurora')stamp(c,'twinkle',cx-d*29,y-32,46,54,d<0,.7+.29*Math.sin(time*6));
  const [hatX,hatY,eyesX,eyesY]=anchors[pose];
  const unit=size/180;
  const originX=cx-d*(7*recoil+10*flinch), originY=y-174*unit-flinch*6;
  const hx=originX+d*(hatX-90)*unit,hy=originY+hatY*unit;
  if(p.suit==='shades')stamp(c,'shades',originX+(eyesX-90)*unit*d,originY+eyesY*unit,64*unit,null,d<0);
  if(p.suit==='tuft')stamp(c,'tuft',hx,hy-5*unit,71*unit,null,d<0);
  if(p.suit==='crown'||(m.mode==='king'&&p.slot===3))stamp(c,'crown',hx,hy-17*unit,(m.mode==='king'?90:71)*unit);
  const sx=cx+d*49;
  if(m.phase==='lobby'&&p.readyUp)label(c,'✓',sx,cy,25,'#ffec91');
  else if(m.mode==='gold'&&m.world.gold===i)stamp(c,'goldBall',sx,cy,38);
  else if(p.emote)stamp(c,p.emote.key==='heart'?'love':p.emote.key,sx,cy,53);
  else if(p.ice>t)stamp(c,'cold',sx,cy,40);
  else if(p.charge>=100&&m.phase==='playing')stamp(c,'bolt',sx,cy,23);
  else if(t-p.catchAt<.44&&t>=0)stamp(c,'mitten',sx,cy,38);
  else if(hit)stamp(c,'pow',sx,cy,32);
  else if(p.dance>t&&t>0)stamp(c,'confetti',sx,cy,47);
  else if(p.hp<p.maxHP*.22&&m.phase==='playing')stamp(c,'nervous',sx,cy,36);
  else if(t>10&&t-(p.lastThrow||0)>10&&Math.sin(time*2)>0)label(c,'Zzz',sx,cy,22);
  else if(p.hitAt!=null&&t-p.hitAt<3.7)stamp(c,'cold',sx,cy,36);
  else if(m.events.some(e=>e.kind==='puff'&&Math.abs(e.x-x)<145))stamp(c,'laugh',sx,cy,36);
}
function scenery(c,m,time,t){
  const w=m.world;
  for(const flip of [false,true]){
    if(m.map==='city')stamp(c,'village',flip?1300:140,603,337,148,flip);
    if(m.map==='candy')stamp(c,'candy',flip?1258:182,591,398,140,flip);
  }
  if(m.map==='village'){
    // The deck follows the bounce surface. The supports disappear into the lake.
    const bridge=sprites['lift-bridge'],deck=bridgeHeight(t);
    const visible=568-(deck-33);
    if(bridge.naturalWidth){
      c.drawImage(bridge,0,0,bridge.width,visible*bridge.width/180,630,deck-33,180,visible);
      for(const x of [642,798])stamp(c,'wake',x,568,46,11,x>720);
    }
  }
  if(m.map==='crystal')stamp(c,'crystal',720,481,203,194);
  if(m.map==='volcano')stamp(c,'volcano',720,512,215,145);
  if(m.map==='volcano'||m.map==='city')for(let i=0;i<4;i++){
    const k=(i/4+time*.52)%1;
    stamp(c,'steam',720+16*Math.cos(i*19),480-219*k,69+k*67,null,i%2,.72*(1-k));
  }
  if(w.sky==='ice'||w.sky==='tide')for(let i=0;i<4;i++){
    const ice=w.sky==='ice';
    stamp(c,ice?'floe':'swell',406+i*209,ice?569:548+Math.sin(i+t*3)*9,242,ice?77:113,i%2);
  }
  for(const p of m.players){
    const {x,y}=station(p),d=direction(p.team);
    if(p.cracks && m.map!=='pirate')stamp(c,'broken',x-21*d,y+13,98,44,d<0);
    if(p.blink>t)stamp(c,'flash',x,y-55,66);
    if(!p.hp&&t-p.koAt>1.28){
      const fx=720-d*(44+67*p.slot+Math.sin(time+p.slot)*5),fy=620+Math.sin(time*3+p.slot)*7;
      stamp(c,'buoy',fx,fy,71,35);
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
  if(k>21&&k<25)burst(c,'splash',(k-21)%1,715,611,91);
  if(m.phase!=='result'&&(coop(m)||m.mode==='hill')){
    const b=objective(m);
    if(m.mode==='hill'){
      stamp(c,'summit',720,b.y,181,126,w.holder==='east');
      if(w.holder)label(c,w.holder==='west'?'LEFT':'RIGHT',720,b.y+31,20);
    }else{
      wild(c,'yeti',b.x,b.y,b.r*2);
      rounded(c,b.x-102,b.y-b.r-18,204,16,8,'#091533');
      rounded(c,b.x-98,b.y-b.r-15,196*w.hp/w.max,10,5,'#ff607a');
    }
  }
  if(w.supply){
    const {x,y}=w.supply;
    stamp(c,'supply',x,y-43,93,131);
    label(c,'?',x,y,30);
  }
}

function overlays(c,m,viewer,t){
  const w=m.world,me=m.players.find(p=>p.id===viewer);
  if(t>=0&&(w.sky==='snow'||me?.blind>t)){
    const blind=me?.blind>t;
    for(let i=0;i<(blind?28:13);i++){
      stamp(c,'wind',(i*441+t*480)%2040-300,((i*177+t*67)%900)-120,blind?657:424,282,false,blind?.83:.48);
    }
  }
  if(w.sky==='lights')stamp(c,'lights',720+Math.sin(t)*72,81,1050,212,false,.78);
  if(w.danger)for(const i of w.danger.targets){
    const q=m.players[i],s=station(q);
    if(!q.hp)continue;
    label(c,'▼',s.x,s.y-97,36,'#ff365d');
    const u=Math.min(1,Math.max(0,1-(w.danger.at-t)/1.45));
    snowball(c,s.x,25+(s.y-73)*u*u,19);
  }
  for(const e of m.events){
    if(e.kind==='dash')wild(c,'fox',e.x,e.y,60);
    if(e.kind==='buoy'){
      const owner=m.players.find(p=>p.id===e.owner);
      if(!owner)continue;
      const a=station(owner),u=Math.min(1,(t-e.at)*1.5);
      stamp(c,'buoy',a.x+(e.x-a.x)*u,a.y+(e.y-a.y)*u-120*Math.sin(Math.PI*u),56);
    }
  }
  if(m.phase!=='playing')return;
  if(t<0){label(c,Math.ceil(-t),720,319,154,'#ffec84');return;}
  const banner=w.notice;
  if(banner){
    const age=t-banner.at;
    if(banner.kind==='wave')stamp(c,'wave',720+direction(banner.side)*age*410,509,349,256,banner.side==='east');
    if(banner.kind==='stampede')wild(c,'mammoth',720+direction(banner.side)*(age-1)*530,470,188,banner.side==='east');
    if(['rain','storm','freeze','shield','avalanche'].includes(banner.kind)&&age<1.4)
      for(let i=0;i<16;i++)stamp(c,banner.kind==='shield'?'shield':'flake',360+i*48,108+age*age*(150+i%4*45),30);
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

