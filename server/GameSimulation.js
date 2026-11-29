/**
 * Simulación autoritativa en el servidor para partidas en línea (1 a 6 jugadores).
 * Evita conflictos de objetos, sincroniza cocciones, fuegos, pedidos, reloj y puntaje.
 */

const {
  TILE_SIZE,
  PLAYER_SPEED,
  PLAYER_RADIUS,
  INTERACT_RANGE,
  TIMINGS,
  COOK_STATE,
  SCORING
} = require('../js/config/constants.js');
const { ITEMS, tryCombineItems } = require('../js/config/recipes.js');
const { LEVELS } = require('../js/config/levels.js');

const TICK_RATE = 20; // 20 Hz

class GameSimulation {
  constructor(room, io, onEnded) {
    this.room = room;
    this.io = io;
    this.onEnded = onEnded;

    this.levelConfig = LEVELS[room.levelId] || LEVELS[1];
    this.rows = this.levelConfig.grid.length;
    this.cols = this.levelConfig.grid[0].length;
    this.bounds = {
      minX: -(this.cols * TILE_SIZE) / 2,
      maxX: (this.cols * TILE_SIZE) / 2,
      minZ: -(this.rows * TILE_SIZE) / 2,
      maxZ: (this.rows * TILE_SIZE) / 2
    };

    this.nextUid = 1;
    this.nextOrderId = 1;
    this.stations = [];
    this.players = new Map(); // token -> playerState
    this.groundItems = [];
    this.flyingItems = [];
    this.dirtyReturnQueue = [];

    this.orders = [];
    this.spawnTimer = 1.2;
    this.score = 0;
    this.tips = 0;
    this.streak = 0;
    this.deliveredCount = 0;
    this.failedCount = 0;
    this.timeRemaining = this.levelConfig.durationSeconds;

    this.interval = null;
    this.lastTick = Date.now();
    this.stateTickCounter = 0;

    this._initWorld();
  }

  _gridToWorld(col, row) {
    return {
      x: (col - this.cols / 2 + 0.5) * TILE_SIZE,
      z: (row - this.rows / 2 + 0.5) * TILE_SIZE
    };
  }

  _createItem(type) {
    return {
      uid: this.nextUid++,
      type,
      prepProgress: 0,
      cookElapsed: 0,
      cookState: COOK_STATE.RAW,
      plateData: type === 'plato' ? { main: null, aji: 0 } : null
    };
  }

  _initWorld() {
    let placedInitialPlate = false;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.levelConfig.grid[r][c];
        if (cell === '.') continue;
        const pos = this._gridToWorld(c, r);
        const st = {
          id: `${c}_${r}`,
          type: cell,
          col: c,
          row: r,
          x: pos.x,
          z: pos.z,
          item: null,
          onFire: false,
          fireExtinguishProgress: 0,
          fireSpreadTimer: 0
        };
        if (cell === 'extinguisher_base') {
          st.item = this._createItem('extintor');
        } else if (cell === 'plating' && !placedInitialPlate) {
          st.item = this._createItem('plato');
          placedInitialPlate = true;
        }
        this.stations.push(st);
      }
    }

    // Posicionar hasta 6 jugadores en la zona abierta central
    const count = this.room.players.length;
    this.room.players.forEach((p, idx) => {
      const offsetCol = (idx % 3) - 1;
      const offsetRow = idx < 3 ? -0.5 : 0.6;
      const pos = this._gridToWorld(
        this.levelConfig.spawn.col - 0.5 + offsetCol * 0.9,
        this.levelConfig.spawn.row - 0.5 + offsetRow * 0.9
      );
      this.players.set(p.token, {
        token: p.token,
        nickname: p.nickname,
        color: p.color,
        x: pos.x,
        z: pos.z,
        facingAngle: 0,
        heldItem: null,
        isWorking: false,
        connected: p.connected,
        input: { moveX: 0, moveZ: 0, qDown: false, gDown: false },
        workSfxCooldown: 0,
        spraySfxCooldown: 0
      });
    });

    // Ajustar dificultad de pedidos según cantidad de jugadores (1 a 6)
    this.scaledMaxOrders = Math.min(6, this.levelConfig.maxActiveOrders + Math.floor((count - 1) / 2));
    this.scaledOrderInterval = Math.max(4.8, this.levelConfig.orderInterval - (count - 1) * 1.25);
    this.scaledDurationFactor = count <= 2 ? 1 : Math.max(0.78, 1 - (count - 2) * 0.05);
  }

  start() {
    this.lastTick = Date.now();
    this.interval = setInterval(() => this._tick(), 1000 / TICK_RATE);
    this._emitToast('🍳 ¡Turno en línea iniciado!', 'success');
  }

  stop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  setPlayerConnected(token, connected) {
    const pl = this.players.get(token);
    if (pl) pl.connected = connected;
  }

  handleInput(token, input) {
    const pl = this.players.get(token);
    if (!pl) return;
    pl.input.moveX = Math.max(-1, Math.min(1, Number(input.moveX) || 0));
    pl.input.moveZ = Math.max(-1, Math.min(1, Number(input.moveZ) || 0));
    const len = Math.hypot(pl.input.moveX, pl.input.moveZ);
    if (len > 1) {
      pl.input.moveX /= len;
      pl.input.moveZ /= len;
    }
    pl.input.qDown = Boolean(input.qDown);
    pl.input.gDown = Boolean(input.gDown);
  }

  handleAction(token, action) {
    const pl = this.players.get(token);
    if (!pl) return;
    if (action === 'E') this._handleGrabOrDrop(pl);
    else if (action === 'G') this._handleGrabExtinguisher(pl);
    else if (action === 'L') this._handleThrow(pl);
  }

  _tick() {
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTick) / 1000);
    this.lastTick = now;

    this.timeRemaining -= dt;
    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      this.stop();
      this._finishLevel();
      return;
    }

    // 1. Movimiento y acciones continuas de cada jugador
    for (const pl of this.players.values()) {
      this._updatePlayer(pl, dt);
    }

    // 2. Ítems lanzados en vuelo
    this._updateFlyingItems(dt);

    // 3. Cocción en pailas
    this._updateCooking(dt);

    // 4. Fuegos y propagación
    this._updateFires(dt);

    // 5. Retorno de platos sucios
    this._updateDirtyReturn(dt);

    // 6. Pedidos
    this._updateOrders(dt);

    // 7. Enviar snapshot de estado
    this._broadcastState();
  }

  _updatePlayer(pl, dt) {
    pl.isWorking = false;
    if (pl.workSfxCooldown > 0) pl.workSfxCooldown -= dt;
    if (pl.spraySfxCooldown > 0) pl.spraySfxCooldown -= dt;

    const { moveX, moveZ, qDown, gDown } = pl.input;
    if (moveX !== 0 || moveZ !== 0) {
      pl.x += moveX * PLAYER_SPEED * dt;
      this._resolveCollisions(pl);
      pl.z += moveZ * PLAYER_SPEED * dt;
      this._resolveCollisions(pl);

      const targetAngle = Math.atan2(moveX, moveZ);
      let diff = targetAngle - pl.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      pl.facingAngle += diff * Math.min(1, dt * 14);
    }

    if (qDown) this._handleHoldWork(pl, dt);
    if (gDown) this._handleSprayExtinguisher(pl, dt);
  }

  _resolveCollisions(pl) {
    pl.x = Math.max(this.bounds.minX + PLAYER_RADIUS, Math.min(this.bounds.maxX - PLAYER_RADIUS, pl.x));
    pl.z = Math.max(this.bounds.minZ + PLAYER_RADIUS, Math.min(this.bounds.maxZ - PLAYER_RADIUS, pl.z));

    const half = TILE_SIZE * 0.48;
    for (const st of this.stations) {
      const dx = pl.x - st.x;
      const dz = pl.z - st.z;
      const cx = Math.max(-half, Math.min(half, dx));
      const cz = Math.max(-half, Math.min(half, dz));
      const distX = dx - cx;
      const distZ = dz - cz;
      const distSq = distX * distX + distZ * distZ;
      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        const dist = Math.sqrt(distSq) || 0.0001;
        const overlap = PLAYER_RADIUS - dist;
        pl.x += (distX / dist) * overlap;
        pl.z += (distZ / dist) * overlap;
      }
    }
  }

  _getTargetStation(pl) {
    const fx = pl.x + Math.sin(pl.facingAngle) * 0.72;
    const fz = pl.z + Math.cos(pl.facingAngle) * 0.72;
    let best = null;
    let bestDist = INTERACT_RANGE;
    for (const st of this.stations) {
      const d = Math.hypot(fx - st.x, fz - st.z);
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return best;
  }

  _getTargetGroundItem(pl) {
    let best = null;
    let bestDist = 1.25;
    for (const item of this.groundItems) {
      const d = Math.hypot(pl.x - item.x, pl.z - item.z);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  _handleGrabOrDrop(pl) {
    const held = pl.heldItem;
    const st = this._getTargetStation(pl);

    if (held) {
      if (!st) {
        pl.heldItem = null;
        this.groundItems.push({
          ...held,
          x: pl.x + Math.sin(pl.facingAngle) * 0.75,
          z: pl.z + Math.cos(pl.facingAngle) * 0.75
        });
        return;
      }

      if (held.type === 'extintor') {
        if (!st.item && st.type !== 'paila' && st.type !== 'delivery' && st.type !== 'trash') {
          pl.heldItem = null;
          st.item = held;
        }
        return;
      }

      if (st.type === 'trash') {
        if (held.type === 'plato') {
          held.plateData = { main: null, aji: 0 };
          this._emitToast('🗑️ Plato vaciado', 'success');
        } else {
          pl.heldItem = null;
        }
        return;
      }

      if (st.type === 'delivery') {
        if (held.type === 'plato') {
          const accepted = this._deliverPlate(held.plateData);
          pl.heldItem = null;
          if (accepted) this.dirtyReturnQueue.push(TIMINGS.DIRTY_PLATE_RETURN);
        } else {
          this._emitToast('¡Debes servir la comida en un plato!', 'warn');
        }
        return;
      }

      if (st.type === 'sink') {
        if (held.type === 'plato_sucio' && !st.item) {
          pl.heldItem = null;
          st.item = held;
        }
        return;
      }

      if (st.type === 'paila') {
        if (st.onFire || st.item || !ITEMS[held.type]?.fryInto) return;
        pl.heldItem = null;
        held.cookElapsed = 0;
        held.cookState = COOK_STATE.RAW;
        st.item = held;
        return;
      }

      if (!['meson', 'tabla', 'plating', 'dirty_return'].includes(st.type)) return;

      if (!st.item) {
        pl.heldItem = null;
        st.item = held;
        return;
      }

      // Combinar o emplatar
      const combined = tryCombineItems(held.type, st.item.type);
      if (combined) {
        pl.heldItem = null;
        st.item = this._createItem(combined);
        return;
      }

      if (st.item.type === 'plato' && this._canAddToPlate(held, st.item)) {
        this._addItemToPlate(held, st.item);
        pl.heldItem = null;
        return;
      }

      if (held.type === 'plato' && this._canAddToPlate(st.item, held)) {
        this._addItemToPlate(st.item, held);
        st.item = null;
        return;
      }
      return;
    }

    // Manos vacías
    if (st) {
      if (st.onFire) return;
      if (st.item) {
        pl.heldItem = st.item;
        st.item = null;
        this._emitSfx('grab');
        return;
      }
      if (st.type.startsWith('box_')) {
        const map = { box_masa: 'masa', box_carne: 'carne', box_papa: 'papa', box_aji: 'aji' };
        pl.heldItem = this._createItem(map[st.type]);
        this._emitSfx('grab');
        return;
      }
      if (st.type === 'plating') {
        pl.heldItem = this._createItem('plato');
        this._emitSfx('grab');
        return;
      }
    }

    const gItem = this._getTargetGroundItem(pl);
    if (gItem) {
      const idx = this.groundItems.indexOf(gItem);
      if (idx !== -1) {
        this.groundItems.splice(idx, 1);
        pl.heldItem = gItem;
        this._emitSfx('grab');
      }
    }
  }

  _canAddToPlate(item, plate) {
    if (plate.type !== 'plato' || !plate.plateData) return false;
    const def = ITEMS[item.type];
    if (def?.plateMain && !plate.plateData.main) return true;
    if (item.type === 'aji_picado' && plate.plateData.aji < 2) return true;
    return false;
  }

  _addItemToPlate(item, plate) {
    const def = ITEMS[item.type];
    if (def?.plateMain) plate.plateData.main = def.plateMain;
    else if (item.type === 'aji_picado') plate.plateData.aji += 1;
  }

  _handleHoldWork(pl, dt) {
    if (pl.heldItem) return;
    const st = this._getTargetStation(pl);
    if (!st || !st.item || st.onFire) return;

    if (st.type === 'tabla') {
      const def = ITEMS[st.item.type];
      if (def?.prepInto) {
        pl.isWorking = true;
        if (pl.workSfxCooldown <= 0) {
          this._emitSfx(st.item.type === 'masa' ? 'knead' : 'chop');
          pl.workSfxCooldown = 0.28;
        }
        st.item.prepProgress += dt / TIMINGS.PREP_TIME;
        if (st.item.prepProgress >= 1) {
          st.item = this._createItem(def.prepInto);
        }
      }
    } else if (st.type === 'sink' && st.item.type === 'plato_sucio') {
      pl.isWorking = true;
      if (pl.workSfxCooldown <= 0) {
        this._emitSfx('wash');
        pl.workSfxCooldown = 0.32;
      }
      st.item.prepProgress += dt / TIMINGS.WASH_TIME;
      if (st.item.prepProgress >= 1) {
        st.item = this._createItem('plato');
      }
    }
  }

  _handleGrabExtinguisher(pl) {
    if (pl.heldItem) return;
    const st = this._getTargetStation(pl);
    if (st?.item?.type === 'extintor') {
      pl.heldItem = st.item;
      st.item = null;
      this._emitSfx('grab');
      return;
    }
    const gItem = this._getTargetGroundItem(pl);
    if (gItem?.type === 'extintor') {
      const idx = this.groundItems.indexOf(gItem);
      if (idx !== -1) {
        this.groundItems.splice(idx, 1);
        pl.heldItem = gItem;
        this._emitSfx('grab');
      }
    }
  }

  _handleSprayExtinguisher(pl, dt) {
    if (pl.heldItem?.type !== 'extintor') return;
    if (pl.spraySfxCooldown <= 0) {
      this._emitSfx('extinguisher');
      pl.spraySfxCooldown = 0.14;
    }
    const st = this._getTargetStation(pl);
    if (st && st.onFire) {
      st.fireExtinguishProgress += dt / TIMINGS.EXTINGUISH_TIME;
      if (st.fireExtinguishProgress >= 1) {
        st.onFire = false;
        st.fireExtinguishProgress = 0;
        st.fireSpreadTimer = 0;
        this._emitToast('🧯 ¡Fuego apagado!', 'success');
      }
    }
  }

  _handleThrow(pl) {
    const held = pl.heldItem;
    if (!held || held.type === 'extintor') return;
    pl.heldItem = null;
    this._emitSfx('throw');

    const tx = pl.x + Math.sin(pl.facingAngle) * TIMINGS.THROW_DISTANCE;
    const tz = pl.z + Math.cos(pl.facingAngle) * TIMINGS.THROW_DISTANCE;
    this.flyingItems.push({
      item: held,
      throwerToken: pl.token,
      startX: pl.x,
      startZ: pl.z,
      targetX: tx,
      targetZ: tz,
      elapsed: 0,
      duration: TIMINGS.THROW_DURATION
    });
  }

  _updateFlyingItems(dt) {
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const f = this.flyingItems[i];
      f.elapsed += dt;
      if (f.elapsed >= f.duration) {
        this.flyingItems.splice(i, 1);
        this._onThrowLanded(f.item, f.targetX, f.targetZ, f.throwerToken);
      }
    }
  }

  _onThrowLanded(item, x, z, throwerToken) {
    // 1. ¿Otro jugador con manos vacías atrapa el lanzamiento?
    for (const pl of this.players.values()) {
      if (pl.token === throwerToken || !pl.connected || pl.heldItem) continue;
      if (Math.hypot(x - pl.x, z - pl.z) < 0.95) {
        pl.heldItem = item;
        this._emitSfx('grab');
        return;
      }
    }

    // 2. ¿Estación cercana?
    let closest = null;
    let minDist = TILE_SIZE * 0.72;
    for (const st of this.stations) {
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < minDist) {
        minDist = d;
        closest = st;
      }
    }

    if (closest) {
      if (closest.type === 'trash') {
        if (item.type === 'plato') {
          item.plateData = { main: null, aji: 0 };
          this.groundItems.push({ ...item, x, z });
        }
        return;
      }
      if (!closest.item && ['meson', 'tabla', 'plating'].includes(closest.type)) {
        closest.item = item;
        return;
      }
      if (closest.type === 'paila' && !closest.item && !closest.onFire && ITEMS[item.type]?.fryInto) {
        item.cookElapsed = 0;
        item.cookState = COOK_STATE.RAW;
        closest.item = item;
        return;
      }
    }

    // 3. Cae al suelo
    this.groundItems.push({ ...item, x, z });
  }

  _updateCooking(dt) {
    for (const st of this.stations) {
      if (st.type !== 'paila' || !st.item || st.item.type === 'quemado') continue;
      const item = st.item;
      item.cookElapsed += dt;

      if (item.cookElapsed >= TIMINGS.FRY_BURN_TIME) {
        item.cookState = COOK_STATE.BURNT;
        st.item = this._createItem('quemado');
        this._ignite(st);
      } else if (item.cookElapsed >= TIMINGS.FRY_WARNING_TIME) {
        item.cookState = COOK_STATE.WARNING;
      } else if (item.cookElapsed >= TIMINGS.FRY_READY_TIME && item.cookState === COOK_STATE.RAW) {
        const fried = ITEMS[item.type]?.fryInto;
        if (fried) {
          const elapsed = item.cookElapsed;
          st.item = this._createItem(fried);
          st.item.cookElapsed = elapsed;
          st.item.cookState = COOK_STATE.READY;
        }
      }
    }
  }

  _ignite(st) {
    if (st.onFire) return;
    st.onFire = true;
    st.fireExtinguishProgress = 0;
    st.fireSpreadTimer = 0;
    this._emitSfx('fire');
    this._emitToast('🔥 ¡Se encendió un fuego! Usa el extintor (G)', 'error');
  }

  _updateFires(dt) {
    for (const st of this.stations) {
      if (!st.onFire) continue;
      st.fireSpreadTimer += dt;
      if (st.fireSpreadTimer >= TIMINGS.FIRE_SPREAD_INTERVAL) {
        st.fireSpreadTimer = 0;
        const neighbors = this.stations.filter((n) => {
          if (n === st || n.onFire) return false;
          const dist = Math.abs(n.col - st.col) + Math.abs(n.row - st.row);
          return dist <= 1 && n.type !== 'sink' && n.type !== 'trash';
        });
        if (neighbors.length > 0) {
          this._ignite(neighbors[Math.floor(Math.random() * neighbors.length)]);
        }
      }
    }
  }

  _updateDirtyReturn(dt) {
    for (let i = this.dirtyReturnQueue.length - 1; i >= 0; i--) {
      this.dirtyReturnQueue[i] -= dt;
      if (this.dirtyReturnQueue[i] <= 0) {
        const target = this.stations.find((s) => s.type === 'dirty_return' && !s.item)
          || this.stations.find((s) => s.type === 'sink' && !s.item);
        if (target) {
          this.dirtyReturnQueue.splice(i, 1);
          target.item = this._createItem('plato_sucio');
        }
      }
    }
  }

  _updateOrders(dt) {
    if (this.orders.length < this.scaledMaxOrders) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnOrder();
        this.spawnTimer = this.scaledOrderInterval;
      }
    }

    for (let i = this.orders.length - 1; i >= 0; i--) {
      const o = this.orders[i];
      o.remaining -= dt;
      if (o.remaining <= 0) {
        this.orders.splice(i, 1);
        this.streak = 0;
        this.failedCount += 1;
        this.score = Math.max(0, this.score + SCORING.EXPIRED_PENALTY);
        this._emitToast(`⏰ Se fue el cliente (${o.recipe.name}) ${SCORING.EXPIRED_PENALTY} pts`, 'error');
        this._emitSfx('deliverWrong');
      }
    }
  }

  _spawnOrder() {
    const recipes = this.levelConfig.recipes;
    const recipe = recipes[Math.floor(Math.random() * recipes.length)];
    const vars = this.levelConfig.variations;
    const totalWeight = vars.reduce((s, v) => s + v.weight, 0);
    let r = Math.random() * totalWeight;
    let variation = vars[0];
    for (const v of vars) {
      r -= v.weight;
      if (r <= 0) {
        variation = v;
        break;
      }
    }
    const dur = Math.round(recipe.duration * this.scaledDurationFactor);
    this.orders.push({
      id: this.nextOrderId++,
      recipe,
      variation,
      duration: dur,
      remaining: dur
    });
    this._emitSfx('newOrder');
  }

  _deliverPlate(plateData) {
    if (!plateData || !plateData.main) {
      this._wrongOrder('El plato está vacío');
      return false;
    }
    const idx = this.orders.findIndex(
      (o) => o.recipe.main === plateData.main && o.variation.requiredAji === plateData.aji
    );
    if (idx === -1) {
      this._wrongOrder('Pedido incorrecto o variación equivocada');
      return false;
    }
    const order = this.orders[idx];
    this.orders.splice(idx, 1);

    const ratio = order.remaining / order.duration;
    const tip = ratio > 0.5 ? Math.round(SCORING.FAST_TIP_MAX * ((ratio - 0.5) * 2)) : 0;
    this.streak += 1;
    const streakBonus = this.streak > 1 ? (this.streak - 1) * SCORING.STREAK_BONUS : 0;
    const totalPoints = SCORING.BASE_DELIVERY + tip + streakBonus;

    this.score += totalPoints;
    this.tips += tip;
    this.deliveredCount += 1;

    let msg = `✅ ¡${order.recipe.name} entregado! +${totalPoints} pts`;
    if (tip > 0) msg += ` (Propina $${tip})`;
    this._emitToast(msg, 'success');
    this._emitSfx('deliverOk');
    if (tip > 0) this._emitSfx('tip');

    if (this.orders.length === 0) this.spawnTimer = Math.min(this.spawnTimer, 1.5);
    return true;
  }

  _wrongOrder(reason) {
    this.streak = 0;
    this.score = Math.max(0, this.score + SCORING.WRONG_ORDER_PENALTY);
    this._emitToast(`❌ ${reason} (${SCORING.WRONG_ORDER_PENALTY} pts)`, 'error');
    this._emitSfx('deliverWrong');
  }

  _finishLevel() {
    const [s1, s2, s3] = this.levelConfig.starThresholds;
    let stars = 0;
    if (this.score >= s3) stars = 3;
    else if (this.score >= s2) stars = 2;
    else if (this.score >= s1) stars = 1;

    const summary = {
      score: this.score,
      tips: this.tips,
      delivered: this.deliveredCount,
      failed: this.failedCount,
      stars
    };
    this.io.to(this.room.code).emit('game:ended', summary);
    this.onEnded?.(summary);
  }

  _emitToast(message, type) {
    this.io.to(this.room.code).emit('game:toast', { message, type });
  }

  _emitSfx(name) {
    this.io.to(this.room.code).emit('game:sfx', name);
  }

  _broadcastState() {
    this.io.to(this.room.code).emit('game:state', {
      timeRemaining: this.timeRemaining,
      score: this.score,
      tips: this.tips,
      streak: this.streak,
      orders: this.orders,
      players: [...this.players.values()].map((p) => ({
        token: p.token,
        nickname: p.nickname,
        color: p.color,
        x: Number(p.x.toFixed(3)),
        z: Number(p.z.toFixed(3)),
        facingAngle: Number(p.facingAngle.toFixed(3)),
        isWorking: p.isWorking,
        connected: p.connected,
        spraying: p.input.gDown && p.heldItem?.type === 'extintor',
        heldItem: p.heldItem
      })),
      stations: this.stations.map((s) => ({
        id: s.id,
        item: s.item,
        onFire: s.onFire,
        fireExtinguishProgress: s.fireExtinguishProgress
      })),
      groundItems: this.groundItems,
      flyingItems: this.flyingItems.map((f) => {
        const t = Math.min(1, f.elapsed / f.duration);
        return {
          uid: f.item.uid,
          type: f.item.type,
          plateData: f.item.plateData,
          x: f.startX + (f.targetX - f.startX) * t,
          z: f.startZ + (f.targetZ - f.startZ) * t,
          y: 0.9 + Math.sin(t * Math.PI) * 1.15
        };
      })
    });
  }
}

module.exports = { GameSimulation };
