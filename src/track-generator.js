import { LANE_WIDTH } from './renderer3d.js';

const CHUNK_LEN = 12;

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class TrackGenerator {
  constructor(biomes) {
    this.biomes = biomes;
    this.chunks = [];
    this.obstacles = [];
    this.collectibles = [];
    this.nextChunkZ = -CHUNK_LEN * 0.5;
    this.chunksSinceTurn = 0;
    this.nextTurnInterval = 7;
    this.uid = 1;
    this.activeBiomeIndex = 0;
    this.turnWallLocked = false;
    this.lastWasChasm = false;
    this.noChasmChunks = 0;
    this._resetGeneratorRules();
  }

  _resetGeneratorRules() {
    this.chunkCursor = 0;
    this.currentSpeedFactor = 0;
    this.lastPatternId = 0;
    this.barrierBlockedUntilChunk = 0;
    this.trainEndChunk = -10;
    this.rampTrainBlockedUntilChunk = 0;
    this.prevWasRampTrain = false;
    this.expressBlockedUntilChunk = 0;
    this.chasmBlockedUntilChunk = 0;
    this.denseBlockedUntilChunk = 0;
    this.consecutiveTrains = 0;
    this.chunksSinceBreather = 0;
    this.prevTrainLanes = [];
    this.prevOccupiedLanes = [];
    this.prevOpenLanes = [-1, 0, 1];
    this.prevSafeLanes = [-1, 0, 1];
  }

  reset(biomeIndex = 0) {
    this.chunks = [];
    this.obstacles = [];
    this.collectibles = [];
    this.nextChunkZ = 24;
    this.chunksSinceTurn = 0;
    this.nextTurnInterval = 7;
    this.activeBiomeIndex = biomeIndex;
    this.turnWallLocked = false;
    this.lastWasChasm = false;
    this.noChasmChunks = 0;
    this._resetGeneratorRules();

    for (let i = 0; i < 6; i += 1) {
      this._pushSafeChunk(i >= 4);
    }
    this.ensureAhead(0, 130);
  }

  resetAfterTurn(newBiomeIndex, speedFactor = 0) {
    this.activeBiomeIndex = newBiomeIndex;
    this.chunks = [];
    this.obstacles = [];
    this.collectibles = [];
    this.nextChunkZ = 18;
    this.chunksSinceTurn = 0;
    this.nextTurnInterval = randInt(7, 10);
    this.turnWallLocked = false;
    this.lastWasChasm = false;
    this.noChasmChunks = 0;
    this._resetGeneratorRules();

    let intersectionChunkId = null;
    for (let i = 0; i < 4; i += 1) {
      this._pushSafeChunk(i >= 2);
      if (i === 1) {
        const chunk = this.chunks[this.chunks.length - 1];
        if (chunk) {
          chunk.isTurnIntersection = true;
          intersectionChunkId = chunk.id;
        }
      }
    }
    this.ensureAhead(speedFactor, 130);
    return intersectionChunkId;
  }

  advance(dz, dt, speedFactor = 0, onExpressHorn = null) {
    for (const c of this.chunks) {
      c.zCenter += dz;
    }

    let turnLimitZ = -999;
    for (const c of this.chunks) {
      if ((c.type === 'turn_left' || c.type === 'turn_right' || c.type === 'turn_fork') && !c.turned) {
        turnLimitZ = Math.max(turnLimitZ, c.zCenter);
      }
    }

    for (const o of this.obstacles) {
      if (o.kind === 'express_train') {
        o.z += dz;
        if (!o.engineActive && o.z >= -78) {
          o.engineActive = true;
          if (!o.hornPlayed && typeof onExpressHorn === 'function') {
            o.hornPlayed = true;
            onExpressHorn(o.lane);
          }
        }
        if (o.engineActive) {
          const nextZ = o.z + (o.expressSpeed || 18) * dt;
          const halfLen = (o.length || 11) * 0.5;
          let blocked = false;
          for (const other of this.obstacles) {
            if (other.id === o.id || other.lane !== o.lane) continue;
            const otherHalf = (other.length || 1.2) * 0.5;
            if (Math.abs(nextZ - other.z) < halfLen + otherHalf + 2.5) {
              blocked = true;
              break;
            }
          }
          const laneIdx = o.lane + 1;
          for (const c of this.chunks) {
            if (c.gaps && c.gaps[laneIdx] && Math.abs(nextZ - c.zCenter) < halfLen + 6.0) {
              blocked = true;
              break;
            }
          }
          if (!blocked && (o.z > turnLimitZ || nextZ < turnLimitZ - halfLen - 7.5)) {
            o.z = nextZ;
          }
        }
      } else {
        o.z += dz;
      }
    }

    for (const item of this.collectibles) {
      item.z += dz;
    }
    this.nextChunkZ += dz;

    this.chunks = this.chunks.filter((c) => c.zCenter < 34);
    this.obstacles = this.obstacles.filter((o) => o.z < 30);
    this.collectibles = this.collectibles.filter((item) => !item.collected && item.z < 20);

    this.ensureAhead(speedFactor, 130);
  }

  clearObstaclesAhead(maxDist = 38) {
    this.obstacles = this.obstacles.filter((o) => o.z < -maxDist || o.z > 6);
    for (const c of this.chunks) {
      if (c.zCenter <= 6 && c.zCenter >= -maxDist && c.gaps) {
        c.gaps = [false, false, false];
      }
    }
  }

  spawnJetpackCoinHighway(fromZ = -18, length = 85) {
    let lane = randInt(-1, 1);
    let streak = 0;
    let streakTarget = randInt(4, 5);
    for (let z = fromZ; z > fromZ - length; z -= 3.2) {
      this._spawnCollectible('coin', lane * LANE_WIDTH, 5.2, z);
      streak += 1;
      if (streak >= streakTarget) {
        streak = 0;
        streakTarget = randInt(4, 5);
        const shift = lane === -1 ? 1 : lane === 1 ? -1 : pick([-1, 1]);
        lane = Math.max(-1, Math.min(1, lane + shift));
      }
    }
  }

  ensureAhead(speedFactor = 0, horizon = 130) {
    while (this.nextChunkZ > -horizon) {
      if (this.turnWallLocked) {
        const bz = this.nextChunkZ - CHUNK_LEN * 0.5;
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: bz, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN;
        continue;
      }

      if (this.chunksSinceTurn >= this.nextTurnInterval) {
        this._pushTurnSequence();
        this.chunksSinceTurn = 0;
        this.nextTurnInterval = randInt(7, 10);
      } else {
        this._pushPatternChunk(speedFactor);
        this.chunksSinceTurn += 1;
      }
    }
  }

  _pushSafeChunk(withCoins = true) {
    const cz = this.nextChunkZ - CHUNK_LEN * 0.5;
    this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps: [false, false, false] });
    if (withCoins) {
      const lane = randInt(-1, 1);
      this._spawnCoinLine(lane, cz + 4, cz - 4, 0.75, 4);
    }
    this.nextChunkZ -= CHUNK_LEN;
    this.chunkCursor += 1;
    this.prevTrainLanes = [];
    this.prevOccupiedLanes = [];
    this.prevOpenLanes = [-1, 0, 1];
    this.prevSafeLanes = [-1, 0, 1];
    this.consecutiveTrains = 0;
    this.chunksSinceBreather = 0;
    this.prevWasRampTrain = false;
    this.lastPatternId = 0;
  }

  _pushTurnSequence() {
    const approachZ = this.nextChunkZ - CHUNK_LEN * 0.5;
    this.chunks.push({ id: this.uid++, type: 'approach', zCenter: approachZ, gaps: [false, false, false] });
    this._spawnCoinLine(0, approachZ + 4, approachZ - 4, 0.75, 3);
    this.nextChunkZ -= CHUNK_LEN;

    const plazaZ = this.nextChunkZ - CHUNK_LEN * 0.5;
    const roll = Math.random();
    const type = roll < 0.34 ? 'turn_left' : roll < 0.68 ? 'turn_right' : 'turn_fork';

    const otherBiomes = this.biomes.filter((_, idx) => idx !== this.activeBiomeIndex);
    const leftBiome = pick(otherBiomes) || this.biomes[0];
    const rightBiome =
      pick(otherBiomes.filter((b) => b.id !== leftBiome.id)) ||
      this.biomes[(this.activeBiomeIndex + 1) % this.biomes.length];

    this.chunks.push({
      id: this.uid++,
      type,
      zCenter: plazaZ,
      leftBiome,
      rightBiome,
      turned: false
    });
    this.nextChunkZ -= CHUNK_LEN;
    this.turnWallLocked = true;
  }

  _getPatternPool(speedFactor) {
    if (speedFactor < 0.12) return [1, 2, 6, 10, 16, 18];
    if (speedFactor < 0.30) return [1, 2, 4, 5, 6, 7, 10, 16, 17, 18, 19, 20];
    if (speedFactor < 0.55) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 16, 17, 18, 19, 20];
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  }

  _getPatternMeta(id, mirror, biome) {
    const L = (l) => l * mirror;
    const base = {
      id,
      mirror,
      span: 1,
      hasBarrier: false,
      hasTrain: false,
      hasRampTrain: false,
      hasExpress: false,
      hasChasm: false,
      hasTotem: false,
      dense: false,
      isBreather: false,
      trainLanes: [],
      expressLanes: [],
      barrierLanes: [],
      nonTrainObstacleLanes: [],
      occupiedLanes: [],
      openLanes: [-1, 0, 1],
      entryLanes: [-1, 0, 1],
      exitLanes: [-1, 0, 1]
    };

    switch (id) {
      case 1:
        return {
          ...base,
          hasTrain: true,
          trainLanes: [L(-1)],
          occupiedLanes: [L(-1)],
          openLanes: [L(0), L(1)],
          entryLanes: [L(0), L(1)],
          exitLanes: [L(0), L(1)]
        };
      case 2:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasRampTrain: true,
          trainLanes: [L(0)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [L(0)],
          openLanes: [L(-1), L(1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 3:
        return {
          ...base,
          hasBarrier: true,
          hasTrain: true,
          dense: true,
          trainLanes: [L(-1), L(1)],
          barrierLanes: [L(0)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [-1, 0, 1],
          openLanes: [],
          entryLanes: [L(0)],
          exitLanes: [L(0)]
        };
      case 4:
        return {
          ...base,
          hasBarrier: true,
          barrierLanes: [L(0), L(1)],
          nonTrainObstacleLanes: [L(0), L(1)],
          occupiedLanes: [L(0), L(1)],
          openLanes: [L(-1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 5:
        return {
          ...base,
          hasBarrier: true,
          barrierLanes: [L(-1)],
          nonTrainObstacleLanes: [L(-1)],
          occupiedLanes: [L(-1)],
          openLanes: [L(0), L(1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 6:
        return {
          ...base,
          isBreather: true,
          hasTotem: false,
          nonTrainObstacleLanes: [],
          occupiedLanes: [],
          openLanes: [-1, 0, 1],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 7:
        if (biome.hasChasm) {
          return {
            ...base,
            hasChasm: true,
            nonTrainObstacleLanes: [L(-1), L(1)],
            occupiedLanes: [L(-1), L(1)],
            openLanes: [L(0)],
            entryLanes: [L(0)],
            exitLanes: [L(0)]
          };
        }
        return {
          ...base,
          hasBarrier: true,
          barrierLanes: [L(-1), L(1)],
          nonTrainObstacleLanes: [L(-1), L(1)],
          occupiedLanes: [L(-1), L(1)],
          openLanes: [L(0)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 8:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasExpress: true,
          trainLanes: [L(1)],
          expressLanes: [L(1)],
          occupiedLanes: [L(1)],
          openLanes: [L(-1), L(0)],
          entryLanes: [L(-1), L(0)],
          exitLanes: [L(-1), L(0)]
        };
      case 9:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasRampTrain: true,
          hasBarrier: true,
          trainLanes: [L(-1)],
          barrierLanes: [L(1)],
          nonTrainObstacleLanes: [L(-1), L(1)],
          occupiedLanes: [L(-1), L(1)],
          openLanes: [L(0)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 10:
        return {
          ...base,
          hasBarrier: true,
          barrierLanes: [L(0)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [L(0)],
          openLanes: [L(-1), L(1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 11:
        if (biome.hasChasm) {
          return {
            ...base,
            hasChasm: true,
            dense: true,
            nonTrainObstacleLanes: [-1, 0, 1],
            occupiedLanes: [-1, 0, 1],
            openLanes: [],
            entryLanes: [-1, 0, 1],
            exitLanes: [-1, 0, 1]
          };
        }
        return {
          ...base,
          hasTrain: true,
          hasBarrier: true,
          trainLanes: [L(-1)],
          barrierLanes: [L(0)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [L(-1), L(0)],
          openLanes: [L(1)],
          entryLanes: [L(0), L(1)],
          exitLanes: [L(0), L(1)]
        };
      case 12:
        return {
          ...base,
          hasBarrier: true,
          hasTotem: true,
          dense: true,
          barrierLanes: [L(-1), L(0)],
          nonTrainObstacleLanes: [-1, 0, 1],
          occupiedLanes: [-1, 0, 1],
          openLanes: [],
          entryLanes: [L(-1), L(0)],
          exitLanes: [L(-1), L(0)]
        };
      case 13:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasRampTrain: true,
          hasExpress: true,
          dense: true,
          trainLanes: [-1, 0, 1],
          expressLanes: [L(-1), L(1)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [-1, 0, 1],
          openLanes: [],
          entryLanes: [L(0)],
          exitLanes: [L(0)]
        };
      case 14:
        return {
          ...base,
          hasBarrier: true,
          hasTotem: true,
          dense: true,
          barrierLanes: [L(0), L(1)],
          nonTrainObstacleLanes: [-1, 0, 1],
          occupiedLanes: [-1, 0, 1],
          openLanes: [],
          entryLanes: [L(0), L(1)],
          exitLanes: [L(0), L(1)]
        };
      case 15:
        return {
          ...base,
          hasTrain: true,
          hasBarrier: true,
          dense: true,
          trainLanes: [L(0)],
          barrierLanes: [L(-1), L(1)],
          nonTrainObstacleLanes: [L(-1), L(1)],
          occupiedLanes: [-1, 0, 1],
          openLanes: [],
          entryLanes: [L(-1), L(1)],
          exitLanes: [L(-1), L(1)]
        };
      case 16:
        return {
          ...base,
          hasTrain: true,
          isBreather: true,
          trainLanes: [L(1)],
          occupiedLanes: [L(1)],
          openLanes: [L(-1), L(0)],
          entryLanes: [L(-1), L(0)],
          exitLanes: [L(-1), L(0)]
        };
      case 17:
        return {
          ...base,
          hasTrain: true,
          trainLanes: [L(-1), L(1)],
          occupiedLanes: [L(-1), L(1)],
          openLanes: [L(0)],
          entryLanes: [L(0)],
          exitLanes: [L(0)]
        };
      case 18:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasRampTrain: true,
          isBreather: true,
          trainLanes: [L(-1)],
          nonTrainObstacleLanes: [L(-1)],
          occupiedLanes: [L(-1)],
          openLanes: [L(0), L(1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 19:
        return {
          ...base,
          span: 2,
          hasTrain: true,
          hasRampTrain: true,
          endsNearBoundary: true,
          trainLanes: [L(0), L(1)],
          nonTrainObstacleLanes: [L(0)],
          occupiedLanes: [L(0), L(1)],
          openLanes: [L(-1)],
          entryLanes: [-1, 0, 1],
          exitLanes: [-1, 0, 1]
        };
      case 20:
      default:
        return {
          ...base,
          hasTrain: true,
          trainLanes: [L(-1), L(1)],
          occupiedLanes: [L(-1), L(1)],
          openLanes: [L(0)],
          entryLanes: [L(0)],
          exitLanes: [L(0)]
        };
    }
  }

  _isCandidateAllowed(meta, isPreTurn) {
    const now = this.chunkCursor;

    if (meta.id === this.lastPatternId) return false;

    if (isPreTurn && (meta.span > 1 || meta.hasChasm || meta.hasExpress || meta.hasRampTrain || meta.dense)) {
      return false;
    }

    // No consecutive barriers & no barrier directly after a train
    if (meta.hasBarrier && now < this.barrierBlockedUntilChunk) return false;

    // No close double ramp+train & no ramp right after a train
    if (meta.hasRampTrain && (now < this.rampTrainBlockedUntilChunk || now < this.trainEndChunk + 1)) {
      return false;
    }

    // Express train sightline & spacing safety
    if (meta.hasExpress) {
      if (now < this.expressBlockedUntilChunk) return false;
      if (meta.expressLanes.some((l) => this.prevOccupiedLanes.includes(l))) return false;
      if (meta.id === 13 && !this.prevOpenLanes.includes(0)) return false;
    }

    // Chasm cooldown & anti-occlusion after trains/barriers
    if (meta.hasChasm) {
      if (now < this.chasmBlockedUntilChunk || now < this.trainEndChunk + 1 || now < this.barrierBlockedUntilChunk - 1 || this.noChasmChunks > 0) {
        return false;
      }
    }

    // Dense (all 3 lanes active) separation
    if (meta.dense && (now < this.denseBlockedUntilChunk || now === this.trainEndChunk)) {
      return false;
    }

    // Train continuity & anti-occlusion behind trains
    if (meta.hasTrain && this.consecutiveTrains >= (this.prevWasRampTrain ? 3 : 2)) return false;
    if (now === this.trainEndChunk) {
      if (meta.nonTrainObstacleLanes.some((l) => this.prevTrainLanes.includes(l))) return false;
      if (meta.hasTrain && !meta.openLanes.some((l) => !this.prevTrainLanes.includes(l))) {
        return false;
      }
    }

    // Guaranteed lane reachability from previous safe exit lanes
    const nextLanes = meta.openLanes.length > 0 ? meta.openLanes : meta.entryLanes;
    const reachable = this.prevSafeLanes.some((p) => nextLanes.some((n) => Math.abs(p - n) <= 1));
    if (!reachable) return false;

    return true;
  }

  _spawnPattern(meta, cz, gaps) {
    const laneM = (l) => l * meta.mirror;

    switch (meta.id) {
      case 1: {
        const l = laneM(-1);
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l, z: cz, length: 10.5 });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        break;
      }
      case 2: {
        const l = laneM(0);
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: l, z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l, z: cz - 5.5, length: 11.2 });
        this._spawnCoinLine(l, cz - 1, cz - 10, 3.65, 5);
        break;
      }
      case 3: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(1), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(0), z: cz });
        this._spawnCoinArc(laneM(0), cz, 2.35);
        break;
      }
      case 4: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(1), z: cz });
        this._spawnCoinLine(laneM(0), cz + 3, cz - 3, 0.55, 3);
        this._spawnCoinLine(laneM(-1), cz + 3, cz - 3, 0.75, 3);
        break;
      }
      case 5: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz });
        this._spawnCollectible('gem', laneM(0) * LANE_WIDTH, 1.0, cz);
        this._spawnCoinLine(laneM(1), cz + 4, cz - 4, 0.75, 4);
        break;
      }
      case 6: {
        this._spawnCoinLine(laneM(-1), cz + 4, cz - 4, 0.75, 4);
        this._spawnCoinArc(laneM(0), cz, 2.0);
        break;
      }
      case 7: {
        if (meta.hasChasm) {
          gaps[laneM(-1) + 1] = true;
          gaps[laneM(1) + 1] = true;
          this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        } else {
          this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz });
          this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(1), z: cz });
          this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        }
        break;
      }
      case 8: {
        const l = laneM(1);
        this.obstacles.push({
          id: this.uid++,
          kind: 'express_train',
          lane: l,
          z: cz - 9.5,
          length: 11,
          expressSpeed: 11 + (this.currentSpeedFactor || 0) * 9,
          engineActive: false,
          hornPlayed: false
        });
        this._spawnCoinLine(laneM(-1), cz + 4, cz - 14, 0.75, 6);
        break;
      }
      case 9: {
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: laneM(-1), z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz - 5.5, length: 11.2 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(1), z: cz });
        this._spawnCoinLine(laneM(-1), cz - 1, cz - 10, 3.65, 5);
        break;
      }
      case 10: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(0), z: cz });
        const pKind = pick(['sneakers', 'sneakers', 'magnet', 'jetpack', 'multiplier']);
        this._spawnCollectible(pKind, laneM(0) * LANE_WIDTH, 2.35, cz);
        break;
      }
      case 11: {
        if (meta.hasChasm) {
          gaps[0] = true;
          gaps[1] = true;
          gaps[2] = true;
          this._spawnCoinArc(laneM(0), cz, 2.4);
          this._spawnCoinArc(laneM(-1), cz, 2.4);
        } else {
          this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz, length: 10.5 });
          this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
          this._spawnCoinLine(laneM(1), cz + 4, cz - 4, 0.75, 4);
        }
        break;
      }
      case 12: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(1), z: cz });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.55, 3);
        break;
      }
      case 13: {
        const expSpd = 12 + (this.currentSpeedFactor || 0) * 9;
        this.obstacles.push({
          id: this.uid++,
          kind: 'express_train',
          lane: laneM(-1),
          z: cz - 9.5,
          length: 11,
          expressSpeed: expSpd,
          engineActive: false,
          hornPlayed: false
        });
        this.obstacles.push({
          id: this.uid++,
          kind: 'express_train',
          lane: laneM(1),
          z: cz - 9.5,
          length: 11,
          expressSpeed: expSpd,
          engineActive: false,
          hornPlayed: false
        });
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: laneM(0), z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(0), z: cz - 5.5, length: 11.2 });
        this._spawnCollectible('gem', laneM(0) * LANE_WIDTH, 3.85, cz - 5);
        break;
      }
      case 14: {
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(-1), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(1), z: cz });
        break;
      }
      case 15: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(0), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(1), z: cz });
        if (Math.random() < 0.35) {
          const pKind = pick(['sneakers', 'sneakers', 'magnet', 'jetpack', 'multiplier']);
          this._spawnCollectible(pKind, laneM(0) * LANE_WIDTH, 3.9, cz);
        } else {
          this._spawnCoinLine(laneM(-1), cz + 4, cz - 4, 0.75, 4);
        }
        break;
      }
      case 16: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(1), z: cz, length: 10.5 });
        this._spawnCoinLine(laneM(-1), cz + 4, cz - 4, 0.75, 4);
        this._spawnCoinArc(laneM(0), cz, 2.0);
        break;
      }
      case 17: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(1), z: cz, length: 10.5 });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        if (Math.random() < 0.35) {
          this._spawnCollectible('gem', laneM(0) * LANE_WIDTH, 1.0, cz);
        }
        break;
      }
      case 18: {
        const l = laneM(-1);
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: l, z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l, z: cz - 5.5, length: 11.2 });
        this._spawnCoinLine(l, cz - 1, cz - 10, 3.65, 5);
        this._spawnCoinLine(laneM(1), cz + 2, cz - 8, 0.75, 4);
        break;
      }
      case 19: {
        const l1 = laneM(0);
        const l2 = laneM(1);
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: l1, z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l1, z: cz - 5.5, length: 11.2 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l2, z: cz - 11.5, length: 10.5 });
        this._spawnCoinLine(l1, cz - 1, cz - 9, 3.65, 4);
        this._spawnCoinLine(l2, cz - 8, cz - 16, 3.65, 4);
        break;
      }
      case 20:
      default: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(1), z: cz, length: 10.5 });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        if (Math.random() < 0.75) {
          this._spawnCollectible('sneakers', laneM(0) * LANE_WIDTH, 1.0, cz);
        }
        break;
      }
    }
  }

  _pushPatternChunk(speedFactor) {
    const cz = this.nextChunkZ - CHUNK_LEN * 0.5;
    const biome = this.biomes[this.activeBiomeIndex];
    this.currentSpeedFactor = speedFactor;

    if (biome.hasChasm && this.lastWasChasm) {
      this._pushSafeChunk(true);
      this.lastWasChasm = false;
      return;
    }
    if (this.noChasmChunks > 0) this.noChasmChunks -= 1;

    const pool = this._getPatternPool(speedFactor);
    const isPreTurn = this.chunksSinceTurn >= this.nextTurnInterval - 1;
    let candidates = [];
    for (const id of pool) {
      for (const mirror of [1, -1]) {
        const meta = this._getPatternMeta(id, mirror, biome);
        if (this._isCandidateAllowed(meta, isPreTurn)) {
          candidates.push(meta);
        }
      }
    }

    if (this.chunksSinceBreather >= 5) {
      const breathers = candidates.filter((m) => m.isBreather || (m.openLanes.length >= 2 && !m.dense));
      if (breathers.length > 0) {
        candidates = breathers;
      }
    }

    if (candidates.length === 0) {
      this._pushSafeChunk(true);
      return;
    }

    const meta = pick(candidates);
    const gaps = [false, false, false];
    this._spawnPattern(meta, cz, gaps);

    if (meta.span === 2) {
      this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
      this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
      this.nextChunkZ -= CHUNK_LEN * 2;
    } else {
      this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
      this.nextChunkZ -= CHUNK_LEN;
    }

    const end = this.chunkCursor + meta.span;
    this.chunkCursor = end;
    this.lastPatternId = meta.id;

    if (meta.hasBarrier) {
      this.barrierBlockedUntilChunk = Math.max(this.barrierBlockedUntilChunk, end + 2);
    }
    if (meta.hasTrain) {
      this.trainEndChunk = end;
      this.barrierBlockedUntilChunk = Math.max(
        this.barrierBlockedUntilChunk,
        end + (meta.span === 1 || meta.endsNearBoundary ? 2 : 1)
      );
      this.consecutiveTrains += 1;
    } else {
      this.consecutiveTrains = 0;
    }
    this.prevWasRampTrain = Boolean(meta.hasRampTrain);
    if (meta.hasRampTrain) {
      this.rampTrainBlockedUntilChunk = Math.max(this.rampTrainBlockedUntilChunk, end + 2);
    }
    if (meta.hasExpress) {
      this.expressBlockedUntilChunk = Math.max(this.expressBlockedUntilChunk, end + 4);
      this.noChasmChunks = Math.max(this.noChasmChunks, 3);
    }
    if (meta.hasChasm) {
      this.chasmBlockedUntilChunk = Math.max(this.chasmBlockedUntilChunk, end + 3);
      this.noChasmChunks = 3;
      this.lastWasChasm = true;
    } else {
      this.lastWasChasm = false;
    }
    if (meta.dense) {
      this.denseBlockedUntilChunk = Math.max(this.denseBlockedUntilChunk, end + 2);
    }

    this.chunksSinceBreather = meta.isBreather ? 0 : this.chunksSinceBreather + meta.span;
    this.prevTrainLanes = meta.trainLanes;
    this.prevOccupiedLanes = meta.occupiedLanes;
    this.prevOpenLanes = meta.openLanes;
    this.prevSafeLanes = meta.exitLanes.length > 0 ? meta.exitLanes : [-1, 0, 1];
  }

  _spawnCollectible(kind, x, y, z) {
    this.collectibles.push({ id: this.uid++, kind, x, y, z, collected: false });
  }

  _spawnCoinLine(lane, zStart, zEnd, y, count) {
    const x = lane * LANE_WIDTH;
    for (let i = 0; i < count; i += 1) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const z = zStart + (zEnd - zStart) * t;
      this._spawnCollectible('coin', x, y, z);
    }
  }

  _spawnCoinArc(lane, zCenter, peakY) {
    const x = lane * LANE_WIDTH;
    for (let i = -2; i <= 2; i += 1) {
      const t = i / 2;
      const y = peakY - t * t * (peakY - 0.8);
      this._spawnCollectible('coin', x, y, zCenter - i * 1.4);
    }
  }
}
