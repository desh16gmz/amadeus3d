import { parseGlb } from './vrmLogic';

async function decodePngToCanvas(pngBytes: Uint8Array): Promise<{
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}> {
  const safeBytes = new Uint8Array(pngBytes.byteLength);
  safeBytes.set(pngBytes);
  const blob = new Blob([safeBytes.buffer], { type: 'image/png' });
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Failed to create 2D canvas context for texture restyling');
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { canvas, ctx };
}

async function encodeCanvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) {
    throw new Error('Failed to encode restyled texture canvas to PNG');
  }
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

function extractImageBytes(
  json: Record<string, any>,
  bin: Uint8Array,
  imgIdx: number
): Uint8Array | null {
  const img = json.images?.[imgIdx];
  if (!img || typeof img.bufferView !== 'number') return null;
  const bv = json.bufferViews?.[img.bufferView];
  if (!bv) return null;
  const off = bv.byteOffset ?? 0;
  return bin.subarray(off, off + bv.byteLength);
}

/**
 * Restyles VRoid's bright-red plastic-specular hair (`image[21]` & `image[13]`) into
 * Makise Kurisu's silky, rich anime chestnut-auburn (#823820 base, #4D1D10 deep strands,
 * soft warm copper #C96E42 angel-ring highlight — eliminating blown-out white specular blobs).
 */
async function restyleHairTexture(pngBytes: Uint8Array, isBackCap: boolean): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 8) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];

    // Detect blown-out white VRoid specular streak (high G & B) and compress smoothly into silky copper
    const whiteSpec = Math.max(0, Math.min(1, ((g + b) * 0.5 - 85) / 145));
    const baseLum = Math.min(1, Math.max(0, (r * 0.78 + g * 0.16 + b * 0.06) / 220));
    const gamma = Math.pow(baseLum, isBackCap ? 0.88 : 0.96);

    // Rich chestnut-auburn curve strictly matching Design Sheet Hair swatch (#823820)
    let outR = 54 + gamma * 102 + whiteSpec * 42;
    let outG = 22 + gamma * 45 + whiteSpec * 28;
    let outB = 13 + gamma * 24 + whiteSpec * 17;

    d[i] = Math.min(220, Math.round(outR));
    d[i + 1] = Math.min(120, Math.round(outG));
    d[i + 2] = Math.min(76, Math.round(outB));
  }

  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Restyles the eye iris texture (`image[3]`) to match the exact Makise Kurisu Design Sheet
 * "Eyes" swatch (#6E6C92): deep dark slate-indigo upper eyelid shadow hood, rich muted violet-slate
 * mid-iris with crisp dark pupil, luminous periwinkle lower crescent, and sharp catchlights.
 */
async function restyleEyeIrisTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = d[idx + 3];
      if (a < 10) continue;

      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;

      // Preserve crisp white specular catchlights
      if (r > 232 && g > 232 && b > 236) continue;

      // Preserve deep crisp dark pupil & outer limbal ring
      if (lum < 0.19) {
        d[idx] = Math.round(r * 0.55 + 10);
        d[idx + 1] = Math.round(g * 0.55 + 11);
        d[idx + 2] = Math.round(b * 0.65 + 20);
        continue;
      }

      // Cool muted Steins;Gate slate violet-indigo gradient:
      // Deep hooded upper shadow (top 36%), muted violet-slate mid-iris (#6E6C92), luminous lower crescent
      const upperHood = Math.max(0, Math.min(1, (0.42 - v) / 0.28));
      const lowerGlow = Math.max(0, Math.min(1, (v - 0.52) / 0.36));
      const t = Math.max(0.06, Math.min(1, lum * 0.72 + lowerGlow * 0.34 - upperHood * 0.38));

      const outR = Math.round(42 + t * 126);
      const outG = Math.round(44 + t * 122);
      const outB = Math.round(74 + t * 144);

      d[idx] = Math.min(204, outR);
      d[idx + 1] = Math.min(204, outG);
      d[idx + 2] = Math.min(234, outB);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Deepens and sharpens the upper eyeline & eyelash textures (`image[10]` & `image[9]`) to crisp
 * Steins;Gate dark espresso-black ink (#1A1418) for sharp almond tsurime upper lash definition.
 */
async function restyleEyelineTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    d[i] = Math.round(d[i] * 0.32 + 16);
    d[i + 1] = Math.round(d[i + 1] * 0.28 + 12);
    d[i + 2] = Math.round(d[i + 2] * 0.32 + 16);
    d[i + 3] = Math.min(255, Math.round(d[i + 3] * 1.18));
  }

  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Tints eyebrows (`image[8]`) to rich crisp chestnut-auburn (#4E2012) matching Kurisu's hair.
 */
async function restyleEyebrowTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
    d[i] = Math.min(255, Math.round(68 + lum * 42));
    d[i + 1] = Math.min(255, Math.round(26 + lum * 20));
    d[i + 2] = Math.min(255, Math.round(14 + lum * 12));
    d[i + 3] = Math.min(255, Math.round(d[i + 3] * 1.2));
  }

  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Refines the face skin (`image[5]`) strictly to the Makise Kurisu Design Sheet portrait:
 * - Clean luminous anime porcelain skin tone
 * - Erases VRoid's pale glossy pink lipstick smudge at exact measured LipLine UV (0.500, 0.7065)
 * - Paints Kurisu's sharp, minimalist Steins;Gate composed neutral mouth line + tiny lower-lip shadow
 * - Paints crisp delicate anime nose tip shadow/dot at exact measured NoseTip UV (0.500, 0.6426)
 */
async function restyleFaceSkinTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Sample pure flat cheek/philtrum porcelain skin color at (U=0.500, V=0.710)
  const sampleX = Math.round(w * 0.5);
  const sampleY = Math.round(h * 0.710);
  const sIdx = (sampleY * w + sampleX) * 4;
  const baseSkinR = Math.min(253, Math.round(d[sIdx] * 1.02 + 2));
  const baseSkinG = Math.min(239, Math.round(d[sIdx + 1] * 1.01 + 1));
  const baseSkinB = Math.min(228, Math.round(d[sIdx + 2] * 1.01 + 1));

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 8) continue;
      const u = x / w;

      let r = d[idx];
      let g = d[idx + 1];
      let b = d[idx + 2];

      // Subtle warm porcelain lift
      if (r > 165 && g > 130 && b > 105) {
        r = Math.min(253, Math.round(r * 1.02 + 2));
        g = Math.min(239, Math.round(g * 1.01 + 1));
        b = Math.min(228, Math.round(b * 1.01 + 1));
      }

      // Cleanly erase VRoid's glossy pink lipstick smudge at exact measured mouth UV (0.500, 0.756)
      const lx = (u - 0.5) / 0.078;
      const ly = (v - 0.757) / 0.028;
      const lDist2 = lx * lx + ly * ly;
      if (lDist2 < 1.0) {
        const blend = Math.pow(1 - lDist2, 0.75);
        r = Math.round(r + (baseSkinR - r) * blend);
        g = Math.round(g + (baseSkinG - g) * blend);
        b = Math.round(b + (baseSkinB - b) * blend);
      }

      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Draw Makise Kurisu's crisp, minimalist anime nose tip shadow/dot at exact NoseTip UV (0.500, 0.663)
  const noseX = w * 0.5;
  const noseY = h * 0.663;
  ctx.save();
  // Soft left-side vertical nose bridge shadow
  const bridgeGrad = ctx.createLinearGradient(noseX - w * 0.008, noseY - h * 0.032, noseX + w * 0.004, noseY);
  bridgeGrad.addColorStop(0, 'rgba(182, 134, 118, 0)');
  bridgeGrad.addColorStop(0.5, 'rgba(172, 122, 106, 0.24)');
  bridgeGrad.addColorStop(1, 'rgba(182, 134, 118, 0)');
  ctx.fillStyle = bridgeGrad;
  ctx.beginPath();
  ctx.ellipse(noseX - w * 0.0025, noseY - h * 0.015, w * 0.0045, h * 0.018, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Sharp tiny Steins;Gate anime nose tip accent dot/dash
  ctx.fillStyle = 'rgba(136, 86, 72, 0.72)';
  ctx.beginPath();
  ctx.ellipse(noseX - w * 0.001, noseY + h * 0.001, Math.max(1.5, w * 0.0022), Math.max(2.0, h * 0.0038), 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Draw Makise Kurisu's iconic composed Steins;Gate neutral mouth line directly on true mouth slit (V = 0.756)
  const lipX = w * 0.5;
  const lipY = h * 0.756;
  const lipHalfW = w * 0.048;
  ctx.strokeStyle = 'rgba(110, 64, 54, 0.88)';
  ctx.lineWidth = Math.max(2.2, h * 0.0028);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(lipX - lipHalfW, lipY + h * 0.0012);
  ctx.quadraticCurveTo(lipX, lipY - h * 0.0010, lipX + lipHalfW, lipY + h * 0.0012);
  ctx.stroke();

  // Subtle natural lower-lip shadow crescent directly beneath center of mouth slit
  ctx.fillStyle = 'rgba(188, 138, 126, 0.30)';
  ctx.beginPath();
  ctx.ellipse(lipX, lipY + h * 0.011, w * 0.022, h * 0.0032, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return encodeCanvasToPng(canvas);
}

/**
 * Transforms the VRoid outer coat UV texture (`image[20]`) into Makise Kurisu's exact
 * off-shoulder khaki-tan bomber jacket (#C2996B) paired with our sculpted 3D geometry & 3D straps:
 * - True off-shoulder drape exposing white dress-shirt shoulders in BOTH Front AND Back views
 * - Smooth curved open-front lapel with tailored edge shadow border
 * - Soft ambient-occlusion shadow underneath the real 3D black bicep straps
 * - Crisp white-black-white ribbed knit bottom hem with 4 tan snap tabs & gold studs
 */
async function restyleOuterJacketTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const hemY = Math.round(h * 0.658);
  const sleeveBotY = Math.round(h * 0.206);
  const frontShoulderBotY = Math.round(h * 0.324);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Smooth cosine curve for the open front bomber jacket lapels (wider at upper chest, framing white shirt & belt)
    const chestT = Math.max(0, Math.min(1, (v - 0.31) / 0.35));
    const frontHalfGap = 0.082 - Math.sin(chestT * Math.PI * 0.5) * 0.022; // 0.082 at chest -> 0.060 at hem
    const leftCutU = 0.5 + frontHalfGap;
    const rightCutU = 0.5 - frontHalfGap;

    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = d[idx + 3];
      if (a < 8) continue;

      const u = x / w;

      // 1. Crop long lab-coat tail cleanly to hip-length bomber hem
      if (y > hemY) {
        d[idx + 3] = 0;
        continue;
      }

      // 2. Cut off-shoulder upper-arm sleeve caps so crisp white dress shirt shoulders show widely
      if (y <= sleeveBotY && ((u > 0.258 && u < 0.388) || (u > 0.612 && u < 0.742))) {
        d[idx + 3] = 0;
        continue;
      }

      // 3. True Front Off-Shoulder Slouch: expose full white shirt collar & shoulders cleanly
      // Smooth dipped curve peaking lower near center chest and sweeping off the outer clavicles
      const distCenter = Math.abs(u - 0.5);
      const offShoulderCutV = 0.324 - Math.pow(Math.min(1, distCenter / 0.18), 2) * 0.032;
      if (v <= offShoulderCutV && u > 0.322 && u < 0.678) {
        d[idx + 3] = 0;
        continue;
      }

      // 4. Back T-Pose White Upper-Shoulder Yoke cutout (V in 0.212..0.312 on back panels, avoiding sleeves V<=0.202)
      const backLeftArch = 0.298 - Math.pow((u - 0.28) / 0.09, 2) * 0.045;
      const backRightArch = 0.298 - Math.pow((u - 0.72) / 0.09, 2) * 0.045;
      if (v > 0.212 && ((u >= 0.205 && u <= 0.355 && v <= backLeftArch) || (u >= 0.645 && u <= 0.795 && v <= backRightArch))) {
        d[idx + 3] = 0;
        continue;
      }

      // 5. Smooth curved open-jacket front gap framing white shirt, navy pocket bar, red tie & 3D white belt
      if (y > frontShoulderBotY - Math.round(h * 0.025) && y <= hemY && u > rightCutU && u < leftCutU) {
        d[idx + 3] = 0;
        continue;
      }

      // 6. Preserve original VRoid fabric shading/folds while tinting to warm khaki-tan (#C2996B)
      const lum = (d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114) / 255;
      let shade = 0.44 + 0.56 * Math.pow(lum, 1.12);

      // Tailored lapel edge shadow border along the open-front edge
      if (y > frontShoulderBotY - Math.round(h * 0.02) && y <= hemY) {
        const distToEdge = Math.min(Math.abs(u - rightCutU), Math.abs(u - leftCutU));
        if (distToEdge < 0.0065) {
          shade *= 0.74 + (distToEdge / 0.0065) * 0.26;
        }
      }

      d[idx] = Math.min(255, Math.round(212 * shade));
      d[idx + 1] = Math.min(255, Math.round(168 * shade));
      d[idx + 2] = Math.min(255, Math.round(118 * shade));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle fabric ambient-occlusion shadow directly beneath our REAL 3D black leather bicep straps
  const drawStrapAO = (uCenter: number) => {
    const cx = Math.round(w * uCenter);
    const sw = Math.round(w * 0.044);
    const y0 = Math.round(h * 0.005);
    const sh = Math.round(h * 0.200);
    const grad = ctx.createLinearGradient(cx - sw * 0.5, 0, cx + sw * 0.5, 0);
    grad.addColorStop(0, 'rgba(65, 42, 20, 0)');
    grad.addColorStop(0.3, 'rgba(55, 35, 16, 0.38)');
    grad.addColorStop(0.5, 'rgba(42, 26, 12, 0.52)');
    grad.addColorStop(0.7, 'rgba(55, 35, 16, 0.38)');
    grad.addColorStop(1, 'rgba(65, 42, 20, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - sw * 0.5, y0, sw, sh);
  };
  drawStrapAO(0.24);
  drawStrapAO(0.76);

  // Clean white-black-white knit wrist backing directly beneath our REAL 3D sculpted ribbed cuffs
  const drawWristBacking = (xStart: number, cuffW: number) => {
    const y0 = Math.round(h * 0.005);
    const ch = Math.round(h * 0.200);
    ctx.fillStyle = '#F3F2F6';
    ctx.fillRect(xStart, y0, cuffW, ch);
    ctx.fillStyle = '#222126';
    ctx.fillRect(xStart + Math.round(cuffW * 0.35), y0, Math.round(cuffW * 0.30), ch);
  };
  drawWristBacking(Math.round(w * 0.004), Math.round(w * 0.052));
  drawWristBacking(Math.round(w * 0.944), Math.round(w * 0.052));

  // Crisp White-Black-White Ribbed Knit Bottom Hem (aligned cleanly to open jacket edges)
  const hemTop = Math.round(h * 0.616);
  const hemH = hemY - hemTop;
  const drawHemSpan = (u0: number, u1: number) => {
    const x0 = Math.round(w * u0);
    const sw = Math.round(w * (u1 - u0));
    ctx.fillStyle = '#F4F3F7';
    ctx.fillRect(x0, hemTop, sw, hemH);
    ctx.fillStyle = '#222126';
    ctx.fillRect(x0, hemTop, sw, Math.round(hemH * 0.11));
    ctx.fillRect(x0, hemTop + Math.round(hemH * 0.35), sw, Math.round(hemH * 0.30));
    ctx.fillRect(x0, hemTop + Math.round(hemH * 0.89), sw, Math.round(hemH * 0.11));
    // Fine vertical knit rib texture lines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let rx = x0; rx < x0 + sw; rx += 9) {
      ctx.fillRect(rx, hemTop, 2, hemH);
    }
  };
  drawHemSpan(0.194, 0.440);
  drawHemSpan(0.560, 0.806);

  // Iconic small khaki-tan rectangular snap-tab accents with metallic gold snap studs
  const drawSnapTab = (uCenter: number) => {
    const tw = Math.round(w * 0.021);
    const tx = Math.round(w * uCenter - tw * 0.5);
    ctx.fillStyle = '#593D22';
    ctx.fillRect(tx - 2, hemTop - 2, tw + 4, hemH + 2);
    ctx.fillStyle = '#C2996B';
    ctx.fillRect(tx, hemTop, tw, hemH);
    ctx.fillStyle = '#D9B159';
    ctx.beginPath();
    ctx.arc(tx + tw * 0.5, hemTop + hemH * 0.52, Math.max(3, tw * 0.15), 0, Math.PI * 2);
    ctx.fill();
  };
  drawSnapTab(0.418);
  drawSnapTab(0.582);
  drawSnapTab(0.268);
  drawSnapTab(0.732);

  return encodeCanvasToPng(canvas);
}

/**
 * Upgrades the white dress shirt (`image[18]`, `Tops_02`) strictly to the Makise Kurisu Design Sheet:
 * - Pure tailored white off-shoulder sleeves & upper-back yoke
 * - Structured folded dress-shirt collar with cool slate-gray inner shadow & fine edge trim
 * - Tailored anime underbust shadow crescents & vertical waist-tuck dart folds in soft lavender-gray
 * - Accurate crisp left-chest horizontal slate-navy pocket welt
 */
async function restyleShirtTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Clean blue VRoid sleeve regions into crisp tailored off-white shirt fabric
  const sleeveLimitY = Math.round(h * 0.24);
  for (let y = 0; y < sleeveLimitY; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 8) continue;
      if (d[idx + 2] > d[idx] + 15) {
        d[idx] = 245;
        d[idx + 1] = 245;
        d[idx + 2] = 250;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle shoulder fold shading on restored white upper sleeves & back yoke
  const grad = ctx.createLinearGradient(0, 0, 0, sleeveLimitY);
  grad.addColorStop(0, 'rgba(182, 188, 212, 0.24)');
  grad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1, 'rgba(182, 188, 212, 0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, sleeveLimitY);

  // Tailored anime shirt shading on front chest/bust & waist (U = 0.36..0.64, V = 0.31..0.52)
  ctx.save();
  // Soft cool lavender-gray underbust crescent shadows giving realistic fitted anime shirt depth
  const drawUnderbustFold = (cxRatio: number, flip: number) => {
    const cx = w * cxRatio;
    const cy = h * 0.405;
    const g = ctx.createRadialGradient(cx, cy - h * 0.01, w * 0.006, cx, cy, w * 0.056);
    g.addColorStop(0, 'rgba(164, 170, 202, 0.38)');
    g.addColorStop(0.55, 'rgba(176, 182, 214, 0.18)');
    g.addColorStop(1, 'rgba(184, 190, 220, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * 0.052, h * 0.024, flip * 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Fine anime fabric crease stroke along underbust & vertical waist dart
    ctx.strokeStyle = 'rgba(132, 138, 170, 0.38)';
    ctx.lineWidth = Math.max(2, w * 0.0022);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - flip * w * 0.032, cy - h * 0.005);
    ctx.quadraticCurveTo(cx, cy + h * 0.014, cx + flip * w * 0.028, cy + h * 0.004);
    ctx.stroke();

    // Vertical waist tuck seam pulling down cleanly toward the 3D white belt
    ctx.strokeStyle = 'rgba(148, 154, 184, 0.30)';
    ctx.lineWidth = Math.max(1.8, w * 0.0018);
    ctx.beginPath();
    ctx.moveTo(cx + flip * w * 0.008, h * 0.422);
    ctx.quadraticCurveTo(cx + flip * w * 0.004, h * 0.47, cx + flip * w * 0.014, h * 0.515);
    ctx.stroke();
  };
  drawUnderbustFold(0.448, -1);
  drawUnderbustFold(0.552, 1);

  // Subtle center button-placket line behind the crimson tie
  ctx.strokeStyle = 'rgba(154, 160, 188, 0.32)';
  ctx.lineWidth = Math.max(1.5, w * 0.0016);
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.25);
  ctx.lineTo(w * 0.5, h * 0.52);
  ctx.stroke();

  // Crisp structured folded shirt collar cool-slate shadow & accent trim (V = 0.15..0.245)
  ctx.strokeStyle = 'rgba(74, 80, 102, 0.52)';
  ctx.lineWidth = Math.max(2.2, w * 0.0024);
  ctx.beginPath();
  ctx.moveTo(w * 0.415, h * 0.215);
  ctx.lineTo(w * 0.486, h * 0.256);
  ctx.moveTo(w * 0.585, h * 0.215);
  ctx.lineTo(w * 0.514, h * 0.256);
  ctx.stroke();

  // Iconic Left-Chest Navy Horizontal Pocket Welt cleanly placed on upper-left chest
  const px = Math.round(w * 0.528);
  const py = Math.round(h * 0.336);
  const pw = Math.round(w * 0.058);
  const ph = Math.round(h * 0.012);
  ctx.fillStyle = '#36405E';
  ctx.fillRect(px, py, pw, ph);
  ctx.fillStyle = '#F2F3F9';
  ctx.fillRect(px + 2, py + Math.round(ph * 0.32), pw - 4, Math.max(2, Math.round(ph * 0.32)));
  ctx.restore();

  return encodeCanvasToPng(canvas);
}

/**
 * Deepens the crimson necktie (`image[19]`) to Steins;Gate's exact rich matte crimson (#AA2228)
 * with subtle vertical knot & center-blade anime crease shading.
 */
async function restyleTieTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const lum = (d[i] * 0.65 + d[i + 1] * 0.25 + d[i + 2] * 0.1) / 200;
    const g = Math.min(1, Math.max(0.2, lum));
    d[i] = Math.min(220, Math.round(116 + g * 68));
    d[i + 1] = Math.min(68, Math.round(18 + g * 18));
    d[i + 2] = Math.min(72, Math.round(22 + g * 20));
  }

  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Refines the high-waisted shorts (`image[15]`) into crisp matte charcoal denim/twill (#2A272C)
 * with clean subtle tailoring seams — leaving the waistband crisp beneath our REAL 3D white belt,
 * 6 sculpted black belt loops, and beveled brushed-gold buckle!
 */
async function restyleShortsTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
    // Matte charcoal fabric preserving natural folds without blue tint
    d[i] = Math.min(92, Math.round(28 + lum * 42));
    d[i + 1] = Math.min(88, Math.round(26 + lum * 39));
    d[i + 2] = Math.min(96, Math.round(31 + lum * 43));
  }
  ctx.putImageData(imgData, 0, 0);

  // Subtle top waistband AO shadow right below our 3D white leather belt
  const aoGrad = ctx.createLinearGradient(0, Math.round(h * 0.08), 0, Math.round(h * 0.155));
  aoGrad.addColorStop(0, 'rgba(14, 12, 16, 0.55)');
  aoGrad.addColorStop(1, 'rgba(14, 12, 16, 0)');
  ctx.fillStyle = aoGrad;
  ctx.fillRect(0, Math.round(h * 0.08), w, Math.round(h * 0.075));

  // Subtle center fly & front pocket topstitching lines
  ctx.strokeStyle = 'rgba(120, 116, 130, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.14);
  ctx.lineTo(w * 0.5, h * 0.33);
  ctx.stroke();

  return encodeCanvasToPng(canvas);
}

/**
 * Transforms the dark leg tights on the body texture (`image[11]`) into Kurisu's iconic
 * sheer warm espresso-brown tights (#4B3E3A) with delicate sheer skin-through highlight sheen
 * along the center front of the thighs and shins (leaving porcelain skin untouched).
 */
async function restyleBodyTightsTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const startY = Math.round(h * 0.41);
  for (let y = startY; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] < 8) continue;
      const r = d[idx];
      const g = d[idx + 1];
      const b = d[idx + 2];
      // Select only the dark neutral tights pixels (skin has R > 180)
      if (r < 118 && g < 118 && b < 118 && Math.abs(r - b) < 24) {
        // Subtle sheer nylon highlight on brighter leg curvature pixels
        const lum = (r + g + b) / 3;
        const sheer = Math.max(0, (lum - 36) / 68);
        d[idx] = Math.min(255, Math.round(r * 1.24 + 18 + sheer * 22));
        d[idx + 1] = Math.min(255, Math.round(g * 1.04 + 11 + sheer * 16));
        d[idx + 2] = Math.min(255, Math.round(b * 0.94 + 8 + sheer * 12));
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Warms the laced combat boots (`image[16]`) to Kurisu's dark chocolate-brown leather (#352B28)
 * paired cleanly with our REAL 3D sculpted boot ankle straps & brushed-bronze buckles.
 */
async function restyleBootsTexture(pngBytes: Uint8Array): Promise<Uint8Array> {
  const { canvas, ctx } = await decodePngToCanvas(pngBytes);
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r < 145 && g < 145 && b < 145) {
      d[i] = Math.min(255, Math.round(r * 1.18 + 16));
      d[i + 1] = Math.min(255, Math.round(g * 1.02 + 10));
      d[i + 2] = Math.min(255, Math.round(b * 0.92 + 7));
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return encodeCanvasToPng(canvas);
}

/**
 * Generates pixel-exact restyled PNG buffers for the Makise Kurisu VRM 1.0 model so her
 * silky chestnut-auburn hair, slate violet-blue eyes, porcelain skin, curved off-shoulder
 * tan bomber jacket, crisp white shirt + navy pocket bar, matte crimson tie, charcoal shorts,
 * sheer espresso tights, and dark chocolate boots strictly match the reference sheets.
 */
export async function buildReferenceRestyledImages(
  baseVrmBuffer: ArrayBuffer
): Promise<Record<number, Uint8Array>> {
  const { json, bin } = parseGlb(baseVrmBuffer);
  const replacements: Record<number, Uint8Array> = {};

  const tasks: Array<Promise<void>> = [];

  const schedule = (imgIdx: number, transform: (bytes: Uint8Array) => Promise<Uint8Array>) => {
    const bytes = extractImageBytes(json, bin, imgIdx);
    if (!bytes) return;
    tasks.push(
      transform(bytes).then((out) => {
        replacements[imgIdx] = out;
      })
    );
  };

  schedule(3, restyleEyeIrisTexture); // Eyes -> slate violet-indigo (#6E6C92) Steins;Gate iris
  schedule(5, restyleFaceSkinTexture); // Face skin -> porcelain + crisp nose shadow & neutral mouth line
  schedule(8, restyleEyebrowTexture); // Eyebrows -> sharp chestnut-auburn
  schedule(9, restyleEyelineTexture); // Eyelashes -> crisp dark espresso-black ink
  schedule(10, restyleEyelineTexture); // Eyeline -> sharp almond tsurime upper lash line
  schedule(21, (b) => restyleHairTexture(b, false)); // Layered hair -> silky chestnut-auburn (no plastic glare)
  schedule(13, (b) => restyleHairTexture(b, true)); // Back hair cap -> warm chestnut-auburn
  schedule(20, restyleOuterJacketTexture); // Sculpted outer jacket -> true front/back off-shoulder tan bomber
  schedule(18, restyleShirtTexture); // White dress shirt -> structured collar, chest darts & navy pocket welt
  schedule(19, restyleTieTexture); // Crimson necktie -> rich Steins;Gate matte crimson
  schedule(15, restyleShortsTexture); // High-waisted shorts -> clean matte charcoal beneath 3D belt
  schedule(11, restyleBodyTightsTexture); // Body tights -> sheer espresso-brown with warm thigh sheen
  schedule(16, restyleBootsTexture); // Laced combat boots -> dark chocolate-brown leather

  await Promise.all(tasks);
  return replacements;
}
