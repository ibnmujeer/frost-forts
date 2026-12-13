// Shared by the simulation, server and every controller.
export const modes = {
  classic:['Classic Battle','Last mountain standing wins.'],
  solo8:['Free for All','Every bear for itself. Pick a rival, then pull back to curve a shot at them.'],
  boss:['Boss Battle','Everyone vs the Yeti! Hit the monster before the timer runs out. Duck its ice blasts.'],
  hill:['King of the Mountain','Hit the floating summit to capture it. Hold it for 40 seconds total or eliminate the rivals.'],
  frenzy:['Snowball Frenzy','Unlimited snowballs with a half-second reload.'],
  king:['Protect the King','Guard your crowned bear. Knock out their king to win.'],
  gold:['Golden Snowball','A golden shot passes between bears after a throw or after 8s. It hits four times as hard!'],
  survival:['Survival','All eight bears against five waves of ice imps. Clear the waves before time runs out.'],
  cup:['Tournament','Win the series. Pick best of three or five and play the next round from the podium.']
};
export const classes = {
  polar:['Polar bear','Balanced • 480 HP'],tank:['Tank','600 HP'],ninja:['Ninja','Duck twice as often'],
  sniper:['Sniper','Extended precision guide and faster shots'],speed:['Speedster','Reload 20% faster'],
  medic:['Medic','Heal the weakest ally every 12s'],wizard:['Wizard','Animal recharge 30% faster'],
  guardian:['Guardian','Shield allies every 20s'],bruiser:['Bruiser','Close hits deal 35% extra damage']
};
export const powers = {
  storm:['Blizzard','Cloud rival vision for 6s'],freeze:['Deep Freeze','Freeze opponents for 2s'],
  rain:['Snowstorm','Rain giant snowballs'],shield:['Igloo Shield','Protect allies for 6s'],
  stampede:['Mammoth Stampede','Send mammoths across the ice']
};
export const animals = {
  orca:['Orca','Tidal wave','Sends a wave over the lower two ledges.',13,24],
  fox:['Arctic Fox','Quick dash','Dashes from the first target to a second bear.',10,16],
  owl:['Snowy Owl','Air raid','Drops snowballs over enemy ledges.',12,18],
  mammoth:['Mammoth','Avalanche','Shakes snow loose above nearby bears.',15,26],
  octopus:['Octopus','Tangle','Tangles a rival for 2 seconds.',11,20],
  pup:['Baby Seal','Heart delivery','Sends a heart to the ally with the lowest health.',12,15],
  wolf:['Arctic Wolf','Pack howl','Boosts team damage for 6 seconds.',14,18],
  narwhal:['Narwhal','Ice piercer','Breaks shields and pierces multiple bears.',12,17]
};
export const themes = {
  volcano:['Volcano Valley','Steam vents lift low shots','sunbreak-strait'],
  moon:['Moon Base','Low gravity • pull low','moonlit-fjord'],
  pirate:['Pirate Penguins','Ships rock with the waves','glacier-bay'],
  candy:['Candy Mountain','Jelly platforms bounce shots','sunbreak-strait'],
  village:['Frozen Samurai Village','Moving bridges kick shots upward','moonlit-fjord'],
  christmas:['Christmas Village','Extra gifts float by','glacier-bay'],
  crystal:['Crystal Caverns','Crystals reflect low shots','moonlit-fjord'],
  city:['Rooftop Rumble','Rooftop drafts lift shots','glacier-bay']
};
export const weather = {wind:'Gale winds',snow:'Whiteout',ice:'Frozen sea',lights:'Aurora boost',tide:'High tide',slide:'Avalanche'};
export const loot = {double:'Double damage',reload:'Instant reload',giant:'Giant shots',triple:'Triple throw',safe:'Invincible',health:'Extra health'};
export const reactions = {rasp:'😜',tongue:'😝',bye:'👋',heart:'💗',dance:'🎵',laugh:'😂',jump:'✦'};
export const outfits = {
  classic:['Knit cap',0],shades:['Ski shades',0],hero:['Super cape',0],tuft:['Punk hair',1],crown:['Gold crown',2],aurora:['Aurora suit',4]
};
export const gear = {classic:['Frost',0],star:['Star trail',0],heart:['Hearts',1],gold:['Golden cannon',2],disco:['Disco dance',3]};
export const standard = ['penguin','seal','walrus'];
export const has = (obj,k)=>typeof k==='string' && Object.hasOwn(obj,k);
export function profile(data={}) {
  const picks = Array.isArray(data.picks) ? [...new Set(data.picks.filter(k=>standard.includes(k)||has(animals,k)))] : [];
  return {
    nick:typeof data.nick==='string' ? [...data.nick.replace(/[\p{C}<>]/gu,'').trim()].slice(0,10).join('') : '',
    job:has(classes,data.job)?data.job:'polar', power:has(powers,data.power)?data.power:'rain',
    picks:picks.length===3?picks:standard, suit:has(outfits,data.suit)?data.suit:'classic',
    gear:has(gear,data.gear)?data.gear:'classic'
  };
}
export function config(input={}) {
  return {mode:has(modes,input.mode)?input.mode:'classic', best:input.best===5?5:3, events:input.events!==false};
}
export const coop = m=>['boss','survival'].includes(m.mode);
export const hostile = (m,p,q)=>!coop(m) && (p.owner??p.id)!==q.id && (m.mode==='solo8'||p.team!==q.team);
export const display = p=> p.nick || (p.bot?'AI ':'P')+((p.team==='east'?5:1)+p.slot);
export const defaultStats = ()=>({damage:0,hits:0,shots:0,swims:0,penguins:0,saves:0,best:0,blocks:0,taken:0,combos:0});
export function awards(m){
  const pool=m.players.filter(p=>!p.bot).length>1?m.players.filter(p=>!p.bot):m.players;
  const unused = new Set(pool), list=[];
  const order=[
    ['MVP',s=>s.damage+60*s.saves+25*s.combos],['Sharpshooter',s=>Math.round(100*s.hits/Math.max(s.shots,s.hits,1))],
    ['Best friend',s=>s.saves],['Trouble maker',s=>s.best],['Penguin master',s=>s.penguins],
    ['Professional swimmer',s=>s.swims],['Catch champion',s=>s.blocks],['Survivor',s=>s.taken],
    ['Snowball supplier',s=>s.shots-s.hits],['Combo star',s=>s.combos]];
  for(const [title,score] of order){
    const p=[...unused].sort((a,b)=>score(b.stats)-score(a.stats))[0];
    if(p&&score(p.stats)>0){list.push([title,p,score(p.stats)]);unused.delete(p);}
  }
  for(const p of unused) list.push([p.hp?'Ice explorer':'Brave bear',p,p.stats.shots]);
  return list;
}
