(function () {
  const { ITEMS, COOK_STATE } = window.Sazon;

  /**
   * Representa cualquier objeto manipulable en la cocina:
   * ingredientes, platos, comida cocinada/quemada y el extintor.
   */
  window.Sazon.FoodItem = class FoodItem {
  constructor(type, scene) {
    this.type = type;
    this.scene = scene;
    this.mesh = new THREE.Group();

    // Estado de preparación / cocción
    this.prepProgress = 0;
    this.cookElapsed = 0;
    this.cookState = COOK_STATE.RAW;

    // Datos exclusivos de platos
    this.plateData = type === 'plato' ? { main: null, aji: 0 } : null;

    // Estado de lanzamiento en el aire (tecla L)
    this.throwState = null;

    this.rebuildMesh();
    this.scene.add(this.mesh);
  }

  get def() {
    return ITEMS[this.type] || { id: this.type, name: this.type, emoji: '❓', color: 0xffffff };
  }

  setType(newType) {
    this.type = newType;
    this.prepProgress = 0;
    this.rebuildMesh();
  }

  /**
   * Reconstruye la geometría 3D caricaturesca según el tipo y contenido del plato.
   */
  rebuildMesh() {
    while (this.mesh.children.length > 0) {
      this.mesh.remove(this.mesh.children[0]);
    }

    const mat = (color, roughness = 0.55) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });

    switch (this.type) {
      case 'masa': {
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), mat(0xf4dc9c));
        ball.scale.set(1.1, 0.75, 1.1);
        ball.position.y = 0.16;
        this.mesh.add(ball);
        break;
      }
      case 'masa_lista': {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 18), mat(0xffe49e));
        disc.position.y = 0.04;
        this.mesh.add(disc);
        break;
      }
      case 'carne': {
        const group = new THREE.Group();
        const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), mat(0xb83b3b));
        base.scale.set(1.2, 0.7, 1.0);
        base.position.y = 0.12;
        const speck = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mat(0xf0b8b8));
        speck.position.set(0.08, 0.18, 0.05);
        group.add(base, speck);
        this.mesh.add(group);
        break;
      }
      case 'papa': {
        const potato = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), mat(0xc9965b, 0.75));
        potato.scale.set(1.25, 0.85, 0.9);
        potato.position.y = 0.16;
        this.mesh.add(potato);
        break;
      }
      case 'papa_picada': {
        for (let i = 0; i < 4; i++) {
          const cube = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), mat(0xf5d77f));
          const angle = (i / 4) * Math.PI * 2;
          cube.position.set(Math.cos(angle) * 0.11, 0.08 + (i % 2) * 0.06, Math.sin(angle) * 0.11);
          cube.rotation.y = i * 0.6;
          this.mesh.add(cube);
        }
        break;
      }
      case 'aji': {
        const chili = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 10), mat(0xe63946, 0.35));
        chili.rotation.z = Math.PI * 0.42;
        chili.position.y = 0.12;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.1, 8), mat(0x2d8a3e));
        stem.rotation.z = Math.PI * 0.42;
        stem.position.set(-0.18, 0.15, 0);
        this.mesh.add(chili, stem);
        break;
      }
      case 'aji_picado': {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.12, 14), mat(0xfaf3e0));
        bowl.position.y = 0.06;
        const sauce = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14), mat(0xd92638, 0.3));
        sauce.position.y = 0.11;
        this.mesh.add(bowl, sauce);
        break;
      }
      case 'empanada_carne_cruda':
      case 'empanada_papa_cruda':
      case 'empanada_carne_frita':
      case 'empanada_papa_frita': {
        const isFried = this.type.endsWith('_frita');
        const color = isFried
          ? (this.type.includes('carne') ? 0xd9822b : 0xe59d38)
          : 0xf7df9c;
        const halfMoon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, 0.12, 16, 1, false, 0, Math.PI),
          mat(color, isFried ? 0.45 : 0.65)
        );
        halfMoon.rotation.x = Math.PI / 2;
        halfMoon.rotation.z = Math.PI / 2;
        halfMoon.position.y = 0.1;
        this.mesh.add(halfMoon);
        break;
      }
      case 'papa_rellena_cruda':
      case 'papa_rellena_frita': {
        const isFried = this.type.endsWith('_frita');
        const color = isFried ? 0xb86b24 : 0xddb26f;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), mat(color, isFried ? 0.5 : 0.7));
        ball.scale.set(1.15, 0.9, 1.0);
        ball.position.y = 0.18;
        this.mesh.add(ball);
        break;
      }
      case 'quemado': {
        const lump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.21, 0), mat(0x262120, 0.95));
        lump.scale.set(1.1, 0.7, 1.0);
        lump.position.y = 0.13;
        this.mesh.add(lump);
        break;
      }
      case 'plato':
      case 'plato_sucio': {
        const isDirty = this.type === 'plato_sucio';
        const plateColor = isDirty ? 0xb8ad98 : 0xffffff;
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.06, 20), mat(plateColor, 0.25));
        rim.position.y = 0.03;
        this.mesh.add(rim);

        if (isDirty) {
          const stain = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), mat(0x7a5c3e, 0.9));
          stain.rotation.x = -Math.PI / 2;
          stain.position.set(0.05, 0.065, -0.03);
          this.mesh.add(stain);
        } else if (this.plateData) {
          // Mostrar contenido emplatado
          if (this.plateData.main) {
            const isPapa = this.plateData.main === 'papa_rellena';
            const mainColor = isPapa ? 0xb86b24 : 0xd9822b;
            const mainMesh = isPapa
              ? new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), mat(mainColor))
              : new THREE.Mesh(
                  new THREE.CylinderGeometry(0.2, 0.2, 0.1, 14, 1, false, 0, Math.PI),
                  mat(mainColor)
                );
            if (!isPapa) {
              mainMesh.rotation.x = Math.PI / 2;
              mainMesh.rotation.z = Math.PI / 2;
              mainMesh.position.set(-0.04, 0.12, 0);
            } else {
              mainMesh.position.set(-0.04, 0.18, 0);
            }
            this.mesh.add(mainMesh);
          }
          // Mostrar tacita(s) de ají si tiene
          for (let i = 0; i < this.plateData.aji; i++) {
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.06, 10), mat(0xfff5e4));
            cup.position.set(0.17, 0.09, -0.1 + i * 0.18);
            const salsa = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 10), mat(0xd92638));
            salsa.position.set(0.17, 0.12, -0.1 + i * 0.18);
            this.mesh.add(cup, salsa);
          }
        }
        break;
      }
      case 'extintor': {
        const tank = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.48, 14),
          new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.3, metalness: 0.25 })
        );
        tank.position.y = 0.24;
        const neck = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.06, 0.1, 10),
          mat(0x222222, 0.4)
        );
        neck.position.y = 0.52;
        const nozzle = new THREE.Mesh(
          new THREE.ConeGeometry(0.05, 0.16, 8),
          mat(0x111111, 0.5)
        );
        nozzle.rotation.z = -Math.PI / 2.2;
        nozzle.position.set(0.14, 0.48, 0);
        this.mesh.add(tank, neck, nozzle);
        break;
      }
      default: {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), mat(this.def.color));
        box.position.y = 0.125;
        this.mesh.add(box);
      }
    }

    this.mesh.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  /**
   * Inicia un lanzamiento parabólico hacia un punto objetivo.
   */
  startThrow(startPos, targetPos, duration, onLand) {
    this.throwState = {
      start: startPos.clone(),
      target: targetPos.clone(),
      elapsed: 0,
      duration,
      onLand
    };
  }

  updateThrow(dt) {
    if (!this.throwState) return false;
    const tState = this.throwState;
    tState.elapsed += dt;
    const t = Math.min(1, tState.elapsed / tState.duration);

    this.mesh.position.lerpVectors(tState.start, tState.target, t);
    // Arco parabólico
    const arcHeight = Math.sin(t * Math.PI) * 1.15;
    this.mesh.position.y += arcHeight;
    this.mesh.rotation.y += dt * 7;

    if (t >= 1) {
      const cb = tState.onLand;
      this.throwState = null;
      this.mesh.rotation.y = 0;
      if (cb) cb(this);
    }
    return true;
  }

  dispose() {
    this.scene.remove(this.mesh);
  }
  };
})();
