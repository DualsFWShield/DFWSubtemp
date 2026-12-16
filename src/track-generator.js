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
    this.noChasmChunks = 0;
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

    for (let i = 0; i < 6; i += 1) {
      this._pushSafeChunk(i >= 4);
    }
    this.ensureAhead(0, 130);
  }

  resetAfterTurn(newBiomeIndex) {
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
    this.ensureAhead(0, 130);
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
            if (Math.abs(nextZ - other.z) < halfLen + otherHalf + 2.0) {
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
    for (let z = fromZ; z > fromZ - length; z -= 3.2) {
      const lane = randInt(-1, 1);
      this._spawnCollectible('coin', lane * LANE_WIDTH, 5.4, z);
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

  _pushPatternChunk(speedFactor) {
    const cz = this.nextChunkZ - CHUNK_LEN * 0.5;
    const mirror = Math.random() < 0.5 ? 1 : -1;
    const biome = this.biomes[this.activeBiomeIndex];
    const tier = speedFactor > 0.6 ? 3 : speedFactor > 0.25 ? 2 : 1;

    const gaps = [false, false, false];
    if (biome.hasChasm && this.lastWasChasm) {
      this._pushSafeChunk(true);
      this.lastWasChasm = false;
      return;
    }
    if (this.noChasmChunks > 0) this.noChasmChunks -= 1;
    let patternId = randInt(1, tier === 1 ? 10 : tier === 2 ? 15 : 18);
    if ((patternId === 8 || patternId === 13) && this.lastWasChasm) {
      patternId = 1;
    }
    if (patternId === 8 || patternId === 13) {
      this.noChasmChunks = 3;
    }
    this.lastWasChasm = Boolean(biome.hasChasm && this.noChasmChunks <= 0 && (patternId === 7 || patternId === 11));
    const laneM = (l) => l * mirror;

    switch (patternId) {
      case 1: {
        const l = laneM(-1);
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l, z: cz, length: 10.5 });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.75, 4);
        break;
      }
      case 2: {
        // 2-chunk 24m allocation so ramp + train never overflow into next chunk
        const l = laneM(0);
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: l, z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: l, z: cz - 5.5, length: 11.2 });
        this._spawnCoinLine(l, cz - 1, cz - 10, 3.65, 5);
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN * 2;
        return;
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
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(-1), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(1), z: cz });
        this._spawnCollectible('gem', laneM(0) * LANE_WIDTH, 1.0, cz);
        break;
      }
      case 6: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(0), z: cz + 5.5 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz - 6.0 });
        this._spawnCoinArc(laneM(0), cz + 5.5, 2.2);
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN * 2;
        return;
      }
      case 7: {
        if (biome.hasChasm && this.noChasmChunks <= 0) {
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
          expressSpeed: 17,
          engineActive: false,
          hornPlayed: false
        });
        this._spawnCoinLine(laneM(-1), cz + 4, cz - 14, 0.75, 6);
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN * 2;
        return;
      }
      case 9: {
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: laneM(-1), z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(-1), z: cz - 5.5, length: 11.2 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(1), z: cz });
        this._spawnCoinLine(laneM(-1), cz - 1, cz - 10, 3.65, 5);
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN * 2;
        return;
      }
      case 10: {
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(0), z: cz + 2 });
        const pKind = pick(['magnet', 'jetpack', 'sneakers', 'multiplier']);
        this._spawnCollectible(pKind, laneM(0) * LANE_WIDTH, 2.35, cz + 2);
        break;
      }
      case 11: {
        if (biome.hasChasm && this.noChasmChunks <= 0) {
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
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz + 3 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(1), z: cz - 3 });
        this._spawnCoinLine(laneM(0), cz + 4, cz - 4, 0.55, 3);
        break;
      }
      case 13: {
        this.obstacles.push({
          id: this.uid++,
          kind: 'express_train',
          lane: laneM(-1),
          z: cz - 9.5,
          length: 11,
          expressSpeed: 18,
          engineActive: false,
          hornPlayed: false
        });
        this.obstacles.push({
          id: this.uid++,
          kind: 'express_train',
          lane: laneM(1),
          z: cz - 9.5,
          length: 11,
          expressSpeed: 18,
          engineActive: false,
          hornPlayed: false
        });
        this.obstacles.push({ id: this.uid++, kind: 'ramp', lane: laneM(0), z: cz + 2.5, length: 4.8 });
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(0), z: cz - 5.5, length: 11.2 });
        this._spawnCollectible('gem', laneM(0) * LANE_WIDTH, 3.85, cz - 5);
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
        this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz - CHUNK_LEN, gaps: [false, false, false] });
        this.nextChunkZ -= CHUNK_LEN * 2;
        return;
      }
      case 14: {
        this.obstacles.push({ id: this.uid++, kind: 'totem', lane: laneM(-1), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(0), z: cz });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(1), z: cz });
        break;
      }
      default: {
        this.obstacles.push({ id: this.uid++, kind: 'train', lane: laneM(0), z: cz, length: 10.5 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_low', lane: laneM(-1), z: cz + 2 });
        this.obstacles.push({ id: this.uid++, kind: 'barrier_high', lane: laneM(1), z: cz - 2 });
        if (Math.random() < 0.35) {
          const pKind = pick(['magnet', 'jetpack', 'sneakers', 'multiplier']);
          this._spawnCollectible(pKind, laneM(0) * LANE_WIDTH, 3.9, cz);
        } else {
          this._spawnCoinLine(laneM(-1), cz + 4, cz - 4, 0.75, 4);
        }
        break;
      }
    }

    this.chunks.push({ id: this.uid++, type: 'straight', zCenter: cz, gaps });
    this.nextChunkZ -= CHUNK_LEN;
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
