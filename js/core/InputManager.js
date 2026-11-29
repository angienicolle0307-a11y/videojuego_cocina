/**
 * Gestor de entradas de teclado (y preparado para controles táctiles en Fase 3).
 * Soporta movimiento (Flechas o WASD) y acciones (E, Q, G, L).
 */

window.Sazon = window.Sazon || {};

window.Sazon.InputManager = class InputManager {
  constructor() {
    this.keysDown = new Set();
    this.keysJustPressed = new Set();

    this._onKeyDown = (e) => {
      const code = e.code;
      // Evitar scroll con flechas o espacio
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keysDown.has(code)) {
        this.keysJustPressed.add(code);
      }
      this.keysDown.add(code);
    };

    this._onKeyUp = (e) => {
      this.keysDown.delete(e.code);
    };

    this._onBlur = () => {
      this.keysDown.clear();
      this.keysJustPressed.clear();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /**
   * Vector de movimiento normalizado en XZ según WASD o Flechas.
   */
  getMoveVector() {
    let x = 0;
    let z = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) z -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) z += 1;

    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isActionDown(code) {
    return this.keysDown.has(code);
  }

  wasActionJustPressed(code) {
    return this.keysJustPressed.has(code);
  }

  endFrame() {
    this.keysJustPressed.clear();
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }
}
