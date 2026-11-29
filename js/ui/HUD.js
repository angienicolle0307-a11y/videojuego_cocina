(function () {
  const { COOK_STATE, TIMINGS } = window.Sazon;

  /**
   * Controla toda la interfaz 2D (tarjetas de pedidos, puntaje, reloj,
   * alertas y barras de progreso proyectadas sobre el mundo 3D).
   */
  window.Sazon.HUD = class HUD {
  constructor() {
    this.hudEl = document.getElementById('hud');
    this.ordersBar = document.getElementById('orders-bar');
    this.timerEl = document.getElementById('hud-timer');
    this.clockPill = document.querySelector('.clock-pill');
    this.scoreEl = document.getElementById('hud-score');
    this.tipsEl = document.getElementById('hud-tips');
    this.streakPill = document.getElementById('hud-streak-pill');
    this.streakEl = document.getElementById('hud-streak');
    this.toastContainer = document.getElementById('toast-container');
    this.hintEl = document.getElementById('interaction-hint');
    this.worldOverlays = document.getElementById('world-overlays');
  }

  show() {
    this.hudEl.classList.remove('hidden');
  }

  hide() {
    this.hudEl.classList.add('hidden');
    this.worldOverlays.innerHTML = '';
  }

  showToast(message, type = 'success') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    this.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3000);
  }

  update(timeRemaining, orderManager, interactionSystem, stations, camera, players = []) {
    // 1. Reloj
    const mins = Math.floor(Math.max(0, timeRemaining) / 60);
    const secs = Math.floor(Math.max(0, timeRemaining) % 60);
    this.timerEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    this.clockPill.classList.toggle('warning', timeRemaining <= 30);

    // 2. Puntaje, propinas y racha
    this.scoreEl.textContent = orderManager.score;
    this.tipsEl.textContent = `$${orderManager.tips}`;
    if (orderManager.streak > 1) {
      this.streakPill.classList.remove('hidden');
      this.streakEl.textContent = `x${orderManager.streak}`;
    } else {
      this.streakPill.classList.add('hidden');
    }

    // 3. Tarjetas de pedidos
    this._renderOrders(orderManager.orders);

    // 4. Hint contextual
    if (interactionSystem?.currentHint) {
      this.hintEl.textContent = interactionSystem.currentHint;
      this.hintEl.classList.remove('hidden');
    } else {
      this.hintEl.classList.add('hidden');
    }

    // 5. Barras de progreso en mundo 3D y nombres de jugadores
    this._renderWorldBars(stations, camera, players);
  }

  _renderOrders(orders) {
    // Re-render eficiente por clave de estado
    const existingIds = new Set(orders.map((o) => String(o.id)));
    for (const child of [...this.ordersBar.children]) {
      if (!existingIds.has(child.dataset.orderId)) {
        child.remove();
      }
    }

    for (const order of orders) {
      let card = this.ordersBar.querySelector(`[data-order-id="${order.id}"]`);
      if (!card) {
        card = document.createElement('div');
        card.className = 'order-card';
        card.dataset.orderId = String(order.id);

        const stepsHtml = order.recipe.steps
          .filter((s) => !(order.variation.id === 'sin_aji' && s.label === 'Ají'))
          .map((s) => `<span class="ing-badge">${s.emoji} ${s.label}</span>`)
          .join('');

        const varHtml = order.variation.label
          ? `<div class="order-variation ${order.variation.style === 'extra' ? 'extra' : ''}">${order.variation.label}</div>`
          : '';

        card.innerHTML = `
          <div class="order-header">
            <span class="order-title">${order.recipe.name}</span>
            <span class="order-emoji">${order.recipe.emoji}</span>
          </div>
          <div class="order-ingredients">${stepsHtml}</div>
          ${varHtml}
          <div class="order-timer-track"><div class="order-timer-fill"></div></div>
        `;
        this.ordersBar.appendChild(card);
      }

      const ratio = Math.max(0, Math.min(1, order.remaining / order.duration));
      const fill = card.querySelector('.order-timer-fill');
      fill.style.width = `${ratio * 100}%`;

      if (ratio > 0.5) {
        fill.style.backgroundColor = '#2ab859';
        card.classList.remove('urgent');
      } else if (ratio > 0.25) {
        fill.style.backgroundColor = '#ff9f1c';
        card.classList.remove('urgent');
      } else {
        fill.style.backgroundColor = '#e63946';
        card.classList.add('urgent');
      }
    }
  }

  _renderWorldBars(stations, camera, players = []) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    let html = '';

    // Nombres flotantes sobre jugadores (modo en línea)
    for (const pl of players) {
      if (!pl.nickname) continue;
      const pPos = new THREE.Vector3(pl.mesh.position.x, 2.15, pl.mesh.position.z);
      pPos.project(camera);
      if (pPos.z <= 1) {
        const px = (pPos.x * 0.5 + 0.5) * width;
        const py = (-pPos.y * 0.5 + 0.5) * height;
        html += `<div class="player-name-tag" style="left:${px}px; top:${py}px;">${pl.nickname}</div>`;
      }
    }

    for (const st of stations) {
      let label = '';
      let pct = 0;
      let cls = '';
      let show = false;

      if (st.onFire) {
        show = true;
        if (st.fireExtinguishProgress > 0) {
          label = '🧯 Apagando...';
          pct = Math.min(100, st.fireExtinguishProgress * 100);
          cls = 'ready';
        } else {
          label = '🔥 ¡FUEGO!';
          pct = 100;
          cls = 'burning';
        }
      } else if (st.item) {
        if ((st.type === 'tabla' || st.type === 'sink') && st.item.prepProgress > 0 && st.item.prepProgress < 1) {
          show = true;
          label = st.type === 'sink' ? '🧽 Lavando...' : '🔪 Preparando...';
          pct = st.item.prepProgress * 100;
          cls = 'ready';
        } else if (st.type === 'paila') {
          show = true;
          const elapsed = st.item.cookElapsed;
          if (st.item.cookState === COOK_STATE.RAW) {
            label = '🍳 Friendo...';
            pct = Math.min(100, (elapsed / TIMINGS.FRY_READY_TIME) * 100);
          } else if (st.item.cookState === COOK_STATE.READY) {
            label = '✅ ¡LISTO!';
            pct = 100;
            cls = 'ready';
          } else if (st.item.cookState === COOK_STATE.WARNING) {
            label = '⚠️ ¡SE QUEMA!';
            pct = Math.min(100, ((elapsed - TIMINGS.FRY_WARNING_TIME) / (TIMINGS.FRY_BURN_TIME - TIMINGS.FRY_WARNING_TIME)) * 100);
            cls = 'danger';
          } else {
            label = '💨 ¡QUEMADO!';
            pct = 100;
            cls = 'burning';
          }
        }
      }

      if (!show) continue;

      const worldPos = new THREE.Vector3(st.worldPos.x, 1.85, st.worldPos.z);
      worldPos.project(camera);
      if (worldPos.z > 1) continue;

      const x = (worldPos.x * 0.5 + 0.5) * width;
      const y = (-worldPos.y * 0.5 + 0.5) * height;

      html += `
        <div class="world-progress" style="left:${x}px; top:${y}px;">
          <div class="world-label">${label}</div>
          <div class="world-bar-track">
            <div class="world-bar-fill ${cls}" style="width:${pct.toFixed(1)}%"></div>
          </div>
        </div>
      `;
    }

    this.worldOverlays.innerHTML = html;
  }
  };
})();
