(function () {
  const { TIMINGS } = window.Sazon;

  /**
   * Gestiona incendios en estaciones, partículas de llamas,
   * propagación a estaciones cercanas y chorro del extintor.
   */
  window.Sazon.FireSystem = class FireSystem {
  constructor(scene, stations, onAlert) {
    this.scene = scene;
    this.stations = stations;
    this.onAlert = onAlert;
    this.flameGroups = new Map(); // station -> THREE.Group
    this.sprayParticles = [];
    this.sprayCooldown = 0;
  }

  ignite(station) {
    if (station.onFire) return;
    station.onFire = true;
    station.fireExtinguishProgress = 0;
    station.fireSpreadTimer = 0;

    const group = new THREE.Group();
    group.position.set(station.worldPos.x, station.surfaceY + 0.1, station.worldPos.z);

    const colors = [0xff4500, 0xff8c00, 0xffd13b];
    for (let i = 0; i < 6; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.55, 7),
        new THREE.MeshBasicMaterial({ color: colors[i % colors.length], transparent: true, opacity: 0.9 })
      );
      const angle = (i / 6) * Math.PI * 2;
      cone.position.set(Math.cos(angle) * 0.2, 0.22, Math.sin(angle) * 0.2);
      cone.userData.phase = i * 1.1;
      group.add(cone);
    }

    this.scene.add(group);
    this.flameGroups.set(station, group);

    if (this.onAlert) {
      this.onAlert('🔥 ¡Se encendió un fuego! Usa el extintor (G)');
    }
  }

  extinguish(station) {
    if (!station.onFire) return;
    station.onFire = false;
    station.fireExtinguishProgress = 0;
    station.fireSpreadTimer = 0;

    const group = this.flameGroups.get(station);
    if (group) {
      this.scene.remove(group);
      this.flameGroups.delete(station);
    }
  }

  spawnSpray(origin, dir, dt) {
    this.sprayCooldown -= dt;
    if (this.sprayCooldown > 0) return;
    this.sprayCooldown = 0.045;

    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.85 })
    );
    puff.position.copy(origin).addScaledVector(dir, 0.55);
    puff.position.y += 0.15;

    const vel = dir.clone().multiplyScalar(5.5);
    vel.x += (Math.random() - 0.5) * 1.1;
    vel.z += (Math.random() - 0.5) * 1.1;
    vel.y += (Math.random() - 0.3) * 0.6;

    this.scene.add(puff);
    this.sprayParticles.push({ mesh: puff, vel, life: 0.38 });
  }

  update(dt) {
    const now = performance.now() * 0.008;

    // Animar llamas y propagación
    for (const [station, group] of this.flameGroups.entries()) {
      for (const cone of group.children) {
        const s = 0.75 + Math.sin(now + cone.userData.phase) * 0.35;
        cone.scale.set(1, s, 1);
      }

      station.fireSpreadTimer += dt;
      if (station.fireSpreadTimer >= TIMINGS.FIRE_SPREAD_INTERVAL) {
        station.fireSpreadTimer = 0;
        this._spreadFrom(station);
      }
    }

    // Actualizar partículas del extintor
    for (let i = this.sprayParticles.length - 1; i >= 0; i--) {
      const p = this.sprayParticles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.multiplyScalar(1.04);
      p.mesh.material.opacity = Math.max(0, p.life / 0.38);

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.sprayParticles.splice(i, 1);
      }
    }
  }

  _spreadFrom(sourceStation) {
    // Buscar estaciones vecinas en la grilla (distancia Manhattan <= 1) que no estén en llamas
    const neighbors = this.stations.filter((st) => {
      if (st === sourceStation || st.onFire) return false;
      const dist = Math.abs(st.col - sourceStation.col) + Math.abs(st.row - sourceStation.row);
      return dist <= 1 && st.type !== 'sink' && st.type !== 'trash';
    });

    if (neighbors.length > 0) {
      const target = neighbors[Math.floor(Math.random() * neighbors.length)];
      this.ignite(target);
    }
  }

  clearAll() {
    for (const station of [...this.flameGroups.keys()]) {
      this.extinguish(station);
    }
    for (const p of this.sprayParticles) {
      this.scene.remove(p.mesh);
    }
    this.sprayParticles = [];
  }
  };
})();
