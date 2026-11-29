(function () {
  window.Sazon = window.Sazon || {};

  function getOrCreateToken() {
    let tok = sessionStorage.getItem('sazon_player_token');
    if (!tok) {
      tok = 'p_' + Math.random().toString(36).slice(2, 11);
      sessionStorage.setItem('sazon_player_token', tok);
    }
    return tok;
  }

  /**
   * Cliente Socket.IO para salas, reconexión y sincronización de partida.
   */
  window.Sazon.NetworkClient = class NetworkClient {
    constructor(callbacks) {
      this.callbacks = callbacks || {};
      this.socket = null;
      this.token = getOrCreateToken();
      this.currentRoom = null;
    }

    isAvailable() {
      return typeof window.io === 'function' && window.location.protocol !== 'file:';
    }

    connect() {
      if (!this.isAvailable()) return false;
      if (this.socket) return true;

      this.socket = window.io();

      this.socket.on('room:updated', (room) => {
        this.currentRoom = room;
        this.callbacks.onRoomUpdated?.(room);
      });

      this.socket.on('game:started', (payload) => {
        this.currentRoom = payload.room;
        this.callbacks.onGameStarted?.(payload);
      });

      this.socket.on('game:state', (snapshot) => {
        this.callbacks.onGameState?.(snapshot);
      });

      this.socket.on('game:toast', (toast) => {
        this.callbacks.onToast?.(toast.message, toast.type);
      });

      this.socket.on('game:sfx', (name) => {
        this.callbacks.onSfx?.(name);
      });

      this.socket.on('game:ended', (summary) => {
        this.callbacks.onGameEnded?.(summary);
      });

      return true;
    }

    createRoom(nickname, colorIndex = 0) {
      return new Promise((resolve) => {
        if (!this.connect()) {
          return resolve({
            ok: false,
            error: 'Para jugar en línea debes abrir el juego desde el servidor Node.js (http://localhost:3000).'
          });
        }
        this.socket.emit('room:create', { nickname, token: this.token, colorIndex }, (res) => {
          if (res?.ok) this.currentRoom = res.room;
          resolve(res);
        });
      });
    }

    joinRoom(code, nickname, colorIndex = 0) {
      return new Promise((resolve) => {
        if (!this.connect()) {
          return resolve({
            ok: false,
            error: 'Para unirte a una sala debes abrir el enlace del servidor (http://localhost:3000).'
          });
        }
        this.socket.emit('room:join', { code, nickname, token: this.token, colorIndex }, (res) => {
          if (res?.ok) this.currentRoom = res.room;
          resolve(res);
        });
      });
    }

    setReady(ready) {
      this.socket?.emit('room:ready', { ready });
    }

    setColor(colorIndex) {
      this.socket?.emit('room:color', { colorIndex });
    }

    selectLevel(levelId) {
      this.socket?.emit('room:selectLevel', { levelId });
    }

    startMatch() {
      return new Promise((resolve) => {
        this.socket?.emit('room:start', {}, resolve);
      });
    }

    sendInput(input) {
      this.socket?.emit('game:input', input);
    }

    sendAction(action) {
      this.socket?.emit('game:action', { action });
    }

    sendQuickMsg(text) {
      this.socket?.emit('game:quickMsg', { text });
    }

    leaveRoom() {
      if (this.socket) {
        this.socket.disconnect();
        this.socket = null;
      }
      this.currentRoom = null;
    }
  };
})();
