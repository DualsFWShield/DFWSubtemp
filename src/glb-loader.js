import { createMat4, setIdentity, multiplyMat4 } from './math3d.js';

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const TYPE_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4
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
  for (let i = 0; i < count; i += 1) {
    const elemOffset = baseOffset + i * stride;
    for (let c = 0; c < numComp; c += 1) {
      out[i * numComp + c] = readComponent(view, elemOffset + c * compSize, acc.componentType);
    }
  }
  return out;
}

function composeNodeLocalMatrix(node) {
  const out = createMat4();
  if (node.matrix && node.matrix.length === 16) {
    out.set(node.matrix);
    return out;
  }

  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];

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

/**
 * Parse a GLB v2 binary buffer into a single WebGL-ready mesh with baked node transforms.
 */
export function parseGlb(arrayBuffer, { normalizeMode = 'centerUniform', normalizeAxis = 'y' } = {}) {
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
