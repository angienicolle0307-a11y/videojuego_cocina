(function () {
  const { TILE_SIZE } = window.Sazon;

  const BOX_CONFIG = {
    box_masa: { item: 'masa', label: 'MASA', emoji: '🫓', color: 0xf4dc9c },
    box_carne: { item: 'carne', label: 'CARNE', emoji: '🥩', color: 0xc94a4a },
    box_papa: { item: 'papa', label: 'PAPA', emoji: '🥔', color: 0xc9965b },
    box_aji: { item: 'aji', label: 'AJÍ', emoji: '🌶️', color: 0xe63946 }
  };

  /**
   * Representa una estación interactiva en la grilla de la cocina.
   */
  window.Sazon.Station = class Station {
  constructor(type, col, row, worldPos, scene) {
    this.type = type;
    this.col = col;
    this.row = row;
    this.worldPos = worldPos.clone();
    this.scene = scene;

    // Ítem actualmente apoyado sobre la estación (máx 1, salvo pilas especiales)
    this.item = null;
    // Pila extra para platos limpios o platos sucios
    this.plateStack = [];
    // Fuego activo sobre esta estación
    this.onFire = false;
    this.fireExtinguishProgress = 0;
    this.fireSpreadTimer = 0;

    this.mesh = new THREE.Group();
    this.mesh.position.copy(this.worldPos);

    this.highlightRing = null;
    this.oilMesh = null;

    this.buildMesh();
    this.scene.add(this.mesh);
  }

  get surfaceY() {
    return 0.92;
  }

  get boxConfig() {
    return BOX_CONFIG[this.type] || null;
  }

  setHighlighted(active) {
    if (this.highlightRing) {
      this.highlightRing.visible = active;
    }
  }

  /**
   * Coloca un FoodItem visualmente sobre la superficie de esta estación.
   */
  placeItem(foodItem) {
    this.item = foodItem;
    if (foodItem) {
      foodItem.mesh.position.set(this.worldPos.x, this.surfaceY, this.worldPos.z);
    }
  }

  removeItem() {
    const it = this.item;
    this.item = null;
    return it;
  }

  buildMesh() {
    const size = TILE_SIZE * 0.94;
    const mat = (color, roughness = 0.65) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.06 });

    // Base común de mueble
    const baseColor = this.type === 'delivery' ? 0xf4a261 : 0x8d5b3c;
    const topColor = this.type === 'plating' ? 0xfff3d6 : 0xf2dfc2;

    if (this.type !== 'trash') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(size, 0.84, size), mat(baseColor));
      body.position.y = 0.42;
      this.mesh.add(body);

      const top = new THREE.Mesh(new THREE.BoxGeometry(size + 0.04, 0.08, size + 0.04), mat(topColor, 0.4));
      top.position.y = 0.88;
      this.mesh.add(top);
    }

    // Detalles específicos por estación
    if (this.type === 'tabla') {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.05, 0.68), mat(0xd8a363, 0.7));
      board.position.set(0, 0.945, 0);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.08), mat(0xdcdcdc, 0.25));
      blade.position.set(0.22, 0.98, 0.16);
      blade.rotation.y = 0.4;
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), mat(0x3a2417));
      handle.position.set(0.38, 0.98, 0.22);
      handle.rotation.y = 0.4;
      this.mesh.add(board, blade, handle);
    } else if (this.type === 'paila') {
      // Fogón y paila honda colombiana con aceite
      const stoveTop = new THREE.Mesh(new THREE.BoxGeometry(size * 0.88, 0.06, size * 0.88), mat(0x2b2d42, 0.4));
      stoveTop.position.y = 0.93;
      const burner = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.04, 18),
        new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff3b00, emissiveIntensity: 0.6 })
      );
      burner.position.y = 0.96;

      const pailaOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.4, 0.24, 20),
        new THREE.MeshStandardMaterial({ color: 0x3b3f4a, roughness: 0.35, metalness: 0.65 })
      );
      pailaOuter.position.y = 1.08;

      this.oilMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.49, 0.49, 0.04, 18),
        new THREE.MeshStandardMaterial({ color: 0xf7b801, roughness: 0.15, emissive: 0x7a4f00, emissiveIntensity: 0.25 })
      );
      this.oilMesh.position.y = 1.16;

      this.mesh.add(stoveTop, burner, pailaOuter, this.oilMesh);
    } else if (this.boxConfig) {
      const cfg = this.boxConfig;
      const crate = new THREE.Mesh(new THREE.BoxGeometry(size * 0.84, 0.18, size * 0.84), mat(cfg.color, 0.55));
      crate.position.y = 0.98;
      this.mesh.add(crate);

      // Placa frontal con icono emoji
      const badge = this._createLabelSprite(cfg.emoji, cfg.label);
      badge.position.set(0, 1.38, 0);
      this.mesh.add(badge);
    } else if (this.type === 'delivery') {
      // Ventanilla de entrega con toldo y timbre
      const archL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), mat(0xc93b2b));
      archL.position.set(-0.62, 1.45, -0.58);
      const archR = archL.clone();
      archR.position.set(0.62, 1.45, -0.58);
      const header = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.26, 0.24), mat(0xffd13b));
      header.position.set(0, 2.0, -0.58);

      const bell = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xffd13b, metalness: 0.7, roughness: 0.2 })
      );
      bell.position.set(0.46, 0.96, 0.42);
      const badge = this._createLabelSprite('🛎️', 'ENTREGA');
      badge.position.set(0, 2.38, -0.55);
      this.mesh.add(archL, archR, header, bell, badge);
    } else if (this.type === 'sink') {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(size * 0.78, 0.14, size * 0.72), mat(0x98c1d9, 0.2));
      basin.position.y = 0.94;
      const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.34, 8), mat(0xdcdcdc, 0.25));
      faucet.position.set(0, 1.12, -0.42);
      const spout = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.24), mat(0xdcdcdc, 0.25));
      spout.position.set(0, 1.26, -0.32);
      this.mesh.add(basin, faucet, spout);
    } else if (this.type === 'dirty_return') {
      const matTray = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 0.95), mat(0x6c757d));
      matTray.position.y = 0.94;
      const badge = this._createLabelSprite('🧽', 'SUCIOS');
      badge.position.set(0, 1.38, 0);
      this.mesh.add(matTray, badge);
    } else if (this.type === 'trash') {
      const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.38, 0.86, 16), mat(0x2a9d8f, 0.55));
      bin.position.y = 0.43;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 8, 18), mat(0x1f7268));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.86;
      const badge = this._createLabelSprite('🗑️', 'BASURA');
      badge.position.set(0, 1.32, 0);
      this.mesh.add(bin, rim, badge);
    } else if (this.type === 'extinguisher_base') {
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.06, 16), mat(0xffd13b, 0.4));
      pad.position.y = 0.94;
      this.mesh.add(pad);
    }

    // Aro de resaltado cuando el jugador apunta a esta estación
    this.highlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.78, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd13b, side: THREE.DoubleSide })
    );
    this.highlightRing.rotation.x = -Math.PI / 2;
    this.highlightRing.position.y = 0.03;
    this.highlightRing.visible = false;
    this.mesh.add(this.highlightRing);

    this.mesh.traverse((child) => {
      if (child.isMesh && child !== this.highlightRing) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  _createLabelSprite(emoji, text) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(30, 22, 36, 0.82)';
    ctx.beginPath();
    ctx.roundRect(16, 16, 224, 96, 24);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffd13b';
    ctx.stroke();

    ctx.font = '46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 68, 66);

    ctx.fillStyle = '#fff8eb';
    ctx.font = 'bold 28px Nunito, sans-serif';
    ctx.fillText(text, 162, 66);

    const tex = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    sprite.scale.set(1.1, 0.55, 1);
    return sprite;
  }
  };
})();
