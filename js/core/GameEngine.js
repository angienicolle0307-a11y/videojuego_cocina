(function () {
  const {
    TILE_SIZE,
    LEVELS,
    InputManager,
    Player,
    Station,
    FoodItem,
    StreetEnvironment,
    FireSystem,
    OrderManager,
    InteractionSystem,
    HUD,
    AudioEngine
  } = window.Sazon;

  /**
   * Motor principal de Sazón Callejero.
   * Administra la escena Three.js, bucle de juego, iluminación, cámara y sistemas.
   */
  window.Sazon.GameEngine = class GameEngine {
  constructor(container, callbacks) {
    this.container = container;
    this.callbacks = callbacks; // { onLevelEnd }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x28354a);
    this.scene.fog = new THREE.Fog(0x28354a, 24, 48);

    this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 12.2, 9.8);
    this.camera.lookAt(0, 0, 0.35);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this._setupLights();

    this.input = new InputManager();
    this.hud = new HUD();
    this.audio = new AudioEngine();

    // Desbloquear audio tras el primer clic o toque del jugador
    const unlockOnce = () => {
      this.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce);
    window.addEventListener('keydown', unlockOnce);

    this.stations = [];
    this.environment = null;
    this.player = null;
    this.remotePlayers = new Map();
    this.onlineItems = new Map();
    this.serverSnapshot = null;
    this.isOnline = false;
    this.network = null;
    this.localToken = null;
    this.fireSystem = null;
    this.orderManager = null;
    this.interactionSystem = null;

    this.levelConfig = null;
    this.timeRemaining = 0;
    this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'ended'
    this.lastTime = performance.now();

    this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', this._onResize);

    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xfff1d6, 0x3b2f45, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4e0, 1.35);
    sun.position.set(7, 14, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 35;
    sun.shadow.camera.left = -12;
    sun.shadow.camera.right = 12;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -12;
    this.scene.add(sun);

    const warmFill = new THREE.PointLight(0xffb703, 0.75, 18);
    warmFill.position.set(0, 4.5, -2);
    this.scene.add(warmFill);
  }

  startLevel(levelId = 1) {
    this._clearLevel();

    const cfg = LEVELS[levelId];
    this.levelConfig = cfg;
    this.timeRemaining = cfg.durationSeconds;

    const rows = cfg.grid.length;
    const cols = cfg.grid[0].length;

    // Ambiente de calle colombiana
    this.environment = new StreetEnvironment(this.scene, cols, rows);

    // Construir estaciones desde la grilla
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = cfg.grid[r][c];
        if (cell === '.') continue;
        const pos = this._gridToWorld(c, r, cols, rows);
        const st = new Station(cell, c, r, pos, this.scene);
        this.stations.push(st);

        // Colocar extintor inicial en su base y 2 platos iniciales en plating
        if (cell === 'extinguisher_base') {
          st.placeItem(new FoodItem('extintor', this.scene));
        } else if (cell === 'plating' && !this.stations.some((s) => s.type === 'plating' && s.item)) {
          st.placeItem(new FoodItem('plato', this.scene));
        }
      }
    }

    // Jugador
    const spawnPos = this._gridToWorld(cfg.spawn.col - 0.5, cfg.spawn.row - 0.5, cols, rows);
    this.player = new Player(this.scene, spawnPos);

    // Sistemas
    const toastFn = (msg, type) => this.hud.showToast(msg, type);
    this.fireSystem = new FireSystem(this.scene, this.stations, (msg) => toastFn(msg, 'error'));
    this.orderManager = new OrderManager(cfg, {
      onToast: toastFn,
      onSfx: (name) => this.audio.playSfx(name)
    });
    this.interactionSystem = new InteractionSystem(
      this.scene,
      this.player,
      this.stations,
      this.fireSystem,
      this.orderManager,
      toastFn,
      this.audio
    );

    this.bounds = {
      minX: -(cols * TILE_SIZE) / 2,
      maxX: (cols * TILE_SIZE) / 2,
      minZ: -(rows * TILE_SIZE) / 2,
      maxZ: (rows * TILE_SIZE) / 2
    };

    this.hud.show();
    this.isOnline = false;
    this.state = 'playing';
    this.audio.unlock();
    this.audio.setMode('normal');
    toastFn('🍳 ¡Turno iniciado! Prepara empanadas y papas rellenas', 'success');
  }

  startOnlineLevel(levelId, room, networkClient, localToken) {
    this._clearLevel();
    this.isOnline = true;
    this.network = networkClient;
    this.localToken = localToken;

    const cfg = LEVELS[levelId] || LEVELS[1];
    this.levelConfig = cfg;
    this.timeRemaining = cfg.durationSeconds;

    const rows = cfg.grid.length;
    const cols = cfg.grid[0].length;
    this.environment = new StreetEnvironment(this.scene, cols, rows);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = cfg.grid[r][c];
        if (cell === '.') continue;
        const pos = this._gridToWorld(c, r, cols, rows);
        const st = new Station(cell, c, r, pos, this.scene);
        st.id = `${c}_${r}`;
        this.stations.push(st);
      }
    }

    room.players.forEach((p) => {
      const spawnPos = this._gridToWorld(cfg.spawn.col - 0.5, cfg.spawn.row - 0.5, cols, rows);
      const pl = new Player(this.scene, spawnPos, p.color);
      pl.nickname = p.nickname;
      pl.targetPos = spawnPos.clone();
      pl.targetAngle = 0;
      this.remotePlayers.set(p.token, pl);
    });

    const toastFn = (msg, type) => this.hud.showToast(msg, type);
    this.fireSystem = new FireSystem(this.scene, this.stations, null);
    this.hud.show();
    this.state = 'playing';
    this.audio.unlock();
    this.audio.setMode('normal');
    toastFn('🌐 ¡Partida en línea iniciada!', 'success');
  }

  applyServerState(snapshot) {
    if (!this.isOnline || this.state !== 'playing') return;
    this.serverSnapshot = snapshot;
    this.timeRemaining = snapshot.timeRemaining;
    if (this.timeRemaining <= 30 && this.timeRemaining > 0) {
      this.audio.setMode('last30');
    }

    const activeUids = new Set();

    for (const sp of snapshot.players) {
      let pl = this.remotePlayers.get(sp.token);
      if (!pl) {
        pl = new Player(this.scene, new THREE.Vector3(sp.x, 0, sp.z), sp.color);
        pl.nickname = sp.nickname;
        pl.targetPos = new THREE.Vector3(sp.x, 0, sp.z);
        pl.targetAngle = sp.facingAngle;
        this.remotePlayers.set(sp.token, pl);
      }
      pl.mesh.visible = sp.connected;
      pl.targetPos.set(sp.x, 0, sp.z);
      pl.targetAngle = sp.facingAngle;
      pl.isWorking = sp.isWorking;
      pl.spraying = sp.spraying;

      if (sp.heldItem) {
        activeUids.add(sp.heldItem.uid);
        pl.heldItem = this._syncOnlineItem(sp.heldItem);
      } else {
        pl.heldItem = null;
      }
    }

    for (const sst of snapshot.stations) {
      const st = this.stations.find((s) => s.id === sst.id);
      if (!st) continue;
      if (sst.onFire && !st.onFire) this.fireSystem.ignite(st);
      else if (!sst.onFire && st.onFire) this.fireSystem.extinguish(st);
      st.fireExtinguishProgress = sst.fireExtinguishProgress || 0;

      if (sst.item) {
        activeUids.add(sst.item.uid);
        st.placeItem(this._syncOnlineItem(sst.item));
      } else {
        st.item = null;
      }
    }

    for (const gi of snapshot.groundItems) {
      activeUids.add(gi.uid);
      const itemObj = this._syncOnlineItem(gi);
      itemObj.mesh.position.set(gi.x, 0.05, gi.z);
    }
    for (const fi of snapshot.flyingItems) {
      activeUids.add(fi.uid);
      const itemObj = this._syncOnlineItem(fi);
      itemObj.mesh.position.set(fi.x, fi.y, fi.z);
    }

    for (const [uid, obj] of this.onlineItems.entries()) {
      if (!activeUids.has(uid)) {
        obj.dispose();
        this.onlineItems.delete(uid);
      }
    }
  }

  _syncOnlineItem(data) {
    let obj = this.onlineItems.get(data.uid);
    if (!obj) {
      obj = new FoodItem(data.type, this.scene);
      this.onlineItems.set(data.uid, obj);
    }
    let needsRebuild = false;
    if (obj.type !== data.type) {
      obj.type = data.type;
      needsRebuild = true;
    }
    if (data.plateData) {
      const prev = obj.plateData || {};
      if (prev.main !== data.plateData.main || prev.aji !== data.plateData.aji) {
        obj.plateData = { ...data.plateData };
        needsRebuild = true;
      }
    }
    if (needsRebuild) obj.rebuildMesh();

    obj.prepProgress = data.prepProgress || 0;
    obj.cookElapsed = data.cookElapsed || 0;
    obj.cookState = data.cookState || 'crudo';
    return obj;
  }

  finishOnlineLevel(summary) {
    this.state = 'ended';
    this.hud.hide();
    this.audio.setMode('stopped');
    this.audio.playSfx(summary.stars >= 1 ? 'victory' : 'defeat');
    this.callbacks?.onLevelEnd?.(summary);
  }

  _gridToWorld(col, row, cols, rows) {
    return new THREE.Vector3(
      (col - cols / 2 + 0.5) * TILE_SIZE,
      0,
      (row - rows / 2 + 0.5) * TILE_SIZE
    );
  }

  pause() {
    if (this.state === 'playing') this.state = 'paused';
  }

  resume() {
    if (this.state === 'paused') this.state = 'playing';
  }

  stop() {
    this._clearLevel();
    this.hud.hide();
    this.state = 'idle';
    this.audio.setMode('menu');
  }

  _clearLevel() {
    this.interactionSystem?.reset();
    this.fireSystem?.clearAll();
    if (this.player) {
      if (this.player.heldItem) this.player.heldItem.dispose();
      this.scene.remove(this.player.mesh);
      this.player = null;
    }
    for (const pl of this.remotePlayers.values()) {
      this.scene.remove(pl.mesh);
    }
    this.remotePlayers.clear();
    for (const obj of this.onlineItems.values()) {
      obj.dispose();
    }
    this.onlineItems.clear();
    this.serverSnapshot = null;

    for (const st of this.stations) {
      if (st.item && !this.isOnline) st.item.dispose();
      this.scene.remove(st.mesh);
    }
    this.stations = [];
    if (this.environment) {
      this.scene.remove(this.environment.group);
      this.environment = null;
    }
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.state === 'playing') {
      if (this.isOnline) {
        this._loopOnline(dt);
      } else {
        this.timeRemaining -= dt;
        if (this.timeRemaining <= 30 && this.timeRemaining > 0) {
          this.audio.setMode('last30');
        }
        if (this.timeRemaining <= 0) {
          this.timeRemaining = 0;
          this._finishLevel();
        } else {
          const moveVec = this.input.getMoveVector();
          this.player.update(dt, moveVec, this.stations, this.bounds);
          this.interactionSystem.update(dt, this.input);
          this.fireSystem.update(dt);
          this.orderManager.update(dt);
          this.environment.update(dt);
          this.hud.update(
            this.timeRemaining,
            this.orderManager,
            this.interactionSystem,
            this.stations,
            this.camera
          );
        }
      }
    }

    this.input.endFrame();
    this.renderer.render(this.scene, this.camera);
  }

  _loopOnline(dt) {
    const moveVec = this.input.getMoveVector();
    this.network.sendInput({
      moveX: moveVec.x,
      moveZ: moveVec.z,
      qDown: this.input.isActionDown('KeyQ'),
      gDown: this.input.isActionDown('KeyG')
    });

    if (this.input.wasActionJustPressed('KeyE')) this.network.sendAction('E');
    if (this.input.wasActionJustPressed('KeyG')) this.network.sendAction('G');
    if (this.input.wasActionJustPressed('KeyL')) this.network.sendAction('L');

    for (const pl of this.remotePlayers.values()) {
      const prevX = pl.mesh.position.x;
      const prevZ = pl.mesh.position.z;
      pl.mesh.position.lerp(pl.targetPos, Math.min(1, dt * 16));
      pl.facingAngle = pl.targetAngle;
      pl.mesh.rotation.y = pl.facingAngle;

      const moved = Math.hypot(pl.mesh.position.x - prevX, pl.mesh.position.z - prevZ) > 0.004;
      if (moved) {
        pl.walkPhase += dt * 13;
        const swing = Math.sin(pl.walkPhase) * 0.45;
        pl.leftLeg.rotation.x = swing;
        pl.rightLeg.rotation.x = -swing;
      } else {
        pl.leftLeg.rotation.x *= 0.8;
        pl.rightLeg.rotation.x *= 0.8;
      }

      if (pl.isWorking) {
        const chop = Math.sin(performance.now() * 0.022) * 0.5 - 0.6;
        pl.leftArm.rotation.x = chop;
        pl.rightArm.rotation.x = -chop - 1.1;
      } else if (pl.heldItem) {
        pl.leftArm.rotation.x = -1.15;
        pl.rightArm.rotation.x = -1.15;
      } else {
        pl.leftArm.rotation.x = 0;
        pl.rightArm.rotation.x = 0;
      }

      if (pl.heldItem) {
        const worldHoldPos = new THREE.Vector3();
        pl.holdAnchor.getWorldPosition(worldHoldPos);
        pl.heldItem.mesh.position.copy(worldHoldPos);
      }

      if (pl.spraying) {
        const origin = pl.mesh.position.clone();
        origin.y += 0.9;
        this.fireSystem.spawnSpray(origin, pl.getForwardDir(), dt);
      }
    }

    this.fireSystem.update(dt);
    this.environment.update(dt);

    if (this.serverSnapshot) {
      this.hud.update(
        this.serverSnapshot.timeRemaining,
        this.serverSnapshot,
        null,
        this.stations,
        this.camera,
        [...this.remotePlayers.values()]
      );
    }
  }

  _finishLevel() {
    this.state = 'ended';
    this.hud.hide();

    const score = this.orderManager.score;
    const [s1, s2, s3] = this.levelConfig.starThresholds;
    let stars = 0;
    if (score >= s3) stars = 3;
    else if (score >= s2) stars = 2;
    else if (score >= s1) stars = 1;

    this.audio.setMode('stopped');
    this.audio.playSfx(stars >= 1 ? 'victory' : 'defeat');

    this.callbacks?.onLevelEnd?.({
      score,
      tips: this.orderManager.tips,
      delivered: this.orderManager.deliveredCount,
      failed: this.orderManager.failedCount,
      stars
    });
  }
  };
})();
