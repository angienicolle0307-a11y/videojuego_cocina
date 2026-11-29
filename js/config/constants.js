(function (root) {
  const Sazon = (root.Sazon = root.Sazon || {});

  Sazon.TILE_SIZE = 1.6;
  Sazon.PLAYER_SPEED = 5.4;
  Sazon.PLAYER_RADIUS = 0.42;
  Sazon.INTERACT_RANGE = 1.65;

  // Duraciones en segundos
  Sazon.TIMINGS = {
    PREP_TIME: 2.2,           // Tiempo de picar o amasar con Q
    WASH_TIME: 2.0,           // Tiempo de lavar un plato con Q
    FRY_READY_TIME: 5.5,      // Tiempo para pasar de crudo -> listo
    FRY_WARNING_TIME: 9.0,    // Tiempo para pasar a "a punto de quemarse"
    FRY_BURN_TIME: 12.5,      // Tiempo para quemarse e iniciar fuego
    FIRE_SPREAD_INTERVAL: 8.5,// Cada cuánto se propaga el fuego si no se apaga
    EXTINGUISH_TIME: 2.0,     // Tiempo manteniendo G para apagar un fuego
    DIRTY_PLATE_RETURN: 4.5,  // Tiempo en que regresa un plato sucio tras entregar
    THROW_DURATION: 0.42,     // Duración del arco de lanzamiento (L)
    THROW_DISTANCE: 3.4       // Distancia aproximada del lanzamiento
  };

  // Estados de cocción requeridos por el diseño
  Sazon.COOK_STATE = {
    RAW: 'crudo',
    READY: 'listo',
    WARNING: 'a_punto',
    BURNT: 'quemado'
  };

  // Puntuación y bonificaciones
  Sazon.SCORING = {
    BASE_DELIVERY: 100,
    FAST_TIP_MAX: 40,       // Propina extra si se entrega con >50% de tiempo
    STREAK_BONUS: 20,       // Bono por cada entrega consecutiva
    EXPIRED_PENALTY: -40,   // Penalización cuando se agota el tiempo de un pedido
    WRONG_ORDER_PENALTY: -30
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Sazon;
  }
})(typeof window !== 'undefined' ? window : globalThis);
