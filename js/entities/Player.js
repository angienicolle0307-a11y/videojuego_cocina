(function () {
  const { PLAYER_RADIUS, PLAYER_SPEED, TILE_SIZE } = window.Sazon;

  /**
   * Personaje cocinero caricaturesco original.
   * Controla movimiento, colisiones suaves contra estaciones, animaciones y objeto en mano.
   */
  window.Sazon.Player = class Player {
  constructor(scene, spawnPos, color = 0xff6b35) {
    this.scene = scene;
    this.color = color;
    this.heldItem = null;
    this.facingAngle = 0; // radianes (0 = +Z hacia cámara)
    this.walkPhase = 0;
    this.isWorking = false; // true mientras pica, amasa o lava con Q

    this.mesh = new THREE.Group();
    this.mesh.position.copy(spawnPos);

    this.leftLeg = null;
    this.rightLeg = null;
    this.leftArm = null;
    this.rightArm = null;
    this.holdAnchor = new THREE.Object3D();
    this.holdAnchor.position.set(0, 0.95, 0.56);

    this.buildMesh();
    this.mesh.add(this.holdAnchor);
    this.scene.add(this.mesh);
  }

  buildMesh() {
    const mat = (color, roughness = 0.6) =>
      new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });

    // Sombra/aro en el suelo para ubicar fácilmente al jugador
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.44, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd13b, side: THREE.DoubleSide })
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.02;
    this.mesh.add(baseRing);

    // Piernas
    const legGeo = new THREE.CapsuleGeometry(0.11, 0.22, 4, 8);
    this.leftLeg = new THREE.Mesh(legGeo, mat(0x2b2d42));
    this.leftLeg.position.set(-0.14, 0.22, 0);
    this.rightLeg = new THREE.Mesh(legGeo, mat(0x2b2d42));
    this.rightLeg.position.set(0.14, 0.22, 0);
    this.mesh.add(this.leftLeg, this.rightLeg);

    // Torso con camisa y delantal
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.58, 14), mat(this.color));
    torso.position.y = 0.66;
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.48, 0.14), mat(0xfff8eb));
    apron.position.set(0, 0.62, 0.24);
    // Pañoleta tricolor sutil en el cuello
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.05, 8, 14), mat(0xffd13b));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.94;
    this.mesh.add(torso, apron, scarf);

    // Cabeza caricaturesca
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), mat(0xf3b88b, 0.7));
    head.position.y = 1.22;
    this.mesh.add(head);

    // Ojos expresivos mirando hacia +Z
    const eyeGeo = new THREE.SphereGeometry(0.045, 8, 8);
    const eyeMat = mat(0x1e1624, 0.2);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.1, 1.25, 0.25);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.1, 1.25, 0.25);
    this.mesh.add(eyeL, eyeR);

    // Gorro de chef colorido
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.14, 14), mat(0xffffff));
    hatBand.position.y = 1.46;
    const hatPuff = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), mat(0xffffff));
    hatPuff.scale.set(1.05, 0.75, 1.05);
    hatPuff.position.y = 1.62;
    this.mesh.add(hatBand, hatPuff);

    // Brazos
    const armGeo = new THREE.CapsuleGeometry(0.085, 0.26, 4, 8);
    this.leftArm = new THREE.Mesh(armGeo, mat(0xf3b88b));
    this.leftArm.position.set(-0.34, 0.72, 0.05);
    this.rightArm = new THREE.Mesh(armGeo, mat(0xf3b88b));
    this.rightArm.position.set(0.34, 0.72, 0.05);
    this.mesh.add(this.leftArm, this.rightArm);

    this.mesh.traverse((child) => {
      if (child.isMesh && child !== baseRing) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  getPosition() {
    return this.mesh.position;
  }

  getForwardDir() {
    return new THREE.Vector3(Math.sin(this.facingAngle), 0, Math.cos(this.facingAngle));
  }

  pickUp(foodItem) {
    this.heldItem = foodItem;
  }

  dropHeld() {
    const item = this.heldItem;
    this.heldItem = null;
    return item;
  }

  update(dt, moveVec, stations, bounds) {
    const moving = moveVec.x !== 0 || moveVec.z !== 0;

    if (moving) {
      const nextX = this.mesh.position.x + moveVec.x * PLAYER_SPEED * dt;
      const nextZ = this.mesh.position.z + moveVec.z * PLAYER_SPEED * dt;

      // Resolver colisión en X y Z por separado para deslizarse suave
      this.mesh.position.x = nextX;
      this._resolveCollisions(stations, bounds);

      this.mesh.position.z = nextZ;
      this._resolveCollisions(stations, bounds);

      // Rotación suave hacia la dirección de movimiento
      const targetAngle = Math.atan2(moveVec.x, moveVec.z);
      let diff = targetAngle - this.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingAngle += diff * Math.min(1, dt * 14);
      this.mesh.rotation.y = this.facingAngle;

      this.walkPhase += dt * 13;
      const swing = Math.sin(this.walkPhase) * 0.45;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
    } else {
      this.leftLeg.rotation.x *= 0.8;
      this.rightLeg.rotation.x *= 0.8;
    }

    // Animación de brazos (sosteniendo objeto o picando/amasando)
    if (this.isWorking) {
      const chop = Math.sin(performance.now() * 0.022) * 0.5 - 0.6;
      this.leftArm.rotation.x = chop;
      this.rightArm.rotation.x = -chop - 1.1;
    } else if (this.heldItem) {
      this.leftArm.rotation.x = -1.15;
      this.rightArm.rotation.x = -1.15;
    } else {
      const armSwing = moving ? Math.sin(this.walkPhase) * 0.35 : 0;
      this.leftArm.rotation.x = -armSwing;
      this.rightArm.rotation.x = armSwing;
    }

    // Actualizar posición mundial del objeto cargado
    if (this.heldItem) {
      const worldHoldPos = new THREE.Vector3();
      this.holdAnchor.getWorldPosition(worldHoldPos);
      this.heldItem.mesh.position.copy(worldHoldPos);
    }
  }

  _resolveCollisions(stations, bounds) {
    // Límites exteriores del puesto
    this.mesh.position.x = THREE.MathUtils.clamp(
      this.mesh.position.x,
      bounds.minX + PLAYER_RADIUS,
      bounds.maxX - PLAYER_RADIUS
    );
    this.mesh.position.z = THREE.MathUtils.clamp(
      this.mesh.position.z,
      bounds.minZ + PLAYER_RADIUS,
      bounds.maxZ - PLAYER_RADIUS
    );

    const half = TILE_SIZE * 0.48;
    for (const st of stations) {
      const dx = this.mesh.position.x - st.worldPos.x;
      const dz = this.mesh.position.z - st.worldPos.z;
      const clampedX = THREE.MathUtils.clamp(dx, -half, half);
      const clampedZ = THREE.MathUtils.clamp(dz, -half, half);
      const distX = dx - clampedX;
      const distZ = dz - clampedZ;
      const distSq = distX * distX + distZ * distZ;

      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        const dist = Math.sqrt(distSq) || 0.0001;
        const overlap = PLAYER_RADIUS - dist;
        this.mesh.position.x += (distX / dist) * overlap;
        this.mesh.position.z += (distZ / dist) * overlap;
      }
    }
  }
  };
})();
