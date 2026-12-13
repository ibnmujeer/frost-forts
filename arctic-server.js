import { config, profile, has, modes } from './public/arctic/catalog.js';
import { seriesDone, talent } from './public/arctic/physics.js';
import { encodeFrame } from './public/arctic/frames.js';
import { randomBytes, randomInt } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { COLOR_KEYS, SIDES, SLOTS, STEP, advance, createMatch, duck, fire, isMap, readPull, setAim, trigger } from './public/arctic/physics.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token = () => randomBytes(18).toString('base64url');
const send = (client, message) => {
  if (client?.readyState === WebSocket.OPEN && (typeof message !== 'string' || client.bufferedAmount < 8 * 1024)) {
    client.send(typeof message === 'string' ? message : JSON.stringify(message));
  }
};
const humans = room => room.match.players.filter(player => !player.bot && player.connected);
const fail = (client, error) => send(client, { type: 'error', error });

export function arcticRooms(lanUrls) {
  const rooms = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  function newRound(players, active, map, previous) {
    const settings=previous ? {mode:previous.mode,best:previous.best,events:previous.eventsOn,countdown:active,
      score:active&&!seriesDone(previous)?previous.score:[0,0]} : {};
    const match = createMatch(players, active, map, settings);
    if(!active)for(const p of match.players){
      const old=players.find(q=>p.id===q.id);
      if(old)Object.assign(p,{readyUp:old.readyUp||false,vote:old.vote||'',arrived:old.arrived||Date.now()});
    }
    // A bot may become a human and later switch sides. Never reuse its seat ID.
    for (const p of match.players) if (p.bot) p.id = token();
    return match;
  }
  function broadcast(room) {
    const active=humans(room);
    if(!active.some(p=>p.id===room.captain))room.captain=active[0]?.id;
    room.match.captain=room.captain;
    const frame = encodeFrame(room.match);
    const playing = room.match.phase === 'playing';
    if (playing && room.watchers.size) {
      const mask = room.match.players.map(p => Number(p.hp>0)).join('');
      if (mask!==room.seatMask) availability(room);
      room.seatMask = mask;
    }
    if (room.controllers.size) {
      const payload = playing ? JSON.stringify(frame) : frame;
      for (const entry of room.controllers.values()) send(entry.client, payload);
    }
    if (!room.host) return;
    frame.rings = [];
    room.match.players.forEach((p, i) => {
      if (!p.bot && p.aim?.ring) frame.rings.push([i, p.aim.power, p.aim.lift]);
    });
    send(room.host, playing ? JSON.stringify(frame) : frame);
  }

  function attach(client, room, role, key, player, inviteBase) {
    client.watching?.watchers.delete(client);
    client.watching = null;
    client.request = null;
    client.room = room;
    client.role = role;
    client.playerId = player?.id;
    send(client, { type: 'joined', code: room.code, key, id: player?.id, inviteBase });
    broadcast(room);
  }

  // A reconnect has first claim to its old bear for eight seconds.
  function openSeats(room) {
    const reserved = new Set();
    for (const record of room.controllers.values()) {
      if (record.until > Date.now()) reserved.add(record.id);
    }
    return room.match.players.filter(p => p.bot && !reserved.has(p.id) &&
      (room.match.phase !== 'playing' || p.hp > 0));
  }

  function watch(client, room) {
    client.watching?.watchers.delete(client);
    client.watching = room;
    room.watchers.add(client);
  }

  function availability(room) {
    const seats = openSeats(room);
    const message = { type:'seats', code:room.code, phase:room.match.phase,
      west:seats.filter(p => p.team==='west').length,
      east:seats.filter(p => p.team==='east').length,
      colors:seats.map(p=>p.color), waiting:room.queue.length };
    for (const client of room.watchers) {
      send(client, {...message, position:room.queue.indexOf(client)+1});
    }
    send(room.host,message);
  }

  function claim(client, room, message) {
    const seats = openSeats(room);
    if (!seats.length) return false;
    const west = seats.filter(p => p.team==='west');
    const preferred = SIDES.includes(message.team) ? message.team :
      (west.length*2>=seats.length ? 'west' : 'east');
    const sameSide = seats.filter(p => p.team===preferred);
    const choices = sameSide.length ? sameSide : seats;
    const p = choices.find(p => p.color===message.color) || choices[0];
    const swap = seats.find(other => other.color===message.color);
    if (swap && swap!==p) [p.color,swap.color] = [swap.color,p.color];
    for (const [key,record] of room.controllers) {
      if (record.id===p.id) room.controllers.delete(key);
    }
    if(room.match.phase==='lobby'){
      Object.assign(p,profile(message),{arrived:Date.now(),readyUp:false,vote:''});
      p.maxHP=p.hp=p.job==='tank'?600:480;
    }else{
      const {nick,suit,gear}=profile(message);
      Object.assign(p,{nick,suit,gear});
    }
    p.bot = false;
    p.aim = null;
    p.connected = true;
    const key = token();
    room.controllers.set(key,{id:p.id,client});
    attach(client,room,'phone',key,p);
    return true;
  }

  function fillOpenSeats(room) {
    while (room.queue.length && openSeats(room).length) {
      const next = room.queue.shift();
      if (next.readyState===WebSocket.OPEN) claim(next,room,next.request);
    }
    availability(room);
  }

  function leaveQueue(client) {
    const room = client.watching;
    if (!room) return;
    room.watchers.delete(client);
    room.queue = room.queue.filter(other => other!==client);
    client.watching = null;
    client.request = null;
    availability(room);
  }

  function start(room) {
    const connected = humans(room);
    if (!connected.length) return fail(room.host,'Join with a phone before starting.');
    const votes=new Map();
    for(const p of connected)if(isMap(p.vote))votes.set(p.vote,(votes.get(p.vote)||0)+1);
    const [first,second]=[...votes.entries()].sort((a,b)=>b[1]-a[1]);
    const map=first&&first[1]>(second?.[1]||0)?first[0]:room.match.map;
    room.match = newRound(connected, true, map,room.match);
    for (const [key, entry] of room.controllers) {
      if (!connected.some(player => player.id === entry.id)) room.controllers.delete(key);
    }
    fillOpenSeats(room);
    broadcast(room);
  }

  function lobby(room, map = room.match.map) {
    const players = humans(room);
    room.match = newRound(players, false, map,room.match);
    for (const [key, entry] of room.controllers) {
      if (!players.some(player => player.id === entry.id)) room.controllers.delete(key);
    }
    fillOpenSeats(room);
    broadcast(room);
  }

  function chooseSeat(client, room, message, player) {
    const others = humans(room).filter(other => other.id !== player?.id);
    const available = Object.fromEntries(SIDES.map(team => [
      team, SLOTS.filter(slot => !others.some(p => p.team === team && p.slot === slot)),
    ]));
    const balanced = available.west.length >= available.east.length ? 'west' : 'east';
    const team = SIDES.includes(message.team) ? message.team : balanced;
    if (!available[team].length) {
      return fail(client, available[team === 'west' ? 'east' : 'west'].length ? 'That side is full. Choose the other mountain.' : 'This room already has eight players.');
    }
    const availableColors = COLOR_KEYS.filter(color => !others.some(p => p.color === color));
    const color = COLOR_KEYS.includes(message.color) ? message.color : player?.color || availableColors[0];
    if (!availableColors.includes(color)) return fail(client, 'That color is taken. Pick another color.');
    const slot = player?.team === team ? player.slot : available[team][0];
    return { team, slot, color, id: player?.id || token(), connected: true, bot: false };
  }

  function join(client, message) {
    if (client.room) return;
    let room = rooms.get(message.code);
    if (message.type === 'host') {
      if (!room || room.key !== message.key) {
        if (rooms.size >= 40) return fail(client, 'All TV rooms are busy. Try again in a moment.');
        let code;
        do {
          code = Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
        } while (rooms.has(code));
        room = { code, key: token(), host: null, controllers: new Map(), watchers:new Set(), queue:[], match: newRound([], false), expires: 0 };
        rooms.set(code, room);
      }
      const previous = room.host;
      room.host = client;
      previous?.close(4000, 'TV session replaced');
      room.expires = 0;
      const origin = new URL(client.origin);
      const local = /^(localhost|127(?:\.\d+){3}|\[::1\])$/.test(origin.hostname);
      const inviteBase = local ? lanUrls()[0]?.url : origin.origin;
      attach(client, room, 'host', room.key, null, inviteBase);
      availability(room);
      return;
    }
    if (!room) return fail(client, 'Room code not found. Check the TV and try again.');
    const saved = room.controllers.get(message.key);
    let player = room.match.players.find(p => saved && p.id === saved.id);
    if (!player) {
      if (claim(client, room, message)) {
        availability(room);
        return;
      }
      watch(client, room);
      client.request = message;
      room.queue.push(client);
      availability(room);
      return;
    }
    const key = message.key;
    room.controllers.set(key, { id: player.id, client });
    saved?.client?.close(4000, 'Phone session replaced');
    if (player.bot) player.aim = null;
    player.connected = true;
    player.bot = false;
    attach(client, room, 'phone', key, player);
    availability(room);
  }

  sockets.on('connection', client => {
    client.lastSeen = Date.now();
    client.on('pong', () => { client.lastSeen = Date.now(); });
    client.on('error', () => client.close());
    client.on('close', () => {
      leaveQueue(client);
      const room = client.room;
      if (!room) return;
      if (room.host === client) {
        room.host = null;
        room.expires = Date.now() + 90_000;
      }
      const entry = [...room.controllers].find(([, value]) => value.client === client);
      if (!entry) return;
      const [key, record] = entry;
      const player = room.match.players.find(p => p.id === record.id);
      if (!player) return;
      record.client = null;
      player.bot = true;
      player.aim = null;
      if (room.match.phase === 'lobby') {
        room.controllers.delete(key);
        room.match = newRound(humans(room), false, room.match.map,room.match);
      } else {
        player.aiTime = room.match.time + 1.1;
        record.until = Date.now()+8000;
        setTimeout(() => {
          if (rooms.get(room.code)!==room || room.controllers.get(key)!==record) return;
          record.until = 0;
          fillOpenSeats(room);
        },8000).unref();
      }
      fillOpenSeats(room);
      broadcast(room);
    });
    client.on('message', (raw, binary) => {
      if (binary) return;
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      client.lastSeen = Date.now();
      const room = client.room;
      if (!room) {
        if (msg.type === 'cancel') {
          leaveQueue(client);
          return;
        }
        if (client.request) return;
        if (msg.type === 'watch') {
          const target = rooms.get(msg.code);
          if (!target) return fail(client,'Check the room code on the TV.');
          watch(client,target);
          availability(target);
        } else if (msg.type === 'host' || msg.type === 'join') join(client, msg);
        return;
      }
      const captain=client.playerId===room.captain&&client.playerId&&[...room.controllers.values()].some(entry=>entry.client===client);
      if (client === room.host || (captain&&['start','lobby','map','settings','qr'].includes(msg.type))) {
        if(msg.type==='qr')send(room.host,{type:'qr'});
        if(msg.type==='settings' && room.match.phase==='lobby' && has(modes,msg.mode)){
          const options=config(msg);
          Object.assign(room.match,{mode:options.mode,best:options.best,eventsOn:options.events});
          broadcast(room);
        }
        if (msg.type === 'start' && room.match.phase !== 'playing') start(room);
        if (msg.type === 'lobby') lobby(room);
        if (msg.type === 'map' && room.match.phase === 'lobby' && isMap(msg.map)) lobby(room, msg.map);
        return;
      }
      if (![...room.controllers.values()].some(entry => entry.client === client)) return;
      const p = room.match.players.find(player => player.id === client.playerId);
      if(!p)return;
      if(msg.type==='party'&&room.match.phase==='lobby'){
        if(msg.ready!=null)p.readyUp=!!msg.ready;
        if(isMap(msg.vote)||msg.vote==='')p.vote=msg.vote;
        if(msg.jump&&Date.now()-p.arrived>750)p.arrived=Date.now();
        broadcast(room);
      }
      if(msg.type==='talent')talent(room.match,p,msg.kind,msg.arg);
      if (msg.type === 'preferences') {
        if (room.match.phase !== 'lobby') return fail(client, 'You can change sides and colors in the lobby.');
        const selected = chooseSeat(client, room, msg, p);
        if (!selected) return;
        room.match = newRound([...humans(room).filter(player => player.id !== p.id), {...p,...selected,...profile(msg),readyUp:false}], false, room.match.map,room.match);
        send(client, { type: 'configured' });
        availability(room);
        broadcast(room);
        return;
      }
      if (msg.type === 'aim') {
        if (performance.now() < (client.nextAim ?? 0) && !msg.clear) return;
        client.nextAim = performance.now() + 22;
        setAim(room.match, p, msg.tool, msg.clear ? null : readPull(msg.power, msg.lift));
        if (p?.aim) p.aim.ring = msg.ring === true;
      }
      if (msg.type === 'fire') fire(room.match, p, msg.tool, readPull(msg.power, msg.lift));
      if (msg.type === 'trigger') trigger(room.match, p);
      if (msg.type === 'duck') duck(room.match, p);
    });
  });

  let last = performance.now();
  let remaining = 0;
  let frame = 0;
  setInterval(() => {
    const now = performance.now();
    remaining += Math.min(100, now - last) / 1000;
    last = now;
    const pending = new Set();
    while (remaining >= STEP) {
      remaining -= STEP;
      frame++;
      for (const room of rooms.values()) {
        if (room.match.phase !== 'playing') continue;
        advance(room.match);
        if (frame % 3 === 0 || room.match.phase === 'result') pending.add(room);
      }
    }
    for (const room of pending) {
      if (room.match.phase === 'result') fillOpenSeats(room);
      broadcast(room);
    }
  }, 12).unref();

  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (!room.expires || room.expires > now) continue;
      rooms.delete(room.code);
      for (const watcher of room.watchers) watcher.close(4001,'TV room closed');
      for (const { client } of room.controllers.values()) client?.close(4001, 'TV room closed');
    }
    for (const client of sockets.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (now - client.lastSeen > 18_000) client.terminate();
      else client.ping();
    }
  }, 6000).unref();

  return (request, socket, head) => {
    const { origin, host } = request.headers;
    if (!host || (origin !== 'http://' + host && origin !== 'https://' + host) || sockets.clients.size >= 144) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, client => {
      client.origin = origin;
      sockets.emit('connection', client);
    });
  };
}
