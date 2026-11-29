(function () {
  const { TILE_SIZE } = window.Sazon;

  /**
   * Construye la ambientación de calle colombiana:
   * suelo de baldosas del puesto, acera, adoquines, toldo colorido, faroles,
   * materas y transeúntes caminando por la acera.
   */
  window.Sazon.StreetEnvironment = class StreetEnvironment {
  constructor(scene, cols, rows) {
    this.scene = scene;
    this.cols = cols;
    this.rows = rows;
    this.passersby = [];
    this.group = new THREE.Group();

    this.buildStreet();
    this.spawnPassersby();
    this.scene.add(this.group);
  }

  buildStreet() {
    const width = this.cols * TILE_SIZE;
    const depth = this.rows * TILE_SIZE;

    // Piso del puesto de comida (baldosas ajedrezadas cálidas)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const isEven = (r + c) % 2 === 0;
        const tile = new THREE.Mesh(
          new THREE.BoxGeometry(TILE_SIZE, 0.12, TILE_SIZE),
          new THREE.MeshStandardMaterial({
            color: isEven ? 0xf7e8c8 : 0xe9cf9f,
            roughness: 0.75
          })
        );
        tile.position.set(
          (c - this.cols / 2 + 0.5) * TILE_SIZE,
          -0.06,
          (r - this.rows / 2 + 0.5) * TILE_SIZE
        );
        tile.receiveShadow = true;
        this.group.add(tile);
      }
    }

    // Acera exterior alrededor del puesto
    const sidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(width + 14, 0.1, depth + 14),
      new THREE.MeshStandardMaterial({ color: 0x9e9589, roughness: 0.9 })
    );
    sidewalk.position.set(0, -0.14, 0);
    sidewalk.receiveShadow = true;
    this.group.add(sidewalk);

    // Calzada / calle adoquinada al fondo (-Z)
    const road = new THREE.Mesh(
      new THREE.BoxGeometry(width + 26, 0.08, 7),
      new THREE.MeshStandardMaterial({ color: 0x4b4e57, roughness: 0.92 })
    );
    road.position.set(0, -0.16, -depth / 2 - 5.8);
    road.receiveShadow = true;
    this.group.add(road);

    // Líneas amarillas de la calle
    for (let x = -12; x <= 12; x += 3.2) {
      const dash = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.02, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xffd13b, roughness: 0.6 })
      );
      dash.position.set(x, -0.11, -depth / 2 - 5.8);
      this.group.add(dash);
    }

    // Postes del toldo en las esquinas y franja de toldo en la parte trasera (sin tapar cámara)
    const halfW = width / 2 + 0.2;
    const halfD = depth / 2 + 0.2;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xd94e28, roughness: 0.5 });
    const corners = [
      [-halfW, -halfD],
      [halfW, -halfD],
      [-halfW, halfD],
      [halfW, halfD]
    ];
    for (const [cx, cz] of corners) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.1, 10), poleMat);
      pole.position.set(cx, 1.55, cz);
      pole.castShadow = true;
      this.group.add(pole);
    }

    // Toldo rayado colorido en el borde superior (-Z) para identidad callejera sin obstruir vista
    const stripeColors = [0xffd13b, 0x1f5fd6, 0xe63946, 0xfff8eb];
    const stripeCount = 12;
    const stripeW = (width + 0.8) / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(stripeW, 0.1, 1.35),
        new THREE.MeshStandardMaterial({ color: stripeColors[i % stripeColors.length], roughness: 0.6 })
      );
      stripe.position.set(
        -width / 2 - 0.4 + stripeW * (i + 0.5),
        2.95,
        -halfD - 0.15
      );
      stripe.rotation.x = 0.28;
      stripe.castShadow = true;
      this.group.add(stripe);
    }

    // Faroles callejeros y materas decorativas
    this._addStreetLamp(-halfW - 1.4, -halfD - 1.2);
    this._addStreetLamp(halfW + 1.4, -halfD - 1.2);
    this._addPlanter(-halfW - 1.1, halfD - 0.4);
    this._addPlanter(halfW + 1.1, halfD - 0.4);
  }

  _addStreetLamp(x, z) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.1, 3.6, 10),
      new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.4, metalness: 0.5 })
    );
    post.position.set(x, 1.8, z);
    post.castShadow = true;

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xffe599, emissive: 0xffb703, emissiveIntensity: 0.9 })
    );
    bulb.position.set(x, 3.65, z);

    this.group.add(post, bulb);
  }

  _addPlanter(x, z) {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.3, 0.55, 12),
      new THREE.MeshStandardMaterial({ color: 0xc86432, roughness: 0.8 })
    );
    pot.position.set(x, 0.28, z);
    pot.castShadow = true;

    const bush = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x2d9344, roughness: 0.75 })
    );
    bush.position.set(x, 0.75, z);
    bush.castShadow = true;

    this.group.add(pot, bush);
  }

  spawnPassersby() {
    const colors = [0x2ec4b6, 0xff9f1c, 0xe71d36, 0x8338ec, 0x3a86ff];
    const zBase = -(this.rows * TILE_SIZE) / 2 - 2.2;

    for (let i = 0; i < 4; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const person = this._createPedestrianMesh(colors[i % colors.length]);
      const startX = -11 + i * 6.5;
      person.position.set(startX, 0, zBase + (i % 2) * 0.7);
      person.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.group.add(person);

      this.passersby.push({
        mesh: person,
        dir,
        speed: 1.4 + (i % 3) * 0.35,
        phase: i * 1.3
      });
    }
  }

  _createPedestrianMesh(shirtColor) {
    const g = new THREE.Group();
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 4, 8), mat(shirtColor));
    body.position.y = 0.58;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), mat(0xe6aa7c));
    head.position.y = 1.08;
    g.add(body, head);

    g.traverse((c) => {
      if (c.isMesh) c.castShadow = true;
    });
    return g;
  }

  update(dt) {
    for (const p of this.passersby) {
      p.mesh.position.x += p.dir * p.speed * dt;
      p.phase += dt * 7;
      p.mesh.position.y = Math.abs(Math.sin(p.phase)) * 0.08;

      if (p.dir > 0 && p.mesh.position.x > 13) p.mesh.position.x = -13;
      if (p.dir < 0 && p.mesh.position.x < -13) p.mesh.position.x = 13;
    }
  }
  };
})();
