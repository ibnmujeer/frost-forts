import {setup,look,soloOptions,icon as iconFor,title} from './party.js';
import {observe} from './replay.js';
import {seriesDone} from './physics.js';
import {standard,loot} from './catalog.js';
import {landscape} from './render.js';
import { decodeFrame } from './frames.js';
import {
  STEP, DURATION, BEAR_HP, MAPS, TOOLS, COLORS, COLOR_KEYS, activeTool, advance, aimPreview, canDuck, canFire, createMatch,
  direction, duck, fire, incomingHit, isSliding, isDucking, isStanding, playerLabel, readPull, setAim, standing, trigger,
} from './physics.js';
import { bearIcon, drawArena, drawController } from './render.js';
import qrcode from '../vendor/qrcode/qrcode.js';

const $ = id => document.getElementById(id);
let tools = ['snow',...standard];
const query = new URLSearchParams(location.search);
if (location.hostname.endsWith('.netlify.app') || document.querySelector('script[data-nf-variant="public"]')) {
  document.documentElement.classList.add('hosted');
}
const phoneMode = query.has('join') || query.has('controller');
const storageKey = phoneMode ? 'frost-phone' : 'frost-tv';
const soloPlayers = [
  { id: 'local-player', team: 'west', slot: 0, color: 'coral', connected: true, bot: false },
];
const sideName = team => team === 'west' ? 'West Peak' : 'East Peak';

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
let joystick = false;
try { joystick = phoneMode && localStorage.getItem('frost-view') === 'joystick'; } catch {}
let aimTimer;
let lastAimSent = 0;
let resultAt = 0;
let playClock = 0;
let remoteAt = 0;
let lastEvent = 0;
let online = false;
let statusText = '';
let roomPending = false;
let currentPlayerView = null;
let editingSeat = false;
let seats = null;

function readStorage() {
  try { return JSON.parse((phoneMode ? localStorage : sessionStorage).getItem(storageKey)) || {}; } catch { return {}; }
}
function remember(value) {
  saved = value;
  try { (phoneMode ? localStorage : sessionStorage).setItem(storageKey, JSON.stringify(value)); } catch { /* The room still works without storage. */ }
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
  document.body.classList.toggle('wide-sky',!MAPS[map].base);
  landscape(map).then(image=>{
    if(!image||visibleMap!==map)return;
    const apply=url=>{if(visibleMap===map)document.body.style.setProperty('--arena-image','url("'+url+'")')};
    if(image.src)apply(image.src);
    else image.toBlob(blob=>{if(blob){const url=URL.createObjectURL(blob);apply(url);setTimeout(()=>URL.revokeObjectURL(url),60000);}},'image/webp',.94);
  });
  text($('arena-title'), MAPS[map].name);
  $('battle').setAttribute('aria-label', 'Two snowy peaks face each other across ' + MAPS[map].name + '.');
  $('map-select').value = map;
}
function player() {
  return game().players.find(p => p.id === (phoneMode ? playerId : 'local-player'));
}
function clock(time, overtime = false) {
  const sec = Math.max(0, overtime ? Math.floor(time - DURATION) : Math.ceil(DURATION - Math.max(0,time)));
  return Math.floor(sec / 60).toString().padStart(2, '0') + ':' + (sec % 60).toString().padStart(2, '0');
}
function select(tool) {
  if (!Object.prototype.hasOwnProperty.call(TOOLS, tool)) return;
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

function refreshSeats() {
  if (!phoneMode || playerId) return;
  const code = $('code-input').value.trim().toUpperCase();
  const current = seats?.code === code ? seats : null;
  const free = current ? current.west+current.east : 8;
  const waiting = Boolean(current?.position);
  const form = $('join-form');
  for (const group of form.querySelectorAll('fieldset')) group.hidden = waiting || !free;
  $('code-input').readOnly = waiting;
  $('leave-queue').hidden = !waiting;
  $('join-button').hidden = waiting;
  for (const key of ['west','east']) {
    const radio = form.querySelector('[value="'+key+'"]');
    radio.disabled = current?.[key]===0;
    if (radio.checked && radio.disabled) form.elements.team.value='auto';
  }
  for (const radio of form.querySelectorAll('[name="color"]')) {
    radio.disabled = Boolean(current && !current.colors.includes(radio.value));
    if (radio.disabled) radio.checked = false;
  }
  let note = '';
  if (waiting) note = 'You’re #'+current.position+' in line. Keep this screen open to join automatically.';
  else if (!free) note = 'All bears are taken. Join the queue for the next opening.';
  else if (current) {
    const phase = current.phase==='playing' ? 'Take over an AI bear' : 'Open spots';
    note = phase+' · '+current.west+' West · '+current.east+' East';
  }
  text($('availability'), note);
  text($('join-button'), free ? 'Join the TV' : 'Join queue');
}

function watchCode() {
  if (!phoneMode || playerId || joinRequest) return;
  const code = $('code-input').value.trim().toUpperCase();
  if (code!==seats?.code) seats = null;
  refreshSeats();
  if (/^[A-Z2-9]{5}$/.test(code) && !send({type:'watch',code})) connect();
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
      else watchCode();
    } else send({ type: 'host', code: saved.code, key: saved.key });
  });
  current.addEventListener('message', e => {
    if (current !== socket) return;
    const msg = JSON.parse(e.data);
    if(msg.type==='qr'&&!phoneMode){$('join-toggle').click();return;}
    if (msg.type === 'seats') {
      seats = msg;
      if (phoneMode && msg.position && playerId) {
        // The old bear was assigned to someone else while we were offline.
        playerId = '';
        editingSeat = false;
        editSeat(false);
      }
      refreshSeats();
      if (phoneMode && (msg.position || !joinRequest)) {
        text($('join-error'),'');
        $('join-button').disabled = false;
      }
      return;
    }
    if (msg.type === 'error') {
      roomPending = false;
      if (phoneMode) {
        if (!online || !playerId) {
          joinRequest = null;
          playerId = '';
          localAim = null;
          remember({});
          if (editingSeat) editSeat(false);
        }
        refreshSeats();
        $('join-button').disabled = false;
        text($('join-error'), msg.error);
      } else statusText = msg.error;
      updateInterface();
    } else if (msg.type === 'joined') {
      online = true;
      statusText = '';
      roomPending = false;
      matchCode = msg.code;
      if (phoneMode) {
        seats = null;
        playerId = msg.id;
        $('code-input').value = msg.code;
        $('leave-queue').hidden = true;
        $('join-button').hidden = false;
        for (const group of $('join-form').querySelectorAll('fieldset')) group.hidden = false;
        remember({ ...saved, ...look, code: msg.code, key: msg.key });
        joinRequest = { type: 'join', ...saved };
        $('join-button').disabled = false;
        text($('join-error'), '');
      } else {
        remember({ code: msg.code, key: msg.key });
        showInvite(msg.inviteBase);
      }
    } else if (msg.type === 'configured') {
      editSeat(false);
    } else if (msg.type === 'frame') {
      msg.state = decodeFrame(msg);
      if (msg.state.phase === 'result' && remote.phase !== 'result') resultAt = performance.now();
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
        if (!isStanding(p) || p.ice>remote.time || isSliding(p,remote.time) || isDucking(p,remote.time)) localAim = null;
        lastEvent = Math.max(lastEvent, remote.events[remote.events.length-1]?.id ?? 0);
      }
      if (remote.phase !== 'playing' || !lastUI) updateInterface();
    }
  });
  current.addEventListener('close', e => {
    if (current !== socket) return;
    online = false;
    localAim = null;
    clearTimeout(aimTimer);
    roomPending = false;
    if (e.code === 4000 || e.code === 4001) {
      statusText = e.code === 4001 ? 'The TV room closed.' : 'This room is open in another tab.';
      if (phoneMode) {
        playerId = '';
        if (e.code === 4001) remember({});
        joinRequest = null;
        seats = null;
        editSeat(false);
        refreshSeats();
        text($('join-error'), statusText);
        $('join-button').disabled = false;
      }
    } else if (!phoneMode || joinRequest || seats || $('code-input').value.length===5) {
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
    iconFor(tool);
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
let cards = [...cardRoot.querySelectorAll('.card')];
for (const button of cards) button.addEventListener('click', () => select(button.dataset.tool));
function updateCards(match, p) {
  if(p&&p.picks.some((k,i)=>tools[i+1]!==k)){
    tools=['snow',...p.picks];
    cardRoot.innerHTML=tools.map(cardMarkup).join('');
    cards=[...cardRoot.querySelectorAll('.card')];
    for(const b of cards)b.onclick=()=>select(b.dataset.tool);
    currentPlayerView=null;
    if(!tools.includes(selected))selected='snow';
  }
  for (const [index, button] of cards.entries()) {
    const tool = button.dataset.tool;
    const remaining = p && match.phase === 'playing' && match.time>=0 ? Math.max(0, p.next - match.time, p.ready[tool] - match.time) : 0;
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
  const joining = match.phase === 'lobby';
  const total = joining ? bears.filter(p=>!p.bot).length : standing(match, team);
  const number = $(team + '-number');
  text(number, total + '/' + bears.length);
  number.setAttribute('aria-label', total + ' ' + sideName(team) + (joining ? ' players joined' : ' bears standing'));
  const roster = $(team + '-roster');
  while (roster.children.length < bears.length) roster.append(document.createElement('span'));
  bears.forEach((p, i) => {
    const chip = roster.children[i];
    chip.style.setProperty('--bear-color', COLORS[p.color].hex);
    chip.classList.toggle('out', joining ? p.bot : !isStanding(p));
  });
}
function winnerTitle(match) {
  return title(match);
}
function setAction(button, active) {
  button.hidden = !active;
  if (active) text(button, active.tool === 'penguin' ? 'Split penguins' : 'Slam down');
}

function setDuckButton(button, match, p) {
  button.hidden = match.phase !== 'playing' || !isStanding(p)||match.time<0;
  if (button.hidden) return;
  button.disabled = !canDuck(match, p) || (phoneMode && !online);
  const remaining = Math.ceil(p.duckReady - match.time);
  text(button, isDucking(p, match.time) ? 'Ducking' : remaining > 0 ? 'Duck · ' + remaining + 's' : 'Duck');
}

function phoneStatus(match, p, incoming) {
  if (!online) return 'Reconnecting…';
  if (match.phase === 'lobby') return 'Waiting for the TV to start';
  if (match.phase === 'result') return winnerTitle(match);
  if (match.time<0) return 'Get ready • '+Math.ceil(-match.time);
  if (!isStanding(p)) return 'Knocked out';
  if(p.ice>match.time)return 'Frozen! '+Math.ceil(p.ice-match.time)+'s';
  if(p.buff&&!localAim)return loot[p.buff]+' • '+Math.ceil(p.bonus-match.time)+'s';
  if (isSliding(p,match.time)) return match.time-p.hitAt < 1.1 ? 'Splash!' : 'Climbing back…';
  if (isDucking(p, match.time)) return 'Taking cover';
  if (incoming) return 'Incoming! Duck!';
  if (!localAim) {
    const hit = match.events.slice().reverse().find(e => (e.kind === 'hit' || e.kind === 'ko') && (e.target === p.id || e.owner === p.id));
    if (hit && match.time - hit.at < .63) {
      if (hit.target === p.id) return 'You took ' + hit.amount + ' damage';
      return hit.kind === 'ko' ? 'Knockout!' : 'Hit! −' + hit.amount + ' HP';
    }
  }
  if (p.action && !p.action.launched) return p.action.tool === 'snow' ? 'Throwing snowball…' : 'Firing cannon…';
  const cooldown = Math.max(p.next,p.ready[selected]) - match.time;
  if (cooldown > 0) return 'Charging · ' + Math.ceil(cooldown) + 's';
  if (localAim) {
    const { target, end, objective } = aimPreview(match, p, selected, localAim);
    if(objective)return 'Target lined up!';
    if (!target && selected==='snow' && (p.team==='west' ? end.x<1100 : end.x>340)) {
      return localAim.power<.94 ? 'Pull farther back' : 'Pull down for more height';
    }
    return target ? COLORS[target.color].name + ' lined up!' : 'Release to launch';
  }
  return TOOLS[selected].move + ' ready';
}

function updateInterface() {
  const match = game();
  const p = player();
  showMap(match.map);
  refreshParty(match,p);
  const active = match.phase === 'playing' && isStanding(p) ? activeTool(match,p.id) : null;
  if (phoneMode || soloMode || match.phase !== 'playing') updateCards(match, p);
  if (phoneMode) {
    $('join-panel').hidden = Boolean(p) && !editingSeat;
    $('phone').hidden = !p || editingSeat;
    if (!p || editingSeat) {
      if (editingSeat && p) {
        const others = match.players.filter(other=>!other.bot && other.id!==p.id);
        for (const radio of $('color-options').querySelectorAll('input')) radio.disabled = others.some(o=>o.color===radio.value);
        for (const radio of $('join-form').querySelectorAll('input[name=team]')) radio.disabled = others.filter(o=>o.team===radio.value).length===4;
        text($('availability'),'');
      }
      return;
    }
    $('phone').classList.toggle('joystick',joystick);
    $('view-button').setAttribute('aria-pressed',String(joystick));
    text($('view-button'),joystick ? 'Full game' : 'Joystick');
    text($('phone-team'), sideName(p.team).toUpperCase());
    text($('phone-player'), (p.nick||playerLabel(p)) + ' · ' + COLORS[p.color].name + ' · LEVEL ' + (p.slot + 1));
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
    $('phone-meter').setAttribute('aria-valuemax',String(p.maxHP));
    const ratio = p.hp / p.maxHP;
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
    $('stick').style.setProperty('--pull-x', (localAim ? -direction(p.team)*localAim.power*48 : 0)+'px');
    $('stick').style.setProperty('--pull-y', (localAim ? (localAim.lift-.24)*54 : 0)+'px');
    const hint = joystick ? 'Aim with your circle on TV' : (p.team === 'west' ? '↙ Pull left & down' : 'Pull right & down ↘') + ' · Release to fire';
    text($('touch-copy'), match.phase === 'playing' ? (isStanding(p) ? hint : 'Watch your team') :
      match.phase === 'lobby' ? (joystick ? 'Your aim circle will appear on TV' : 'Only you see your dotted line') : 'Waiting for the next round');
    $('touch-copy').hidden = Boolean(active);
  } else {
    score('west', match);
    score('east', match);
    const overtime = match.overtime && match.phase === 'playing';
    $('match-clock').classList.toggle('overtime', overtime);
    text($('clock-label'), overtime ? 'OVERTIME' : 'TIME LEFT');
    text($('clock'), clock(match.time, overtime));
    $('lobby').hidden = match.phase !== 'lobby';
    $('result').hidden = match.phase !== 'result' || performance.now() - resultAt < 1900;
    $('site').classList.toggle('watching', !soloMode && match.phase === 'playing');
    $('signal').hidden = soloMode || match.phase !== 'playing' || (online && performance.now()-remoteAt < 1200);
    $('site').dataset.phase = match.phase;
    $('site').classList.toggle('solo',soloMode);
    $('invite').hidden = soloMode;
    $('join-toggle').hidden = soloMode || match.phase === 'lobby';
    if (match.phase==='lobby' || soloMode) {
      $('site').classList.remove('show-qr');
      text($('join-toggle'),'Join / Rejoin');
    }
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
    const votes=participants.filter(q=>q.vote).length;
    const note = participants.length ? participants.filter(q=>q.readyUp).length+' ready • '+votes+' votes • '+(participants.length===8?'Full room':'AI fills open spots') : 'Scan the QR code to choose a side and color.';
    const startable = online && participants.length > 0;
    const waiting = seats?.waiting ? ' · '+seats.waiting+' waiting' : '';
    text($('party-count'), 'TV PARTY · '+participants.length+' / 8'+waiting);
    text($('lobby-note'),statusText || (!online ? 'Connecting to the TV room…' : note));
    $('start-team').disabled = !startable || roomPending;
    $('rematch').disabled = !soloMode && (!startable || roomPending);
    text($('arena-caption'), soloMode ? (match.phase === 'playing' && !isStanding(p) ? 'KNOCKED OUT · WATCH YOUR TEAM' : 'SOLO · ' + COLORS[p.color].name.toUpperCase() + ' · ' + p.team.toUpperCase()) : match.phase === 'lobby' ? 'TV LOBBY · ' + participants.length + ' / 8 PHONES' :
      match.phase === 'playing' ? 'TV MATCH · ' + participants.length + (participants.length===1 ? ' PLAYER + ' : ' PLAYERS + ') + (8 - participants.length) + ' AI'+waiting : 'ROUND OVER');
    if (match.phase === 'result') {
      text($('result-title'), winnerTitle(match));
      if(!['solo8','cup','boss','survival'].includes(match.mode))text($('result-score'), standing(match,'west') + ' West · ' + standing(match,'east') + ' East still standing');
    }
  }
}

function sendAim() {
  clearTimeout(aimTimer);
  if (!localAim || !online) return;
  lastAimSent = performance.now();
  // Private aiming needs just one windup signal until the player releases.
  send({ type: 'aim', tool: selected, ring: joystick,
    ...(joystick ? {power:localAim.power,lift:localAim.lift} : {power:.7,lift:.27}) });
}

function updateAim(aim, force = false) {
  const match = game();
  const p = player();
  if (!aim) {
    localAim = null;
    clearTimeout(aimTimer);
    if (phoneMode) send({type:'aim', clear:true});
    else setAim(match,p,selected,null);
    return;
  }
  if (!isStanding(p) || match.time<0 || p.ice>match.time || match.phase !== 'playing' || isDucking(p, match.time) || isSliding(p, match.time)) return;
  const first = !localAim;
  localAim = { ...aim, tool:selected, since: first ? match.time : localAim.since };
  if (!phoneMode) setAim(match,p,selected,localAim);
  else if (first || force) sendAim();
  else if (joystick) {
    const wait = lastAimSent + 48 - performance.now();
    clearTimeout(aimTimer);
    if (wait <= 0) sendAim();
    else aimTimer = setTimeout(sendAim,wait);
  }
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
  updateAim(null,true);
  if (phoneMode) send({ type: 'duck' });
  else duck(solo,p);
  updateInterface();
}
function gesture(surface, aimArea = surface) {
  let drag;
  function aimFrom(event) {
    const dx = (drag.x - event.clientX) * direction(player()?.team || 'west');
    const dy = event.clientY - drag.y;
    const range = phoneMode ? Math.min(133,Math.max(83,aimArea.clientWidth * .26),Math.max(80,aimArea.clientHeight * .48)) : 135;
    return readPull(Math.hypot(Math.max(0,dx),Math.max(0,dy)*.55)/range, .24 + dy / range);
  }
  surface.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag || event.target.closest('button,select,input,a') || game().phase !== 'playing' || !isStanding(player()) || (phoneMode && !online)) return;
    if (isSliding(player(),game().time) && !activeTool(game(),player().id)) return;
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
    else if (localAim && aim.power >= .09) release(aim);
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
  Object.assign(soloPlayers[0],look);
  const keep=solo.phase==='result'&&solo.mode==='cup'&&!seriesDone(solo);
  solo = createMatch(soloPlayers, true, soloMap ?? remote.map,{...soloOptions,countdown:true,score:keep?solo.score:[0,0]});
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

const refreshParty=setup({phone:phoneMode,game,player,send,solo:()=>soloMode,update:updateInterface});
if (phoneMode) {
  $('site').hidden = true;
  $('mobile').hidden = false;
  $('color-options').innerHTML = colorMarkup();
  $('edit-preferences').addEventListener('click', () => editSeat(true));
  $('cancel-preferences').addEventListener('click', () => editSeat(false));
  const codeInput = $('code-input');
  codeInput.value = (query.get('join') || saved.code || '').toUpperCase();
  codeInput.addEventListener('input',()=>{
    text($('join-error'),'');
    watchCode();
  });
  $('leave-queue').addEventListener('click',()=>{
    send({type:'cancel'});
    joinRequest = null;
    seats = null;
    remember({});
    watchCode();
  });
  if (codeInput.value && codeInput.value === saved.code && saved.key) {
    joinRequest = { type: 'join', ...saved };
    $('join-button').disabled = true;
    text($('join-error'),'Reconnecting…');
    connect();
  } else watchCode();
  $('join-form').addEventListener('submit', event => {
    event.preventDefault();
    const { team, color } = Object.fromEntries(new FormData(event.currentTarget));
    if (editingSeat) {
      if (send({ type: 'preferences', team, color, ...look })) $('join-button').disabled = true;
      else text($('join-error'), 'Reconnect to the TV before changing your seat.');
      return;
    }
    if (seats?.position) return;
    const code = codeInput.value.trim().toUpperCase();
    if (!/^[A-Z2-9]{5}$/.test(code)) {
      text($('join-error'),'Enter the five characters shown on the TV.');
      return;
    }
    joinRequest = { type: 'join', code, key: code === saved.code ? saved.key : undefined, team, color, ...look };
    $('join-button').disabled = true;
    text($('join-error'), 'Joining…');
    if (!send(joinRequest)) connect();
  });
  $('view-button').addEventListener('click', () => {
    joystick = !joystick;
    if (localAim) sendAim();
    try { localStorage.setItem('frost-view',joystick ? 'joystick' : 'full'); } catch {}
    updateInterface();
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
  $('join-toggle').addEventListener('click',()=>{
    const open = $('site').classList.toggle('show-qr');
    text($('join-toggle'), open ? 'Close QR' : 'Join / Rejoin');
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
    if(document.querySelector('dialog[open]'))return;
    if (event.code === 'KeyD' && !event.repeat) {
      event.preventDefault();
      takeCover();
    }
    const index = '1234'.indexOf(event.key);
    if (index >= 0 && event.key.length === 1) select(tools[index]);
    const offset = { ArrowLeft: [-.055, 0], ArrowRight: [.055, 0], ArrowUp: [0, .055], ArrowDown: [0, -.055] }[event.key];
    if (offset) {
      event.preventDefault();
      const aim = localAim || { power: .95, lift: .47 };
      updateAim(readPull(aim.power + offset[0], aim.lift + offset[1]));
    }
    if (event.target.closest?.('button,input') || event.repeat) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      release(localAim || { power: .95, lift: .47 });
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
let lastPaint = 0;
let drawInterval = 0;
let slowFrames = 0;
let lastFrameTime = 0;
// Some TV browsers resume with a stale open connection after going to sleep.
setInterval(() => {
  if (online && remote.phase === 'playing' && performance.now() - remoteAt > 4000) {
    const old = socket;
    online = false;
    localAim = null;
    socket = null;
    old?.close();
    connect();
  }
},1000);
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const gap = now - lastFrameTime;
  lastFrameTime = now;
  if (gap > 25 && gap < 500) slowFrames++;
  else slowFrames = Math.max(0,slowFrames-1);
  if (slowFrames > 12) drawInterval = 25;
  const interval = game().phase === 'lobby' ? 60 : game().phase==='result'?42:drawInterval;
  if (now - lastPaint < interval) return;
  const elapsed = now - lastPaint;
  lastPaint = now;
  if (!phoneMode && soloMode && solo.phase === 'playing') {
    remaining += Math.min(100, now - previous) / 1000;
    while (remaining >= STEP && solo.phase === 'playing') {
      advance(solo);
      if (solo.phase === 'result') resultAt = now;
      if (isSliding(player(),solo.time)) localAim = null;
      remaining -= STEP;
    }
  } else remaining = 0;
  previous = now;
  observe(game());
  if (now - lastUI > 90) {
    updateInterface();
    lastUI = now;
  }
  // Keep a steady clock between network packets, correcting small timing variations gradually.
  const delta = remote.time - playClock;
  if (remote.phase !== 'playing' || Math.abs(delta) > .15) playClock = remote.time;
  else playClock = Math.min(remote.time+.09,playClock + elapsed/1000 + Math.max(-.003,Math.min(.003,delta*.08)));
  const extra = soloMode ? remaining : Math.max(0, playClock-remote.time);
  if (phoneMode) {
    if ($('phone').hidden) return;
    const canvas = $('phone-canvas');
    if (joystick) drawController(canvas,player(),remote,selected,localAim,now);
    else drawArena(canvas,remote,now,extra,playerId,localAim);
  } else {
    drawArena($('battle'),game(),now,extra,soloMode ? 'local-player' : null,soloMode ? localAim : null);
  }
}
updateInterface();
requestAnimationFrame(frame);
