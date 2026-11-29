(function () {
  /**
   * Motor de audio procedural 100% Web Audio API (sin archivos externos).
   * Genera música original de jazz/swing con percusión colombiana
   * (contrabajo caminante, batería con escobillas, piano, trompeta con sordina,
   * guacharaca, tambora y maracas) y todos los efectos de sonido de la cocina.
   */
  window.Sazon = window.Sazon || {};

  window.Sazon.AudioEngine = class AudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.noiseBuffer = null;

      this.musicVolume = 0.65;
      this.sfxVolume = 0.8;
      this.muted = false;

      // Estados: 'menu' | 'normal' | 'rush' | 'last30' | 'stopped'
      this.mode = 'menu';
      this.isRunning = false;
      this.stepIndex = 0;
      this.nextNoteTime = 0;
      this.schedulerTimer = null;
      this.fryCooldown = 0;
      this.warningCooldown = 0;

      // Progresión original II-V-I-VI en Fa mayor (alegre y juguetona)
      this.chords = [
        { bass: [53, 57, 60, 58], notes: [65, 69, 72, 76] }, // Fmaj7
        { bass: [50, 53, 57, 55], notes: [62, 65, 69, 72] }, // Dm7
        { bass: [55, 58, 62, 60], notes: [67, 70, 74, 77] }, // Gm7
        { bass: [48, 52, 55, 58], notes: [60, 64, 67, 70] }  // C7
      ];

      // Melodía original en corcheas de swing (null = silencio)
      this.melodyPattern = [
        77, null, 76, 74, null, 72, 69, null,
        74, null, 72, 70, null, 69, 65, null,
        70, 74, null, 77, 76, null, 72, null,
        79, null, 76, 72, 70, null, 69, null
      ];
    }

    /**
     * Debe llamarse tras el primer clic o toque del usuario.
     */
    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.musicGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        this.noiseBuffer = this._createNoiseBuffer();
        this._applyVolumes();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }

      if (!this.isRunning && this.mode !== 'stopped') {
        this.startMusic(this.mode);
      }
    }

    setMusicVolume(val) {
      this.musicVolume = Math.max(0, Math.min(1, val));
      this._applyVolumes();
    }

    setSfxVolume(val) {
      this.sfxVolume = Math.max(0, Math.min(1, val));
      this._applyVolumes();
    }

    toggleMute() {
      this.muted = !this.muted;
      this._applyVolumes();
      return this.muted;
    }

    _applyVolumes() {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.03);
      this.musicGain.gain.setTargetAtTime(this.musicVolume, t, 0.04);
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, t, 0.04);
    }

    setMode(newMode) {
      if (this.mode === newMode) return;
      this.mode = newMode;
      if (newMode === 'stopped') {
        this.stopMusic();
      } else if (this.ctx && !this.isRunning) {
        this.startMusic(newMode);
      }
    }

    startMusic(mode = 'menu') {
      this.mode = mode;
      if (!this.ctx) return;
      if (this.isRunning) return;
      this.isRunning = true;
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.schedulerTimer = setInterval(() => this._schedule(), 25);
    }

    stopMusic() {
      this.isRunning = false;
      if (this.schedulerTimer) {
        clearInterval(this.schedulerTimer);
        this.schedulerTimer = null;
      }
    }

    _getBpm() {
      switch (this.mode) {
        case 'menu': return 92;
        case 'rush': return 150;
        case 'last30': return 142;
        case 'normal':
        default: return 120;
      }
    }

    _schedule() {
      if (!this.ctx || !this.isRunning) return;
      while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
        this._playStep(this.stepIndex, this.nextNoteTime);
        const bpm = this._getBpm();
        const eighth = 60 / bpm / 2;
        // Swing suave: corchea par un poco más larga, impar más corta
        const swingRatio = this.stepIndex % 2 === 0 ? 1.18 : 0.82;
        this.nextNoteTime += eighth * swingRatio;
        this.stepIndex = (this.stepIndex + 1) % 32;
      }
    }

    _playStep(step, time) {
      const chordIdx = Math.floor(step / 8) % this.chords.length;
      const chord = this.chords[chordIdx];
      const beatInBar = Math.floor((step % 8) / 2);
      const isDownbeat = step % 2 === 0;

      // 1. Contrabajo caminante en cada pulso (pasos pares)
      if (isDownbeat) {
        const bassMidi = chord.bass[beatInBar] - 12;
        this._playBass(this._midiToFreq(bassMidi), time, 0.28);
      }

      // 2. Piano jazz (acordes sincopados)
      if (step % 8 === 0 || step % 8 === 3 || step % 8 === 6) {
        const vel = this.mode === 'menu' ? 0.045 : 0.065;
        this._playPianoChord(chord.notes, time, 0.22, vel);
      }

      // 3. Batería con escobillas (ride swing)
      if (isDownbeat || step % 4 === 3) {
        this._playBrush(time, isDownbeat ? 0.055 : 0.035);
      }

      // 4. Percusión colombiana: tambora, guacharaca y maracas
      if (this.mode !== 'menu') {
        // Tambora en tiempos 1 y 3 (con más fuerza en últimos 30s / hora pico)
        if (step % 8 === 0 || step % 8 === 4) {
          const gain = this.mode === 'last30' || this.mode === 'rush' ? 0.22 : 0.13;
          this._playTambora(time, gain);
        }
        // Guacharaca en contratiempos
        if (step % 2 === 1) {
          this._playGuacharaca(time, this.mode === 'last30' ? 0.06 : 0.038);
        }
      }
      // Maracas suaves siempre
      if (step % 4 === 2) {
        this._playMaraca(time, 0.035);
      }

      // 5. Trompeta con sordina / clarinete (melodía juguetona)
      const melMidi = this.melodyPattern[step];
      if (melMidi && (this.mode !== 'menu' || step % 2 === 0)) {
        const gain = this.mode === 'menu' ? 0.04 : 0.065;
        this._playMutedHorn(this._midiToFreq(melMidi), time, 0.2, gain);
      }
    }

    // ==================== SÍNTESIS DE INSTRUMENTOS ====================
    _playBass(freq, time, dur) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.24, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(filter).connect(gain).connect(this.musicGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    _playPianoChord(midiNotes, time, dur, vol) {
      for (const m of midiNotes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(this._midiToFreq(m), time);
        gain.gain.setValueAtTime(0.001, time);
        gain.gain.linearRampToValueAtTime(vol, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
        osc.connect(gain).connect(this.musicGain);
        osc.start(time);
        osc.stop(time + dur + 0.02);
      }
    }

    _playMutedHorn(freq, time, dur, vol) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150, time);
      filter.Q.setValueAtTime(2.5, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(vol, time + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(filter).connect(gain).connect(this.musicGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    _playBrush(time, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(4200, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.08);
      src.connect(filter).connect(gain).connect(this.musicGain);
      src.start(time);
      src.stop(time + 0.09);
    }

    _playGuacharaca(time, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(3200, time);
      filter.Q.setValueAtTime(3.2, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
      src.connect(filter).connect(gain).connect(this.musicGain);
      src.start(time);
      src.stop(time + 0.06);
    }

    _playMaraca(time, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(6000, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      src.connect(filter).connect(gain).connect(this.musicGain);
      src.start(time);
      src.stop(time + 0.05);
    }

    _playTambora(time, vol) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, time);
      osc.frequency.exponentialRampToValueAtTime(52, time + 0.14);
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      osc.connect(gain).connect(this.musicGain);
      osc.start(time);
      osc.stop(time + 0.17);
    }

    // ==================== EFECTOS DE SONIDO (SFX) ====================
    playSfx(name) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;

      switch (name) {
        case 'chop':
        case 'knead': {
          this._sfxNoise(t, 0.05, 1400, 0.14);
          this._sfxTone(t, name === 'chop' ? 320 : 190, 110, 0.05, 'triangle', 0.12);
          break;
        }
        case 'wash': {
          this._sfxNoise(t, 0.1, 2200, 0.09);
          break;
        }
        case 'fry': {
          if (t < this.fryCooldown) return;
          this.fryCooldown = t + 0.32;
          this._sfxNoise(t, 0.18, 3600, 0.05);
          break;
        }
        case 'warning': {
          if (t < this.warningCooldown) return;
          this.warningCooldown = t + 0.65;
          this._sfxTone(t, 880, 880, 0.09, 'square', 0.09);
          this._sfxTone(t + 0.11, 1046, 1046, 0.09, 'square', 0.09);
          break;
        }
        case 'fire': {
          this._sfxTone(t, 520, 220, 0.35, 'sawtooth', 0.18);
          this._sfxNoise(t, 0.35, 900, 0.22);
          break;
        }
        case 'extinguisher': {
          this._sfxNoise(t, 0.09, 2800, 0.11);
          break;
        }
        case 'throw': {
          this._sfxTone(t, 280, 620, 0.14, 'sine', 0.15);
          break;
        }
        case 'grab': {
          this._sfxTone(t, 360, 480, 0.06, 'sine', 0.1);
          break;
        }
        case 'newOrder': {
          this._sfxTone(t, 660, 660, 0.08, 'triangle', 0.14);
          this._sfxTone(t + 0.09, 880, 880, 0.12, 'triangle', 0.14);
          break;
        }
        case 'deliverOk': {
          this._sfxTone(t, 523, 523, 0.09, 'triangle', 0.18);
          this._sfxTone(t + 0.09, 659, 659, 0.09, 'triangle', 0.18);
          this._sfxTone(t + 0.18, 784, 784, 0.18, 'triangle', 0.2);
          break;
        }
        case 'tip': {
          this._sfxTone(t + 0.22, 1046, 1318, 0.16, 'sine', 0.15);
          break;
        }
        case 'deliverWrong': {
          this._sfxTone(t, 260, 170, 0.28, 'sawtooth', 0.18);
          break;
        }
        case 'victory': {
          [523, 659, 784, 1046].forEach((f, idx) => {
            this._sfxTone(t + idx * 0.12, f, f, 0.2, 'triangle', 0.2);
          });
          break;
        }
        case 'defeat': {
          [392, 349, 311, 261].forEach((f, idx) => {
            this._sfxTone(t + idx * 0.16, f, f, 0.22, 'sawtooth', 0.14);
          });
          break;
        }
      }
    }

    _sfxTone(time, fStart, fEnd, dur, type, vol) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, time);
      if (fStart !== fEnd) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), time + dur);
      }
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }

    _sfxNoise(time, dur, freq, vol) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, time);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(filter).connect(gain).connect(this.sfxGain);
      src.start(time);
      src.stop(time + dur + 0.02);
    }

    _createNoiseBuffer() {
      const length = this.ctx.sampleRate * 1.0;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    _midiToFreq(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }
  };
})();
