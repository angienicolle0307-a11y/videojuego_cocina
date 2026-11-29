(function () {
  const { SCORING } = window.Sazon;

  let nextOrderId = 1;

  /**
   * Gestiona la cola de pedidos activos, temporizadores, propinas,
   * rachas de entregas y validación de platos entregados.
   */
  window.Sazon.OrderManager = class OrderManager {
  constructor(levelConfig, callbacks) {
    this.level = levelConfig;
    this.callbacks = callbacks; // { onToast, onOrderDelivered, onOrderExpired }

    this.orders = [];
    this.spawnTimer = 1.5; // Primer pedido llega rápido
    this.score = 0;
    this.tips = 0;
    this.streak = 0;
    this.deliveredCount = 0;
    this.failedCount = 0;
  }

  reset() {
    this.orders = [];
    this.spawnTimer = 1.2;
    this.score = 0;
    this.tips = 0;
    this.streak = 0;
    this.deliveredCount = 0;
    this.failedCount = 0;
  }

  update(dt) {
    // Generar nuevos pedidos si hay espacio
    if (this.orders.length < this.level.maxActiveOrders) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnOrder();
        this.spawnTimer = this.level.orderInterval;
      }
    }

    // Actualizar tiempo restante de cada pedido
    for (let i = this.orders.length - 1; i >= 0; i--) {
      const order = this.orders[i];
      order.remaining -= dt;
      if (order.remaining <= 0) {
        this.orders.splice(i, 1);
        this.streak = 0;
        this.failedCount += 1;
        this.score = Math.max(0, this.score + SCORING.EXPIRED_PENALTY);
        this.callbacks?.onToast?.(
          `⏰ Se fue el cliente (${order.recipe.name}) ${SCORING.EXPIRED_PENALTY} pts`,
          'error'
        );
        this.callbacks?.onSfx?.('deliverWrong');
      }
    }
  }

  spawnOrder() {
    const recipes = this.level.recipes;
    const recipe = recipes[Math.floor(Math.random() * recipes.length)];
    const variation = this._pickVariation();

    this.orders.push({
      id: nextOrderId++,
      recipe,
      variation,
      duration: recipe.duration,
      remaining: recipe.duration
    });
    this.callbacks?.onSfx?.('newOrder');
  }

  _pickVariation() {
    const vars = this.level.variations;
    const totalWeight = vars.reduce((sum, v) => sum + v.weight, 0);
    let r = Math.random() * totalWeight;
    for (const v of vars) {
      r -= v.weight;
      if (r <= 0) return v;
    }
    return vars[0];
  }

  /**
   * Valida un plato entregado contra los pedidos activos (priorizando el más urgente).
   * Retorna { accepted: boolean, points: number, tip: number }.
   */
  deliverPlate(plateData) {
    if (!plateData || !plateData.main) {
      this._applyWrongOrder('El plato está vacío');
      return { accepted: false, points: SCORING.WRONG_ORDER_PENALTY, tip: 0 };
    }

    // Buscar coincidencia exacta (plato principal + cantidad de ají)
    const matchIndex = this.orders.findIndex(
      (o) => o.recipe.main === plateData.main && o.variation.requiredAji === plateData.aji
    );

    if (matchIndex === -1) {
      this._applyWrongOrder('Pedido incorrecto o variación equivocada');
      return { accepted: false, points: SCORING.WRONG_ORDER_PENALTY, tip: 0 };
    }

    const order = this.orders[matchIndex];
    this.orders.splice(matchIndex, 1);

    // Calcular propina por entrega rápida y bono por racha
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
    this.callbacks?.onToast?.(msg, 'success');
    this.callbacks?.onSfx?.('deliverOk');
    if (tip > 0) this.callbacks?.onSfx?.('tip');

    // Si quedan muy pocos pedidos, acelerar un poco el siguiente
    if (this.orders.length === 0) {
      this.spawnTimer = Math.min(this.spawnTimer, 1.5);
    }

    return { accepted: true, points: totalPoints, tip };
  }

  _applyWrongOrder(reason) {
    this.streak = 0;
    this.score = Math.max(0, this.score + SCORING.WRONG_ORDER_PENALTY);
    this.callbacks?.onToast?.(`❌ ${reason} (${SCORING.WRONG_ORDER_PENALTY} pts)`, 'error');
    this.callbacks?.onSfx?.('deliverWrong');
  }
  };
})();
