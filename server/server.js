/**
 * Servidor Express + Socket.IO para Sazón Callejero (Multijugador 1 a 6 jugadores).
 */
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./RoomManager');
const { GameSimulation } = require('./GameSimulation');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// Servir archivos estáticos del juego desde la raíz del proyecto
const publicDir = path.join(__dirname, '..');
app.use(express.static(publicDir));

const roomManager = new RoomManager();

io.on('connection', (socket) => {
  socket.on('room:create', (payload, cb) => {
    const room = roomManager.createRoom(socket.id, payload || {});
    socket.join(room.code);
    cb?.({ ok: true, room: roomManager.serializeRoom(room) });
  });

  socket.on('room:join', (payload, cb) => {
    const res = roomManager.joinRoom(socket.id, payload || {});
    if (res.error) {
      cb?.({ ok: false, error: res.error });
      return;
    }
    const { room, player, rejoined } = res;
    socket.join(room.code);

    if (rejoined && room.simulation) {
      room.simulation.setPlayerConnected(player.token, true);
    }

    const serialized = roomManager.serializeRoom(room);
    cb?.({ ok: true, room: serialized, rejoined });
    io.to(room.code).emit('room:updated', serialized);

    if (rejoined && room.status === 'playing') {
      io.to(room.code).emit('game:toast', {
        message: `🔌 ${player.nickname} volvió a la cocina`,
        type: 'success'
      });
    }
  });

  socket.on('room:ready', ({ ready }) => {
    const room = roomManager.setReady(socket.id, ready);
    if (room) io.to(room.code).emit('room:updated', roomManager.serializeRoom(room));
  });

  socket.on('room:color', ({ colorIndex }) => {
    const room = roomManager.setColor(socket.id, colorIndex);
    if (room) io.to(room.code).emit('room:updated', roomManager.serializeRoom(room));
  });

  socket.on('room:selectLevel', ({ levelId }) => {
    const room = roomManager.setLevel(socket.id, levelId);
    if (room) io.to(room.code).emit('room:updated', roomManager.serializeRoom(room));
  });

  socket.on('room:start', (_, cb) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return cb?.({ ok: false, error: 'Sala no encontrada' });

    const player = room.players.find((p) => p.id === socket.id);
    if (!player?.isHost) return cb?.({ ok: false, error: 'Solo el anfitrión puede iniciar' });

    const allReady = room.players.every((p) => p.ready || p.isHost);
    if (!allReady) {
      return cb?.({ ok: false, error: 'Todos los jugadores deben estar listos' });
    }

    room.status = 'playing';
    room.simulation = new GameSimulation(room, io, () => {
      room.status = 'lobby';
      room.simulation = null;
      io.to(room.code).emit('room:updated', roomManager.serializeRoom(room));
    });

    io.to(room.code).emit('game:started', {
      levelId: room.levelId,
      room: roomManager.serializeRoom(room)
    });
    room.simulation.start();
    cb?.({ ok: true });
  });

  socket.on('game:input', (input) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room?.simulation) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (player) room.simulation.handleInput(player.token, input);
  });

  socket.on('game:action', ({ action }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room?.simulation) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (player) room.simulation.handleAction(player.token, action);
  });

  socket.on('game:quickMsg', ({ text }) => {
    const room = roomManager.getRoomBySocket(socket.id);
    if (!room) return;
    const player = room.players.find((p) => p.id === socket.id);
    if (!player) return;
    const clean = String(text || '').slice(0, 40);
    io.to(room.code).emit('game:toast', {
      message: `💬 ${player.nickname}: ${clean}`,
      type: 'warn'
    });
  });

  socket.on('disconnect', () => {
    const res = roomManager.handleDisconnect(socket.id);
    if (!res || !res.room) return;

    const { room, code, disconnectedPlayer } = res;
    if (room.simulation && disconnectedPlayer) {
      room.simulation.setPlayerConnected(disconnectedPlayer.token, false);
      io.to(code).emit('game:toast', {
        message: `⚠️ ${disconnectedPlayer.nickname} se desconectó`,
        type: 'warn'
      });
    }
    io.to(code).emit('room:updated', roomManager.serializeRoom(room));
  });
});

server.listen(PORT, () => {
  console.log(`🍳 Sazón Callejero escuchando en http://localhost:${PORT}`);
});
