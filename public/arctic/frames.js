// Every packet stands alone, so a slow display can skip directly to the newest one.
// Times in milliseconds, positions in tenths of a pixel, owners by seat index.
import { defaultStats } from './catalog.js';
import { SIDES, COLOR_KEYS } from './physics.js';
const ms = seconds => Math.round(seconds * 1000);
const tenth = n => Math.round(n * 10);
const unpackMove = ([tool, since, power, lift, at, launched]) => ({
  tool, since: since/1000, power: power/1000, lift: lift/1000,
  at: at/1000, launched: Boolean(launched),
});

export function encodeFrame(match) {
  const { map, phase, time, overtime, winner, players, projectiles, events } = match;
  const index = id => players.findIndex(p => p.id === id);
  const pose = move => [move.tool, ms(move.since), ms(move.power), ms(move.lift)];
  const seats = players.map(p => {
    const { action, aim, ready } = p;
    return [p.id, COLOR_KEYS.indexOf(p.color), +p.bot, p.hp, ms(p.next),
      ms(ready.snow), ms(ready.penguin), ms(ready.seal), ms(ready.walrus),
      ms(p.duckUntil), ms(p.duckReady), p.hitAt == null ? null : ms(p.hitAt),
      action && [...pose(action), ms(action.at), +action.launched],
      aim && [aim.tool, ms(aim.since)],
      [p.nick,p.job,p.power,p.picks,p.suit,p.gear,p.maxHP,p.charge,ms(p.shield),ms(p.ice),ms(p.blind),ms(p.boost),
       ms(p.catchAt),ms(p.rescueAt),p.drop,0 /* reserved for older clients */,p.cracks,p.emote,ms(p.dance),p.buff,ms(p.bonus),p.mark,+p.readyUp,p.vote,
       p.arrived,p.lastThrow,p.picks.map(k=>ms(ready[k])),phase!=='playing'?Object.values(p.stats):null]];
  });
  const shots = projectiles.map(p => [p.id, index(p.owner), p.tool, tenth(p.x), tenth(p.y),
    tenth(p.vx), tenth(p.vy), ms(p.age), p.bounces, +p.slide, +p.used, +p.slam,
    p.bounceAt == null ? null : ms(p.bounceAt), p.hitBears.map(index),+p.giant,+p.gold,p.combo,p.heart,p.returning?[p.mark,p.startX,p.startY,p.bend,p.lobHeight]:null,+p.ricochet,+p.jelly,+p.returned]);
  const effects = events.map(e => [e.id, ms(e.at), e.kind, Math.round(e.x), Math.round(e.y),
    index(e.owner), e.material, index(e.target), e.amount]);
  return { type: 'frame', map, phase, time: ms(time), overtime, winner, seats, shots, effects,
    mode:match.mode, best:match.best, score:match.score, round:match.round, eventsOn:match.eventsOn,
    world:match.world,captain:match.captain };
}

export function decodeFrame(frame) {
  const { map, phase, overtime, winner } = frame;
  const players = frame.seats.map(([id, color, bot, hp, next, snow, penguin, seal, walrus,
    duckUntil, duckReady, hit, action, windup, extra], i) => {
    const [nick,job,power,picks,suit,gear,maxHP,charge,shield,ice,blind,boost,catchAt,rescueAt,drop,,cracks,emote,dance,buff,bonus,mark,readyUp,vote,arrived,lastThrow,cooldowns,scores]=extra;
    const stats=defaultStats();
    if(scores)Object.keys(stats).forEach((k,n)=>stats[k]=scores[n]);
    return {nick,job,power,picks,suit,gear,maxHP,charge,shield:shield/1000,ice:ice/1000,blind:blind/1000,boost:boost/1000,
    catchAt:catchAt/1000,rescueAt:rescueAt/1000,drop,cracks,emote,dance:dance/1000,buff,bonus:bonus/1000,mark,readyUp,vote,arrived,lastThrow,stats,
    id, map, team: SIDES[i >> 2], slot: i % 4, color: COLOR_KEYS[color], bot: Boolean(bot), connected: true,
    hp, next: next/1000, duckUntil: duckUntil/1000, duckReady: duckReady/1000,
    hitAt: hit == null ? null : hit/1000, koAt: hp ? null : hit/1000,
    ready: { snow: snow/1000, penguin: penguin/1000, seal: seal/1000, walrus: walrus/1000,...Object.fromEntries(picks.map((k,n)=>[k,cooldowns[n]/1000])) },
    action: action && unpackMove(action),
    aim: windup && { tool: windup[0], since: windup[1]/1000, power: .7, lift: .27 },
  };});
  // Only the TV gets joystick coordinates. A phone computes its own preview locally.
  for (const [i, power, lift] of frame.rings || []) {
    Object.assign(players[i].aim, { power, lift, ring: true });
  }
  const idOf = i => players[i]?.id;
  const projectiles = frame.shots.map(([id, owner, tool, x, y, vx, vy, age, bounces, slide,
    used, slam, bounce, hitBears,giant,gold,combo,heart,curve,ricochet,jelly,returned]) => ({
    giant,gold,combo,heart,ricochet,jelly,returned,
    ...(curve?{returning:true,mark:curve[0],startX:curve[1],startY:curve[2],bend:curve[3],lobHeight:curve[4]}:{}),
    id, owner: idOf(owner), team: players[owner].team, map, tool, x: x/10, y: y/10,
    vx: vx/10, vy: vy/10, age: age/1000, bounces, slide, used, slam,
    bounceAt: bounce == null ? undefined : bounce/1000, hitBears: hitBears.map(idOf),
  }));
  const events = frame.effects.map(([id, at, kind, x, y, owner, material, target, amount]) => ({
    id, at: at/1000, kind, x, y, owner: idOf(owner), material, target: idOf(target), amount,
  }));
  const {mode,best,score,round,eventsOn,world,captain}=frame;
  return { received:true, mode,best,score,round,eventsOn,world,captain,map, phase, time: frame.time/1000, overtime, winner, players, projectiles, events };
}
