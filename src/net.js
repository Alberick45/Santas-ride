// Online rooms. Speaks the protocol in server/server.js.
import { SERVER_URL } from './config.js';
import { $, playerList } from './ui.js';

const store = {
  get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};

export const net = {
  socket: null,
  room: null,
  playerId: null,
  racing: false,
  handlers: {},
  lastSend: 0,

  status(t) { $('mpStatus').textContent = t; },

  connect() {
    if (this.socket?.connected) return Promise.resolve();
    if (typeof io === 'undefined') { this.status('Online library did not load. Pass-the-keyboard still works.'); return Promise.reject(new Error('no io')); }
    this.socket?.close();
    const url = ($('mpServer').value.trim() || SERVER_URL).replace(/\/$/, '');
    let id = store.get('sr_pid');
    if (!id) { id = 'p_' + Math.random().toString(36).slice(2, 10); store.set('sr_pid', id); }
    this.playerId = id;
    this.status('Connecting… (a sleeping server can take up to a minute)');
    const s = io(url, { transports: ['websocket', 'polling'], timeout: 60000, reconnection: false, auth: { playerId: id, name: this.name() } });
    this.socket = s;
    this.hook(s);
    return new Promise((resolve, reject) => {
      s.once('connect', () => { store.set('sr_server', url); this.status('Connected.'); resolve(); });
      s.once('connect_error', () => { this.status('Server unreachable. Try again, or use pass-the-keyboard.'); reject(new Error('connect_error')); });
    });
  },

  hook(s) {
    const roomChanged = (room) => {
      this.room = room;
      playerList(room, this.playerId);
      $('mpStartBtn').disabled = room?.hostId !== this.playerId;
      this.handlers.roster?.(room);
    };
    s.on('room:joined', ({ room, playerId }) => { if (playerId) this.playerId = playerId; roomChanged(room); this.status(`In room ${room.code}. Share the code!`); });
    s.on('room:update', roomChanged);
    s.on('room:error', ({ message }) => this.status(message || 'Room error'));
    s.on('room:start', ({ room }) => { this.racing = true; roomChanged(room); this.handlers.start?.(room); });
    s.on('player:state', (st) => { if (st?.id !== this.playerId) this.handlers.state?.(st); });
    s.on('game:deliver', (d) => this.handlers.deliver?.(d));
    s.on('game:deliver:reject', (d) => this.handlers.reject?.(d));
    s.on('room:results', ({ room }) => { this.racing = false; roomChanged(room); this.handlers.results?.(room); });
    s.on('disconnect', () => { this.racing = false; this.room = null; playerList(null); this.status('Disconnected.'); });
  },

  name() { return ($('mpName').value.trim() || 'Player').slice(0, 18); },

  sendState(p, score) {
    const t = performance.now();
    if (!this.racing || t - this.lastSend < 80) return;
    this.lastSend = t;
    this.socket.emit('player:state', { x: p.pos.x, y: 0, z: p.pos.z, dir: p.dir, score, name: this.name() });
  },
  sendDeliver(house) { if (this.racing) this.socket.emit('game:deliver', { giftId: `${house.name}:${house.wish}`, houseId: house.name }); },
  finish() { if (this.racing) this.socket.emit('game:finish', {}); },
  leave() {
    if (this.socket?.connected) this.socket.emit('room:leave');
    this.racing = false;
    this.room = null;
    playerList(null);
  },

  init() {
    $('mpName').value = store.get('sr_name');
    $('mpServer').value = new URLSearchParams(location.search).get('server') || store.get('sr_server') || SERVER_URL;
    $('mpName').onchange = () => store.set('sr_name', this.name());
    const go = async (fn) => { store.set('sr_name', this.name()); try { await this.connect(); fn(); } catch { /* status already shown */ } };
    $('mpCreateBtn').onclick = () => go(() => this.socket.emit('room:create', { name: this.name(), level: Number($('mpLevel').value) }));
    $('mpJoinBtn').onclick = () => {
      const code = $('mpCode').value.trim().toUpperCase();
      if (!code) return this.status('Enter a room code.');
      go(() => this.socket.emit('room:join', { code, name: this.name() }));
    };
    $('mpReadyBtn').onclick = () => {
      if (!this.room) return this.status('Create or join a room first.');
      const me = this.room.players.find((p) => p.id === this.playerId);
      this.socket.emit('room:ready', { ready: !me?.ready });
    };
    $('mpStartBtn').onclick = () => {
      if (!this.room) return this.status('Create or join a room first.');
      this.socket.emit('room:start');
    };
  },
};
