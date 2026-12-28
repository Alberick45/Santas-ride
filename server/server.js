import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';

const app = express();
app.use(cors());
app.get('/health', (_req,res)=>res.json({ok:true, rooms: rooms.size}));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const rooms = new Map(); // code -> room
const ROOM_TTL_MS = 1000*60*30;

function now(){ return Date.now(); }
function code(){ const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s=''; for(let i=0;i<5;i++) s+=chars[Math.floor(Math.random()*chars.length)]; return rooms.has(s)?code():s; }
function cleanRooms(){ const t=now(); for(const [k,r] of rooms){ if(t-r.updatedAt>ROOM_TTL_MS) rooms.delete(k); } }
setInterval(cleanRooms, 60000).unref?.();

function publicRoom(r){
  return {
    code:r.code, hostId:r.hostId, state:r.state, level:r.level, seed:r.seed,
    players:[...r.players.values()].map(p=>({id:p.id,name:p.name,ready:p.ready,connected:p.connected,deliveries:p.deliveries,score:p.score,finished:p.finished,x:p.x,y:p.y,z:p.z,dir:p.dir})),
    maxPlayers:6
  };
}
function ensureRoom(code){ const r=rooms.get(code); if(!r) throw new Error('Room not found'); return r; }
function leaveRoom(socket){
  const code = socket.data.roomCode; if(!code) return;
  const r = rooms.get(code); if(!r) return;
  const p = r.players.get(socket.data.playerId);
  if(p){ p.connected=false; p.socketId=null; }
  socket.leave(code);
  // if host left, promote
  if(r.hostId === socket.data.playerId){
    const next=[...r.players.values()].find(x=>x.connected);
    if(next) r.hostId = next.id; else { rooms.delete(code); return; }
  }
  r.updatedAt=now();
  finishIfDone(r);
  io.to(code).emit('room:update', publicRoom(r));
}
function finishIfDone(r){
  if(r.state!=='playing') return false;
  const active=[...r.players.values()].filter(x=>x.connected);
  if(!active.length || !active.every(x=>x.finished)) return false;
  r.state='results'; io.to(r.code).emit('room:results', {room:publicRoom(r)});
  return true;
}

io.on('connection', (socket)=>{
  socket.data.playerId = socket.handshake.auth?.playerId || ('p_'+Math.random().toString(36).slice(2,10));
  socket.data.name = (socket.handshake.auth?.name || 'Player').toString().slice(0,18);

  socket.on('room:create', ({name, level=1}={})=>{
    const rcode = code();
    const player = {id:socket.data.playerId,name:(name||socket.data.name||'Player').slice(0,18),ready:false,connected:true,socketId:socket.id,deliveries:0,score:0,finished:false,x:0,y:0,z:8,dir:0};
    const room = {code:rcode,hostId:player.id,state:'lobby',level:Math.max(1,Math.min(7,Number(level)||1)),seed:Math.floor(Math.random()*1e9),players:new Map([[player.id,player]]),createdAt:now(),updatedAt:now(),deliveries:new Set()};
    rooms.set(rcode, room);
    socket.data.roomCode=rcode; socket.join(rcode);
    socket.emit('room:joined', {room:publicRoom(room), playerId:player.id});
    io.to(rcode).emit('room:update', publicRoom(room));
  });

  socket.on('room:join', ({code:rcode, name}={})=>{
    try{
      const r = ensureRoom((rcode||'').toUpperCase().trim());
      if(r.players.size >= 6 && !r.players.has(socket.data.playerId)) return socket.emit('room:error',{message:'Room is full'});
      let p = r.players.get(socket.data.playerId);
      if(!p){
        if(r.state!=='lobby') return socket.emit('room:error',{message:'Race already started'});
        p={id:socket.data.playerId,name:(name||socket.data.name||'Player').slice(0,18),ready:false,connected:true,socketId:socket.id,deliveries:0,score:0,finished:false,x:0,y:0,z:8,dir:0};
        r.players.set(p.id,p);
      } else { p.connected=true; p.socketId=socket.id; p.name=(name||p.name).slice(0,18); }
      socket.data.roomCode=r.code; socket.join(r.code); r.updatedAt=now();
      socket.emit('room:joined', {room:publicRoom(r), playerId:p.id, resume:true});
      io.to(r.code).emit('room:update', publicRoom(r));
    }catch(e){ socket.emit('room:error',{message:e.message||'Could not join room'}); }
  });

  socket.on('room:leave', ()=> leaveRoom(socket));

  socket.on('room:ready', ({ready=true}={})=>{
    const r = rooms.get(socket.data.roomCode); if(!r) return;
    const p=r.players.get(socket.data.playerId); if(!p) return;
    p.ready=!!ready; r.updatedAt=now(); io.to(r.code).emit('room:update', publicRoom(r));
  });

  socket.on('room:start', ()=>{
    const r = rooms.get(socket.data.roomCode); if(!r) return;
    if(r.hostId !== socket.data.playerId) return socket.emit('room:error',{message:'Only host can start'});
    const players=[...r.players.values()].filter(p=>p.connected);
    if(players.length < 2) return socket.emit('room:error',{message:'Need at least 2 players'});
    if(!players.every(p=>p.ready || p.id===r.hostId)) return socket.emit('room:error',{message:'All players must be ready'});
    r.state='playing'; r.updatedAt=now(); r.seed=Math.floor(Math.random()*1e9); r.deliveries=new Set();
    for(const p of r.players.values()){ p.deliveries=0; p.score=0; p.finished=false; p.x=0; p.z=8; p.dir=0; }
    io.to(r.code).emit('room:start', {room:publicRoom(r)});
  });

  socket.on('player:state', (st={})=>{
    const r = rooms.get(socket.data.roomCode); if(!r||r.state!=='playing') return;
    const p=r.players.get(socket.data.playerId); if(!p) return;
    // basic sanity/rate-less trust for movement; deliveries are validated separately
    const n = (v,def,min,max)=>{ v=Number(v); return Number.isFinite(v)?Math.max(min,Math.min(max,v)):def; };
    p.x=n(st.x,p.x,-200,200); p.y=n(st.y,p.y,-10,50); p.z=n(st.z,p.z,-200,200); p.dir=n(st.dir,p.dir,-Math.PI*4,Math.PI*4);
    p.score=n(st.score,p.score,0,999999);
    p.name=(st.name||p.name||'Player').toString().slice(0,18);
    p.updatedAt=now();
    // lightweight broadcast (include sender; client can ignore self)
    socket.to(r.code).emit('player:state', {id:p.id,name:p.name,x:p.x,y:p.y,z:p.z,dir:p.dir,score:p.score,deliveries:p.deliveries});
  });

  socket.on('game:deliver', ({giftId, houseId}={})=>{
    const r = rooms.get(socket.data.roomCode); if(!r||r.state!=='playing') return;
    const p=r.players.get(socket.data.playerId); if(!p) return;
    const key = `${giftId}::${houseId}`;
    if(!giftId || !houseId) return;
    if(r.deliveries.has(key)) return socket.emit('game:deliver:reject', {giftId, houseId, reason:'already_delivered'});
    // server accepts first valid claim; room seed/level shared so clients agree on ids
    r.deliveries.add(key);
    p.deliveries += 1;
    p.score += 100;
    r.updatedAt=now();
    io.to(r.code).emit('game:deliver', {playerId:p.id, giftId, houseId, deliveries:p.deliveries, score:p.score});
  });

  socket.on('game:finish', ()=>{
    const r = rooms.get(socket.data.roomCode); if(!r) return;
    const p=r.players.get(socket.data.playerId); if(!p) return;
    p.finished=true; r.updatedAt=now();
    if(!finishIfDone(r)) io.to(r.code).emit('room:update', publicRoom(r));
  });

  socket.on('disconnect', ()=> leaveRoom(socket));
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, ()=> console.log('SantaRide server on '+PORT));
