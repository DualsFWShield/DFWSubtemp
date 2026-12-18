function makeCanvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')];
}

function bleedTransparentGreen(ctx, size = 512) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) {
      d[i] = 22;
      d[i + 1] = 101;
      d[i + 2] = 52;
    }
  }
  ctx.putImageData(img, 0, 0);
}

const anisoExtCache = new WeakMap();

function getAnisoExt(gl) {
  if (anisoExtCache.has(gl)) return anisoExtCache.get(gl);
  const ext =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
    null;
  const max = ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4) : 1;
  const entry = ext ? { ext, max } : null;
  anisoExtCache.set(gl, entry);
  return entry;
}

function uploadTexture(gl, source, clamp = false, targetTex = null, mipmap = true) {
  const tex = targetTex || gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, clamp ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (mipmap) {
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = getAnisoExt(gl);
    if (aniso) {
      gl.texParameterf(gl.TEXTURE_2D, aniso.ext.TEXTURE_MAX_ANISOTROPY_EXT, aniso.max);
    }
  }
  return tex;
}

function drawTrackSleepersOverlay(ctx) {
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(34, y + 18, 444, 34);
    ctx.fillStyle = '#382517';
    ctx.fillRect(36, y + 14, 440, 32);
    ctx.fillStyle = '#533a27';
    ctx.fillRect(40, y + 16, 432, 11);
    ctx.fillStyle = 'rgba(28, 17, 10, 0.45)';
    for (let gx = 48; gx < 456; gx += 38) {
      ctx.fillRect(gx, y + 29, 26, 3);
    }
    for (const px of [100, 378]) {
      ctx.fillStyle = '#4b3b34';
      ctx.fillRect(px, y + 18, 34, 22);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(px + 3, y + 21, 5, 5);
      ctx.fillRect(px + 26, y + 21, 5, 5);
      ctx.fillRect(px + 3, y + 32, 5, 5);
      ctx.fillRect(px + 26, y + 32, 5, 5);
    }
  }
}

function drawRampOverlay(ctx) {
  ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
  ctx.fillRect(0, 0, 42, 512);
  ctx.fillRect(470, 0, 42, 512);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(42, 0, 14, 512);
  ctx.fillRect(456, 0, 14, 512);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 28;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const cy of [120, 260, 400]) {
    ctx.beginPath();
    ctx.moveTo(148, cy + 56);
    ctx.lineTo(256, cy - 32);
    ctx.lineTo(364, cy + 56);
    ctx.stroke();
  }
}

function drawBarrierOverlay(ctx, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#18181b';
  for (let x = -512; x < 1024; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 304, 512);
    ctx.lineTo(x + 256, 512);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, 512, 18);
}

function createTrainSideTexture(gl, bodyHex, stripeHex, graffitiHex) {
  const [c, ctx] = makeCanvas(512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, bodyHex);
  grad.addColorStop(0.76, bodyHex);
  grad.addColorStop(0.77, '#1b202b');
  grad.addColorStop(1, '#10141c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 16, 512, 7);

  // Subtle horizontal brushed-metal rib seams & panel rivets
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, 268, 512, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, 272, 512, 4);

  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 294, 512, 42);
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  ctx.fillRect(0, 294, 512, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.26)';
  ctx.fillRect(0, 336, 512, 10);

  // Metallic lower skirt rivets
  ctx.fillStyle = 'rgba(226, 232, 240, 0.22)';
  for (let rx = 24; rx < 512; rx += 48) {
    ctx.beginPath();
    ctx.arc(rx, 412, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = graffitiHex;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.moveTo(40, 390);
  ctx.bezierCurveTo(160, 240, 320, 420, 470, 270);
  ctx.lineTo(470, 385);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  for (const wx of [34, 154, 286, 406]) {
    ctx.fillStyle = '#141b29';
    ctx.beginPath();
    ctx.roundRect(wx - 4, 68, 80, 174, 14);
    ctx.fill();

    const wg = ctx.createLinearGradient(wx, 74, wx + 72, 236);
    wg.addColorStop(0, '#2563eb');
    wg.addColorStop(0.5, '#60a5fa');
    wg.addColorStop(1, '#0f172a');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.roundRect(wx, 74, 72, 162, 10);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.moveTo(wx + 8, 80);
    ctx.lineTo(wx + 34, 80);
    ctx.lineTo(wx + 16, 228);
    ctx.lineTo(wx + 4, 228);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = 6;
  ctx.strokeRect(262, 54, 128, 338);
  ctx.beginPath();
  ctx.moveTo(326, 54);
  ctx.lineTo(326, 392);
  ctx.stroke();

  return uploadTexture(gl, c);
}

function createTrainFrontTexture(gl, bodyHex, ledHex, headlightHex, isExpress = false) {
  const [c, ctx] = makeCanvas(512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, bodyHex);
  grad.addColorStop(0.82, bodyHex);
  grad.addColorStop(0.83, '#181c24');
  grad.addColorStop(1, '#0d1016');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = '#18202c';
  ctx.beginPath();
  ctx.roundRect(42, 34, 428, 258, 26);
  ctx.fill();

  ctx.fillStyle = '#090d14';
  ctx.beginPath();
  ctx.roundRect(116, 48, 280, 44, 10);
  ctx.fill();
  ctx.fillStyle = ledHex;
  ctx.beginPath();
  ctx.roundRect(126, 56, 260, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isExpress ? 'EXPRESS' : 'LINE 04', 256, 71);

  const wg = ctx.createLinearGradient(58, 106, 454, 276);
  wg.addColorStop(0, '#1e3a5f');
  wg.addColorStop(0.55, '#0f172a');
  wg.addColorStop(1, '#1e293b');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.roundRect(58, 106, 396, 170, 18);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(86, 114);
  ctx.lineTo(182, 114);
  ctx.lineTo(118, 268);
  ctx.lineTo(66, 268);
  ctx.closePath();
  ctx.fill();

  // Twin windshield wipers
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(130, 268);
  ctx.lineTo(222, 198);
  ctx.moveTo(312, 268);
  ctx.lineTo(404, 198);
  ctx.stroke();

  for (const hx of [112, 400]) {
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(hx, 366, 50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(hx, 366, 43, 0, Math.PI * 2);
    ctx.fill();

    const hg = ctx.createRadialGradient(hx, 366, 6, hx, 366, 38);
    hg.addColorStop(0, '#ffffff');
    hg.addColorStop(0.55, headlightHex);
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, 366, 38, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.roundRect(184, 344, 144, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#475569';
  for (let gy = 354; gy <= 382; gy += 12) {
    ctx.fillRect(196, gy, 120, 5);
  }

  return uploadTexture(gl, c);
}

function createChevronTexture(gl, dir) {
  const [c, ctx] = makeCanvas(512);
  ctx.fillStyle = '#141821';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 20;
  ctx.strokeRect(18, 18, 476, 476);

  ctx.save();
  if (dir < 0) {
    ctx.translate(512, 0);
    ctx.scale(-1, 1);
  }

  for (const [idx, cx] of [0, 1, 2].map((i) => [i, 128 + i * 116])) {
    ctx.strokeStyle = idx === 2 ? '#fef08a' : '#fbbf24';
    ctx.lineWidth = 42;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 46, 132);
    ctx.lineTo(cx + 58, 256);
    ctx.lineTo(cx - 46, 380);
    ctx.stroke();
  }
  ctx.restore();
  return uploadTexture(gl, c, true);
}

export function createProceduralTextures(gl) {
  const textures = {};

  // 1. Track bed (multi-layer granite ballast, wood-grained sleepers & bolted tie plates)
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#4a433b';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4200; i += 1) {
      const v = 52 + ((i * 43) % 58);
      const sz = 2 + (i % 4);
      ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      ctx.fillRect((i * 137) % 512, (i * 251) % 512, sz, sz);
    }
    drawTrackSleepersOverlay(ctx);
    textures.track = uploadTexture(gl, c);
  }

  // 2. Temple Stone (varied-width Mesoamerican sandstone ashlar blocks, Aztec frieze, joint moss)
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#5c462e';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle top Aztec geometric frieze
    ctx.fillStyle = '#b49266';
    ctx.fillRect(0, 0, 512, 48);
    ctx.fillStyle = '#755939';
    for (let x = 0; x < 512; x += 48) {
      ctx.fillRect(x + 6, 10, 36, 10);
      ctx.fillRect(x + 14, 24, 20, 12);
    }

    const rowY = [52, 166, 282, 396];
    const rowH = [110, 112, 110, 112];
    const widths = [
      [148, 192, 172],
      [184, 152, 176],
      [136, 204, 172],
      [196, 160, 156]
    ];
    const shades = ['#c2a275', '#b59467', '#aa895d', '#be9d70'];

    for (let r = 0; r < rowY.length; r += 1) {
      let x = 0;
      const y = rowY[r];
      const h = rowH[r];
      for (let b = 0; b < widths[r].length; b += 1) {
        const w = widths[r][b];
        ctx.fillStyle = shades[(r + b) % shades.length];
        ctx.fillRect(x + 3, y + 3, w - 6, h - 6);
        // Top highlight & bottom shadow bevel
        ctx.fillStyle = 'rgba(255, 245, 224, 0.18)';
        ctx.fillRect(x + 4, y + 4, w - 8, 6);
        ctx.fillStyle = 'rgba(40, 26, 14, 0.24)';
        ctx.fillRect(x + 4, y + h - 9, w - 8, 5);
        // Subtle weathered crack
        if ((r + b) % 2 === 0) {
          ctx.strokeStyle = 'rgba(68, 48, 28, 0.36)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x + w * 0.35, y + 6);
          ctx.lineTo(x + w * 0.42, y + h * 0.42);
          ctx.lineTo(x + w * 0.38, y + h * 0.72);
          ctx.stroke();
        }
        x += w;
      }
      // Organic moss tucked along horizontal mortar joints
      ctx.fillStyle = 'rgba(42, 118, 54, 0.42)';
      for (let mx = 12; mx < 500; mx += 44) {
        if (((mx + r * 31) % 3) === 0) {
          ctx.fillRect(mx, y - 2, 18 + (mx % 16), 6);
        }
      }
    }

    for (let i = 0; i < 1800; i += 1) {
      const px = (i * 193) % 512;
      const py = (i * 317) % 512;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,244,220,0.08)' : 'rgba(54,38,22,0.12)';
      ctx.fillRect(px, py, 3, 3);
    }
    textures.templeStone = uploadTexture(gl, c);
  }

  // 3. Tunnel Stone
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#252932';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 128) {
        ctx.fillStyle = (x + y) % 256 === 0 ? '#303642' : '#282d38';
        ctx.fillRect(x + 4, y + 4, 120, 56);
      }
    }
    ctx.fillStyle = '#92400e';
    ctx.fillRect(0, 224, 512, 44);
    ctx.fillStyle = '#f59e0b';
    for (let x = 0; x < 512; x += 64) {
      ctx.fillRect(x, 232, 32, 28);
    }
    textures.tunnelStone = uploadTexture(gl, c);
  }

  // 4. Train Liveries
  textures.trainSide_amber = createTrainSideTexture(gl, '#f59e0b', '#fef3c7', '#fbbf24');
  textures.trainFront_amber = createTrainFrontTexture(gl, '#f59e0b', '#fbbf24', '#fef3c7');

  textures.trainSide_crimson = createTrainSideTexture(gl, '#ef4444', '#ffffff', '#fca5a5');
  textures.trainFront_crimson = createTrainFrontTexture(gl, '#ef4444', '#f87171', '#ffffff', true);

  textures.trainSide_azure = createTrainSideTexture(gl, '#3b82f6', '#e0f2fe', '#7dd3fc');
  textures.trainFront_azure = createTrainFrontTexture(gl, '#3b82f6', '#38bdf8', '#e0f2fe');

  textures.trainSide_emerald = createTrainSideTexture(gl, '#14b8a6', '#ccfbf1', '#5eead4');
  textures.trainFront_emerald = createTrainFrontTexture(gl, '#14b8a6', '#2dd4bf', '#ccfbf1');

  // 5. Train Roof
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 24; y < 512; y += 48) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(24, y, 464, 14);
    }
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(128, 72, 256, 128, 16);
    ctx.roundRect(128, 304, 256, 128, 16);
    ctx.fill();
    textures.trainRoof = uploadTexture(gl, c);
  }

  // 6. Metallic Boarding Ramp
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 512, 512);
    drawRampOverlay(ctx);
    textures.rampMetal = uploadTexture(gl, c);
  }

  // 7. Barrier
  {
    const [c, ctx] = makeCanvas(512);
    drawBarrierOverlay(ctx, 1);
    textures.barrier = uploadTexture(gl, c);
  }

  // 8. Directional Chevrons
  textures.chevronLeft = createChevronTexture(gl, -1);
  textures.chevronRight = createChevronTexture(gl, 1);

  // 9. Engraved Gold Coin Face
  {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(128, 128, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(114, 72, 28, 112);
    textures.coinFace = uploadTexture(gl, c, true);
  }

  // 10. Soft Radial Drop Shadow
  {
    const [c, ctx] = makeCanvas(256);
    const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    g.addColorStop(0, 'rgba(0,0,0,0.58)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    textures.shadowRadial = uploadTexture(gl, c, true);
  }

  // 11. Soft Rectangular Shadow
  {
    const [c, ctx] = makeCanvas(256);
    const g = ctx.createRadialGradient(128, 128, 24, 128, 128, 124);
    g.addColorStop(0, 'rgba(0,0,0,0.55)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    textures.shadowRect = uploadTexture(gl, c, true);
  }

  // 12. Soft Conical Headlight Beam (fades smoothly to zero alpha!)
  {
    const [c, ctx] = makeCanvas(256);
    ctx.clearRect(0, 0, 256, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255, 240, 185, 0.88)');
    g.addColorStop(0.45, 'rgba(255, 224, 140, 0.42)');
    g.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(106, 0);
    ctx.lineTo(150, 0);
    ctx.lineTo(246, 256);
    ctx.lineTo(10, 256);
    ctx.closePath();
    ctx.fill();
    textures.headlightBeam = uploadTexture(gl, c, true);
  }

  // 13. Alpha-Cutout Hanging Tropical Vines (transparent background, 7 sinuous stems + leaves + blossoms)
  {
    const [c, ctx] = makeCanvas(512);
    ctx.clearRect(0, 0, 512, 512);
    const stems = [52, 118, 186, 256, 328, 398, 460];
    const lengths = [340, 460, 290, 480, 360, 430, 310];
    const greens = ['#14532d', '#166534', '#16a34a', '#22c55e'];

    stems.forEach((sx, si) => {
      const len = lengths[si];
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      for (let y = 16; y <= len; y += 22) {
        const x = sx + Math.sin(y * 0.035 + si * 1.3) * 14;
        ctx.lineTo(x, y);
      }
      ctx.stroke();

      for (let y = 18; y < len; y += 24) {
        const x = sx + Math.sin(y * 0.035 + si * 1.3) * 14;
        for (const side of [-1, 1]) {
          if ((y + si) % 48 === 0 && side === 1) continue;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(side * (0.55 + ((y * 7 + si) % 5) * 0.1));
          ctx.fillStyle = greens[(y + si) % greens.length];
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(side * 16, -9, side * 28, 2);
          ctx.quadraticCurveTo(side * 14, 11, 0, 0);
          ctx.fill();
          ctx.strokeStyle = 'rgba(187, 247, 208, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(2, 0);
          ctx.lineTo(side * 22, 1);
          ctx.stroke();
          ctx.restore();
        }
        if (y % 120 === 66) {
          ctx.fillStyle = '#fbbf24';
          ctx.beginPath();
          ctx.arc(x + (si % 2 === 0 ? 10 : -10), y + 4, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
    bleedTransparentGreen(ctx, 512);
    textures.vineAlpha = uploadTexture(gl, c, true);
  }

  // 13b. Alpha-Cutout Feathery Palm Frond (central rachis + 18 pairs of curved leaflets)
  {
    const [c, ctx] = makeCanvas(512);
    ctx.clearRect(0, 0, 512, 512);
    // Central rib from bottom (v=1, y=512) to tip (v=0, y=16)
    ctx.strokeStyle = '#3f6212';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(256, 510);
    ctx.lineTo(256, 18);
    ctx.stroke();

    const pairs = 18;
    for (let i = 0; i < pairs; i += 1) {
      const t = i / (pairs - 1);
      const y = 492 - t * 456;
      const span = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92) * 215 + 32;
      const droop = 22 + (1 - t) * 18;
      for (const side of [-1, 1]) {
        const g = ctx.createLinearGradient(256, y, 256 + side * span, y + droop);
        g.addColorStop(0, '#166534');
        g.addColorStop(0.6, '#22c55e');
        g.addColorStop(1, '#84cc16');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(256, y - 5);
        ctx.quadraticCurveTo(256 + side * span * 0.55, y - 16, 256 + side * span, y + droop);
        ctx.quadraticCurveTo(256 + side * span * 0.45, y + 6, 256, y + 7);
        ctx.closePath();
        ctx.fill();
      }
    }
    bleedTransparentGreen(ctx, 512);
    textures.palmAlpha = uploadTexture(gl, c, true);
  }

  // 13c. Subway Graffiti Urban Wall Mural ("SUBTEMP · LINE 4")
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 128) {
        ctx.fillStyle = (x + y) % 256 === 0 ? '#a8b3c2' : '#94a3b8';
        ctx.fillRect(x + 3, y + 3, 122, 58);
      }
    }
    ctx.fillStyle = 'rgba(180, 125, 70, 0.24)';
    ctx.fillRect(0, 0, 512, 512);
    // Enamel station sign at top
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(36, 28, 440, 68);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(36, 28, 16, 68);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SUBTEMP · LINE 4', 262, 63);

    // Angular street-art graffiti mural: directional chevrons, 3D drop-shadow tag & paint splatters
    ctx.save();
    ctx.translate(256, 295);
    ctx.rotate(-0.1);
    // Bold diagonal spray-paint backdrop streaks
    ctx.fillStyle = '#06b6d4';
    ctx.fillRect(-195, -72, 390, 42);
    ctx.fillStyle = '#ec4899';
    ctx.fillRect(-175, -24, 350, 44);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-155, 24, 310, 36);

    // 3D drop-shadow stencil lettering
    ctx.font = '900 76px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#09090b';
    ctx.fillText('DFWS', 7, -14);
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 10;
    ctx.strokeText('DFWS', 0, -20);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('DFWS', 0, -20);

    ctx.font = '900 44px sans-serif';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 7;
    ctx.strokeText('RUN!', 0, 46);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('RUN!', 0, 46);
    ctx.restore();

    // Paint splatters
    const splatters = [
      [82, 168, 7, '#06b6d4'], [432, 182, 8, '#ec4899'],
      [96, 428, 6, '#f59e0b'], [414, 412, 9, '#06b6d4'],
      [152, 152, 5, '#fef08a'], [368, 434, 6, '#ec4899']
    ];
    for (const [sx, sy, sr, sc] of splatters) {
      ctx.fillStyle = sc;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Corner rivets & weathered edge vignette
    ctx.fillStyle = '#475569';
    for (const [rx, ry] of [[18, 18], [494, 18], [18, 494], [494, 494]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    const vig = ctx.createRadialGradient(256, 256, 150, 256, 256, 360);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(28, 20, 14, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 512);
    textures.subwayGraffiti = uploadTexture(gl, c, true);
  }

  // 13c-2. Subway Transit Map Mural ("LINE 04 · TEMPLE EXPRESS")
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(28, 28, 456, 456);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(42, 42, 428, 428);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(42, 42, 428, 54);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TRANSIT MAP · VIADUC', 256, 69);

    const lines = [
      { col: '#f59e0b', pts: [[84, 150], [200, 150], [270, 220], [428, 220]] },
      { col: '#06b6d4', pts: [[84, 340], [180, 340], [270, 220], [360, 150], [428, 150]] },
      { col: '#22c55e', pts: [[130, 420], [220, 320], [340, 320], [428, 400]] }
    ];
    for (const l of lines) {
      ctx.strokeStyle = l.col;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      l.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
      for (const [px, py] of l.pts) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Weathered sandstone dust, subtle vertical grime, crack lines, corner rivets & vignette
    ctx.fillStyle = 'rgba(165, 115, 65, 0.16)';
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 44; x < 480; x += 64) {
      ctx.fillStyle = 'rgba(28, 20, 14, 0.08)';
      ctx.fillRect(x, 28, 4, 456);
    }
    ctx.strokeStyle = 'rgba(28, 20, 14, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(74, 28);
    ctx.lineTo(96, 86);
    ctx.lineTo(84, 134);
    ctx.moveTo(418, 484);
    ctx.lineTo(392, 412);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    for (const [rx, ry] of [[16, 16], [496, 16], [16, 496], [496, 496]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    const vig = ctx.createRadialGradient(256, 256, 150, 256, 256, 360);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(20, 14, 10, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 512);
    textures.subwayMap = uploadTexture(gl, c, true);
  }

  // 13c-3. Neon Relic Street-Art Poster ("SURF!")
  {
    const [c, ctx] = makeCanvas(512);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 12;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.fillStyle = '#ec4899';
    ctx.beginPath();
    ctx.moveTo(76, 380);
    ctx.lineTo(256, 110);
    ctx.lineTo(436, 380);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.font = '900 84px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 12;
    ctx.strokeText('SURF!', 256, 305);
    ctx.fillText('SURF!', 256, 305);
    // Weathered sandstone dust, scuff cracks, corner rivets & vignette
    ctx.fillStyle = 'rgba(165, 115, 65, 0.16)';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(28, 20, 14, 0.30)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(44, 110);
    ctx.lineTo(104, 142);
    ctx.moveTo(466, 380);
    ctx.lineTo(410, 344);
    ctx.stroke();
    ctx.fillStyle = '#475569';
    for (const [rx, ry] of [[16, 16], [496, 16], [16, 496], [496, 496]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    const vig = ctx.createRadialGradient(256, 256, 150, 256, 256, 360);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(20, 14, 10, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 512);
    textures.subwayNeon = uploadTexture(gl, c, true);
  }

  // 13d. Streetwear Hoodie Jacket & Cargo Joggers (clean weave without central line)
  {
    const [c, ctx] = makeCanvas(256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#d4d4d8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(24, 24, 27, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, 152);
    ctx.lineTo(86, 198);
    ctx.moveTo(224, 152);
    ctx.lineTo(170, 198);
    ctx.stroke();
    ctx.fillStyle = 'rgba(24, 24, 27, 0.22)';
    ctx.fillRect(0, 224, 256, 32);
    textures.runnerJacket = uploadTexture(gl, c, true);
  }
  {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#e4e4e7';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(24, 24, 27, 0.32)';
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 96, 72, 64);
    ctx.strokeRect(160, 96, 72, 64);
    ctx.fillStyle = 'rgba(24, 24, 27, 0.2)';
    ctx.fillRect(0, 212, 256, 20);
    textures.runnerPants = uploadTexture(gl, c, true);
  }

  // 13e. Soft Torch Glow Halo (RGBA transparent)
  {
    const [c, ctx] = makeCanvas(128);
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255, 248, 210, 0.96)');
    g.addColorStop(0.24, 'rgba(255, 206, 105, 0.72)');
    g.addColorStop(0.55, 'rgba(245, 140, 18, 0.30)');
    g.addColorStop(1, 'rgba(245, 140, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    textures.torchGlow = uploadTexture(gl, c, true);
  }

  // 14. Warden Forged Fluted Obsidian Armor Texture
  {
    const [c, ctx] = makeCanvas(256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#27272f');
    g.addColorStop(0.5, '#18181f');
    g.addColorStop(1, '#111116');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);

    // Fluted vertical armor ribs
    for (let x = 28; x <= 228; x += 28) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, 18, 4, 220);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x + 4, 18, 4, 220);
    }

    // Gold trim channels & chevron plate seams
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 228, 228);
    ctx.beginPath();
    ctx.moveTo(28, 64);
    ctx.lineTo(128, 118);
    ctx.lineTo(228, 64);
    ctx.moveTo(42, 162);
    ctx.lineTo(128, 206);
    ctx.lineTo(214, 162);
    ctx.stroke();

    // Brushed specular rivets
    ctx.fillStyle = '#f59e0b';
    for (const [rx, ry] of [[30, 30], [226, 30], [30, 226], [226, 226], [128, 42]]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    textures.armorDark = uploadTexture(gl, c, true);
  }

  // 15. Hoverboard Grip Deck Texture (grip-tape speckle, front/rear chevrons, side rails, emblem)
  {
    const [c, ctx] = makeCanvas(256);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 650; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.28)';
      ctx.fillRect((i * 73) % 256, (i * 149) % 256, 2, 2);
    }
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 22, 256);
    ctx.fillRect(234, 0, 22, 256);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(72, 184);
    ctx.lineTo(128, 128);
    ctx.lineTo(184, 184);
    ctx.moveTo(86, 98);
    ctx.lineTo(128, 56);
    ctx.lineTo(170, 98);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(128, 148, 14, 0, Math.PI * 2);
    ctx.fill();
    textures.hoverDeck = uploadTexture(gl, c, true);
  }

  // 16. Solid Satin
  {
    const [c, ctx] = makeCanvas(64);
    const grad = ctx.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#e2e8f0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    textures.solid = uploadTexture(gl, c);
  }

  // 17. Cyber Grid
  {
    const [c, ctx] = makeCanvas(512);
    const bg = ctx.createLinearGradient(0, 0, 512, 512);
    bg.addColorStop(0, '#0d1320');
    bg.addColorStop(0.5, '#131c2e');
    bg.addColorStop(1, '#0b101b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle secondary micro-grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Primary basalt panel seams
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Luminous circuit nodes & guide rails
    ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
    for (let y = 64; y < 512; y += 128) {
      for (let x = 64; x < 512; x += 128) {
        ctx.fillRect(x - 4, y - 4, 8, 8);
      }
    }
    ctx.fillStyle = '#475569';
    ctx.fillRect(102, 0, 28, 512);
    ctx.fillRect(382, 0, 28, 512);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.48)';
    ctx.fillRect(113, 0, 6, 512);
    ctx.fillRect(393, 0, 6, 512);
    textures.cyberGrid = uploadTexture(gl, c);
  }

  return textures;
}

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load texture ${url}`));
    img.src = url;
  });
}

function liftCanvasBrightness(ctx, size, rGain, gGain = rGain, bGain = rGain) {
  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.min(255, Math.round(d[i] * rGain));
    d[i + 1] = Math.min(255, Math.round(d[i + 1] * gGain));
    d[i + 2] = Math.min(255, Math.round(d[i + 2] * bGain));
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Create a WebGLTexture backed initially by a 1x1 neutral pixel and upload the image asynchronously.
 */
export function loadImageTexture(gl, url, { repeat = false, mipmap = false, isNormal = false } = {}) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const placeholder = new Uint8Array(isNormal ? [128, 128, 255, 255] : [255, 255, 255, 255]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, placeholder);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  loadImageElement(url)
    .then((img) => {
      uploadTexture(gl, img, !repeat, tex, mipmap);
    })
    .catch(() => {
      // Keep neutral placeholder on offline/error
    });

  return tex;
}

/**
 * Asynchronously upgrade procedural world textures with CC0 PBR diffuse + normal maps.
 */
export function loadExternalPbrTextures(gl, textures, normalMapByTex) {
  const attachNormal = (targetTex, normalUrl) => {
    const norTex = loadImageTexture(gl, normalUrl, { repeat: true, mipmap: true, isNormal: true });
    normalMapByTex.set(targetTex, norTex);
  };

  loadImageElement('./assets/textures/sandstone_diff.jpg')
    .then((img) => {
      const [c, ctx] = makeCanvas(512);
      ctx.drawImage(img, 0, 0, 512, 512);
      liftCanvasBrightness(ctx, 512, 1.22, 1.16, 1.06);
      uploadTexture(gl, c, false, textures.templeStone, true);
      attachNormal(textures.templeStone, './assets/textures/sandstone_nor.jpg');
    })
    .catch(() => {});

  loadImageElement('./assets/textures/castle_brick_diff.jpg')
    .then((img) => {
      const [c, ctx] = makeCanvas(512);
      ctx.drawImage(img, 0, 0, 512, 512);
      liftCanvasBrightness(ctx, 512, 1.48);
      uploadTexture(gl, c, false, textures.tunnelStone, true);
      attachNormal(textures.tunnelStone, './assets/textures/castle_brick_nor.jpg');
    })
    .catch(() => {});

  loadImageElement('./assets/textures/gravel_diff.jpg')
    .then((img) => {
      const [c, ctx] = makeCanvas(512);
      ctx.drawImage(img, 0, 0, 512, 512);
      liftCanvasBrightness(ctx, 512, 0.88);
      drawTrackSleepersOverlay(ctx);
      uploadTexture(gl, c, false, textures.track, true);
      attachNormal(textures.track, './assets/textures/gravel_nor.jpg');
    })
    .catch(() => {});

  loadImageElement('./assets/textures/metal_plate_diff.jpg')
    .then((img) => {
      const [rc, rctx] = makeCanvas(512);
      rctx.drawImage(img, 0, 0, 512, 512);
      drawRampOverlay(rctx);
      uploadTexture(gl, rc, false, textures.rampMetal, true);

      const [bc, bctx] = makeCanvas(512);
      bctx.drawImage(img, 0, 0, 512, 512);
      drawBarrierOverlay(bctx, 0.85);
      uploadTexture(gl, bc, false, textures.barrier, true);

      const metalNor = loadImageTexture(gl, './assets/textures/metal_plate_nor.jpg', {
        repeat: true,
        mipmap: true,
        isNormal: true
      });
      normalMapByTex.set(textures.rampMetal, metalNor);
      normalMapByTex.set(textures.barrier, metalNor);
    })
    .catch(() => {});

  loadImageElement('./assets/textures/corrugated_iron_diff.jpg')
    .then((img) => {
      const [c, ctx] = makeCanvas(512);
      ctx.drawImage(img, 0, 0, 512, 512);
      liftCanvasBrightness(ctx, 512, 1.15);
      uploadTexture(gl, c, false, textures.trainRoof, true);
      attachNormal(textures.trainRoof, './assets/textures/corrugated_iron_nor.jpg');
    })
    .catch(() => {});
}
