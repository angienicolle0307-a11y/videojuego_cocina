/**
 * Definición declarativa de ingredientes, transformaciones, combinaciones y recetas.
 * Compatible con navegador (window.Sazon) y Node.js (module.exports).
 */
(function (root) {
  const Sazon = (root.Sazon = root.Sazon || {});

  Sazon.ITEMS = {
  // Ingredientes crudos
  masa: {
    id: 'masa',
    name: 'Masa cruda',
    emoji: '🫓',
    color: 0xf4dc9c,
    prepInto: 'masa_lista',
    prepVerb: 'Amasando'
  },
  carne: {
    id: 'carne',
    name: 'Carne molida',
    emoji: '🥩',
    color: 0xb83b3b
  },
  papa: {
    id: 'papa',
    name: 'Papa',
    emoji: '🥔',
    color: 0xc9965b,
    prepInto: 'papa_picada',
    prepVerb: 'Picando'
  },
  aji: {
    id: 'aji',
    name: 'Ají fresco',
    emoji: '🌶️',
    color: 0xe63946,
    prepInto: 'aji_picado',
    prepVerb: 'Picando'
  },

  // Ingredientes preparados (con Q)
  masa_lista: {
    id: 'masa_lista',
    name: 'Masa amasada',
    emoji: '🥟',
    color: 0xffe49e
  },
  papa_picada: {
    id: 'papa_picada',
    name: 'Papa picada',
    emoji: '🥔',
    color: 0xf2d179
  },
  aji_picado: {
    id: 'aji_picado',
    name: 'Ají picado',
    emoji: '🌶️',
    color: 0xd92638
  },

  // Armados crudos (listos para freír en paila)
  empanada_carne_cruda: {
    id: 'empanada_carne_cruda',
    name: 'Empanada de carne (cruda)',
    emoji: '🥟',
    color: 0xf7db8d,
    fryInto: 'empanada_carne_frita'
  },
  empanada_papa_cruda: {
    id: 'empanada_papa_cruda',
    name: 'Empanada de papa (cruda)',
    emoji: '🥟',
    color: 0xf9e29c,
    fryInto: 'empanada_papa_frita'
  },
  papa_rellena_cruda: {
    id: 'papa_rellena_cruda',
    name: 'Papa rellena (cruda)',
    emoji: '🥔',
    color: 0xddb26f,
    fryInto: 'papa_rellena_frita'
  },

  // Fritos listos para emplatar
  empanada_carne_frita: {
    id: 'empanada_carne_frita',
    name: 'Empanada de carne',
    emoji: '🥟',
    color: 0xd9822b,
    plateMain: 'empanada_carne'
  },
  empanada_papa_frita: {
    id: 'empanada_papa_frita',
    name: 'Empanada de papa',
    emoji: '🥟',
    color: 0xe09636,
    plateMain: 'empanada_papa'
  },
  papa_rellena_frita: {
    id: 'papa_rellena_frita',
    name: 'Papa rellena',
    emoji: '🧆',
    color: 0xb86b24,
    plateMain: 'papa_rellena'
  },

  // Comida quemada
  quemado: {
    id: 'quemado',
    name: 'Comida quemada',
    emoji: '💨',
    color: 0x262120
  },

  // Utensilios y especiales
  plato: {
    id: 'plato',
    name: 'Plato',
    emoji: '🍽️',
    color: 0xffffff
  },
  plato_sucio: {
    id: 'plato_sucio',
    name: 'Plato sucio',
    emoji: '🍽️',
    color: 0xb8ad98
  },
  extintor: {
    id: 'extintor',
    name: 'Extintor',
    emoji: '🧯',
    color: 0xd62828
  }
};

/**
 * Reglas de combinación simétricas entre dos ítems en mesón/tabla.
 */
const COMBINATIONS = [
  { a: 'masa_lista', b: 'carne', result: 'empanada_carne_cruda' },
  { a: 'masa_lista', b: 'papa_picada', result: 'empanada_papa_cruda' },
  { a: 'papa_picada', b: 'carne', result: 'papa_rellena_cruda' }
];

  Sazon.tryCombineItems = function tryCombineItems(idA, idB) {
    for (const rule of COMBINATIONS) {
      if ((rule.a === idA && rule.b === idB) || (rule.a === idB && rule.b === idA)) {
        return rule.result;
      }
    }
    return null;
  };

  /**
   * Recetas disponibles para generar pedidos en el Nivel 1.
   */
  Sazon.LEVEL_1_RECIPES = [
  {
    id: 'empanada_carne',
    name: 'Empanada de Carne',
    emoji: '🥟',
    main: 'empanada_carne',
    steps: [
      { emoji: '🫓', label: 'Masa' },
      { emoji: '🥩', label: 'Carne' },
      { emoji: '🍳', label: 'Freír' },
      { emoji: '🌶️', label: 'Ají' }
    ],
    duration: 55
  },
  {
    id: 'empanada_papa',
    name: 'Empanada de Papa',
    emoji: '🥟',
    main: 'empanada_papa',
    steps: [
      { emoji: '🫓', label: 'Masa' },
      { emoji: '🥔', label: 'Papa' },
      { emoji: '🍳', label: 'Freír' },
      { emoji: '🌶️', label: 'Ají' }
    ],
    duration: 58
  },
  {
    id: 'papa_rellena',
    name: 'Papa Rellena',
    emoji: '🧆',
    main: 'papa_rellena',
    steps: [
      { emoji: '🥔', label: 'Papa' },
      { emoji: '🥩', label: 'Carne' },
      { emoji: '🍳', label: 'Freír' },
      { emoji: '🌶️', label: 'Ají' }
    ],
    duration: 60
  }
];

/**
 * Variaciones personalizadas para Nivel 1.
 */
  Sazon.LEVEL_1_VARIATIONS = [
    { id: 'normal', label: null, requiredAji: 1, style: 'normal', weight: 6 },
    { id: 'extra_aji', label: '🌶️ Bastante ají (x2)', requiredAji: 2, style: 'extra', weight: 2 },
    { id: 'sin_aji', label: '🚫 Sin ají', requiredAji: 0, style: 'none', weight: 2 }
  ];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Sazon;
  }
})(typeof window !== 'undefined' ? window : globalThis);
