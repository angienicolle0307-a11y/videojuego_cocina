(function () {
  const { GameEngine, NetworkClient } = window.Sazon;

  const mainMenu = document.getElementById('main-menu');
  const joinModal = document.getElementById('join-modal');
  const lobbyModal = document.getElementById('lobby-modal');
  const pauseModal = document.getElementById('pause-modal');
  const helpModal = document.getElementById('help-modal');
  const resultsModal = document.getElementById('results-modal');
  const quickChatBar = document.getElementById('quick-chat-bar');
  const nicknameInput = document.getElementById('input-nickname');

let engine;
try {
  engine = new GameEngine(document.getElementById('game-container'), {
    onLevelEnd: (summary) => {
      showResults(summary);
    }
  });
  window.__SAZON_READY = true;
} catch (err) {
  const warn = document.getElementById('startup-warning');
  if (warn) {
    warn.textContent = `⚠️ Error al iniciar el juego: ${err.message}`;
    warn.classList.remove('hidden');
  }
  throw err;
}

function showResults(summary) {
  const starsStr = '★'.repeat(summary.stars) + '☆'.repeat(3 - summary.stars);
  document.getElementById('results-stars').textContent = starsStr;
  document.getElementById('res-delivered').textContent = summary.delivered;
  document.getElementById('res-failed').textContent = summary.failed;
  document.getElementById('res-tips').textContent = `$${summary.tips}`;
  document.getElementById('res-score').textContent = summary.score;

  const msgEl = document.getElementById('results-message');
  if (summary.stars >= 3) {
    msgEl.textContent = '¡Eres el rey o la reina de la fritanga callejera!';
  } else if (summary.stars >= 1) {
    msgEl.textContent = '¡Buen trabajo! Desbloqueaste el siguiente nivel (disponible en Fase 4).';
  } else {
    msgEl.textContent = '¡Casi! Intenta sacar al menos 1 estrella (250 pts).';
  }

  resultsModal.classList.remove('hidden');
}

function startSoloLevel1() {
  mainMenu.classList.add('hidden');
  lobbyModal.classList.add('hidden');
  pauseModal.classList.add('hidden');
  resultsModal.classList.add('hidden');
  helpModal.classList.add('hidden');
  quickChatBar.classList.add('hidden');
  engine.startLevel(1);
}

// ==================== MULTIJUGADOR EN LÍNEA (FASE 2) ====================
const network = new NetworkClient({
  onRoomUpdated: (room) => renderLobby(room),
  onGameStarted: ({ levelId, room }) => {
    mainMenu.classList.add('hidden');
    lobbyModal.classList.add('hidden');
    joinModal.classList.add('hidden');
    resultsModal.classList.add('hidden');
    quickChatBar.classList.remove('hidden');
    engine.startOnlineLevel(levelId, room, network, network.token);
  },
  onGameState: (snapshot) => engine.applyServerState(snapshot),
  onToast: (msg, type) => engine.hud.showToast(msg, type),
  onSfx: (name) => engine.audio.playSfx(name),
  onGameEnded: (summary) => {
    quickChatBar.classList.add('hidden');
    engine.finishOnlineLevel(summary);
  }
});

function getNickname() {
  return (nicknameInput?.value || '').trim() || 'Chef';
}

function renderLobby(room) {
  if (!room) return;
  document.getElementById('lobby-code').textContent = room.code;
  const levelSelect = document.getElementById('lobby-level-select');
  levelSelect.value = String(room.levelId || 1);

  const me = room.players.find((p) => p.token === network.token);
  const isHost = Boolean(me?.isHost);
  levelSelect.disabled = !isHost;

  const btnStart = document.getElementById('btn-start-online');
  const btnReady = document.getElementById('btn-toggle-ready');
  if (isHost) {
    btnStart.classList.remove('hidden');
    btnReady.classList.add('hidden');
  } else {
    btnStart.classList.add('hidden');
    btnReady.classList.remove('hidden');
    btnReady.textContent = me?.ready ? '✅ Listo (clic para esperar)' : '⏳ Marcar Listo';
  }

  const listEl = document.getElementById('lobby-players-list');
  listEl.innerHTML = room.players
    .map((p) => {
      const hostTag = p.isHost ? '👑 ' : '';
      const status = p.isHost ? 'Anfitrión' : p.ready ? '✅ Listo' : '⏳ Esperando';
      const offline = p.connected ? '' : ' (desconectado)';
      return `
        <div class="lobby-player-row">
          <div class="lobby-player-left">
            <span class="player-swatch" style="background:${p.colorHex}"></span>
            <span>${hostTag}${p.nickname}${offline}</span>
          </div>
          <span>${status}</span>
        </div>
      `;
    })
    .join('');
}

document.getElementById('btn-create-room').addEventListener('click', async () => {
  const res = await network.createRoom(getNickname(), 0);
  if (!res?.ok) {
    alert(res?.error || 'No se pudo crear la sala');
    return;
  }
  mainMenu.classList.add('hidden');
  lobbyModal.classList.remove('hidden');
  renderLobby(res.room);
});

document.getElementById('btn-open-join').addEventListener('click', () => {
  mainMenu.classList.add('hidden');
  joinModal.classList.remove('hidden');
  document.getElementById('input-room-code').focus();
});

document.getElementById('btn-cancel-join').addEventListener('click', () => {
  joinModal.classList.add('hidden');
  mainMenu.classList.remove('hidden');
});

async function joinByCode(code) {
  const res = await network.joinRoom(code, getNickname());
  if (!res?.ok) {
    alert(res?.error || 'No se pudo unir a la sala');
    return;
  }
  joinModal.classList.add('hidden');
  mainMenu.classList.add('hidden');
  lobbyModal.classList.remove('hidden');
  renderLobby(res.room);
}

document.getElementById('btn-confirm-join').addEventListener('click', () => {
  const code = document.getElementById('input-room-code').value;
  joinByCode(code);
});

document.getElementById('btn-copy-link').addEventListener('click', async () => {
  const code = network.currentRoom?.code;
  if (!code) return;
  const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
  try {
    await navigator.clipboard.writeText(url);
    alert(`¡Enlace copiado!\n${url}`);
  } catch {
    prompt('Copia este enlace para invitar:', url);
  }
});

document.getElementById('lobby-level-select').addEventListener('change', (e) => {
  network.selectLevel(Number(e.target.value));
});

document.getElementById('btn-toggle-ready').addEventListener('click', () => {
  const me = network.currentRoom?.players.find((p) => p.token === network.token);
  network.setReady(!me?.ready);
});

document.querySelectorAll('.color-dot').forEach((btn) => {
  btn.addEventListener('click', () => {
    network.setColor(Number(btn.dataset.color));
  });
});

document.getElementById('btn-start-online').addEventListener('click', async () => {
  const res = await network.startMatch();
  if (res && !res.ok) {
    alert(res.error);
  }
});

document.getElementById('btn-leave-lobby').addEventListener('click', () => {
  network.leaveRoom();
  lobbyModal.classList.add('hidden');
  mainMenu.classList.remove('hidden');
});

document.querySelectorAll('.quick-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    network.sendQuickMsg(btn.dataset.msg);
  });
});

// Auto-rellenar código si se abrió con enlace ?room=XXXXX
const urlParams = new URLSearchParams(window.location.search);
const inviteCode = urlParams.get('room');
if (inviteCode) {
  document.getElementById('input-room-code').value = inviteCode.toUpperCase();
  mainMenu.classList.add('hidden');
  joinModal.classList.remove('hidden');
}

// Botones del menú principal
document.getElementById('btn-play-solo').addEventListener('click', startSoloLevel1);

// Botones de pausa
document.getElementById('btn-pause').addEventListener('click', () => {
  if (engine.state === 'playing') {
    engine.pause();
    pauseModal.classList.remove('hidden');
  }
});

document.getElementById('btn-resume').addEventListener('click', () => {
  pauseModal.classList.add('hidden');
  engine.resume();
});

document.getElementById('btn-restart').addEventListener('click', startSoloLevel1);

document.getElementById('btn-back-menu').addEventListener('click', () => {
  pauseModal.classList.add('hidden');
  engine.stop();
  mainMenu.classList.remove('hidden');
});

// Botones de ayuda
document.getElementById('btn-help').addEventListener('click', () => {
  if (engine.state === 'playing') {
    engine.pause();
    helpModal.classList.remove('hidden');
  }
});

document.getElementById('btn-close-help').addEventListener('click', () => {
  helpModal.classList.add('hidden');
  engine.resume();
});

// Botones de resultados
document.getElementById('btn-play-again').addEventListener('click', () => {
  if (engine.isOnline && network.currentRoom) {
    resultsModal.classList.add('hidden');
    engine.stop();
    lobbyModal.classList.remove('hidden');
    renderLobby(network.currentRoom);
  } else {
    startSoloLevel1();
  }
});
document.getElementById('btn-results-menu').addEventListener('click', () => {
  resultsModal.classList.add('hidden');
  quickChatBar.classList.add('hidden');
  if (engine.isOnline) network.leaveRoom();
  engine.stop();
  mainMenu.classList.remove('hidden');
});

// Controles de volumen y silencio
const btnMuteHud = document.getElementById('btn-mute');
const btnMuteMenu = document.getElementById('btn-menu-mute');
const musicSliders = [
  document.getElementById('menu-music-vol'),
  document.getElementById('pause-music-vol')
];
const sfxSliders = [
  document.getElementById('menu-sfx-vol'),
  document.getElementById('pause-sfx-vol')
];

function syncMuteUI(muted) {
  if (btnMuteHud) btnMuteHud.textContent = muted ? '🔇' : '🔊';
  if (btnMuteMenu) btnMuteMenu.textContent = muted ? '🔇 Silenciado' : '🔊 Sonido';
}

function handleToggleMute() {
  engine.audio.unlock();
  const muted = engine.audio.toggleMute();
  syncMuteUI(muted);
}

btnMuteHud?.addEventListener('click', handleToggleMute);
btnMuteMenu?.addEventListener('click', handleToggleMute);

musicSliders.forEach((slider) => {
  slider?.addEventListener('input', (e) => {
    engine.audio.unlock();
    const val = Number(e.target.value) / 100;
    engine.audio.setMusicVolume(val);
    musicSliders.forEach((s) => { if (s && s !== e.target) s.value = e.target.value; });
  });
});

sfxSliders.forEach((slider) => {
  slider?.addEventListener('input', (e) => {
    engine.audio.unlock();
    const val = Number(e.target.value) / 100;
    engine.audio.setSfxVolume(val);
    sfxSliders.forEach((s) => { if (s && s !== e.target) s.value = e.target.value; });
  });
});

// Atajos globales Esc (Pausa), H (Ayuda) y M (Silenciar)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (!helpModal.classList.contains('hidden')) {
      helpModal.classList.add('hidden');
      engine.resume();
    } else if (engine.state === 'playing') {
      engine.pause();
      pauseModal.classList.remove('hidden');
    } else if (engine.state === 'paused') {
      pauseModal.classList.add('hidden');
      engine.resume();
    }
  } else if (e.code === 'KeyH' && engine.state === 'playing') {
    engine.pause();
    helpModal.classList.remove('hidden');
  } else if (e.code === 'KeyM') {
    handleToggleMute();
  }
});
})();
