import {
  STEP, DURATION, BEAR_HP, MAPS, TOOLS, COLORS, COLOR_KEYS, activeTool, advance, aimPreview, canDuck, canFire, createMatch,
  direction, duck, fire, incomingHit, isDucking, isStanding, playerLabel, readPull, setAim, standing, trigger,
} from './physics.js';
import { bearIcon, drawArena, drawController } from './render.js';
import qrcode from '../vendor/qrcode/qrcode.js';

const $ = id => document.getElementById(id);
const tools = Object.keys(TOOLS);
const query = new URLSearchParams(location.search);
const phoneMode = query.has('join') || query.has('controller');
const storageKey = phoneMode ? 'frost-phone' : 'frost-tv';
const soloPlayers = [
  { id: 'local-player', team: 'west', slot: 0, color: 'coral', connected: true, bot: false },
];
const fortName = team => team === 'west' ? 'West Fort' : 'East Fort';

let saved = readStorage();
let socket;
let joinRequest;
let retry;
let matchCode = '';
let inviteUrl = null;
let playerId = '';
let remote = createMatch([], false);
let solo = createMatch(soloPlayers, false);
let soloMode = false;
let soloMap = null;
let visibleMap = null;
let selected = 'snow';
let localAim = null;
let nextAimSend = 0;
let remoteAt = 0;
let lastEvent = 0;
let online = false;
let statusText = '';
let roomPending = false;
let currentPlayerView = null;
let editingSeat = false;

function readStorage() {
  try { return JSON.parse(sessionStorage.getItem(storageKey)) || {}; } catch { return {}; }
}
function remember(value) {
  saved = value;
  try { sessionStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* The room still works without storage. */ }
}
function text(element, value) {
  if (element.textContent !== value) element.textContent = value;
}
function send(message) {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}
function vibrate(pattern) {
  if (!phoneMode) return;
  try { navigator.vibrate?.(pattern); } catch { /* Haptics depend on the browser and device. */ }
}
function game() {
  return phoneMode || !soloMode ? remote : solo;
}

function showMap(map) {
  if (map === visibleMap) return;
  visibleMap = map;
  document.body.style.setProperty('--arena-image', 'url("/arctic/assets/' + map + '.webp")');
  text($('arena-title'), MAPS[map].name);
  $('battle').setAttribute('aria-label', 'Two ice forts face each other across ' + MAPS[map].name + '.');
  $('map-select').value = map;
}
function player() {
  return game().players.find(p => p.id === (phoneMode ? playerId : 'local-player'));
}
function clock(time, overtime = false) {
  const sec = Math.max(0, overtime ? Math.floor(time - DURATION) : Math.ceil(DURATION - time));
  return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + (sec % 60).toString().padStart(2, '0');
}
function select(tool) {
  if (!Object.hasOwn(TOOLS, tool)) return;
  selected = tool;
  if (localAim) updateAim(localAim, true);
  updateInterface();
}
function showInvite(base) {
  inviteUrl = new URL('/arctic/', base || location.origin);
  inviteUrl.searchParams.set('join', matchCode);
  const link = $('invite-link');
  link.href = inviteUrl.href;
  link.target = '_blank';
  link.rel = 'noopener';
  link.hidden = false;
  const qr = qrcode(0, 'M');
  qr.addData(inviteUrl.href);
  qr.make();
  const canvas = document.createElement('canvas');
  const count = qr.getModuleCount();
  const quiet = 4;
  const pixel = 5;
  canvas.width = canvas.height = (count + quiet * 2) * pixel;
  canvas.setAttribute('aria-label', 'QR code for room ' + matchCode);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#071528';
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (qr.isDark(y,x)) ctx.fillRect((x+quiet)*pixel, (y+quiet)*pixel, pixel, pixel);
    }
  }
  $('qr').replaceChildren(canvas);
  text($('room-code'), matchCode);
  $('copy').disabled = false;
}

function connect() {
  if (socket && socket.readyState < WebSocket.CLOSING) return;
  clearTimeout(retry);
  const endpoint = new URL('/play?game=arctic', location.href);
  endpoint.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(endpoint);
  const current = socket;
  current.addEventListener('open', () => {
    if (phoneMode) {
      if (joinRequest) send(joinRequest);
    } else send({ type: 'host', code: saved.code, key: saved.key });
  });
  current.addEventListener('message', e => {
    const msg = JSON.parse(e.data);
    if (msg.type === 'error') {
      if (phoneMode) {
        if (!online || !playerId) {
          joinRequest = null;
          playerId = '';
          localAim = null;
          remember({});
          if (editingSeat) editSeat(false);
        }
        $('join-button').disabled = false;
        text($('join-error'), msg.error);
      } else statusText = msg.error;
      updateInterface();
    } else if (msg.type === 'joined') {
      online = true;
      statusText = '';
      matchCode = msg.code;
      if (phoneMode) {
        playerId = msg.id;
        remember({ ...saved, code: msg.code, key: msg.key });
        joinRequest = { type: 'join', ...saved };
        $('join-button').disabled = false;
        text($('join-error'), '');
      } else {
        remember({ code: msg.code, key: msg.key });
        showInvite(msg.inviteBase);
      }
    } else if (msg.type === 'configured') {
      editSeat(false);
    } else if (msg.type === 'state') {
      if (remote.phase !== msg.state.phase || remote.time > msg.state.time) {
        if (msg.state.phase === 'playing' || msg.state.phase === 'lobby') {
          roomPending = false;
          localAim = null;
          lastEvent = 0;
          if (phoneMode || !soloMode) selected = 'snow';
        }
      }
      remote = msg.state;
      remoteAt = performance.now();
      if (phoneMode && playerId) {
        const p = player();
        if (p && (saved.color !== p.color || saved.team !== p.team)) {
          remember({ ...saved, team: p.team, color: p.color });
          joinRequest = { type: 'join', ...saved };
        }
        if (editingSeat && remote.phase !== 'lobby') editSeat(false);
        const impacts = remote.events.filter(e => e.id > lastEvent && (e.kind === 'hit' || e.kind === 'ko'));
        if (impacts.some(e => e.target === playerId)) vibrate([32, 30, 22]);
        else if (impacts.some(e => e.owner === playerId)) vibrate(16);
        if (!isStanding(p)) localAim = null;
        lastEvent = Math.max(lastEvent, remote.events.at(-1)?.id ?? 0);
      }
      updateInterface();
    }
  });
  current.addEventListener('close', e => {
    if (current !== socket) return;
    online = false;
    roomPending = false;
    if (e.code === 4000 || e.code === 4001) {
      statusText = e.code === 4001 ? 'The TV room closed.' : 'This room is open in another tab.';
      if (phoneMode) {
        playerId = '';
        remember({});
        joinRequest = null;
        editSeat(false);
        text($('join-error'), statusText);
        $('join-button').disabled = false;
      }
    } else if (!phoneMode || joinRequest) {
      statusText = 'Reconnecting to the TV room…';
      if (phoneMode && !playerId) {
        text($('join-error'), statusText);
        $('join-button').disabled = false;
      }
      retry = setTimeout(connect, 1200);
    }
    updateInterface();
  });
}

function cardMarkup(tool, index) {
  const item = TOOLS[tool];
  const icon = tool === 'snow' ? '<span class="bear-icon"></span>' :
    '<img alt="" draggable="false" src="/arctic/assets/' + tool + '.webp">';
  return '<button class="card" type="button" data-tool="' + tool + '" aria-pressed="false" title="' + item.hint + '">' +
    '<span class="card-icon">' + icon + '</span>' +
    '<span class="card-text"><strong>' + item.name + '</strong><small>' + item.move + '</small></span>' +
    '<span class="key" aria-hidden="true">' + (index + 1) + '</span><span class="charge" hidden><span></span></span></button>';
}

function colorMarkup(checked) {
  return COLOR_KEYS.map(key => {
    const { name, hex } = COLORS[key];
    return '<label style="--swatch:' + hex + '"><input type="radio" name="color" value="' + key + '"' + (checked === key ? ' checked' : '') + '><span>' + name + '</span></label>';
  }).join('');
}

const cardRoot = phoneMode ? $('phone-cards') : $('tv-cards');
cardRoot.innerHTML = tools.map(cardMarkup).join('');
const cards = [...cardRoot.querySelectorAll('.card')];
for (const button of cards) button.addEventListener('click', () => select(button.dataset.tool));
function updateCards(match, p) {
  for (const [index, button] of cards.entries()) {
    const tool = button.dataset.tool;
    const remaining = p && match.phase === 'playing' ? Math.max(0, p.next - match.time, p.ready[tool] - match.time) : 0;
    button.setAttribute('aria-pressed', String(tool === selected));
    button.disabled = Boolean(p && !isStanding(p) && match.phase === 'playing');
    button.classList.toggle('is-charging', remaining > 0);
    const key = button.querySelector('.key');
    key.hidden = phoneMode && !remaining;
    text(key, remaining ? Math.ceil(Math.min(remaining, TOOLS[tool].cooldown)) + 's' : String(index + 1));
    const charge = button.querySelector('.charge');
    if (p && match.phase === 'playing') button.setAttribute('aria-label', TOOLS[tool].name + (remaining ? ' charging, ' + Math.ceil(remaining) + ' seconds' : ' ready'));
    else button.removeAttribute('aria-label');
    charge.hidden = !remaining;
    if (remaining) charge.firstElementChild.style.width = 100 * Math.max(0, 1 - remaining / TOOLS[tool].cooldown) + '%';
  }
}

function score(team, match) {
  const bears = match.players.filter(p => p.team === team);
  const total = standing(match, team);
  const number = $(team + '-number');
  text(number, total + '/' + bears.length);
  number.setAttribute('aria-label', total + ' ' + fortName(team) + ' bears standing');
  const roster = $(team + '-roster');
  while (roster.children.length < bears.length) roster.append(document.createElement('span'));
  bears.forEach((p, i) => {
    const chip = roster.children[i];
    chip.style.setProperty('--bear-color', COLORS[p.color].hex);
    chip.classList.toggle('out', !isStanding(p));
  });
}
function winnerTitle(match) {
  if (match.winner === 'draw') return 'It’s a draw!';
  return fortName(match.winner) + ' wins!';
}
function setAction(button, active) {
  button.hidden = !active;
  if (active) text(button, active.tool === 'penguin' ? 'Split penguins' : 'Slam down');
}

function setDuckButton(button, match, p) {
  button.hidden = match.phase !== 'playing' || !isStanding(p);
  if (button.hidden) return;
  button.disabled = !canDuck(match, p) || (phoneMode && !online);
  const remaining = Math.ceil(p.duckReady - match.time);
  text(button, isDucking(p, match.time) ? 'Ducking' : remaining > 0 ? 'Duck · ' + remaining + 's' : 'Duck');
}

function phoneStatus(match, p, incoming) {
  if (!online) return 'Reconnecting…';
  if (match.phase === 'lobby') return 'Waiting for the TV to start';
  if (match.phase === 'result') return winnerTitle(match);
  if (!isStanding(p)) return 'Knocked out';
  if (isDucking(p, match.time)) return 'Taking cover';
  if (incoming) return 'Incoming! Duck!';
  if (!localAim) {
    const hit = match.events.findLast(e => (e.kind === 'hit' || e.kind === 'ko') && (e.target === p.id || e.owner === p.id));
    if (hit && match.time - hit.at < .63) {
      if (hit.target === p.id) return 'You took ' + hit.amount + ' damage';
      return hit.kind === 'ko' ? 'Knockout!' : 'Hit! −' + hit.amount + ' HP';
    }
  }
  if (p.action && !p.action.launched) return p.action.tool === 'snow' ? 'Throwing snowball…' : 'Firing cannon…';
  const cooldown = Math.max(p.next,p.ready[selected]) - match.time;
  if (cooldown > 0) return 'Charging · ' + Math.ceil(cooldown) + 's';
  if (localAim) {
    const { target } = aimPreview(match, p, selected, localAim);
    return target ? COLORS[target.color].name + ' lined up!' : 'Release to launch';
  }
  return TOOLS[selected].move + ' ready';
}

function updateInterface() {
  const match = game();
  const p = player();
  showMap(match.map);
  const active = match.phase === 'playing' && isStanding(p) ? activeTool(match,p.id) : null;
  updateCards(match, p);
  if (phoneMode) {
    $('join-panel').hidden = Boolean(p) && !editingSeat;
    $('phone').hidden = !p || editingSeat;
    if (!p || editingSeat) {
      const taken = new Set(p && online ? match.players.filter(other => !other.bot && other.id !== p?.id).map(other => other.color) : []);
      for (const radio of $('color-options').querySelectorAll('input')) radio.disabled = taken.has(radio.value);
      return;
    }
    text($('phone-team'), fortName(p.team).toUpperCase());
    text($('phone-player'), playerLabel(p) + ' · ' + COLORS[p.color].name + ' · LEVEL ' + (p.slot + 1));
    $('edit-preferences').hidden = match.phase !== 'lobby' || !online;
    if (currentPlayerView !== p.color) {
      $('phone').style.setProperty('--bear-color', COLORS[p.color].hex);
      cards[0].querySelector('.bear-icon').style.backgroundPosition = bearIcon(p.color);
      currentPlayerView = p.color;
    }
    const overtime = match.overtime && match.phase === 'playing';
    text($('phone-clock'), overtime ? 'OT' : clock(match.time));
    $('phone-clock').classList.toggle('overtime', overtime);
    text($('phone-hp'), p.hp + ' HP');
    $('phone-meter').setAttribute('aria-valuenow', String(p.hp));
    const ratio = p.hp / BEAR_HP;
    $('phone-meter').firstElementChild.style.width = ratio * 100 + '%';
    $('phone-health').classList.toggle('warning', ratio <= 2/3);
    $('phone-health').classList.toggle('critical', ratio <= 1/3);
    $('phone').classList.toggle('is-out', !isStanding(p));
    const incoming = online && canDuck(match, p) && incomingHit(match, p);
    text($('touch-state'), phoneStatus(match, p, incoming));
    $('touch-state').classList.toggle('incoming', incoming);
    $('phone-duck').classList.toggle('incoming', incoming);
    setDuckButton($('phone-duck'), match, p);
    setAction($('phone-action'), active && online);
    text($('touch-copy'), match.phase === 'playing' ? (isStanding(p) ? 'Drag back, then release' : standing(match,p.team) + ' teammates still standing. Watch the TV.') :
      match.phase === 'lobby' ? 'Look up at the TV. You’re in!' : 'The TV can start a new round.');
    $('touch-copy').hidden = Boolean(active);
  } else {
    score('west', match);
    score('east', match);
    const overtime = match.overtime && match.phase === 'playing';
    $('match-clock').classList.toggle('overtime', overtime);
    text($('clock-label'), overtime ? 'OVERTIME' : 'TIME LEFT');
    text($('clock'), clock(match.time, overtime));
    $('lobby').hidden = match.phase !== 'lobby';
    $('result').hidden = match.phase !== 'result';
    $('invite').hidden = soloMode;
    $('exit-round').hidden = match.phase !== 'playing';
    setAction($('tv-action'), active);
    setDuckButton($('tv-duck'), match, p);
    $('solo-mode').setAttribute('aria-pressed', String(soloMode));
    $('party-mode').setAttribute('aria-pressed', String(!soloMode));
    $('arena').classList.toggle('playing', Boolean(soloMode && match.phase === 'playing'));
    $('map-pick').hidden = soloMode || match.phase !== 'lobby';
    $('map-select').disabled = !online;
    if (p && p.color !== currentPlayerView) {
      cards[0].querySelector('.bear-icon').style.backgroundPosition = bearIcon(p.color);
      currentPlayerView = p.color;
    }
    text($('control-legend'), soloMode ? 'Arrow keys aim · Enter fires · D ducks · 1–4 select · Space splits / slams' : 'Scan the QR code · Up to 4 players per team');
    const participants = remote.players.filter(p => p.connected && !p.bot);
    const west = participants.filter(p => p.team === 'west').length;
    const east = participants.length - west;
    const note = participants.length ? west + ' West · ' + east + ' East · AI fills open spots' : 'Scan the QR code to choose a side and color.';
    const startable = online && participants.length > 0;
    text($('lobby-note'), statusText || note);
    $('start-team').disabled = !startable || roomPending;
    $('rematch').disabled = !soloMode && (!startable || roomPending);
    text($('arena-caption'), soloMode ? (match.phase === 'playing' && !isStanding(p) ? 'KNOCKED OUT · WATCH YOUR TEAM' : 'SOLO · ' + COLORS[p.color].name.toUpperCase() + ' · ' + p.team.toUpperCase()) : match.phase === 'lobby' ? 'TV LOBBY · ' + participants.length + ' / 8 PHONES' :
      match.phase === 'playing' ? 'TV MATCH · ' + participants.length + ' HUMAN + ' + (8 - participants.length) + ' AI' : 'ROUND OVER');
    if (match.phase === 'result') {
      text($('result-title'), winnerTitle(match));
      text($('result-score'), standing(match,'west') + ' West · ' + standing(match,'east') + ' East still standing');
    }
  }
}

function updateAim(aim, force = false) {
  const match = game();
  const p = player();
  if (!isStanding(p) || match.phase !== 'playing' || isDucking(p, match.time)) return;
  localAim = aim;
  if (phoneMode) {
    const now = performance.now();
    if (force || now >= nextAimSend) {
      send(aim ? { type: 'aim', tool: selected, ...aim } : { type: 'aim', clear: true });
      nextAimSend = now + 28;
    }
  } else setAim(match, p, selected, aim);
}

function release(aim) {
  const p = player();
  const match = game();
  if (!p || !canFire(match, p, selected)) return;
  const accepted = phoneMode ? send({ type: 'fire', tool: selected, ...aim }) : fire(match, p, selected, aim);
  if (accepted) selected = 'snow';
}
function activate() {
  const p = player();
  if (!isStanding(p) || !activeTool(game(), p.id)) return;
  if (phoneMode) send({ type: 'trigger' });
  else trigger(solo, p);
}

function takeCover() {
  const match = game();
  const p = player();
  if (!canDuck(match,p)) return;
  localAim = null;
  if (phoneMode) send({ type: 'duck' });
  else duck(solo,p);
  updateInterface();
}
function gesture(surface, aimArea = surface) {
  let drag;
  function aimFrom(event) {
    const dx = (drag.x - event.clientX) * direction(player()?.team || 'west');
    const dy = event.clientY - drag.y;
    const range = phoneMode ? Math.min(143,Math.max(83,aimArea.clientWidth * .26)) : 135;
    return readPull(Math.hypot(Math.max(0,dx),Math.max(0,dy)*.55)/range, .24 + dy / range);
  }
  surface.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag || event.target.closest('button') || game().phase !== 'playing' || !isStanding(player()) || (phoneMode && !online)) return;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, tick: 0 };
  });
  surface.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const aim = aimFrom(event);
    const grade = aim.power > .72 ? 2 : aim.power > .20 ? 1 : 0;
    if (grade > drag.tick) vibrate(grade === 2 ? 15 : 8);
    drag.tick = grade;
    updateAim(aim);
  });
  surface.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    const aim = aimFrom(event);
    const distance = Math.hypot(event.clientX-drag.x,event.clientY-drag.y);
    drag = null;
    if (distance < 10) activate();
    else if (aim.power >= .09) release(aim);
    updateAim(null, true);
  });
  function cancel(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    updateAim(null,true);
  }
  surface.addEventListener('pointercancel', cancel);
  surface.addEventListener('lostpointercapture', cancel);
}

function startSolo() {
  soloMode = true;
  solo = createMatch(soloPlayers, true, soloMap ?? remote.map);
  selected = 'snow';
  localAim = null;
  updateInterface();
}

function pickSoloMap() {
  $('solo-map').value = soloMap ?? remote.map;
  $('solo-setup').showModal();
}
function goParty() {
  soloMode = false;
  selected = 'snow';
  localAim = null;
  if (socket?.readyState >= WebSocket.CLOSING && !online) connect();
  updateInterface();
}
function roomAction(type) {
  if (roomPending) return;
  roomPending = send({ type });
  updateInterface();
}
function showFullscreen(button) {
  if (!document.fullscreenEnabled) {
    button.hidden = true;
    return;
  }
  button.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* Some embedded browsers disallow fullscreen. */ }
  });
  document.addEventListener('fullscreenchange', () => {
    const label = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
    button.setAttribute('aria-label', label);
    button.title = label;
  });
}

function editSeat(editing) {
  editingSeat = editing;
  const p = player();
  if (editing && p) {
    $('join-form').querySelector('input[name="team"][value="' + p.team + '"]').checked = true;
    $('join-form').querySelector('input[name="color"][value="' + p.color + '"]').checked = true;
  }
  $('code-input').readOnly = editing;
  $('cancel-preferences').hidden = !editing;
  $('join-button').disabled = false;
  text($('join-title'), editing ? 'Side & color' : 'Join the match');
  text($('join-button'), editing ? 'Save my choices' : 'Join the TV');
  text($('join-error'), '');
  updateInterface();
}

if (phoneMode) {
  $('site').hidden = true;
  $('mobile').hidden = false;
  $('color-options').innerHTML = colorMarkup();
  $('edit-preferences').addEventListener('click', () => editSeat(true));
  $('cancel-preferences').addEventListener('click', () => editSeat(false));
  const codeInput = $('code-input');
  codeInput.value = (query.get('join') || saved.code || '').toUpperCase();
  if (codeInput.value && codeInput.value === saved.code && saved.key) {
    joinRequest = { type: 'join', ...saved };
    $('join-button').disabled = true;
    text($('join-error'),'Reconnecting…');
    connect();
  }
  $('join-form').addEventListener('submit', event => {
    event.preventDefault();
    const { team, color } = Object.fromEntries(new FormData(event.currentTarget));
    if (editingSeat) {
      if (send({ type: 'preferences', team, color })) $('join-button').disabled = true;
      else text($('join-error'), 'Reconnect to the TV before changing your seat.');
      return;
    }
    const code = codeInput.value.trim().toUpperCase();
    if (!/^[A-Z2-9]{5}$/.test(code)) {
      text($('join-error'),'Enter the five characters shown on the TV.');
      return;
    }
    joinRequest = { type: 'join', code, key: code === saved.code ? saved.key : undefined, team, color };
    $('join-button').disabled = true;
    text($('join-error'), 'Joining…');
    if (!send(joinRequest)) connect();
  });
  gesture($('phone'), $('touch-zone'));
  $('phone-action').addEventListener('click', activate);
  $('phone-duck').addEventListener('click', takeCover);
  showFullscreen($('phone-fullscreen'));
} else {
  $('host').hidden = false;
  const options = Object.entries(MAPS).map(([key, value]) => '<option value="' + key + '">' + value.name + '</option>').join('');
  $('map-select').innerHTML = options;
  $('solo-map').innerHTML = options;
  $('map-select').addEventListener('change', e => send({ type: 'map', map: e.target.value }));
  $('solo-colors').innerHTML = colorMarkup(soloPlayers[0].color);
  $('play-solo').addEventListener('click', pickSoloMap);
  $('cancel-solo').addEventListener('click', () => $('solo-setup').close());
  $('solo-form').addEventListener('submit', event => {
    event.preventDefault();
    const { team, color, map } = Object.fromEntries(new FormData(event.currentTarget));
    Object.assign(soloPlayers[0], { team, color });
    soloMap = map;
    $('solo-setup').close();
    startSolo();
  });
  $('party-mode').addEventListener('click', goParty);
  $('solo-mode').addEventListener('click', () => {
    if (soloMode) return;
    if (solo.phase === 'playing') {
      soloMode = true;
      updateInterface();
    } else pickSoloMap();
  });
  $('start-team').addEventListener('click', () => roomAction('start'));
  $('rematch').addEventListener('click', () => soloMode ? startSolo() : roomAction('start'));
  $('back-lobby').addEventListener('click', () => soloMode ? goParty() : roomAction('lobby'));
  $('exit-round').addEventListener('click', () => {
    if (soloMode) {
      solo = createMatch(soloPlayers,false,soloMap);
      goParty();
    } else roomAction('lobby');
  });
  $('tv-action').addEventListener('click', activate);
  $('tv-duck').addEventListener('click', takeCover);
  $('help-button').addEventListener('click', () => $('help').showModal());
  showFullscreen($('fullscreen'));
  $('copy').addEventListener('click', async () => {
    if (!inviteUrl) return;
    try {
      if (!navigator.clipboard?.writeText) {
        const field = document.createElement('textarea');
        field.value = inviteUrl.href;
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.append(field);
        try {
          field.select();
          if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
        } finally { field.remove(); }
      } else await navigator.clipboard.writeText(inviteUrl.href);
      text($('copy'), 'Copied ✓');
    } catch { text($('copy'), 'Scan the QR instead'); }
    setTimeout(() => text($('copy'), 'Copy invite ↗'), 1600);
  });
  gesture($('battle'));
  window.addEventListener('keydown', event => {
    if (!soloMode || solo.phase !== 'playing' || $('help').open || !isStanding(player())) return;
    if (event.code === 'KeyD' && !event.repeat) {
      event.preventDefault();
      takeCover();
    }
    const index = '1234'.indexOf(event.key);
    if (index >= 0 && event.key.length === 1) select(tools[index]);
    const offset = { ArrowLeft: [-.055, 0], ArrowRight: [.055, 0], ArrowUp: [0, .055], ArrowDown: [0, -.055] }[event.key];
    if (offset) {
      event.preventDefault();
      const aim = localAim || { power: .74, lift: .23 };
      updateAim(readPull(aim.power + offset[0], aim.lift + offset[1]));
    }
    if (event.target.closest?.('button,input') || event.repeat) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      release(localAim || { power: .74, lift: .23 });
      updateAim(null, true);
    } else if (event.code === 'Space') {
      event.preventDefault();
      activate();
    }
  });
  connect();
}

let previous = performance.now();
let remaining = 0;
let lastUI = 0;
function frame(now) {
  if (!phoneMode && soloMode && solo.phase === 'playing') {
    remaining += Math.min(100, now - previous) / 1000;
    while (remaining >= STEP && solo.phase === 'playing') {
      advance(solo);
      remaining -= STEP;
    }
  } else remaining = 0;
  previous = now;
  if (now - lastUI > 90) {
    updateInterface();
    lastUI = now;
  }
  if (phoneMode) {
    if (!$('phone').hidden) drawController($('phone-canvas'), player(), remote, selected, localAim, now);
  } else {
    const extrapolation = soloMode ? remaining : Math.min(.055, Math.max(0, (now - remoteAt)/1000));
    drawArena($('battle'), game(), now, extrapolation);
  }
  requestAnimationFrame(frame);
}
updateInterface();
requestAnimationFrame(frame);
