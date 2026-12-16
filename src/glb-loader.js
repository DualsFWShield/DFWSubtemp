import { createMat4, setIdentity, multiplyMat4 } from './math3d.js';

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16
};

const COMP_BYTES = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4
};

function readComponent(view, byteOffset, componentType) {
  switch (componentType) {
    case 5120:
      return view.getInt8(byteOffset);
    case 5121:
      return view.getUint8(byteOffset);
    case 5122:
      return view.getInt16(byteOffset, true);
    case 5123:
      return view.getUint16(byteOffset, true);
    case 5125:
      return view.getUint32(byteOffset, true);
    case 5126:
    default:
      return view.getFloat32(byteOffset, true);
  }
}

function readAccessor(gltf, view, binStart, accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const count = acc.count;
  const numComp = TYPE_COUNTS[acc.type] || 1;
  const compSize = COMP_BYTES[acc.componentType] || 4;
  const stride = bv.byteStride || numComp * compSize;
  const baseOffset = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);

  const out = acc.type === 'SCALAR' ? new Uint32Array(count) : new Float32Array(count * numComp);
  const normScale = acc.normalized
    ? (acc.componentType === 5121 ? 1 / 255
      : acc.componentType === 5123 ? 1 / 65535
      : acc.componentType === 5120 ? 1 / 127
      : acc.componentType === 5122 ? 1 / 32767
      : 1)
    : 1;
  for (let i = 0; i < count; i += 1) {
    const elemOffset = baseOffset + i * stride;
    for (let c = 0; c < numComp; c += 1) {
      out[i * numComp + c] = readComponent(view, elemOffset + c * compSize, acc.componentType) * normScale;
    }
  }
  return out;
}

function composeMatrixFromTRS(out, tx, ty, tz, qx, qy, qz, qw, sx, sy, sz) {
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;

  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;

  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;

  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

function composeNodeLocalMatrix(node, out = createMat4()) {
  if (node.matrix && node.matrix.length === 16) {
    out.set(node.matrix);
    return out;
  }

  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  return composeMatrixFromTRS(out, tx, ty, tz, qx, qy, qz, qw, sx, sy, sz);
}

function slerpQuat(out, a, offA, b, offB, t) {
  let ax = a[offA], ay = a[offA + 1], az = a[offA + 2], aw = a[offA + 3];
  let bx = b[offB], by = b[offB + 1], bz = b[offB + 2], bw = b[offB + 3];
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }

  let s0, s1;
  if (dot > 0.9995) {
    s0 = 1 - t;
    s1 = t;
  } else {
    const omega = Math.acos(Math.min(1, dot));
    const sinOmega = Math.sin(omega);
    s0 = Math.sin((1 - t) * omega) / sinOmega;
    s1 = Math.sin(t * omega) / sinOmega;
  }

  const rx = s0 * ax + s1 * bx;
  const ry = s0 * ay + s1 * by;
  const rz = s0 * az + s1 * bz;
  const rw = s0 * aw + s1 * bw;
  const len = Math.hypot(rx, ry, rz, rw) || 1;
  out[0] = rx / len;
  out[1] = ry / len;
  out[2] = rz / len;
  out[3] = rw / len;
}

function computeNormalMatrix3(m) {
  const a00 = m[0], a01 = m[1], a02 = m[2];
  const a10 = m[4], a11 = m[5], a12 = m[6];
  const a20 = m[8], a21 = m[9], a22 = m[10];

  const c00 = a11 * a22 - a12 * a21;
  const c01 = a12 * a20 - a10 * a22;
  const c02 = a10 * a21 - a11 * a20;
  const c10 = a21 * a02 - a22 * a01;
  const c11 = a22 * a00 - a20 * a02;
  const c12 = a20 * a01 - a21 * a00;
  const c20 = a01 * a12 - a02 * a11;
  const c21 = a02 * a10 - a00 * a12;
  const c22 = a00 * a11 - a01 * a10;

  const det = a00 * c00 + a01 * c01 + a02 * c02;
  const invDet = Math.abs(det) > 1e-8 ? 1 / det : 1;

  return [
    c00 * invDet, c01 * invDet, c02 * invDet,
    c10 * invDet, c11 * invDet, c12 * invDet,
    c20 * invDet, c21 * invDet, c22 * invDet
  ];
}

function normalizeGeometry(positions, normals, mode, normalizeAxis) {
  const vertCount = positions.length / 3;
  if (vertCount === 0) {
    return { sizeX: 1, sizeY: 1, sizeZ: 1 };
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertCount; i += 1) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const sizeX = Math.max(1e-5, maxX - minX);
  const sizeY = Math.max(1e-5, maxY - minY);
  const sizeZ = Math.max(1e-5, maxZ - minZ);
  const maxDim = Math.max(sizeX, sizeY, sizeZ);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  if (mode === 'groundStretch') {
    for (let i = 0; i < vertCount; i += 1) {
      positions[i * 3] = (positions[i * 3] - cx) / sizeX;
      positions[i * 3 + 1] = (positions[i * 3 + 1] - minY) / sizeY;
      positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) / sizeZ;

      const nx = normals[i * 3] * sizeX;
      const ny = normals[i * 3 + 1] * sizeY;
      const nz = normals[i * 3 + 2] * sizeZ;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      normals[i * 3] = nx / nLen;
      normals[i * 3 + 1] = ny / nLen;
      normals[i * 3 + 2] = nz / nLen;
    }
  } else if (mode === 'groundOriginUniform') {
    for (let i = 0; i < vertCount; i += 1) {
      positions[i * 3] = positions[i * 3] / sizeY;
      positions[i * 3 + 1] = (positions[i * 3 + 1] - minY) / sizeY;
      positions[i * 3 + 2] = positions[i * 3 + 2] / sizeY;
    }
  } else if (mode === 'groundCenterUniform') {
    const denom = normalizeAxis === 'max' ? maxDim : sizeY;
    for (let i = 0; i < vertCount; i += 1) {
      positions[i * 3] = (positions[i * 3] - cx) / denom;
      positions[i * 3 + 1] = (positions[i * 3 + 1] - minY) / denom;
      positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) / denom;
    }
  } else if (mode === 'centerUniform') {
    for (let i = 0; i < vertCount; i += 1) {
      positions[i * 3] = (positions[i * 3] - cx) / maxDim;
      positions[i * 3 + 1] = (positions[i * 3 + 1] - cy) / maxDim;
      positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) / maxDim;
    }
  }

  return { sizeX, sizeY, sizeZ };
}

function parseGlbContainer(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error('Invalid GLB header magic');
  }

  let gltf = null;
  let binStart = 0;
  let offset = 12;
  const totalLen = view.getUint32(8, true);

  while (offset + 8 <= totalLen) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataOffset = offset + 8;

    if (chunkType === CHUNK_JSON) {
      const jsonBytes = new Uint8Array(arrayBuffer, dataOffset, chunkLen);
      gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
    } else if (chunkType === CHUNK_BIN) {
      binStart = dataOffset;
    }

    offset = dataOffset + chunkLen;
  }

  if (!gltf) {
    throw new Error('GLB missing JSON chunk');
  }

  return { view, gltf, binStart };
}

/**
 * Parse a GLB v2 binary buffer into a single WebGL-ready mesh with baked node transforms.
 */
export function parseGlb(arrayBuffer, { normalizeMode = 'centerUniform', normalizeAxis = 'y' } = {}) {
  const { view, gltf, binStart } = parseGlbContainer(arrayBuffer);

  const outPositions = [];
  const outNormals = [];
  const outUvs = [];
  const outIndices = [];

  const appendPrimitive = (prim, worldMat) => {
    if (!prim.attributes || prim.attributes.POSITION === undefined) return;

    const posData = readAccessor(gltf, view, binStart, prim.attributes.POSITION);
    const normData = prim.attributes.NORMAL !== undefined
      ? readAccessor(gltf, view, binStart, prim.attributes.NORMAL)
      : null;
    const uvData = prim.attributes.TEXCOORD_0 !== undefined
      ? readAccessor(gltf, view, binStart, prim.attributes.TEXCOORD_0)
      : null;
    const idxData = prim.indices !== undefined
      ? readAccessor(gltf, view, binStart, prim.indices)
      : null;

    const vertCount = posData.length / 3;
    const vertexBase = outPositions.length / 3;
    const nMat = computeNormalMatrix3(worldMat);

    for (let i = 0; i < vertCount; i += 1) {
      const px = posData[i * 3];
      const py = posData[i * 3 + 1];
      const pz = posData[i * 3 + 2];

      outPositions.push(
        worldMat[0] * px + worldMat[4] * py + worldMat[8] * pz + worldMat[12],
        worldMat[1] * px + worldMat[5] * py + worldMat[9] * pz + worldMat[13],
        worldMat[2] * px + worldMat[6] * py + worldMat[10] * pz + worldMat[14]
      );

      if (normData) {
        const nx = normData[i * 3];
        const ny = normData[i * 3 + 1];
        const nz = normData[i * 3 + 2];
        const tx = nMat[0] * nx + nMat[3] * ny + nMat[6] * nz;
        const ty = nMat[1] * nx + nMat[4] * ny + nMat[7] * nz;
        const tz = nMat[2] * nx + nMat[5] * ny + nMat[8] * nz;
        const len = Math.hypot(tx, ty, tz) || 1;
        outNormals.push(tx / len, ty / len, tz / len);
      } else {
        outNormals.push(0, 1, 0);
      }

      if (uvData) {
        outUvs.push(uvData[i * 2], uvData[i * 2 + 1]);
      } else {
        outUvs.push(0, 0);
      }
    }

    const triCount = idxData ? idxData.length : vertCount;
    for (let i = 0; i < triCount; i += 1) {
      const rawIdx = idxData ? idxData[i] : i;
      outIndices.push(vertexBase + rawIdx);
    }

    if (!normData) {
      for (let i = 0; i < triCount; i += 3) {
        const ia = (vertexBase + (idxData ? idxData[i] : i)) * 3;
        const ib = (vertexBase + (idxData ? idxData[i + 1] : i + 1)) * 3;
        const ic = (vertexBase + (idxData ? idxData[i + 2] : i + 2)) * 3;
        const ux = outPositions[ib] - outPositions[ia];
        const uy = outPositions[ib + 1] - outPositions[ia + 1];
        const uz = outPositions[ib + 2] - outPositions[ia + 2];
        const vx = outPositions[ic] - outPositions[ia];
        const vy = outPositions[ic + 1] - outPositions[ia + 1];
        const vz = outPositions[ic + 2] - outPositions[ia + 2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        for (const base of [ia, ib, ic]) {
          outNormals[base] = nx;
          outNormals[base + 1] = ny;
          outNormals[base + 2] = nz;
        }
      }
    }
  };

  const traverseNode = (nodeIdx, parentMat) => {
    const node = gltf.nodes[nodeIdx];
    const localMat = composeNodeLocalMatrix(node);
    const worldMat = createMat4();
    multiplyMat4(worldMat, parentMat, localMat);

    if (node.mesh !== undefined && gltf.meshes && gltf.meshes[node.mesh]) {
      for (const prim of gltf.meshes[node.mesh].primitives) {
        appendPrimitive(prim, worldMat);
      }
    }

    if (node.children) {
      for (const childIdx of node.children) {
        traverseNode(childIdx, worldMat);
      }
    }
  };

  const rootMat = setIdentity(createMat4());
  const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
  const sceneObj = gltf.scenes && gltf.scenes[sceneIdx];
  const rootNodes = sceneObj && sceneObj.nodes
    ? sceneObj.nodes
    : gltf.nodes
    ? gltf.nodes.map((_, idx) => idx)
    : [];

  for (const nodeIdx of rootNodes) {
    traverseNode(nodeIdx, rootMat);
  }

  const positions = new Float32Array(outPositions);
  const normals = new Float32Array(outNormals);
  const uvs = new Float32Array(outUvs);
  const indices = new Uint16Array(outIndices);
  const bounds = normalizeGeometry(positions, normals, normalizeMode, normalizeAxis);

  return { positions, normals, uvs, indices, bounds };
}

/**
 * Fetch and parse a GLB asset from URL into a WebGL-ready mesh payload.
 */
export async function loadGlbMesh(url, options = {}) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch GLB ${url}: HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  return parseGlb(buffer, options);
}

/**
 * Runtime CPU-skinned and node-animated GLB model backed by dynamic WebGL buffers.
 */
export class AnimatedGlbModel {
  constructor(gl, arrayBuffer) {
    const { view, gltf, binStart } = parseGlbContainer(arrayBuffer);
    const gltfNodes = gltf.nodes || [];

    this.nodes = gltfNodes.map((n) => ({
      t: n.translation ? [n.translation[0], n.translation[1], n.translation[2]] : [0, 0, 0],
      r: n.rotation ? [n.rotation[0], n.rotation[1], n.rotation[2], n.rotation[3]] : [0, 0, 0, 1],
      s: n.scale ? [n.scale[0], n.scale[1], n.scale[2]] : [1, 1, 1],
      matrix: n.matrix && n.matrix.length === 16 ? new Float32Array(n.matrix) : null,
      children: n.children ? [...n.children] : []
    }));

    const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
    const sceneObj = gltf.scenes && gltf.scenes[sceneIdx];
    this.rootNodes = sceneObj && sceneObj.nodes
      ? [...sceneObj.nodes]
      : gltfNodes.map((_, idx) => idx);

    this.localMats = this.nodes.map(() => createMat4());
    this.worldMats = this.nodes.map(() => createMat4());
    this.rootIdentity = setIdentity(createMat4());
    this.workT = this.nodes.map((n) => new Float32Array(n.t));
    this.workR = this.nodes.map((n) => new Float32Array(n.r));
    this.workS = this.nodes.map((n) => new Float32Array(n.s));
    this.quatTmp = new Float32Array(4);
    this.blendMat = createMat4();

    this.skins = (gltf.skins || []).map((skin) => {
      const joints = skin.joints || [];
      let invBind = null;
      if (skin.inverseBindMatrices !== undefined) {
        invBind = readAccessor(gltf, view, binStart, skin.inverseBindMatrices);
      } else {
        invBind = new Float32Array(joints.length * 16);
        for (let j = 0; j < joints.length; j += 1) {
          invBind[j * 16] = 1;
          invBind[j * 16 + 5] = 1;
          invBind[j * 16 + 10] = 1;
          invBind[j * 16 + 15] = 1;
        }
      }
      return {
        joints,
        invBind,
        jointMats: joints.map(() => createMat4())
      };
    });

    this.animations = new Map();
    for (const anim of gltf.animations || []) {
      const channels = [];
      let duration = 0;
      for (const ch of anim.channels || []) {
        if (!ch.target || ch.target.node === undefined) continue;
        const path = ch.target.path;
        if (path !== 'translation' && path !== 'rotation' && path !== 'scale') continue;
        const sampler = anim.samplers[ch.sampler];
        const times = readAccessor(gltf, view, binStart, sampler.input);
        const values = readAccessor(gltf, view, binStart, sampler.output);
        if (times.length > 0 && times[times.length - 1] > duration) {
          duration = times[times.length - 1];
        }
        channels.push({
          nodeIdx: ch.target.node,
          path,
          interpolation: sampler.interpolation || 'LINEAR',
          times,
          values
        });
      }
      this.animations.set(anim.name || `anim_${this.animations.size}`, { duration, channels });
    }

    this.parts = [];
    const outUvs = [];
    const outIndices = [];
    let totalVerts = 0;

    for (let nodeIdx = 0; nodeIdx < gltfNodes.length; nodeIdx += 1) {
      const node = gltfNodes[nodeIdx];
      if (node.mesh === undefined || !gltf.meshes || !gltf.meshes[node.mesh]) continue;
      const skinIdx = node.skin !== undefined ? node.skin : -1;

      for (const prim of gltf.meshes[node.mesh].primitives) {
        if (!prim.attributes || prim.attributes.POSITION === undefined) continue;
        const posData = readAccessor(gltf, view, binStart, prim.attributes.POSITION);
        const normData = prim.attributes.NORMAL !== undefined
          ? readAccessor(gltf, view, binStart, prim.attributes.NORMAL)
          : null;
        const uvData = prim.attributes.TEXCOORD_0 !== undefined
          ? readAccessor(gltf, view, binStart, prim.attributes.TEXCOORD_0)
          : null;
        const jointsData = prim.attributes.JOINTS_0 !== undefined
          ? readAccessor(gltf, view, binStart, prim.attributes.JOINTS_0)
          : null;
        const weightsData = prim.attributes.WEIGHTS_0 !== undefined
          ? readAccessor(gltf, view, binStart, prim.attributes.WEIGHTS_0)
          : null;
        const idxData = prim.indices !== undefined
          ? readAccessor(gltf, view, binStart, prim.indices)
          : null;

        const vertCount = posData.length / 3;
        const vertexBase = totalVerts;
        totalVerts += vertCount;

        for (let i = 0; i < vertCount; i += 1) {
          if (uvData) {
            outUvs.push(uvData[i * 2], uvData[i * 2 + 1]);
          } else {
            outUvs.push(0, 0);
          }
        }

        const triCount = idxData ? idxData.length : vertCount;
        for (let i = 0; i < triCount; i += 1) {
          outIndices.push(vertexBase + (idxData ? idxData[i] : i));
        }

        this.parts.push({
          nodeIdx,
          skinIdx,
          posData,
          normData,
          jointsData,
          weightsData,
          vertCount,
          vertexBase
        });
      }
    }

    this.positions = new Float32Array(totalVerts * 3);
    this.normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(outUvs);
    const indices = new Uint16Array(outIndices);

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.positions.byteLength, gl.DYNAMIC_DRAW);

    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.normals.byteLength, gl.DYNAMIC_DRAW);

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    this.mesh = {
      posBuf,
      normBuf,
      uvBuf,
      idxBuf,
      count: indices.length
    };

    // Evaluate rest/idle pose to measure canonical ground offset and height scale
    this.updatePose(gl, this.hasAnimation('idle') ? 'idle' : null, 0, true);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < this.positions.length; i += 3) {
      const y = this.positions[i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minY)) {
      minY = 0;
      maxY = 1;
    }
    this.unitScale = 1 / Math.max(1e-5, maxY - minY);
    this.groundOffset = -minY * this.unitScale;
  }

  hasAnimation(name) {
    return Boolean(name && this.animations.has(name));
  }

  _updateWorldRecursive(nodeIdx, parentMat) {
    const worldMat = this.worldMats[nodeIdx];
    multiplyMat4(worldMat, parentMat, this.localMats[nodeIdx]);
    const children = this.nodes[nodeIdx].children;
    for (let i = 0; i < children.length; i += 1) {
      this._updateWorldRecursive(children[i], worldMat);
    }
  }

  _sampleChannel(ch, timeSec, outVec, compCount) {
    const { times, values, interpolation } = ch;
    const count = times.length;
    if (count === 0) return;

    if (count === 1 || timeSec <= times[0]) {
      for (let c = 0; c < compCount; c += 1) outVec[c] = values[c];
      return;
    }
    const last = count - 1;
    if (timeSec >= times[last]) {
      const base = last * compCount;
      for (let c = 0; c < compCount; c += 1) outVec[c] = values[base + c];
      return;
    }

    let lo = 0;
    let hi = last;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= timeSec) lo = mid;
      else hi = mid;
    }

    const t0 = times[lo];
    const t1 = times[hi];
    const alpha = t1 > t0 ? (timeSec - t0) / (t1 - t0) : 0;

    if (interpolation === 'STEP') {
      const base = lo * compCount;
      for (let c = 0; c < compCount; c += 1) outVec[c] = values[base + c];
      return;
    }

    if (compCount === 4) {
      slerpQuat(this.quatTmp, values, lo * 4, values, hi * 4, alpha);
      outVec[0] = this.quatTmp[0];
      outVec[1] = this.quatTmp[1];
      outVec[2] = this.quatTmp[2];
      outVec[3] = this.quatTmp[3];
    } else {
      const b0 = lo * compCount;
      const b1 = hi * compCount;
      for (let c = 0; c < compCount; c += 1) {
        outVec[c] = values[b0 + c] + (values[b1 + c] - values[b0 + c]) * alpha;
      }
    }
  }

  updatePose(gl, animName, timeSec = 0, loop = true) {
    for (let i = 0; i < this.nodes.length; i += 1) {
      const src = this.nodes[i];
      this.workT[i][0] = src.t[0]; this.workT[i][1] = src.t[1]; this.workT[i][2] = src.t[2];
      this.workR[i][0] = src.r[0]; this.workR[i][1] = src.r[1]; this.workR[i][2] = src.r[2]; this.workR[i][3] = src.r[3];
      this.workS[i][0] = src.s[0]; this.workS[i][1] = src.s[1]; this.workS[i][2] = src.s[2];
    }

    const anim = animName ? this.animations.get(animName) : null;
    if (anim) {
      const dur = anim.duration;
      const t = dur > 1e-5
        ? (loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec)))
        : 0;
      for (let i = 0; i < anim.channels.length; i += 1) {
        const ch = anim.channels[i];
        if (ch.path === 'translation') this._sampleChannel(ch, t, this.workT[ch.nodeIdx], 3);
        else if (ch.path === 'rotation') this._sampleChannel(ch, t, this.workR[ch.nodeIdx], 4);
        else if (ch.path === 'scale') this._sampleChannel(ch, t, this.workS[ch.nodeIdx], 3);
      }
    }

    for (let i = 0; i < this.nodes.length; i += 1) {
      const src = this.nodes[i];
      if (src.matrix && !anim) {
        this.localMats[i].set(src.matrix);
      } else {
        const tr = this.workT[i];
        const rt = this.workR[i];
        const sc = this.workS[i];
        composeMatrixFromTRS(
          this.localMats[i],
          tr[0], tr[1], tr[2],
          rt[0], rt[1], rt[2], rt[3],
          sc[0], sc[1], sc[2]
        );
      }
    }

    for (let i = 0; i < this.rootNodes.length; i += 1) {
      this._updateWorldRecursive(this.rootNodes[i], this.rootIdentity);
    }

    for (let s = 0; s < this.skins.length; s += 1) {
      const skin = this.skins[s];
      for (let j = 0; j < skin.joints.length; j += 1) {
        const jointWorld = this.worldMats[skin.joints[j]];
        const ibm = skin.invBind;
        const off = j * 16;
        const out = skin.jointMats[j];
        // out = jointWorld * invBindMatrix[j]
        for (let col = 0; col < 4; col += 1) {
          const b0 = ibm[off + col * 4];
          const b1 = ibm[off + col * 4 + 1];
          const b2 = ibm[off + col * 4 + 2];
          const b3 = ibm[off + col * 4 + 3];
          out[col * 4] = jointWorld[0] * b0 + jointWorld[4] * b1 + jointWorld[8] * b2 + jointWorld[12] * b3;
          out[col * 4 + 1] = jointWorld[1] * b0 + jointWorld[5] * b1 + jointWorld[9] * b2 + jointWorld[13] * b3;
          out[col * 4 + 2] = jointWorld[2] * b0 + jointWorld[6] * b1 + jointWorld[10] * b2 + jointWorld[14] * b3;
          out[col * 4 + 3] = jointWorld[3] * b0 + jointWorld[7] * b1 + jointWorld[11] * b2 + jointWorld[15] * b3;
        }
      }
    }

    const posOut = this.positions;
    const normOut = this.normals;
    const bm = this.blendMat;

    for (let p = 0; p < this.parts.length; p += 1) {
      const part = this.parts[p];
      const { posData, normData, jointsData, weightsData, vertCount, vertexBase } = part;

      if (part.skinIdx >= 0 && jointsData && weightsData) {
        const jointMats = this.skins[part.skinIdx].jointMats;
        for (let i = 0; i < vertCount; i += 1) {
          const i4 = i * 4;
          const w0 = weightsData[i4];
          const w1 = weightsData[i4 + 1];
          const w2 = weightsData[i4 + 2];
          const w3 = weightsData[i4 + 3];
          const j0 = jointMats[jointsData[i4] | 0];
          const j1 = jointMats[jointsData[i4 + 1] | 0];
          const j2 = jointMats[jointsData[i4 + 2] | 0];
          const j3 = jointMats[jointsData[i4 + 3] | 0];

          for (let k = 0; k < 16; k += 1) {
            bm[k] = j0[k] * w0 + j1[k] * w1 + j2[k] * w2 + j3[k] * w3;
          }

          const vIdx = i * 3;
          const dst = (vertexBase + i) * 3;
          const px = posData[vIdx];
          const py = posData[vIdx + 1];
          const pz = posData[vIdx + 2];

          posOut[dst] = bm[0] * px + bm[4] * py + bm[8] * pz + bm[12];
          posOut[dst + 1] = bm[1] * px + bm[5] * py + bm[9] * pz + bm[13];
          posOut[dst + 2] = bm[2] * px + bm[6] * py + bm[10] * pz + bm[14];

          if (normData) {
            const nx = normData[vIdx];
            const ny = normData[vIdx + 1];
            const nz = normData[vIdx + 2];
            const tx = bm[0] * nx + bm[4] * ny + bm[8] * nz;
            const ty = bm[1] * nx + bm[5] * ny + bm[9] * nz;
            const tz = bm[2] * nx + bm[6] * ny + bm[10] * nz;
            const len = Math.hypot(tx, ty, tz) || 1;
            normOut[dst] = tx / len;
            normOut[dst + 1] = ty / len;
            normOut[dst + 2] = tz / len;
          } else {
            normOut[dst] = 0; normOut[dst + 1] = 1; normOut[dst + 2] = 0;
          }
        }
      } else {
        const m = this.worldMats[part.nodeIdx];
        const nMat = computeNormalMatrix3(m);
        for (let i = 0; i < vertCount; i += 1) {
          const vIdx = i * 3;
          const dst = (vertexBase + i) * 3;
          const px = posData[vIdx];
          const py = posData[vIdx + 1];
          const pz = posData[vIdx + 2];

          posOut[dst] = m[0] * px + m[4] * py + m[8] * pz + m[12];
          posOut[dst + 1] = m[1] * px + m[5] * py + m[9] * pz + m[13];
          posOut[dst + 2] = m[2] * px + m[6] * py + m[10] * pz + m[14];

          if (normData) {
            const nx = normData[vIdx];
            const ny = normData[vIdx + 1];
            const nz = normData[vIdx + 2];
            const tx = nMat[0] * nx + nMat[3] * ny + nMat[6] * nz;
            const ty = nMat[1] * nx + nMat[4] * ny + nMat[7] * nz;
            const tz = nMat[2] * nx + nMat[5] * ny + nMat[8] * nz;
            const len = Math.hypot(tx, ty, tz) || 1;
            normOut[dst] = tx / len;
            normOut[dst + 1] = ty / len;
            normOut[dst + 2] = tz / len;
          } else {
            normOut[dst] = 0; normOut[dst + 1] = 1; normOut[dst + 2] = 0;
          }
        }
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, posOut);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh.normBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, normOut);
  }
}

/**
 * Fetch and instantiate an AnimatedGlbModel from URL.
 */
export async function loadAnimatedGlbModel(gl, url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch animated GLB ${url}: HTTP ${response.status}`);
  }
  const buffer = await response.arrayBuffer();
  return new AnimatedGlbModel(gl, buffer);
}
