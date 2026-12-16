/**
 * Guarantees every triangle in a mesh has outward-facing CCW winding
 * relative to its vertex normals (prevents inside-out culling under gl.CULL_FACE).
 */
export function ensureOutwardCCW(geom) {
  const { positions, normals, indices } = geom;
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i];
    const i1 = indices[i + 1];
    const i2 = indices[i + 2];

    const ax = positions[i0 * 3];
    const ay = positions[i0 * 3 + 1];
    const az = positions[i0 * 3 + 2];

    const bx = positions[i1 * 3];
    const by = positions[i1 * 3 + 1];
    const bz = positions[i1 * 3 + 2];

    const cx = positions[i2 * 3];
    const cy = positions[i2 * 3 + 1];
    const cz = positions[i2 * 3 + 2];

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;

    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;

    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;

    const nx = normals[i0 * 3] + normals[i1 * 3] + normals[i2 * 3];
    const ny = normals[i0 * 3 + 1] + normals[i1 * 3 + 1] + normals[i2 * 3 + 1];
    const nz = normals[i0 * 3 + 2] + normals[i1 * 3 + 2] + normals[i2 * 3 + 2];

    if (fx * nx + fy * ny + fz * nz < 0) {
      indices[i + 1] = i2;
      indices[i + 2] = i1;
    }
  }
  return geom;
}

export function buildBoxGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const faces = [
    { n: [0, 0, 1], v: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], v: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], v: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], v: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [1, 0, 0], v: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], v: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] }
  ];

  const faceUvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
  let offset = 0;
  for (const f of faces) {
    for (let i = 0; i < 4; i += 1) {
      positions.push(...f.v[i]);
      normals.push(...f.n);
      uvs.push(...faceUvs[i]);
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildBeveledBoxGeometry(bx = 0.08, by = bx, bz = bx) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const h = 0.5;
  const ix = h - bx;
  const iy = h - by;
  const iz = h - bz;

  const pushQuad = (a, bPt, c, d, fullUv = true) => {
    const ux = bPt[0] - a[0], uy = bPt[1] - a[1], uz = bPt[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...bPt, ...c, ...d);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (fullUv) {
      uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    } else {
      uvs.push(0.01, 0.04, 0.04, 0.04, 0.04, 0.01, 0.01, 0.01);
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  };

  const pushTri = (a, bPt, c) => {
    const ux = bPt[0] - a[0], uy = bPt[1] - a[1], uz = bPt[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...bPt, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0.01, 0.04, 0.04, 0.04, 0.025, 0.01);
    indices.push(offset, offset + 1, offset + 2);
    offset += 3;
  };

  pushQuad([-ix, -iy, h], [ix, -iy, h], [ix, iy, h], [-ix, iy, h], true);
  pushQuad([ix, -iy, -h], [-ix, -iy, -h], [-ix, iy, -h], [ix, iy, -h], true);
  pushQuad([-ix, h, iz], [ix, h, iz], [ix, h, -iz], [-ix, h, -iz], true);
  pushQuad([-ix, -h, -iz], [ix, -h, -iz], [ix, -h, iz], [-ix, -h, iz], true);
  pushQuad([h, -iy, iz], [h, -iy, -iz], [h, iy, -iz], [h, iy, iz], true);
  pushQuad([-h, -iy, -iz], [-h, -iy, iz], [-h, iy, iz], [-h, iy, -iz], true);

  pushQuad([-ix, iy, h], [ix, iy, h], [ix, h, iz], [-ix, h, iz], false);
  pushQuad([-ix, -h, iz], [ix, -h, iz], [ix, -iy, h], [-ix, -iy, h], false);
  pushQuad([ix, -iy, h], [h, -iy, iz], [h, iy, iz], [ix, iy, h], false);
  pushQuad([-h, -iy, iz], [-ix, -iy, h], [-ix, iy, h], [-h, iy, iz], false);

  pushQuad([ix, iy, -h], [-ix, iy, -h], [-ix, h, -iz], [ix, h, -iz], false);
  pushQuad([ix, -h, -iz], [-ix, -h, -iz], [-ix, -iy, -h], [ix, -iy, -h], false);
  pushQuad([h, -iy, -iz], [ix, -iy, -h], [ix, iy, -h], [h, iy, -iz], false);
  pushQuad([-ix, -iy, -h], [-h, -iy, -iz], [-h, iy, -iz], [-ix, iy, -h], false);

  pushQuad([h, iy, iz], [h, iy, -iz], [ix, h, -iz], [ix, h, iz], false);
  pushQuad([ix, -h, iz], [ix, -h, -iz], [h, -iy, -iz], [h, -iy, iz], false);
  pushQuad([-h, iy, -iz], [-h, iy, iz], [-ix, h, iz], [-ix, h, -iz], false);
  pushQuad([-ix, -h, -iz], [-ix, -h, iz], [-h, -iy, iz], [-h, -iy, -iz], false);

  pushTri([ix, iy, h], [h, iy, iz], [ix, h, iz]);
  pushTri([-ix, iy, h], [-ix, h, iz], [-h, iy, iz]);
  pushTri([ix, -iy, h], [ix, -h, iz], [h, -iy, iz]);
  pushTri([-ix, -iy, h], [-h, -iy, iz], [-ix, -h, iz]);

  pushTri([ix, iy, -h], [ix, h, -iz], [h, iy, -iz]);
  pushTri([-ix, iy, -h], [-h, iy, -iz], [-ix, h, -iz]);
  pushTri([ix, -iy, -h], [h, -iy, -iz], [ix, -h, -iz]);
  pushTri([-ix, -iy, -h], [-ix, -h, -iz], [-h, -iy, -iz]);

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildSphereGeometry(latBands = 10, lonBands = 14) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let lat = 0; lat <= latBands; lat += 1) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    for (let lon = 0; lon <= lonBands; lon += 1) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const x = Math.cos(phi) * sinT;
      const y = cosT;
      const z = Math.sin(phi) * sinT;
      positions.push(x * 0.5, y * 0.5, z * 0.5);
      normals.push(x, y, z);
      uvs.push(lon / lonBands, lat / latBands);
    }
  }

  for (let lat = 0; lat < latBands; lat += 1) {
    for (let lon = 0; lon < lonBands; lon += 1) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, first + 1, second);
      indices.push(second, first + 1, second + 1);
    }
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildCapsuleGeometry(latHalf = 5, lonBands = 12) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  const radius = 0.5;
  const halfCyl = 0.22;
  const yNorm = 0.5 / (halfCyl + radius);

  const rings = [];
  for (let i = 0; i <= latHalf; i += 1) {
    const t = (i / latHalf) * (Math.PI * 0.5);
    rings.push({
      y: (halfCyl + Math.cos(t) * radius) * yNorm,
      r: Math.sin(t) * radius,
      ny: Math.cos(t),
      nr: Math.sin(t)
    });
  }
  for (let i = 0; i <= latHalf; i += 1) {
    const t = Math.PI * 0.5 + (i / latHalf) * (Math.PI * 0.5);
    rings.push({
      y: (-halfCyl + Math.cos(t) * radius) * yNorm,
      r: Math.sin(t) * radius,
      ny: Math.cos(t),
      nr: Math.sin(t)
    });
  }

  for (let rIdx = 0; rIdx < rings.length; rIdx += 1) {
    const ring = rings[rIdx];
    for (let lon = 0; lon <= lonBands; lon += 1) {
      const phi = (lon * Math.PI * 2) / lonBands;
      const cx = Math.cos(phi);
      const sz = Math.sin(phi);
      positions.push(cx * ring.r, ring.y, sz * ring.r);
      normals.push(cx * ring.nr, ring.ny, sz * ring.nr);
      uvs.push(lon / lonBands, rIdx / (rings.length - 1));
    }
  }

  for (let rIdx = 0; rIdx < rings.length - 1; rIdx += 1) {
    for (let lon = 0; lon < lonBands; lon += 1) {
      const a = rIdx * (lonBands + 1) + lon;
      const b = a + lonBands + 1;
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildCylinderGeometry(segments = 16) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * 0.5;
    const z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5;
    const z1 = Math.sin(a1) * 0.5;
    const nx0 = Math.cos(a0);
    const nz0 = Math.sin(a0);
    const nx1 = Math.cos(a1);
    const nz1 = Math.sin(a1);

    positions.push(x0, -0.5, z0, x1, -0.5, z1, x1, 0.5, z1, x0, 0.5, z0);
    normals.push(nx0, 0, nz0, nx1, 0, nz1, nx1, 0, nz1, nx0, 0, nz0);
    uvs.push(i / segments, 1, (i + 1) / segments, 1, (i + 1) / segments, 0, i / segments, 0);
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    offset += 4;

    positions.push(0, 0.5, 0, x0, 0.5, z0, x1, 0.5, z1);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uvs.push(0.5, 0.5, x0 + 0.5, z0 + 0.5, x1 + 0.5, z1 + 0.5);
    indices.push(offset, offset + 2, offset + 1);
    offset += 3;

    positions.push(0, -0.5, 0, x1, -0.5, z1, x0, -0.5, z0);
    normals.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
    uvs.push(0.5, 0.5, x1 + 0.5, z1 + 0.5, x0 + 0.5, z0 + 0.5);
    indices.push(offset, offset + 2, offset + 1);
    offset += 3;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildTorusGeometry(majorR = 0.42, minorR = 0.12, segs = 20, tubeSegs = 8) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i += 1) {
    const u = (i / segs) * Math.PI * 2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let j = 0; j <= tubeSegs; j += 1) {
      const v = (j / tubeSegs) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const x = (majorR + minorR * cv) * cu;
      const y = minorR * sv;
      const z = (majorR + minorR * cv) * su;
      positions.push(x, y, z);
      normals.push(cv * cu, sv, cv * su);
      uvs.push(i / segs, j / tubeSegs);
    }
  }

  for (let i = 0; i < segs; i += 1) {
    for (let j = 0; j < tubeSegs; j += 1) {
      const a = i * (tubeSegs + 1) + j;
      const b = (i + 1) * (tubeSegs + 1) + j;
      indices.push(a, a + 1, b);
      indices.push(b, a + 1, b + 1);
    }
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildConeGeometry(segments = 12) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * 0.5;
    const z0 = Math.sin(a0) * 0.5;
    const x1 = Math.cos(a1) * 0.5;
    const z1 = Math.sin(a1) * 0.5;
    const midA = (a0 + a1) * 0.5;
    const nx = Math.cos(midA) * 0.894;
    const ny = 0.447;
    const nz = Math.sin(midA) * 0.894;

    positions.push(0, 0.5, 0, x0, -0.5, z0, x1, -0.5, z1);
    normals.push(nx, ny, nz, Math.cos(a0) * 0.894, ny, Math.sin(a0) * 0.894, Math.cos(a1) * 0.894, ny, Math.sin(a1) * 0.894);
    uvs.push(0.5, 0, i / segments, 1, (i + 1) / segments, 1);
    indices.push(offset, offset + 2, offset + 1);
    offset += 3;

    positions.push(0, -0.5, 0, x1, -0.5, z1, x0, -0.5, z0);
    normals.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
    uvs.push(0.5, 0.5, x1 + 0.5, z1 + 0.5, x0 + 0.5, z0 + 0.5);
    indices.push(offset, offset + 2, offset + 1);
    offset += 3;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildArchGeometry(segments = 10) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const innerR = 0.42;
  const outerR = 0.52;

  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI;
    const a1 = ((i + 1) / segments) * Math.PI;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);

    positions.push(-c0 * innerR, s0 * innerR, 0.5, -c1 * innerR, s1 * innerR, 0.5, -c1 * innerR, s1 * innerR, -0.5, -c0 * innerR, s0 * innerR, -0.5);
    normals.push(c0, -s0, 0, c1, -s1, 0, c1, -s1, 0, c0, -s0, 0);
    uvs.push(i / segments, 1, (i + 1) / segments, 1, (i + 1) / segments, 0, i / segments, 0);
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    offset += 4;

    positions.push(-c1 * outerR, s1 * outerR, 0.5, -c0 * outerR, s0 * outerR, 0.5, -c0 * outerR, s0 * outerR, -0.5, -c1 * outerR, s1 * outerR, -0.5);
    normals.push(-c1, s1, 0, -c0, s0, 0, -c0, s0, 0, -c1, s1, 0);
    uvs.push(i / segments, 1, (i + 1) / segments, 1, (i + 1) / segments, 0, i / segments, 0);
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    offset += 4;

    positions.push(-c0 * outerR, s0 * outerR, 0.5, -c1 * outerR, s1 * outerR, 0.5, -c1 * innerR, s1 * innerR, 0.5, -c0 * innerR, s0 * innerR, 0.5);
    normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    offset += 4;

    positions.push(-c1 * outerR, s1 * outerR, -0.5, -c0 * outerR, s0 * outerR, -0.5, -c0 * innerR, s0 * innerR, -0.5, -c1 * innerR, s1 * innerR, -0.5);
    normals.push(0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1);
    uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    indices.push(offset, offset + 2, offset + 1, offset, offset + 3, offset + 2);
    offset += 4;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildRampGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const pushTri = (a, b, c, n, ua, ub, uc) => {
    positions.push(...a, ...b, ...c);
    normals.push(...n, ...n, ...n);
    uvs.push(...ua, ...ub, ...uc);
    indices.push(offset, offset + 1, offset + 2);
    offset += 3;
  };
  const pushQuad = (a, b, c, d, n, fullUv = true) => {
    positions.push(...a, ...b, ...c, ...d);
    normals.push(...n, ...n, ...n, ...n);
    if (fullUv) {
      uvs.push(0, 1, 1, 1, 1, 0, 0, 0);
    } else {
      uvs.push(0.01, 1, 0.06, 1, 0.06, 0, 0.01, 0);
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  };

  const invLen = 1 / Math.SQRT2;
  pushQuad([-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5], [0, invLen, invLen], true);
  pushQuad([0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5], [0, 0, -1], false);
  pushQuad([-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5], [0, -1, 0], false);
  pushTri([0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [1, 0, 0], [0.01, 1], [0.06, 1], [0.06, 0]);
  pushTri([-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, -0.5], [-1, 0, 0], [0.01, 1], [0.06, 1], [0.01, 0]);

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildPlaneGeometry() {
  return ensureOutwardCCW({
    positions: [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5],
    normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    uvs: [0, 1, 1, 1, 1, 0, 0, 0],
    indices: [0, 1, 2, 0, 2, 3]
  });
}

export function buildOctahedronGeometry() {
  const verts = [
    [0, 0.55, 0],
    [0.5, 0, 0],
    [0, 0, 0.5],
    [-0.5, 0, 0],
    [0, 0, -0.5],
    [0, -0.55, 0]
  ];
  const tris = [
    [0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4],
    [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]
  ];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  for (const [ia, ib, ic] of tris) {
    const a = verts[ia];
    const b = verts[ib];
    const c = verts[ic];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0.5, 0, 0, 1, 1, 1);
    indices.push(offset, offset + 1, offset + 2);
    offset += 3;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildPalmFrondGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const pushDoubleTri = (a, b, c, ua, ub, uc) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...b, ...c);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(...ua, ...ub, ...uc);
    indices.push(offset, offset + 1, offset + 2);
    offset += 3;

    positions.push(...a, ...c, ...b);
    normals.push(-nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz);
    uvs.push(...ua, ...uc, ...ub);
    indices.push(offset, offset + 1, offset + 2);
    offset += 3;
  };

  const fronds = 8;
  for (let f = 0; f < fronds; f += 1) {
    const ang = (f / fronds) * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const rx = -sa, rz = ca;
    const w0 = 0.08;
    const w1 = 0.22;
    const w2 = 0.16;

    const bL = [rx * w0, 0.04, rz * w0];
    const bR = [-rx * w0, 0.04, -rz * w0];
    const m1L = [ca * 0.34 + rx * w1, 0.24, sa * 0.34 + rz * w1];
    const m1R = [ca * 0.34 - rx * w1, 0.24, sa * 0.34 - rz * w1];
    const m2L = [ca * 0.66 + rx * w2, 0.12, sa * 0.66 + rz * w2];
    const m2R = [ca * 0.66 - rx * w2, 0.12, sa * 0.66 - rz * w2];
    const tipL = [ca * 0.94 + rx * 0.04, -0.18, sa * 0.94 + rz * 0.04];
    const tipR = [ca * 0.94 - rx * 0.04, -0.18, sa * 0.94 - rz * 0.04];

    pushDoubleTri(bL, m1L, m1R, [0, 1], [0, 0.65], [1, 0.65]);
    pushDoubleTri(bL, m1R, bR, [0, 1], [1, 0.65], [1, 1]);
    pushDoubleTri(m1L, m2L, m2R, [0, 0.65], [0, 0.32], [1, 0.32]);
    pushDoubleTri(m1L, m2R, m1R, [0, 0.65], [1, 0.32], [1, 0.65]);
    pushDoubleTri(m2L, tipL, tipR, [0, 0.32], [0.2, 0], [0.8, 0]);
    pushDoubleTri(m2L, tipR, m2R, [0, 0.32], [0.8, 0], [1, 0.32]);
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildVineCurtainGeometry() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const pushDoubleQuad = (a, b, c, d, va, vb) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    positions.push(...a, ...b, ...c, ...d);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(0, va, 1, va, 1, vb, 0, vb);
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;

    positions.push(...b, ...a, ...d, ...c);
    normals.push(-nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz, -nx, -ny, -nz);
    uvs.push(1, va, 0, va, 0, vb, 1, vb);
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  };

  pushDoubleQuad([-0.5, 0, 0], [0.5, 0, 0], [0.5, -0.5, 0.08], [-0.5, -0.5, 0.08], 0, 0.5);
  pushDoubleQuad([-0.5, -0.5, 0.08], [0.5, -0.5, 0.08], [0.5, -1.0, 0.02], [-0.5, -1.0, 0.02], 0.5, 1.0);

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}

export function buildTaperedBoxGeometry(topScaleX = 1.0, topScaleZ = 1.0, botScaleX = 0.72, botScaleZ = 0.78) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  const tx = 0.5 * topScaleX;
  const tz = 0.5 * topScaleZ;
  const bx = 0.5 * botScaleX;
  const bz = 0.5 * botScaleZ;
  const hy = 0.5;

  const faces = [
    [[-bx, -hy, bz], [bx, -hy, bz], [tx, hy, tz], [-tx, hy, tz]],
    [[bx, -hy, -bz], [-bx, -hy, -bz], [-tx, hy, -tz], [tx, hy, -tz]],
    [[-tx, hy, tz], [tx, hy, tz], [tx, hy, -tz], [-tx, hy, -tz]],
    [[-bx, -hy, -bz], [bx, -hy, -bz], [bx, -hy, bz], [-bx, -hy, bz]],
    [[bx, -hy, bz], [bx, -hy, -bz], [tx, hy, -tz], [tx, hy, tz]],
    [[-bx, -hy, -bz], [-bx, -hy, bz], [-tx, hy, tz], [-tx, hy, -tz]]
  ];
  const faceUvs = [[0, 1], [1, 1], [1, 0], [0, 0]];

  for (const [a, b, c, d] of faces) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    positions.push(...a, ...b, ...c, ...d);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    for (let k = 0; k < 4; k += 1) uvs.push(...faceUvs[k]);
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    offset += 4;
  }

  return ensureOutwardCCW({ positions, normals, uvs, indices });
}
