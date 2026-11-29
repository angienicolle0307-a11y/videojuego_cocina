/**
 * Configuración de niveles.
 * Compatible con navegador (window.Sazon) y Node.js (module.exports).
 */
(function (root) {
  const Sazon = (root.Sazon = root.Sazon || {});
  const recipesModule = typeof require !== 'undefined' ? require('./recipes.js') : Sazon;

  Sazon.LEVELS = {
    1: {
      id: 1,
      name: 'Nivel 1: Fritanga de Esquina',
      durationSeconds: 180, // 3 minutos de turno
      starThresholds: [250, 500, 800],
      maxActiveOrders: 4,
      orderInterval: 11, // segundos entre pedidos nuevos
      recipes: recipesModule.LEVEL_1_RECIPES,
      variations: recipesModule.LEVEL_1_VARIATIONS,
    spawn: { col: 4.5, row: 3.5 },
    // Grilla 10 columnas x 6 filas
    // Tipos: '.' suelo, 'meson', 'tabla', 'paila', 'plating', 'delivery',
    // 'sink', 'dirty_return', 'trash', 'extinguisher_base',
    // 'box_masa', 'box_carne', 'box_papa', 'box_aji'
    grid: [
      ['extinguisher_base', 'box_masa', 'box_carne', 'tabla', 'tabla', 'box_papa', 'box_aji', 'plating', 'plating', 'delivery'],
      ['meson',             '.',        '.',         '.',     '.',     '.',        '.',       '.',       '.',       'meson'],
      ['paila',             '.',        '.',         'meson', 'meson', '.',        '.',       '.',       '.',       'sink'],
      ['paila',             '.',        '.',         '.',     '.',     '.',        '.',       '.',       '.',       'dirty_return'],
      ['meson',             '.',        '.',         '.',     '.',     '.',        '.',       '.',       '.',       'trash'],
      ['meson',             'meson',    'meson',     'meson', 'meson', 'meson',    'meson',   'meson',   'meson',   'meson']
    ]
  }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Sazon;
  }
})(typeof window !== 'undefined' ? window : globalThis);
