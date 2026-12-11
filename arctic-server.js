import { randomBytes, randomInt } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { COLOR_KEYS, SIDES, SLOTS, STEP, advance, createMatch, duck, fire, isMap, readPull, setAim, trigger } from './public/arctic/physics.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token = () => randomBytes(18).toString('base64url');
const send = (client, message) => {
  if (client?.readyState === WebSocket.OPEN && client.bufferedAmount < 128 * 1024) {
    client.send(typeof message === 'string' ? message : JSON.stringify(message));
  }
};
const humans = room => room.match.players.filter(player => !player.bot && player.connected);
const fail = (client, error) => send(client, { type: 'error', error });

export function arcticRooms(lanUrls) {
  const rooms = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  function broadcast(room) {
    send(room.host, { type: 'state', state: room.match });
    if (!room.controllers.size) return;
    const { forts, ...state } = room.match;
    const message = JSON.stringify({ type: 'state', state });
    for (const entry of room.controllers.values()) send(entry.client, message);
  }

  function attach(client, room, role, key, player, inviteBase) {
    client.room = room;
    client.role = role;
    client.playerId = player?.id;
    send(client, { type: 'joined', code: room.code, key, id: player?.id, inviteBase });
    broadcast(room);
  }

  function start(room) {
    const connected = humans(room);
    if (!connected.length) return;
    room.match = createMatch(connected, true, room.match.map);
    for (const [key, entry] of room.controllers) {
      if (!connected.some(player => player.id === entry.id)) room.controllers.delete(key);
    }
    broadcast(room);
  }

  function lobby(room, map = room.match.map) {
    const players = humans(room);
    room.match = createMatch(players, false, map);
    for (const [key, entry] of room.controllers) {
      if (!players.some(player => player.id === entry.id)) room.controllers.delete(key);
    }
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
      return fail(client, available[team === 'west' ? 'east' : 'west'].length ? 'That side is full. Choose the other fort.' : 'This room already has eight players.');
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
        room = { code, key: token(), host: null, controllers: new Map(), match: createMatch([], false), expires: 0 };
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
      return;
    }
    if (!room) return fail(client, 'Room code not found. Check the TV and try again.');
    const saved = room.controllers.get(message.key);
    let player = room.match.players.find(p => saved && p.id === saved.id);
    if (!player) {
      if (room.match.phase !== 'lobby') return fail(client, 'A match is in progress. Join when the TV returns to the lobby.');
      player = chooseSeat(client, room, message);
      if (!player) return;
      room.match = createMatch([...humans(room), player], false, room.match.map);
    }
    const key = saved && saved.id === player.id ? message.key : token();
    room.controllers.set(key, { id: player.id, client });
    saved?.client?.close(4000, 'Phone session replaced');
    player.connected = true;
    player.bot = false;
    attach(client, room, 'phone', key, player);
  }

  sockets.on('connection', client => {
    client.lastSeen = Date.now();
    client.on('pong', () => { client.lastSeen = Date.now(); });
    client.on('error', () => client.close());
    client.on('close', () => {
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
        room.match = createMatch(humans(room), false, room.match.map);
      } else {
        player.aiTime = room.match.time + 1.1;
      }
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
        if (msg.type === 'host' || msg.type === 'join') join(client, msg);
        return;
      }
      if (client === room.host) {
        if (msg.type === 'start' && room.match.phase !== 'playing') start(room);
        if (msg.type === 'lobby') lobby(room);
        if (msg.type === 'map' && room.match.phase === 'lobby' && isMap(msg.map)) lobby(room, msg.map);
        return;
      }
      if (![...room.controllers.values()].some(entry => entry.client === client)) return;
      const p = room.match.players.find(player => player.id === client.playerId);
      if (msg.type === 'preferences') {
        if (room.match.phase !== 'lobby') return fail(client, 'You can change sides and colors in the lobby.');
        const selected = chooseSeat(client, room, msg, p);
        if (!selected) return;
        room.match = createMatch([...humans(room).filter(player => player.id !== p.id), selected], false, room.match.map);
        send(client, { type: 'configured' });
        broadcast(room);
        return;
      }
      if (msg.type === 'aim') {
        if (performance.now() < (client.nextAim ?? 0) && !msg.clear) return;
        client.nextAim = performance.now() + 22;
        setAim(room.match, p, msg.tool, msg.clear ? null : readPull(msg.power, msg.lift));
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
    while (remaining >= STEP) {
      remaining -= STEP;
      frame++;
      for (const room of rooms.values()) {
        if (room.match.phase !== 'playing') continue;
        advance(room.match);
        if (frame % 3 === 0 || room.match.phase === 'result') broadcast(room);
      }
    }
  }, 12).unref();

  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (!room.expires || room.expires > now) continue;
      rooms.delete(room.code);
      for (const { client } of room.controllers.values()) client?.close(4001, 'TV room closed');
    }
    for (const client of sockets.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (now - client.lastSeen > 40_000) client.terminate();
      else client.ping();
    }
  }, 12_000).unref();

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
