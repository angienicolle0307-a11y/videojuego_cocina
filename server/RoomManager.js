/**
 * Gestor de salas multijugador (1 a 6 jugadores).
 * Maneja códigos cortos, estado de preparación, cambio de nivel,
 * migración automática de anfitrión y reconexión de jugadores.
 */

const PLAYER_COLORS = [
  0xff6b35, // Naranja
  0x2ec4b6, // Turquesa
  0xffd13b, // Amarillo
  0x8338ec, // Morado
  0xe63946, // Rojo
  0x3a86ff  // Azul
];

const COLOR_HEX = [
  '#ff6b35',
  '#2ec4b6',
  '#ffd13b',
  '#8338ec',
  '#e63946',
  '#3a86ff'
];

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

class RoomManager {
  constructor() {
    this.rooms = new Map(); // code -> room
    this.socketToRoom = new Map(); // socketId -> code
  }

  createRoom(socketId, { nickname, token, colorIndex = 0 }) {
    let code = generateCode();
    while (this.rooms.has(code)) code = generateCode();

    const safeName = (nickname || 'Chef 1').trim().slice(0, 16) || 'Chef 1';
    const cIdx = Math.abs(Number(colorIndex) || 0) % PLAYER_COLORS.length;

    const player = {
      id: socketId,
      token,
      nickname: safeName,
      color: PLAYER_COLORS[cIdx],
      colorHex: COLOR_HEX[cIdx],
      colorIndex: cIdx,
      ready: true, // El anfitrión empieza listo
      isHost: true,
      connected: true
    };

    const room = {
      code,
      levelId: 1,
      status: 'lobby', // 'lobby' | 'playing'
      hostToken: token,
      players: [player],
      simulation: null
    };

    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, code);
    return room;
  }

  joinRoom(socketId, { code, nickname, token, colorIndex }) {
    const cleanCode = (code || '').trim().toUpperCase();
    const room = this.rooms.get(cleanCode);
    if (!room) return { error: 'La sala no existe o ya cerró.' };

    // Verificar si es una reconexión por token
    const existing = room.players.find((p) => p.token === token);
    if (existing) {
      existing.id = socketId;
      existing.connected = true;
      if (nickname) existing.nickname = nickname.trim().slice(0, 16) || existing.nickname;
      this.socketToRoom.set(socketId, cleanCode);
      return { room, player: existing, rejoined: true };
    }

    if (room.players.length >= 6) {
      return { error: 'La sala está llena (máximo 6 jugadores).' };
    }

    if (room.status === 'playing') {
      return { error: 'La partida ya comenzó. Solo pueden volver jugadores desconectados.' };
    }

    const usedIndices = new Set(room.players.map((p) => p.colorIndex));
    let cIdx = typeof colorIndex === 'number' ? colorIndex % PLAYER_COLORS.length : 0;
    if (usedIndices.has(cIdx)) {
      for (let i = 0; i < PLAYER_COLORS.length; i++) {
        if (!usedIndices.has(i)) {
          cIdx = i;
          break;
        }
      }
    }

    const safeName = (nickname || `Chef ${room.players.length + 1}`).trim().slice(0, 16);
    const player = {
      id: socketId,
      token,
      nickname: safeName,
      color: PLAYER_COLORS[cIdx],
      colorHex: COLOR_HEX[cIdx],
      colorIndex: cIdx,
      ready: false,
      isHost: false,
      connected: true
    };

    room.players.push(player);
    this.socketToRoom.set(socketId, cleanCode);
    return { room, player, rejoined: false };
  }

  setReady(socketId, ready) {
    const room = this.getRoomBySocket(socketId);
    if (!room) return null;
    const p = room.players.find((pl) => pl.id === socketId);
    if (p) p.ready = Boolean(ready);
    return room;
  }

  setColor(socketId, colorIndex) {
    const room = this.getRoomBySocket(socketId);
    if (!room || room.status !== 'lobby') return null;
    const cIdx = Math.abs(Number(colorIndex) || 0) % PLAYER_COLORS.length;
    const p = room.players.find((pl) => pl.id === socketId);
    if (p) {
      p.colorIndex = cIdx;
      p.color = PLAYER_COLORS[cIdx];
      p.colorHex = COLOR_HEX[cIdx];
    }
    return room;
  }

  setLevel(socketId, levelId) {
    const room = this.getRoomBySocket(socketId);
    if (!room) return null;
    const p = room.players.find((pl) => pl.id === socketId);
    if (!p || !p.isHost) return null;
    room.levelId = Number(levelId) || 1;
    return room;
  }

  handleDisconnect(socketId) {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    this.socketToRoom.delete(socketId);

    const room = this.rooms.get(code);
    if (!room) return null;

    const p = room.players.find((pl) => pl.id === socketId);
    if (!p) return null;

    if (room.status === 'lobby') {
      // En sala de espera, remover al jugador que sale
      room.players = room.players.filter((pl) => pl.id !== socketId);
    } else {
      // En partida, marcar como desconectado para permitir reconexión
      p.connected = false;
    }

    const connectedPlayers = room.players.filter((pl) => pl.connected);
    if (connectedPlayers.length === 0) {
      if (room.simulation) room.simulation.stop();
      this.rooms.delete(code);
      return { room: null, code };
    }

    // Si se fue el anfitrión, pasar el rol al siguiente jugador conectado
    if (p.isHost) {
      p.isHost = false;
      const nextHost = connectedPlayers[0];
      nextHost.isHost = true;
      nextHost.ready = true;
      room.hostToken = nextHost.token;
    }

    return { room, code, disconnectedPlayer: p };
  }

  getRoomBySocket(socketId) {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : null;
  }

  serializeRoom(room) {
    return {
      code: room.code,
      levelId: room.levelId,
      status: room.status,
      players: room.players.map((p) => ({
        token: p.token,
        nickname: p.nickname,
        color: p.color,
        colorHex: p.colorHex,
        colorIndex: p.colorIndex,
        ready: p.ready,
        isHost: p.isHost,
        connected: p.connected
      }))
    };
  }
}

module.exports = { RoomManager };
