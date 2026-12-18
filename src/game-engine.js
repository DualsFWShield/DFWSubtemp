import { LANE_WIDTH } from './renderer3d.js';
import { TrackGenerator } from './track-generator.js';
import { clamp, lerp } from './math3d.js';

const GRAVITY = -36;
const BASE_JUMP_VEL = 13.8;
const SUPER_JUMP_VEL = 16.6;
const FAST_DROP_VEL = -34;
const TRAIN_TOP_Y = 2.85;
const JETPACK_FLY_Y = 4.9;
const MAX_PLAYER_Y_CEILING = 7.4;
const MAX_PLAYER_Y_OPEN = 8.2;
const BASE_SPEED = 16.5;
const MAX_SPEED = 46.0;
const SPEED_RAMP_DIST = 1800;
const RECORD_CHASE_MIN_TARGET = 200;

const COACH_STEPS = [
  { id: 'lane', text: 'Glisse \u2190 / \u2192 (ou fl\u00e8ches) pour changer de voie', done: 'Changement de voie r\u00e9ussi !' },
  { id: 'coin', text: 'Attrape les pi\u00e8ces pour remplir ta Relique', done: 'Pi\u00e8ces attrap\u00e9es !' },
  { id: 'jump', text: 'Glisse \u2191 (ou fl\u00e8che haut) pour sauter les barri\u00e8res basses', done: 'Saut r\u00e9ussi !' },
  { id: 'roll', text: 'Glisse \u2193 (ou fl\u00e8che bas) pour glisser sous les barri\u00e8res hautes', done: 'Roulade r\u00e9ussie !' },
  { id: 'turn', text: 'Aux carrefours, glisse \u00e0 gauche ou \u00e0 droite pour tourner', done: 'Virage r\u00e9ussi !' },
  { id: 'board', text: 'Double-tap (ou Espace) pour d\u00e9ployer un Hoverboard', done: 'Hoverboard d\u00e9ploy\u00e9 !' },
  { id: 'fever', text: 'Relique \u00e0 100 % : d\u00e9clenche un Fi\u00e8vre et gagne un Hoverboard', done: 'Fi\u00e8vre Relique d\u00e9clench\u00e9e !' }
];

export class GameEngine {
  constructor({ gameData, store, audio, haptics, renderer, onStateChange, onEvent }) {
    this.gameData = gameData;
    this.store = store;
    this.audio = audio;
    this.haptics = haptics;
    this.renderer = renderer;
    this.onStateChange = onStateChange;
    this.onEvent = onEvent;

    this.biomes = gameData.biomes;
    this.track = new TrackGenerator(this.biomes);

    this.state = 'menu';
    this.shopPreview = false;
    this.previewRunnerId = null;
    this.previewBoardId = null;
    this.shopFocus = 'runners';
    this.lastDz = 0;
    this.hitStopTimer = 0;
    this.crashTimer = 0;
    this.time = 0;
    this.runAnim = 0;
    this.speed = BASE_SPEED;
    this.speedRatio = 0;
    this.difficultyTier = 0;
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.gems = 0;
    this.coinStreak = 0;
    this.coinStreakTimer = 0;
    this.perfectTurns = 0;
    this.nearMissCombo = 0;
    this.bestNearMissCombo = 0;
    this.nearMissTimer = 0;
    this.relicGauge = 0;

    this.biomeIndex = 0;
    this.visitedBiomes = new Set([this.biomes[0].id]);
    this.worldHeading = 0;
    this.cameraTurnYaw = 0;
    this.cameraRoll = 0;
    this.cameraShake = 0;
    this.fovKick = 0;
    this.rearBranch = null;
    this.shockwaves = [];

    this.player = {
      lane: 0,
      prevLane: 0,
      safeLane: 0,
      x: 0,
      vx: 0,
      y: 0,
      vy: 0,
      groundY: 0,
      groundSlopePitch: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      rollTimer: 0,
      invulnTimer: 0,
      landSquash: 0
    };

    this.pendingTurnDir = 0;
    this.pendingTurnTimer = 0;

    this.magnetTimer = 0;
    this.jetpackTimer = 0;
    this.sneakersTimer = 0;
    this.multiplierTimer = 0;
    this.hoverboardTimer = 0;

    this.stumbleTimer = 0;
    this.wardenDist = 3.2;
    this.wardenIntroTimer = 2.6;
    this.wardenX = -1.15;
    this.wardenY = 0;
    this.wardenStepTimer = 0;
    this.lastReviveSec = 0;
    this.stepTimer = 0;
    this.hitStopTimer = 0;
    this.crashTimer = 0;

    this.reviveCount = 0;
    this.reviveTimer = 0;
    this.lastDeathReason = '';
    this.isNewRecord = false;
    this.previousBestScore = store.state.records.bestScore || 0;
    this.recordTarget = 0;
    this.recordTeased = false;
    this.recordBeaten = false;
    this._coachHint = null;

    this.runStats = this._emptyRunStats();
    this.totalDeltas = this._emptyTotalDeltas();
    this.passedObstacles = new Set();

    this.track.reset(0);
  }

  _emptyRunStats() {
    return { runCoins: 0, runDistance: 0, runScore: 0, biomesVisited: 1 };
  }

  _emptyTotalDeltas() {
    return {
      perfectTurns: 0,
      trainLands: 0,
      nearMisses: 0,
      boardsUsed: 0,
      rollsUnder: 0,
      gemsCollected: 0,
      powerupsPicked: 0,
      turnsTaken: 0,
      fastDrops: 0,
      feversTriggered: 0,
      totalCoinsCollected: 0
    };
  }

  get currentBiome() {
    return this.biomes[this.biomeIndex] || this.biomes[0];
  }

  get currentRunner() {
    return this.store.getEquippedRunner();
  }

  get currentBoard() {
    return this.store.getEquippedBoard();
  }

  get effectiveMultiplier() {
    const base = this.store.state.multiplierLevel || 1;
    return this.multiplierTimer > 0 ? base * 2 : base;
  }

  setShopPreview(active, runnerId = null, boardId = null, shopFocus = 'runners') {
    this.shopPreview = Boolean(active);
    this.previewRunnerId = active ? runnerId : null;
    this.previewBoardId = active ? boardId : null;
    this.shopFocus = active ? shopFocus : 'runners';
  }

  _spawnShockwave(x = this.player.x, y = this.player.y + 0.5, z = 0) {
    this.shockwaves.push({ x, y, z, life: 0.55, maxLife: 0.55 });
  }

  startRun() {
    this.audio.unlock();
    this.shopPreview = false;
    this.state = 'playing';
    this.speed = BASE_SPEED;
    this.speedRatio = 0;
    this.difficultyTier = 0;
    this.distance = 0;
    this.score = 0;
    this.coins = 0;
    this.gems = 0;
    this.coinStreak = 0;
    this.perfectTurns = 0;
    this.nearMissCombo = 0;
    this.bestNearMissCombo = 0;
    this.relicGauge = 0;
    this.reviveCount = 0;
    this.isNewRecord = false;
    this.previousBestScore = this.store.state.records.bestScore || 0;
    this.recordTarget = this.previousBestScore;
    this.recordTeased = false;
    this.recordBeaten = false;
    this._coachHint = null;
    this.store.beginTutorialRun();
    this._syncCoachHint(true);
    this.biomeIndex = 0;
    this.visitedBiomes = new Set([this.biomes[0].id]);
    this.worldHeading = 0;
    this.cameraTurnYaw = 0;
    this.cameraRoll = 0;
    this.cameraShake = 0;
    this.fovKick = 0;
    this.rearBranch = null;
    this.shockwaves = [];

    this.player = {
      lane: 0,
      prevLane: 0,
      safeLane: 0,
      x: 0,
      vx: 0,
      y: 0,
      vy: 0,
      groundY: 0,
      groundSlopePitch: 0,
      grounded: true,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      rollTimer: 0,
      invulnTimer: 0,
      landSquash: 0
    };

    this.pendingTurnDir = 0;
    this.pendingTurnTimer = 0;

    this.magnetTimer = 0;
    this.jetpackTimer = 0;
    this.sneakersTimer = 0;
    this.multiplierTimer = 0;
    this.hoverboardTimer = 0;

    this.stumbleTimer = 0;
    this.wardenDist = 3.2;
    this.wardenIntroTimer = 3.0;
    this.wardenX = -1.15;
    this.wardenY = 0;
    this.wardenStepTimer = 0;
    this.lastReviveSec = 0;
    this.stepTimer = 0;
    this.hitStopTimer = 0;
    this.crashTimer = 0;

    this.runStats = this._emptyRunStats();
    this.totalDeltas = this._emptyTotalDeltas();
    this.passedObstacles.clear();

    this.track.reset(0);
    this.store.resetRunMissions();
    this.audio.playWardenGrowl();

    if (this.currentRunner?.bonuses?.freeShield) {
      this.hoverboardTimer = 8.0;
      this.emitPopup('BOUCLIER AEGIS ACTIF !', 'accent');
    }

    this.onStateChange?.(this.state);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.onStateChange?.(this.state);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.onStateChange?.(this.state);
    }
  }

  returnToMenu() {
    this.state = 'menu';
    this.shopPreview = false;
    this.previewRunnerId = null;
    this.previewBoardId = null;
    this.shopFocus = 'runners';
    this.lastDz = 0;
    this.hitStopTimer = 0;
    this.crashTimer = 0;
    this.biomeIndex = 0;
    this.player.x = 0;
    this.player.y = 0;
    this.player.lane = 0;
    this.player.prevLane = 0;
    this.player.safeLane = 0;
    this.player.groundSlopePitch = 0;
    this.cameraTurnYaw = 0;
    this.cameraRoll = 0;
    this.fovKick = 0;
    this.speed = BASE_SPEED;
    this.speedRatio = 0;
    this.difficultyTier = 0;
    this.hoverboardTimer = 0;
    this.jetpackTimer = 0;
    this.wardenDist = 2.3;
    this.shockwaves = [];
    this.track.reset(0);
    this.onStateChange?.(this.state);
  }

  getReviveGemCost() {
    return Math.pow(2, this.reviveCount);
  }

  reviveWithGems() {
    if (this.state !== 'revive') return false;
    const cost = this.getReviveGemCost();
    if (this.store.state.gems < cost) return false;
    this.store.state.gems -= cost;
    this.store.save();

    this.reviveCount += 1;
    this.state = 'playing';
    this.player.y = 0.2;
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.invulnTimer = 2.4;
    this.stumbleTimer = 0;
    this.wardenDist = 8.5;
    const missedPlaza = this._findNearestTurnPlaza();
    if (missedPlaza && missedPlaza.zCenter > 3.5) {
      const dir = missedPlaza.type === 'turn_left' ? -1 : 1;
      this._executeTurn(missedPlaza, dir, true);
    } else {
      this.track.clearObstaclesAhead(38);
    }
    this._spawnShockwave(this.player.x, 0.5, 0);

    this.audio.playPowerup();
    this.haptics.trigger('shield');
    this.emitPopup('SAUVETAGE RELIQUE !', 'accent');
    this.onStateChange?.(this.state);
    return true;
  }

  skipRevive() {
    if (this.state !== 'revive') return;
    this._finalizeGameOver();
  }

  steerLeft() {
    if (this.state !== 'playing') return;
    this.audio.unlock();
    const plaza = this._findNearestTurnPlaza();
    if (plaza && plaza.zCenter >= -7.2 && plaza.zCenter <= 5.2) {
      if (plaza.type === 'turn_left' || plaza.type === 'turn_fork') {
        if (plaza.zCenter >= -5.2) {
          this._executeTurn(plaza, -1);
          return;
        }
        this.pendingTurnDir = -1;
        this.pendingTurnTimer = 0.65;
        return;
      }
    }
    if (this.player.lane > -1) {
      this.player.prevLane = this.player.lane;
      this.player.lane -= 1;
      this._markCoachAction('lane');
      this.audio.playLaneSwitch();
      this.haptics.trigger('lane');
      if (this.hoverboardTimer > 0) {
        this.renderer.spawnParticles(this.player.x, this.player.y + 0.14, 0.5, this.currentBoard.glowColor, 6, 1.8, 0.35, 9);
      }
    }
  }

  steerRight() {
    if (this.state !== 'playing') return;
    this.audio.unlock();
    const plaza = this._findNearestTurnPlaza();
    if (plaza && plaza.zCenter >= -7.2 && plaza.zCenter <= 5.2) {
      if (plaza.type === 'turn_right' || plaza.type === 'turn_fork') {
        if (plaza.zCenter >= -5.2) {
          this._executeTurn(plaza, 1);
          return;
        }
        this.pendingTurnDir = 1;
        this.pendingTurnTimer = 0.65;
        return;
      }
    }
    if (this.player.lane < 1) {
      this.player.prevLane = this.player.lane;
      this.player.lane += 1;
      this._markCoachAction('lane');
      this.audio.playLaneSwitch();
      this.haptics.trigger('lane');
      if (this.hoverboardTimer > 0) {
        this.renderer.spawnParticles(this.player.x, this.player.y + 0.14, 0.5, this.currentBoard.glowColor, 6, 1.8, 0.35, 9);
      }
    }
  }

  jump() {
    if (this.state !== 'playing') return;
    this.audio.unlock();
    if (this.jetpackTimer > 0) return;
    this.player.jumpBufferTimer = 0.14;
  }

  rollOrSlam() {
    if (this.state !== 'playing') return;
    this.audio.unlock();
    if (this.jetpackTimer > 0) return;
    this._markCoachAction('roll');
    if (!this.player.grounded && this.player.y > this.player.groundY + 0.35) {
      this.player.vy = FAST_DROP_VEL;
      this.player.rollTimer = 0.68;
      this.totalDeltas.fastDrops += 1;
      this.audio.playRoll();
      this.haptics.trigger('jump');
    } else {
      this.player.rollTimer = 0.68;
      this.audio.playRoll();
      this.haptics.trigger('lane');
    }
  }

  activateHoverboard() {
    if (this.state !== 'playing') return false;
    this.audio.unlock();
    if (this.hoverboardTimer > 0) return false;
    if (this.store.state.hoverboards <= 0) {
      this.emitPopup('Plus de Hoverboard !', 'warning');
      return false;
    }
    this.store.state.hoverboards -= 1;
    this.store.save();
    this.hoverboardTimer = 10.0;
    this.fovKick = Math.max(this.fovKick, 3.5);
    this.totalDeltas.boardsUsed += 1;
    this.audio.playHoverboardDeploy();
    this.haptics.trigger('shield');
    this._spawnShockwave(this.player.x, this.player.y + 0.3, 0);
    this.renderer.spawnParticles(this.player.x, this.player.y + 0.3, 0, [0.98, 0.72, 0.16], 18, 3.4, 0.5, 16);
    this.emitPopup('HOVERBOARD ACTIF !', 'accent');
    this._markCoachAction('board');
    return true;
  }

  emitPopup(text, tone = 'default') {
    this.onEvent?.({ type: 'popup', text, tone });
  }

  _syncCoachHint(force = false) {
    if (!this.store.tutorialActive) {
      this._coachHint = null;
      return;
    }
    const actions = this.store.state.tutorial.actions;
    const idx = COACH_STEPS.findIndex((s) => !actions[s.id]);
    const next =
      idx === -1 ? null : { id: COACH_STEPS[idx].id, text: COACH_STEPS[idx].text, step: idx + 1, total: COACH_STEPS.length };
    if (force || !this._coachHint || !next || this._coachHint.id !== next.id) {
      this._coachHint = next;
    }
  }

  _markCoachAction(id) {
    if (this.state !== 'playing') return;
    if (!this.store.tutorialActive) return;
    const tut = this.store.state.tutorial;
    if (tut.actions[id]) return;
    if (!this.store.markTutorialAction(id)) return;
    const finished = Boolean(this.store.state.tutorial.done);
    this._syncCoachHint(true);
    const step = COACH_STEPS.find((s) => s.id === id);
    if (step) {
      this.onEvent?.({ type: 'coach-done', text: step.done, finished });
    }
  }

  _checkRecordChase() {
    const target = this.recordTarget || 0;
    if (target < RECORD_CHASE_MIN_TARGET || this.recordBeaten) return;
    const score = Math.floor(this.score);
    if (!this.recordTeased && score >= target * 0.7) {
      this.recordTeased = true;
      this.audio.playRecordChase();
      this.onEvent?.({ type: 'record', beaten: false });
      this.emitPopup('RECORD EN VUE !', 'accent');
    }
    if (score > target) {
      this.recordBeaten = true;
      this.audio.playRecordBeaten();
      this.haptics.trigger('mission');
      this.fovKick = Math.max(this.fovKick, 4.0);
      this.cameraShake = Math.max(this.cameraShake, 0.22);
      this.onEvent?.({ type: 'record', beaten: true });
      this.emitPopup('NOUVEAU RECORD EN DIRECT !', 'accent');
      this.renderer.spawnParticles?.(this.player.x, this.player.y + 1.1, 0, [1.0, 0.82, 0.25], 24, 4.6, 0.6, 16);
    }
  }

  update(rawDt) {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.time += dt;

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      this.shockwaves[i].life -= dt;
      if (this.shockwaves[i].life <= 0) this.shockwaves.splice(i, 1);
    }

    if (this.state === 'menu') {
      this.audio.updateAmbient(0, false, false, false);
      this.runAnim += dt * 4;
      this.renderer.render(this._buildRenderScene(), dt);
      return;
    }

    if (this.state === 'paused') {
      this.audio.updateAmbient(0, false, false, false);
      this.renderer.render(this._buildRenderScene(), 0);
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      this.audio.updateAmbient(0, false, false, false);
      this.renderer.render(this._buildRenderScene(), dt);
      return;
    }

    if (this.state === 'crashing') {
      this.audio.updateAmbient(0, false, false, false);
      this.crashTimer -= dt;
      this.runAnim -= dt * 3;
      this.wardenDist = lerp(this.wardenDist, 1.8, clamp(dt * 8, 0, 1));
      const wSup = this._getSupportInfo(this.wardenX, this.wardenDist);
      this.wardenY = lerp(this.wardenY, wSup.y > -50 ? wSup.y : 0, clamp(dt * 12, 0, 1));
      if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
      if (this.crashTimer <= 0) {
        const cost = this.getReviveGemCost();
        if (this.store.state.gems >= cost && this.reviveCount < 3) {
          this.state = 'revive';
          this.reviveTimer = 4.2;
          this.lastReviveSec = Math.ceil(this.reviveTimer);
          this.onStateChange?.(this.state);
        } else {
          this._finalizeGameOver();
        }
      }
      this.renderer.render(this._buildRenderScene(), dt);
      return;
    }

    if (this.state === 'revive') {
      this.audio.updateAmbient(0, false, false, false);
      this.reviveTimer -= dt;
      const revSec = Math.ceil(this.reviveTimer);
      if (revSec > 0 && revSec !== this.lastReviveSec) {
        this.lastReviveSec = revSec;
        this.audio.playReviveTick();
      }
      if (this.reviveTimer <= 0) {
        this._finalizeGameOver();
      }
      this.renderer.render(this._buildRenderScene(), dt);
      return;
    }

    if (this.state === 'gameover') {
      this.audio.updateAmbient(0, false, false, false);
      this.renderer.render(this._buildRenderScene(), dt);
      return;
    }

    const distProgress = clamp(this.distance / SPEED_RAMP_DIST, 0, 1);
    const speedCurve = 1 - Math.pow(1 - distProgress, 1.35);
    const elapsedSpeed = BASE_SPEED + (MAX_SPEED - BASE_SPEED) * speedCurve;
    const boost = this.jetpackTimer > 0 ? 11 : this.hoverboardTimer > 0 ? 2.5 : 0;
    this.speed = elapsedSpeed + boost;
    this.speedRatio = clamp((elapsedSpeed - BASE_SPEED) / (MAX_SPEED - BASE_SPEED), 0, 1);

    const nextTier =
      this.distance >= 1350
        ? 4
        : this.distance >= 850
        ? 3
        : this.distance >= 450
        ? 2
        : this.distance >= 180
        ? 1
        : 0;
    if (nextTier > this.difficultyTier) {
      this.difficultyTier = nextTier;
      this.fovKick = Math.max(this.fovKick, 3.0);
      this.audio?.playNearMiss?.(1);
      this.emitPopup(nextTier === 4 ? 'VITESSE MAX !' : `VITESSE ++ · PALIER ${nextTier + 1}`, 'accent');
    }

    const dz = this.speed * dt;
    this.lastDz = dz;
    this.distance += dz;
    this.score += dz * 1.4 * this.effectiveMultiplier;
    this._checkRecordChase();
    this.runAnim += dt * (this.speed * 0.54);

    this.audio.updateMusic(dt, this.speedRatio, true, this.relicGauge > 75, this.currentBiome.id);
    this.audio.updateAmbient(this.speedRatio, this.jetpackTimer > 0, this.hoverboardTimer > 0, true);

    if (this.player.grounded && this.player.rollTimer <= 0 && this.hoverboardTimer <= 0 && this.jetpackTimer <= 0) {
      this.stepTimer += dt * (this.speed * 0.25);
      if (this.stepTimer >= 1.0) {
        this.stepTimer -= 1.0;
        const onTrain = this.player.groundY >= TRAIN_TOP_Y - 0.1;
        this.audio.playFootstep(onTrain);
        this.renderer.spawnParticles(
          this.player.x + (Math.random() - 0.5) * 0.24,
          this.player.y + 0.08,
          0.25,
          onTrain ? [0.85, 0.85, 0.88] : this.currentBiome.groundTrim || [0.76, 0.65, 0.45],
          2,
          0.85,
          0.24,
          9
        );
      }
    }

    if (Math.random() < dt * 8) {
      const fx = (Math.random() - 0.5) * 14;
      const fy = 0.6 + Math.random() * 4.2;
      const fz = -8 - Math.random() * 34;
      this.renderer.spawnParticles(fx, fy, fz, this.currentBiome.accent || [0.95, 0.8, 0.35], 1, 0.45, 0.85, 8);
    }

    if (this.speedRatio > 0.25 && Math.random() < dt * (10 + this.speedRatio * 18)) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const sy = 0.8 + Math.random() * 2.6;
      const sz = -8 - Math.random() * 16;
      this.renderer.spawnParticles(side * 3.9, sy, sz, [0.95, 0.96, 1.0], 1, 0.3, 0.28, 5);
    }

    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    if (this.fovKick > 0) {
      this.fovKick = lerp(this.fovKick, 0, clamp(dt * 6, 0, 1));
      if (this.fovKick < 0.05) this.fovKick = 0;
    }
    if (this.cameraTurnYaw !== 0) {
      this.cameraTurnYaw = lerp(this.cameraTurnYaw, 0, clamp(dt * 12.5, 0, 1));
      if (Math.abs(this.cameraTurnYaw) < 0.01) this.cameraTurnYaw = 0;
    }
    if (this.rearBranch) {
      this.rearBranch.z += dz;
      this.rearBranch.timer -= dt;
      if (this.rearBranch.timer <= 0) this.rearBranch = null;
    }

    if (this.pendingTurnTimer > 0) {
      this.pendingTurnTimer -= dt;
      if (this.pendingTurnTimer <= 0) this.pendingTurnDir = 0;
    }

    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    const wasJetpack = this.jetpackTimer > 0;
    if (this.jetpackTimer > 0) this.jetpackTimer = Math.max(0, this.jetpackTimer - dt);
    if (wasJetpack && this.jetpackTimer <= 0) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer, 1.5);
      this.track.clearObstaclesAhead(28);
      this.player.vy = -4;
      this.emitPopup('ATTERRISSAGE SÉCURISÉ', 'accent');
    }
    if (this.sneakersTimer > 0) this.sneakersTimer = Math.max(0, this.sneakersTimer - dt);
    if (this.multiplierTimer > 0) this.multiplierTimer = Math.max(0, this.multiplierTimer - dt);
    if (this.hoverboardTimer > 0) this.hoverboardTimer = Math.max(0, this.hoverboardTimer - dt);
    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    if (this.player.rollTimer > 0) this.player.rollTimer = Math.max(0, this.player.rollTimer - dt);
    if (this.coinStreakTimer > 0) {
      this.coinStreakTimer -= dt;
      if (this.coinStreakTimer <= 0) this.coinStreak = 0;
    }
    if (this.nearMissTimer > 0) {
      this.nearMissTimer -= dt;
      if (this.nearMissTimer <= 0) this.nearMissCombo = 0;
    }

    if (this.stumbleTimer > 0) {
      this.stumbleTimer -= dt;
      this.wardenDist = lerp(this.wardenDist, 3.4, clamp(dt * 8, 0, 1));
    } else if (this.wardenIntroTimer > 0) {
      this.wardenIntroTimer -= dt;
      this.wardenDist = lerp(this.wardenDist, 3.4, clamp(dt * 4, 0, 1));
    } else {
      this.wardenDist = lerp(this.wardenDist, 10.5, clamp(dt * 0.75, 0, 1));
    }

    const targetWX = this.player.x * 0.68 + (this.player.x >= 0 ? -1.15 : 1.15);
    this.wardenX = lerp(this.wardenX, targetWX, clamp(dt * 8, 0, 1));
    const wSup = this._getSupportInfo(this.wardenX, this.wardenDist);
    const targetWY = wSup.y > -50 ? wSup.y : 0;
    this.wardenY = lerp(this.wardenY, targetWY, clamp(dt * 12, 0, 1));
    if (this.wardenDist < 5.0) {
      this.wardenStepTimer += dt * (this.speed * 0.24);
      if (this.wardenStepTimer >= 1.0) {
        this.wardenStepTimer -= 1.0;
        this.audio.playWardenStep();
      }
    }

    this.track.advance(dz, dt, this.speedRatio, (lane) => {
      const pan = clamp((lane || 0) / 1.25, -0.9, 0.9);
      this.audio.playExpressHorn(pan);
      this.audio.playRailClack(pan);
    });

    const targetX = this.player.lane * LANE_WIDTH;
    const prevX = this.player.x;
    this.player.x = lerp(this.player.x, targetX, clamp(dt * 18, 0, 1));
    this.player.vx = (this.player.x - prevX) / dt;
    if (Math.abs(this.player.x - targetX) < 0.45) {
      this.player.safeLane = this.player.lane;
    }

    if (this.store.state.prefs.cameraTilt !== false) {
      const targetRoll = clamp(-this.player.vx * 0.005 + this.cameraTurnYaw * 0.06, -0.1, 0.1);
      this.cameraRoll = lerp(this.cameraRoll, targetRoll, clamp(dt * 10, 0, 1));
    } else {
      this.cameraRoll = 0;
    }

    const support = this._getSupportInfo(this.player.x, 0);
    this.player.groundY = support.y;
    this.player.groundSlopePitch = support.slopePitch;

    if (this.jetpackTimer > 0) {
      this.player.y = lerp(this.player.y, JETPACK_FLY_Y, clamp(dt * 6, 0, 1));
      this.player.vy = 0;
      this.player.grounded = false;
      this.renderer.spawnParticles(this.player.x - 0.14, this.player.y + 0.6, 0.34, [1.0, 0.52, 0.12], 1, 0.9, 0.25, 7);
      this.renderer.spawnParticles(this.player.x + 0.14, this.player.y + 0.6, 0.34, [1.0, 0.52, 0.12], 1, 0.9, 0.25, 7);
    } else {
      if (this.player.grounded) {
        this.player.coyoteTimer = 0.11;
      } else {
        this.player.coyoteTimer = Math.max(0, this.player.coyoteTimer - dt);
      }

      if (this.player.jumpBufferTimer > 0) {
        this.player.jumpBufferTimer -= dt;
        if (this.player.grounded || this.player.coyoteTimer > 0) {
          const hasBoardSuper = this.hoverboardTimer > 0 && this.currentBoard?.bonuses?.boardSuperJump;
          const superJump = this.sneakersTimer > 0 || hasBoardSuper;
          this.player.vy = superJump ? SUPER_JUMP_VEL : BASE_JUMP_VEL;
          this.player.grounded = false;
          this.player.coyoteTimer = 0;
          this.player.jumpBufferTimer = 0;
          this.player.rollTimer = 0;
          this.audio.playJump(superJump);
          this.haptics.trigger('jump');
          this._markCoachAction('jump');
        }
      }

      if (this.player.landSquash > 0) {
        this.player.landSquash = Math.max(0, this.player.landSquash - dt * 6.5);
      }

      const prevY = this.player.y;
      this.player.vy += GRAVITY * dt;
      this.player.y += this.player.vy * dt;

      const maxPlayerY = this.currentBiome.hasCeiling ? MAX_PLAYER_Y_CEILING : MAX_PLAYER_Y_OPEN;
      if (this.player.y > maxPlayerY) {
        this.player.y = maxPlayerY;
        if (this.player.vy > 0) this.player.vy = 0;
      }

      // High-speed continuous ramp & train-roof landing (block lateral ramp teleportation at any height)
      const sideRampClip =
        support.isRamp &&
        Math.abs(this.player.vx) > 1.5 &&
        support.y > prevY + 0.95;
      const rampCatch =
        !sideRampClip &&
        support.isRamp &&
        this.player.y <= support.y + 0.5 &&
        prevY <= support.y + 1.8 &&
        this.player.vy <= 4;
      const flatCatch = support.y > -100 && this.player.y <= support.y && prevY >= support.y - 0.35 && this.player.vy <= 0;

      if (sideRampClip) {
        const bounceLane = this._resolveSideBounceLane(support.lane ?? this.player.lane);
        if (this.hoverboardTimer > 0) {
          this._consumeShield('HOVERBOARD BRISÉ !');
        } else if (this.player.invulnTimer > 0) {
          this.player.lane = bounceLane;
          this.player.prevLane = bounceLane;
          this.player.safeLane = bounceLane;
          this.player.x = bounceLane * LANE_WIDTH;
        } else if (this.stumbleTimer > 0) {
          this._handleFatalCollision('Choc latéral sur rampe');
          return;
        } else {
          this.stumbleTimer = 5.0;
          this.player.lane = bounceLane;
          this.player.prevLane = bounceLane;
          this.player.safeLane = bounceLane;
          this.player.x = bounceLane * LANE_WIDTH;
          this.player.invulnTimer = 0.7;
          this.cameraShake = 0.35;
          this.audio.playStumble();
          this.audio.playWardenGrowl();
          this.haptics.trigger('stumble');
          this.emitPopup('CHOC LATÉRAL !', 'warning');
        }
      } else if (rampCatch || flatCatch) {
        if (!this.player.grounded && this.player.vy < -4) {
          this.player.landSquash = 1.0;
        }
        if (!this.player.grounded && support.y >= TRAIN_TOP_Y - 0.1) {
          this.totalDeltas.trainLands += 1;
          this.audio.playTrainLand();
          this.renderer.spawnParticles(this.player.x, support.y + 0.1, 0, [0.95, 0.85, 0.6], 7, 2.2, 0.35, 11);
        }
        this.player.y = support.y;
        this.player.vy = 0;
        this.player.grounded = true;
      } else if (support.y <= -100 || this.player.y > support.y + 0.08) {
        this.player.grounded = false;
      }

      if (this.player.y < -3.8) {
        if (this.hoverboardTimer > 0) {
          this._consumeShield('SAUVETAGE HOVERBOARD !');
          this.player.y = 1.6;
          this.player.vy = 8.5;
          this.player.grounded = false;
        } else {
          this._handleFatalCollision('Chute dans le vide du Viaduc');
          return;
        }
      }
    }

    if (this.hoverboardTimer > 0 && Math.random() < 0.78) {
      this.renderer.spawnParticles(this.player.x, this.player.y + 0.12, 0.7, this.currentBoard.glowColor, 2, 1.35, 0.34, 8);
    }

    this._checkTurnPlaza();
    this._checkCollectibles(dt);
    this._checkObstacles(dt);

    if (this.passedObstacles.size > 80) {
      const activeIds = new Set(this.track.obstacles.map((o) => o.id));
      for (const id of this.passedObstacles) {
        if (!activeIds.has(id)) this.passedObstacles.delete(id);
      }
    }

    this.runStats.runCoins = this.coins;
    this.runStats.runDistance = Math.floor(this.distance);
    this.runStats.runScore = Math.floor(this.score);
    this.runStats.biomesVisited = this.visitedBiomes.size;

    const missionResult = this.store.applyMissionProgress(this.runStats, this.totalDeltas);
    this.totalDeltas = this._emptyTotalDeltas();
    if (missionResult.newlyCompleted.length > 0) {
      this.audio.playMissionComplete();
      this.haptics.trigger('mission');
      for (const m of missionResult.newlyCompleted) {
        this.onEvent?.({ type: 'mission', text: `Mission accomplie : ${m.label}` });
      }
      if (missionResult.leveledUpMultiplier) {
        this.emitPopup(`MULTIPLICATEUR ×${missionResult.multiplierLevel} !`, 'accent');
      }
    }

    this.renderer.render(this._buildRenderScene(), dt);
  }

  _resolveSideBounceLane(blockedLane) {
    if (blockedLane === -1 || blockedLane === 1) return 0;
    return this.player.x < 0 ? -1 : 1;
  }

  _getSupportInfo(x, z) {
    for (const obs of this.track.obstacles) {
      const ox = obs.lane * LANE_WIDTH;
      if (Math.abs(x - ox) > 1.22) continue;
      const halfLen = (obs.length || 4) * 0.5;
      if (z < obs.z - halfLen - 0.35 || z > obs.z + halfLen + 0.35) continue;

      if (obs.kind === 'train' || obs.kind === 'express_train') {
        return { y: TRAIN_TOP_Y, isRamp: false, slopePitch: 0, lane: obs.lane };
      }
      if (obs.kind === 'ramp') {
        const len = obs.length || 5;
        const t = clamp((obs.z + halfLen - z) / len, 0, 1);
        return { y: t * TRAIN_TOP_Y, isRamp: true, slopePitch: Math.atan2(TRAIN_TOP_Y, len), lane: obs.lane };
      }
    }

    const laneIdx = clamp(Math.round(x / LANE_WIDTH) + 1, 0, 2);
    for (const c of this.track.chunks) {
      if (c.type === 'straight' && Math.abs(z - c.zCenter) <= 5.8) {
        if (c.gaps && c.gaps[laneIdx]) {
          return { y: -999, isRamp: false, slopePitch: 0 };
        }
      }
    }
    return { y: 0, isRamp: false, slopePitch: 0 };
  }

  _findNearestTurnPlaza() {
    let best = null;
    let bestDist = Infinity;
    for (const c of this.track.chunks) {
      if ((c.type === 'turn_left' || c.type === 'turn_right' || c.type === 'turn_fork') && !c.turned) {
        const d = Math.abs(c.zCenter);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
    }
    return best;
  }

  _checkTurnPlaza() {
    const plaza = this._findNearestTurnPlaza();
    if (!plaza) return;

    if (this.jetpackTimer > 0 && plaza.zCenter >= -1.5 && plaza.zCenter <= 4.0) {
      const dir = plaza.type === 'turn_left' ? -1 : plaza.type === 'turn_right' ? 1 : Math.random() < 0.5 ? -1 : 1;
      this._executeTurn(plaza, dir, true);
      return;
    }

    if (this.pendingTurnDir !== 0 && plaza.zCenter >= -4.8 && plaza.zCenter <= 4.8) {
      const allowed =
        (this.pendingTurnDir === -1 && (plaza.type === 'turn_left' || plaza.type === 'turn_fork')) ||
        (this.pendingTurnDir === 1 && (plaza.type === 'turn_right' || plaza.type === 'turn_fork'));
      if (allowed) {
        this._executeTurn(plaza, this.pendingTurnDir);
        return;
      }
    }

    if (plaza.zCenter > 4.9) {
      const dir = plaza.type === 'turn_left' ? -1 : 1;
      if (this.hoverboardTimer > 0) {
        this._consumeShield('Bouclier brisé sur le mur !');
        this._executeTurn(plaza, dir, true);
      } else if (this.player.invulnTimer > 0) {
        this._executeTurn(plaza, dir, true);
      } else {
        this._handleFatalCollision('Virage à 90° manqué');
      }
    }
  }

  _executeTurn(plaza, dir, auto = false) {
    plaza.turned = true;
    this.pendingTurnDir = 0;
    this.pendingTurnTimer = 0;

    const isPerfect = !auto && Math.abs(plaza.zCenter) <= 3.1;
    this.totalDeltas.turnsTaken += 1;
    if (!auto) this._markCoachAction('turn');
    if (isPerfect) {
      this.perfectTurns += 1;
      this.totalDeltas.perfectTurns += 1;
      this.score += 250 * this.effectiveMultiplier;
      this.fovKick = Math.max(this.fovKick, 4.0);
      this.emitPopup('VIRAGE PARFAIT ! +250', 'accent');
      this.haptics.trigger('perfectTurn');
      this.renderer.spawnParticles(this.player.x, this.player.y + 1.0, 0, [1.0, 0.85, 0.2], 20, 4.2, 0.5, 16);
    } else {
      this.haptics.trigger('lane');
    }

    this.audio.playTurn(isPerfect);

    if (plaza.type === 'turn_fork') {
      const chosen = dir === -1 ? plaza.leftBiome : plaza.rightBiome;
      if (chosen) {
        const idx = this.biomes.findIndex((b) => b.id === chosen.id);
        if (idx !== -1) this.biomeIndex = idx;
      }
    } else {
      this.biomeIndex = (this.biomeIndex + 1) % this.biomes.length;
    }
    this.visitedBiomes.add(this.currentBiome.id);

    this.worldHeading += dir * 90;
    this.cameraTurnYaw = dir === -1 ? Math.PI * 0.28 : -Math.PI * 0.28;
    const intersectionChunkId = this.track.resetAfterTurn(this.biomeIndex, this.speedRatio);
    if (this.jetpackTimer > 0.8) {
      this.track.spawnJetpackCoinHighway(-22, Math.round(this.jetpackTimer * this.speed * 0.72));
    }
    this.rearBranch = { side: dir, chunkId: intersectionChunkId, z: 0, timer: 1.1 };

    const nextLane = clamp(this.player.lane, -1, 1);
    this.player.lane = nextLane;
    this.player.prevLane = nextLane;
    this.player.safeLane = nextLane;
    this.player.x = clamp(this.player.x, -LANE_WIDTH, LANE_WIDTH);
  }

  _checkCollectibles(dt) {
    const runnerBonus = this.currentRunner?.bonuses?.pickupRadiusMult || 1;
    const boardMagnet = this.hoverboardTimer > 0 && this.currentBoard?.bonuses?.boardMagnet;
    const hasMagnet = this.magnetTimer > 0 || boardMagnet;
    const magnetRange = this.magnetTimer > 0 ? 19 : 8.0;
    const pickupRadius = 1.25 * runnerBonus;

    for (const item of this.track.collectibles) {
      if (item.collected) continue;

      if (item.kind === 'coin' && hasMagnet) {
        const dx = this.player.x - item.x;
        const dy = this.player.y + 0.9 - item.y;
        const dz = -item.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < magnetRange) {
          const pull = clamp(dt * 17, 0, 1);
          item.x += dx * pull;
          item.y += dy * pull + Math.sin(pull * Math.PI) * 0.15;
          item.z += dz * pull;
          if (Math.random() < dt * 26) {
            this.renderer.spawnParticles(item.x, item.y, item.z, [1.0, 0.85, 0.25], 1, 0.4, 0.22, 4);
          }
        }
      }

      const dist = Math.hypot(item.x - this.player.x, item.y - (this.player.y + 0.9), item.z);
      if (dist <= pickupRadius) {
        item.collected = true;
        if (item.kind === 'coin') {
          this.coins += 1;
          this._markCoachAction('coin');
          this.totalDeltas.totalCoinsCollected += 1;
          this.score += 10 * this.effectiveMultiplier;
          this.coinStreak += 1;
          this.coinStreakTimer = 1.1;
          this.audio.playCoin(this.coinStreak, clamp(item.x / (LANE_WIDTH * 1.25), -0.9, 0.9));
          this.haptics.trigger('coin');
          this.renderer.spawnParticles(item.x, item.y, item.z, [1.0, 0.84, 0.2], 6, 2.0, 0.32, 11);

          this.relicGauge += 2.5;
          if (this.relicGauge >= 100) {
            this.relicGauge = 0;
            this.totalDeltas.feversTriggered += 1;
            this._markCoachAction('fever');
            this.player.invulnTimer = Math.max(this.player.invulnTimer, 3.0);
            this.magnetTimer = Math.max(this.magnetTimer, 4.0);
            this.store.state.hoverboards += 1;
            this.store.save();
            this._spawnShockwave(this.player.x, this.player.y + 0.4, 0);
            this.audio.playPowerup();
            this.haptics.trigger('mission');
            this.emitPopup('FIÈVRE RELIQUE ! +1 HOVERBOARD', 'accent');
          }
        } else if (item.kind === 'gem') {
          this.gems += 1;
          this.totalDeltas.gemsCollected += 1;
          this.score += 120 * this.effectiveMultiplier;
          this.audio.playGem();
          this.haptics.trigger('perfectTurn');
          this.renderer.spawnParticles(item.x, item.y, item.z, [0.24, 0.94, 0.98], 14, 3.0, 0.45, 15);
          this.emitPopup('+1 GEMME RELIQUE', 'accent');
        } else {
          this._activatePowerup(item.kind);
        }
      }
    }
  }

  _activatePowerup(kind) {
    const dur = this.store.getPowerupDuration(kind);
    this.totalDeltas.powerupsPicked += 1;
    this.audio.playPowerup();
    this.haptics.trigger('perfectTurn');

    if (kind === 'magnet') {
      this.magnetTimer = Math.max(this.magnetTimer, dur);
      this.emitPopup('AIMANT ACTIF !', 'accent');
    } else if (kind === 'jetpack') {
      this.jetpackTimer = Math.max(this.jetpackTimer, dur);
      this.track.spawnJetpackCoinHighway(-16, Math.round(dur * this.speed * 0.75));
      this.emitPopup('JETPACK SOLAIRE !', 'accent');
    } else if (kind === 'sneakers') {
      this.sneakersTimer = Math.max(this.sneakersTimer, dur);
      this.emitPopup('BOTTES CINÉTIQUES !', 'accent');
    } else if (kind === 'multiplier') {
      this.multiplierTimer = Math.max(this.multiplierTimer, dur);
      this.emitPopup('MULTIPLICATEUR ×2 !', 'accent');
    }
  }

  _checkObstacles(dt = 0.016) {
    if (this.jetpackTimer > 0) return;

    const pMinY = this.player.y;
    const pMaxY = this.player.y + (this.player.rollTimer > 0 ? 0.72 : 1.72);
    const pHalfW = 0.36;

    for (const obs of this.track.obstacles) {
      if (obs.kind === 'ramp') continue;
      const ox = obs.lane * LANE_WIDTH;
      const halfLen = (obs.length || 0.7) * 0.5;
      const obsFrontZ = obs.z + halfLen;
      const obsBackZ = obs.z - halfLen;
      const obsMotion = obs.kind === 'express_train' ? (obs.expressSpeed || 18) * dt : 0;
      const inZWindow = obsFrontZ >= -0.45 && obsBackZ <= 0.45 + (this.lastDz || 0) + obsMotion;

      if (inZWindow) {
        const onTrainRoof = (obs.kind === 'train' || obs.kind === 'express_train') && pMinY >= TRAIN_TOP_Y - 0.25;
        const obsHalfW = obs.kind === 'totem' ? 0.58 : 0.94;
        const dx = Math.abs(this.player.x - ox);
        let obsMinY = 0;
        let obsMaxY = 2.85;
        if (obs.kind === 'barrier_low') {
          obsMinY = 0;
          obsMaxY = 1.05;
        } else if (obs.kind === 'barrier_high') {
          obsMinY = 1.32;
          obsMaxY = 2.9;
        } else if (obs.kind === 'totem') {
          obsMinY = 0;
          obsMaxY = 3.2;
        }

        if (!onTrainRoof && dx <= obsHalfW + pHalfW && pMaxY > obsMinY && pMinY < obsMaxY && this.player.invulnTimer <= 0) {
          if (this.hoverboardTimer > 0) {
            this._consumeShield('HOVERBOARD BRISÉ !');
            return;
          }

          const isSideClip = dx > obsHalfW * 0.65 && obs.lane !== this.player.safeLane && Math.abs(this.player.vx) > 1.5;
          if (isSideClip && this.stumbleTimer <= 0) {
            const bounceLane = this._resolveSideBounceLane(obs.lane);
            this.stumbleTimer = 6.0;
            this.player.lane = bounceLane;
            this.player.prevLane = bounceLane;
            this.player.safeLane = bounceLane;
            this.player.x = bounceLane * LANE_WIDTH;
            this.player.invulnTimer = 0.75;
            this.cameraShake = 0.45;
            this.audio.playStumble();
            this.audio.playWardenGrowl();
            this.haptics.trigger('stumble');
            this.emitPopup('TRÉBUCHEMENT ! LE GARDIEN APPROCHE', 'warning');
            return;
          }

          const reason =
            obs.kind === 'express_train'
              ? 'Percuté par une rame Express'
              : obs.kind === 'train'
              ? 'Collision avec une rame de métro'
              : obs.kind === 'barrier_high'
              ? 'Barrière haute non esquivée'
              : obs.kind === 'barrier_low'
              ? 'Barrière basse percutée'
              : obs.kind === 'totem'
              ? 'Totem du temple percuté'
              : 'Obstacle du temple percuté';
          this._handleFatalCollision(reason);
          return;
        }
      }

      if (obsFrontZ > 0.6 && !this.passedObstacles.has(obs.id)) {
        this.passedObstacles.add(obs.id);
        if (obs.kind === 'barrier_high' && this.player.rollTimer > 0 && Math.abs(this.player.x - ox) < 1.1) {
          this.totalDeltas.rollsUnder += 1;
        }
        const latDist = Math.abs(this.player.x - ox);
        if (latDist > 1.05 && latDist < 2.35 && this.player.y < 2.2) {
          this.nearMissCombo += 1;
          this.bestNearMissCombo = Math.max(this.bestNearMissCombo, this.nearMissCombo);
          this.nearMissTimer = 2.6;
          this.totalDeltas.nearMisses += 1;
          const bonus = 50 * this.nearMissCombo * this.effectiveMultiplier;
          this.score += bonus;
          this.fovKick = Math.max(this.fovKick, 2.5);
          this.audio.playNearMiss(this.nearMissCombo);
          this.haptics.trigger('nearMiss');
          this.emitPopup(`FRÔLEMENT ×${this.nearMissCombo} +${bonus}`, 'accent');
        }
      }
    }
  }

  _consumeShield(message) {
    this.hoverboardTimer = 0;
    this.player.invulnTimer = 2.0;
    this.cameraShake = 0.55;
    const clearRadius = this.currentBoard?.bonuses?.shockwaveRadius || 32;
    this.track.clearObstaclesAhead(clearRadius);
    this._spawnShockwave(this.player.x, this.player.y + 0.5, 0);
    this.audio.playShieldBreak();
    this.haptics.trigger('shield');
    this.renderer.spawnParticles(this.player.x, this.player.y + 1.0, 0, [1.0, 0.72, 0.16], 26, 5.2, 0.55, 18);
    this.emitPopup(message, 'warning');
  }

  _handleFatalCollision(reason) {
    this.lastDeathReason = reason;
    this.player.rollTimer = 0;
    this.cameraShake = 0.75;
    this.hitStopTimer = 0.085;
    this.crashTimer = 0.45;
    this.wardenDist = 2.1;
    this.state = 'crashing';
    this.audio.playCrash();
    this.audio.playWardenGrowl();
    this.haptics.trigger('crash');
    this.renderer.spawnParticles(this.player.x, this.player.y + 0.9, 0, [1.0, 0.42, 0.16], 24, 5.2, 0.55, 16);
    this.renderer.spawnParticles(this.player.x, this.player.y + 0.7, 0, [0.88, 0.78, 0.62], 14, 3.8, 0.48, 12);
    this.onStateChange?.(this.state);
  }

  _finalizeGameOver() {
    this.state = 'gameover';
    const finalScore = Math.floor(this.score);
    this.isNewRecord = finalScore > this.previousBestScore && finalScore > 0;
    this.store.finishTutorialRun();
    this._coachHint = null;
    this.store.recordRunEnd({
      score: finalScore,
      distance: this.distance,
      coins: this.coins,
      gems: this.gems,
      perfectTurns: this.perfectTurns,
      bestNearMissCombo: this.bestNearMissCombo,
      biomeName: this.currentBiome.name
    });
    this.onStateChange?.(this.state);
  }

  _buildRenderScene() {
    const plaza = this._findNearestTurnPlaza();
    let curveFactor = 1.0;
    if (plaza && !plaza.turned && plaza.zCenter < 10) {
      curveFactor = clamp((-plaza.zCenter - 16) / 34, 0, 1);
    }
    const runners = this.gameData.runners || [];
    const boards = this.gameData.hoverboards || this.gameData.boards || [];
    const previewRunner = this.previewRunnerId
      ? runners.find((r) => r.id === this.previewRunnerId) || this.currentRunner
      : this.currentRunner;
    const previewBoard = this.previewBoardId
      ? boards.find((b) => b.id === this.previewBoardId) || this.currentBoard
      : this.currentBoard;

    return {
      state: this.state,
      shopPreview: this.shopPreview,
      shopFocus: this.shopFocus,
      previewRunner,
      previewBoard,
      time: this.time,
      runAnim: this.runAnim,
      distance: this.distance,
      speedRatio: this.speedRatio,
      biome: this.currentBiome,
      runner: this.currentRunner,
      board: this.currentBoard,
      worldHeading: this.worldHeading,
      cameraTurnYaw: this.cameraTurnYaw,
      cameraRoll: this.cameraRoll,
      cameraShake: this.cameraShake,
      fovKick: this.fovKick,
      curveFactor,
      rearBranch: this.rearBranch,
      shockwaves: this.shockwaves,
      chunks: this.track.chunks,
      obstacles: this.track.obstacles,
      collectibles: this.track.collectibles,
      player: this.player,
      magnetTimer: this.magnetTimer,
      jetpackTimer: this.jetpackTimer,
      sneakersTimer: this.sneakersTimer,
      multiplierTimer: this.multiplierTimer,
      magnetMax: this.store.getPowerupDuration('magnet'),
      jetpackMax: this.store.getPowerupDuration('jetpack'),
      sneakersMax: this.store.getPowerupDuration('sneakers'),
      multiplierMax: this.store.getPowerupDuration('multiplier'),
      hoverboardTimer: this.hoverboardTimer,
      wardenDist: this.wardenDist,
      wardenX: this.wardenX,
      wardenY: this.wardenY
    };
  }

  getHudSnapshot() {
    const plaza = this._findNearestTurnPlaza();
    const turnAlert =
      plaza && plaza.zCenter > -32 && plaza.zCenter < 4.8 && !plaza.turned
        ? {
            type: plaza.type,
            leftName: plaza.leftBiome?.name || '',
            rightName: plaza.rightBiome?.name || '',
            urgent: plaza.zCenter > -12
          }
        : null;
    const recordTarget = this.recordTarget || 0;
    const recordActive = recordTarget >= RECORD_CHASE_MIN_TARGET;
    const recordProgress = recordActive ? clamp(Math.floor(this.score) / recordTarget, 0, 1) : 0;

    return {
      state: this.state,
      score: Math.floor(this.score),
      recordTarget,
      recordActive,
      recordProgress,
      recordBeaten: recordActive && this.recordBeaten,
      coach: this.store.tutorialActive ? this._coachHint : null,
      distance: Math.floor(this.distance),
      coins: this.coins,
      gems: this.gems,
      multiplier: this.effectiveMultiplier,
      biomeName: this.currentBiome.name,
      relicGauge: Math.min(100, Math.round(this.relicGauge)),
      hoverboardsStock: this.store.state.hoverboards,
      hoverboardTimer: this.hoverboardTimer,
      magnetTimer: this.magnetTimer,
      jetpackTimer: this.jetpackTimer,
      sneakersTimer: this.sneakersTimer,
      multiplierTimer: this.multiplierTimer,
      magnetMax: this.store.getPowerupDuration('magnet'),
      jetpackMax: this.store.getPowerupDuration('jetpack'),
      sneakersMax: this.store.getPowerupDuration('sneakers'),
      multiplierMax: this.store.getPowerupDuration('multiplier'),
      speedRatio: this.speedRatio,
      turnAlert,
      stumbleTimer: this.stumbleTimer,
      reviveTimer: this.reviveTimer,
      reviveCost: this.getReviveGemCost(),
      deathReason: this.lastDeathReason,
      perfectTurns: this.perfectTurns,
      bestNearMissCombo: this.bestNearMissCombo,
      isNewRecord: this.isNewRecord,
      gemsBalance: this.store.state.gems
    };
  }
}
