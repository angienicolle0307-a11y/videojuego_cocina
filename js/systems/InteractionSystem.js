(function () {
  const {
    COOK_STATE,
    INTERACT_RANGE,
    TILE_SIZE,
    TIMINGS,
    ITEMS,
    tryCombineItems,
    FoodItem
  } = window.Sazon;

  /**
   * Coordina todas las interacciones del jugador con estaciones,
   * objetos en el suelo, cocción en paila, extintor y lanzamientos.
   */
  window.Sazon.InteractionSystem = class InteractionSystem {
  constructor(scene, player, stations, fireSystem, orderManager, onToast, audio) {
    this.scene = scene;
    this.player = player;
    this.stations = stations;
    this.fireSystem = fireSystem;
    this.orderManager = orderManager;
    this.onToast = onToast;
    this.audio = audio;

    this.workSfxCooldown = 0;
    this.spraySfxCooldown = 0;

    this.groundItems = [];
    this.flyingItems = [];
    this.dirtyReturnQueue = []; // tiempos pendientes para devolver platos sucios

    this.targetedStation = null;
    this.targetedGroundItem = null;
    this.currentHint = '';
  }

  reset() {
    for (const it of this.groundItems) it.dispose();
    for (const it of this.flyingItems) it.dispose();
    this.groundItems = [];
    this.flyingItems = [];
    this.dirtyReturnQueue = [];
    this.targetedStation = null;
    this.targetedGroundItem = null;
  }

  update(dt, input) {
    // 1. Actualizar ítems lanzados en vuelo
    for (let i = this.flyingItems.length - 1; i >= 0; i--) {
      const item = this.flyingItems[i];
      const stillFlying = item.updateThrow(dt);
      if (!stillFlying) {
        this.flyingItems.splice(i, 1);
      }
    }

    // 2. Actualizar cocciones en todas las pailas
    this._updateCooking(dt);

    // 3. Actualizar retorno de platos sucios
    this._updateDirtyReturn(dt);

    // 4. Detectar estación u objeto cercano frente al jugador
    this._updateTargets();

    // 5. Procesar entradas: E, Q, G, L
    this.player.isWorking = false;
    if (this.workSfxCooldown > 0) this.workSfxCooldown -= dt;
    if (this.spraySfxCooldown > 0) this.spraySfxCooldown -= dt;

    if (input.wasActionJustPressed('KeyE')) {
      this._handleGrabOrDrop();
    }

    if (input.isActionDown('KeyQ')) {
      this._handleHoldWork(dt);
    }

    if (input.wasActionJustPressed('KeyG')) {
      this._handleGrabExtinguisher();
    }

    if (input.isActionDown('KeyG')) {
      this._handleSprayExtinguisher(dt);
    }

    if (input.wasActionJustPressed('KeyL')) {
      this._handleThrow();
    }

    this._computeHint();
  }

  _updateTargets() {
    for (const st of this.stations) st.setHighlighted(false);

    const pPos = this.player.getPosition();
    const forward = this.player.getForwardDir();
    // Punto de enfoque ligeramente adelante del jugador
    const focusPoint = pPos.clone().addScaledVector(forward, 0.72);

    let bestStation = null;
    let bestDist = INTERACT_RANGE;

    for (const st of this.stations) {
      const d = Math.hypot(focusPoint.x - st.worldPos.x, focusPoint.z - st.worldPos.z);
      if (d < bestDist) {
        bestDist = d;
        bestStation = st;
      }
    }
    this.targetedStation = bestStation;
    if (bestStation) bestStation.setHighlighted(true);

    // Buscar ítem en el suelo si no hay estación prioritaria o está más cerca
    let bestGround = null;
    let bestGroundDist = 1.25;
    for (const item of this.groundItems) {
      const d = Math.hypot(pPos.x - item.mesh.position.x, pPos.z - item.mesh.position.z);
      if (d < bestGroundDist) {
        bestGroundDist = d;
        bestGround = item;
      }
    }
    this.targetedGroundItem = bestGround;
  }

  _handleGrabOrDrop() {
    const held = this.player.heldItem;
    const st = this.targetedStation;

    // Caso A: Jugador tiene algo en la mano
    if (held) {
      // Si no apunta a ninguna estación, soltar en el suelo frente al jugador
      if (!st) {
        const dropPos = this.player.getPosition().clone().addScaledVector(this.player.getForwardDir(), 0.75);
        dropPos.y = 0.05;
        this.player.dropHeld();
        held.mesh.position.copy(dropPos);
        this.groundItems.push(held);
        return;
      }

      // Extintor solo se suelta en estación vacía (no se combina ni se bota)
      if (held.type === 'extintor') {
        if (!st.item && st.type !== 'paila' && st.type !== 'delivery' && st.type !== 'trash') {
          this.player.dropHeld();
          st.placeItem(held);
        } else {
          this.onToast?.('Suelta el extintor en un mesón o en su base', 'warn');
        }
        return;
      }

      // Caneca: botar ítem o limpiar plato
      if (st.type === 'trash') {
        if (held.type === 'plato') {
          held.plateData = { main: null, aji: 0 };
          held.rebuildMesh();
          this.onToast?.('🗑️ Plato vaciado', 'success');
        } else {
          this.player.dropHeld();
          held.dispose();
        }
        return;
      }

      // Ventanilla de entrega
      if (st.type === 'delivery') {
        if (held.type === 'plato') {
          const result = this.orderManager.deliverPlate(held.plateData);
          this.player.dropHeld();
          held.dispose();
          if (result.accepted) {
            this.dirtyReturnQueue.push(TIMINGS.DIRTY_PLATE_RETURN);
          }
        } else {
          this.onToast?.('¡Debes servir la comida en un plato!', 'warn');
        }
        return;
      }

      // Lavaplatos: solo recibe platos sucios
      if (st.type === 'sink') {
        if (held.type === 'plato_sucio' && !st.item) {
          this.player.dropHeld();
          st.placeItem(held);
        } else {
          this.onToast?.('Solo van platos sucios al lavaplatos', 'warn');
        }
        return;
      }

      // Paila: solo recibe comida cruda apta para freír si está vacía y sin fuego
      if (st.type === 'paila') {
        if (st.onFire) {
          this.onToast?.('🔥 ¡Apaga el fuego primero con G!', 'error');
          return;
        }
        if (!st.item && ITEMS[held.type]?.fryInto) {
          this.player.dropHeld();
          held.cookElapsed = 0;
          held.cookState = COOK_STATE.RAW;
          st.placeItem(held);
        } else if (!ITEMS[held.type]?.fryInto) {
          this.onToast?.('Eso no se fríe en la paila', 'warn');
        }
        return;
      }

      // Cajas de ingredientes o base de extintor no reciben ítems encima (salvo mesones/tablas/plating)
      const canHoldItem = ['meson', 'tabla', 'plating', 'dirty_return'].includes(st.type);
      if (!canHoldItem) return;

      // Si la estación está vacía, colocar el ítem
      if (!st.item) {
        this.player.dropHeld();
        st.placeItem(held);
        return;
      }

      // Si la estación ya tiene un ítem, intentar combinar o emplatar
      if (this._tryCombineOrPlateOnStation(held, st)) {
        return;
      }
      return;
    }

    // Caso B: Manos vacías
    // Prioridad 1: Estación enfocada
    if (st) {
      if (st.onFire) {
        this.onToast?.('🔥 ¡Apaga el fuego primero con el extintor (G)!', 'error');
        return;
      }

      if (st.item) {
        const picked = st.removeItem();
        this.player.pickUp(picked);
        this.audio?.playSfx('grab');
        return;
      }

      // Caja de ingredientes
      if (st.boxConfig) {
        const newItem = new FoodItem(st.boxConfig.item, this.scene);
        this.player.pickUp(newItem);
        this.audio?.playSfx('grab');
        return;
      }

      // Zona de emplatado: entrega un plato limpio
      if (st.type === 'plating') {
        const plate = new FoodItem('plato', this.scene);
        this.player.pickUp(plate);
        this.audio?.playSfx('grab');
        return;
      }
    }

    // Prioridad 2: Ítem en el suelo
    if (this.targetedGroundItem) {
      const idx = this.groundItems.indexOf(this.targetedGroundItem);
      if (idx !== -1) {
        this.groundItems.splice(idx, 1);
        this.player.pickUp(this.targetedGroundItem);
      }
    }
  }

  _tryCombineOrPlateOnStation(held, st) {
    const target = st.item;

    // 1. Combinación de dos ingredientes crudos/preparados
    const combinedType = tryCombineItems(held.type, target.type);
    if (combinedType) {
      this.player.dropHeld();
      held.dispose();
      target.setType(combinedType);
      return true;
    }

    // 2. Emplatado: jugador sostiene algo y en la estación hay un plato limpio
    if (target.type === 'plato' && this._canAddToPlate(held, target)) {
      this._addItemToPlate(held, target);
      this.player.dropHeld();
      held.dispose();
      return true;
    }

    // 3. Emplatado inverso: jugador sostiene plato limpio y en la estación hay comida/ají
    if (held.type === 'plato' && this._canAddToPlate(target, held)) {
      this._addItemToPlate(target, held);
      st.removeItem();
      target.dispose();
      return true;
    }

    return false;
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
    if (def?.plateMain) {
      plate.plateData.main = def.plateMain;
    } else if (item.type === 'aji_picado') {
      plate.plateData.aji += 1;
    }
    plate.rebuildMesh();
  }

  _handleHoldWork(dt) {
    if (this.player.heldItem) return; // Requiere manos libres
    const st = this.targetedStation;
    if (!st || !st.item || st.onFire) return;

    // Picar / amasar en tabla
    if (st.type === 'tabla') {
      const def = ITEMS[st.item.type];
      if (def?.prepInto) {
        this.player.isWorking = true;
        if (this.workSfxCooldown <= 0) {
          this.audio?.playSfx(st.item.type === 'masa' ? 'knead' : 'chop');
          this.workSfxCooldown = 0.28;
        }
        st.item.prepProgress += dt / TIMINGS.PREP_TIME;
        if (st.item.prepProgress >= 1) {
          st.item.setType(def.prepInto);
        }
      }
      return;
    }

    // Lavar platos sucios en lavaplatos
    if (st.type === 'sink' && st.item.type === 'plato_sucio') {
      this.player.isWorking = true;
      if (this.workSfxCooldown <= 0) {
        this.audio?.playSfx('wash');
        this.workSfxCooldown = 0.32;
      }
      st.item.prepProgress += dt / TIMINGS.WASH_TIME;
      if (st.item.prepProgress >= 1) {
        st.item.setType('plato');
        st.item.plateData = { main: null, aji: 0 };
        st.item.rebuildMesh();
      }
    }
  }

  _handleGrabExtinguisher() {
    if (this.player.heldItem) return;

    if (this.targetedStation?.item?.type === 'extintor') {
      const ext = this.targetedStation.removeItem();
      this.player.pickUp(ext);
      return;
    }

    if (this.targetedGroundItem?.type === 'extintor') {
      const idx = this.groundItems.indexOf(this.targetedGroundItem);
      if (idx !== -1) {
        this.groundItems.splice(idx, 1);
        this.player.pickUp(this.targetedGroundItem);
      }
    }
  }

  _handleSprayExtinguisher(dt) {
    if (this.player.heldItem?.type !== 'extintor') return;

    const origin = this.player.getPosition().clone();
    origin.y += 0.9;
    const dir = this.player.getForwardDir();
    this.fireSystem.spawnSpray(origin, dir, dt);
    if (this.spraySfxCooldown <= 0) {
      this.audio?.playSfx('extinguisher');
      this.spraySfxCooldown = 0.14;
    }

    // Buscar estación en llamas frente al jugador
    const st = this.targetedStation;
    if (st && st.onFire) {
      st.fireExtinguishProgress += dt / TIMINGS.EXTINGUISH_TIME;
      if (st.fireExtinguishProgress >= 1) {
        this.fireSystem.extinguish(st);
        this.onToast?.('🧯 ¡Fuego apagado! Bota lo quemado en la caneca', 'success');
      }
    }
  }

  _handleThrow() {
    const held = this.player.heldItem;
    if (!held) return;

    if (held.type === 'extintor') {
      this.onToast?.('🧯 El extintor no se puede lanzar', 'warn');
      return;
    }

    this.player.dropHeld();
    this.audio?.playSfx('throw');
    const startPos = held.mesh.position.clone();
    const forward = this.player.getForwardDir();
    const targetPos = this.player.getPosition().clone().addScaledVector(forward, TIMINGS.THROW_DISTANCE);
    targetPos.y = 0.05;

    this.flyingItems.push(held);
    held.startThrow(startPos, targetPos, TIMINGS.THROW_DURATION, (landedItem) => {
      this._onThrowLanded(landedItem, targetPos);
    });
  }

  _onThrowLanded(item, pos) {
    // Buscar si cayó sobre una estación cercana (caneca o mesón vacío)
    let closest = null;
    let minDist = TILE_SIZE * 0.72;
    for (const st of this.stations) {
      const d = Math.hypot(pos.x - st.worldPos.x, pos.z - st.worldPos.z);
      if (d < minDist) {
        minDist = d;
        closest = st;
      }
    }

    if (closest) {
      if (closest.type === 'trash') {
        if (item.type === 'plato') {
          item.plateData = { main: null, aji: 0 };
          item.rebuildMesh();
          // Dejar el plato en el suelo junto a la caneca si no se destruye
          item.mesh.position.set(pos.x, 0.05, pos.z);
          this.groundItems.push(item);
        } else {
          item.dispose();
        }
        return;
      }

      if (!closest.item && ['meson', 'tabla', 'plating'].includes(closest.type)) {
        closest.placeItem(item);
        return;
      }

      if (closest.type === 'paila' && !closest.item && !closest.onFire && ITEMS[item.type]?.fryInto) {
        item.cookElapsed = 0;
        item.cookState = COOK_STATE.RAW;
        closest.placeItem(item);
        return;
      }
    }

    // Si no cayó en estación libre, queda en el suelo
    item.mesh.position.set(pos.x, 0.05, pos.z);
    this.groundItems.push(item);
  }

  _updateCooking(dt) {
    for (const st of this.stations) {
      if (st.type !== 'paila' || !st.item) continue;

      const item = st.item;
      if (item.type === 'quemado') continue;

      item.cookElapsed += dt;
      this.audio?.playSfx('fry');

      if (item.cookElapsed >= TIMINGS.FRY_BURN_TIME) {
        item.cookState = COOK_STATE.BURNT;
        item.setType('quemado');
        this.fireSystem.ignite(st);
        this.audio?.playSfx('fire');
      } else if (item.cookElapsed >= TIMINGS.FRY_WARNING_TIME) {
        item.cookState = COOK_STATE.WARNING;
        this.audio?.playSfx('warning');
      } else if (item.cookElapsed >= TIMINGS.FRY_READY_TIME) {
        if (item.cookState === COOK_STATE.RAW) {
          item.cookState = COOK_STATE.READY;
          const friedType = ITEMS[item.type]?.fryInto;
          if (friedType) {
            const elapsed = item.cookElapsed;
            item.setType(friedType);
            item.cookElapsed = elapsed;
            item.cookState = COOK_STATE.READY;
          }
        }
      }
    }
  }

  _updateDirtyReturn(dt) {
    for (let i = this.dirtyReturnQueue.length - 1; i >= 0; i--) {
      this.dirtyReturnQueue[i] -= dt;
      if (this.dirtyReturnQueue[i] <= 0) {
        const returnStation = this.stations.find((s) => s.type === 'dirty_return' && !s.item)
          || this.stations.find((s) => s.type === 'sink' && !s.item);
        if (returnStation) {
          this.dirtyReturnQueue.splice(i, 1);
          const dirtyPlate = new FoodItem('plato_sucio', this.scene);
          returnStation.placeItem(dirtyPlate);
        }
      }
    }
  }

  _computeHint() {
    const held = this.player.heldItem;
    const st = this.targetedStation;
    if (!st) {
      this.currentHint = held ? 'E: soltar • L: lanzar' : '';
      return;
    }

    if (st.onFire) {
      this.currentHint = held?.type === 'extintor'
        ? 'Mantén G para apagar el fuego'
        : '🔥 ¡Fuego! Agarra el extintor con G';
      return;
    }

    if (st.type === 'tabla' && st.item && ITEMS[st.item.type]?.prepInto && !held) {
      this.currentHint = `Mantén Q: ${ITEMS[st.item.type].prepVerb} ${ITEMS[st.item.type].name}`;
      return;
    }

    if (st.type === 'sink' && st.item?.type === 'plato_sucio' && !held) {
      this.currentHint = 'Mantén Q: Lavar plato sucio';
      return;
    }

    if (st.item?.type === 'extintor' && !held) {
      this.currentHint = 'G o E: Agarrar extintor';
      return;
    }

    if (st.boxConfig && !held) {
      this.currentHint = `E: Tomar ${st.boxConfig.name}`;
      return;
    }

    if (st.type === 'plating' && !st.item && !held) {
      this.currentHint = 'E: Tomar plato limpio';
      return;
    }

    if (st.type === 'delivery' && held?.type === 'plato') {
      this.currentHint = 'E: Entregar pedido';
      return;
    }

    this.currentHint = '';
  }
  };
})();
