import {
  DEFAULT_SPRING_PHYSICS,
  EXPRESSION_DEFINITIONS,
  POSE_DEFINITIONS,
  REQUIRED_VRM_HUMANOID_BONES,
  type ExpressionId,
  type PoseId,
  type SpringPhysicsConfig,
  type VowelId,
} from './kurisuConfig';

export interface MToonExtensionConfig {
  shadeHex: string;
  shadingToonyFactor: number;
  shadingShiftFactor: number;
  giEqualizationFactor: number;
  rimColorHex?: string;
  rimFresnelPower?: number;
  rimLift?: number;
  outlineWidthFactor?: number;
  outlineColorHex?: string;
  transparentWithZWrite?: boolean;
}

export interface SpringChainSpec {
  name: string;
  boneNames: string[];
  hitRadius: number;
  stiffness: number;
  dragForce: number;
  gravityPower: number;
  gravityDir: [number, number, number];
}

export interface SpringColliderSpec {
  nodeName: string;
  offset: [number, number, number];
  radius: number;
}

export interface MorphBindSpec {
  nodeName: string;
  morphIndex: number;
  weight: number;
}

export interface VrmInjectionOptions {
  modelName: string;
  authors: string[];
  version: string;
  boneNameMap: Record<string, string>;
  materialMToonMap: Record<string, MToonExtensionConfig>;
  springChains: SpringChainSpec[];
  springColliders: SpringColliderSpec[];
  expressionBinds: Record<string, MorphBindSpec[]>;
}

export interface ParsedGlb {
  json: Record<string, any>;
  bin: Uint8Array;
}

export interface ExpressionOverrideState {
  blink?: number;
  blinkLeft?: number;
  blinkRight?: number;
  vowels?: Partial<Record<VowelId, number>>;
}

const GLB_MAGIC = 0x46546c67; // "glTF"
const GLB_VERSION = 2;
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"
const CHUNK_TYPE_BIN = 0x004e4942; // "BIN\0"

/**
 * Converts an sRGB hex color (#RRGGBB) to linear RGB [0..1, 0..1, 0..1]
 * as required by glTF 2.0 / VRMC_materials_mtoon factors.
 */
export function hexToLinearRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return [toLinear(r), toLinear(g), toLinear(b)];
}

/**
 * Parses a binary GLB ArrayBuffer into its JSON header object and BIN payload.
 */
export function parseGlb(buffer: ArrayBuffer): ParsedGlb {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== GLB_MAGIC) {
    throw new Error(`Invalid GLB magic header: 0x${magic.toString(16)}`);
  }
  const version = view.getUint32(4, true);
  if (version !== GLB_VERSION) {
    throw new Error(`Unsupported GLB version: ${version}`);
  }

  let offset = 12;
  let json: Record<string, any> | null = null;
  let bin: Uint8Array = new Uint8Array(0);

  while (offset + 8 <= buffer.byteLength) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    offset += 8;

    const chunkBytes = new Uint8Array(buffer, offset, chunkLength);
    if (chunkType === CHUNK_TYPE_JSON) {
      const text = new TextDecoder('utf-8').decode(chunkBytes);
      json = JSON.parse(text);
    } else if (chunkType === CHUNK_TYPE_BIN) {
      bin = new Uint8Array(chunkBytes);
    }
    offset += chunkLength;
  }

  if (!json) {
    throw new Error('GLB missing JSON chunk');
  }

  return { json, bin };
}

/**
 * Serializes a glTF JSON object and binary payload back into a 4-byte aligned GLB ArrayBuffer.
 */
export function packGlb(json: Record<string, any>, bin: Uint8Array): ArrayBuffer {
  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonChunkLen = jsonBytes.byteLength + jsonPad;

  const hasBin = bin.byteLength > 0;
  const binPad = hasBin ? (4 - (bin.byteLength % 4)) % 4 : 0;
  const binChunkLen = hasBin ? bin.byteLength + binPad : 0;

  const totalLength = 12 + 8 + jsonChunkLen + (hasBin ? 8 + binChunkLen : 0);
  const out = new ArrayBuffer(totalLength);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);

  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, GLB_VERSION, true);
  view.setUint32(8, totalLength, true);

  let offset = 12;
  view.setUint32(offset, jsonChunkLen, true);
  view.setUint32(offset + 4, CHUNK_TYPE_JSON, true);
  offset += 8;
  bytes.set(jsonBytes, offset);
  offset += jsonBytes.byteLength;
  for (let i = 0; i < jsonPad; i++) {
    bytes[offset++] = 0x20;
  }

  if (hasBin) {
    view.setUint32(offset, binChunkLen, true);
    view.setUint32(offset + 4, CHUNK_TYPE_BIN, true);
    offset += 8;
    bytes.set(bin, offset);
    offset += bin.byteLength;
    for (let i = 0; i < binPad; i++) {
      bytes[offset++] = 0x00;
    }
  }

  return out;
}

/**
 * Replaces embedded image buffers inside a GLB/VRM binary while maintaining strict
 * 4-byte bufferView alignment and preserving all geometry, morph targets, and rig data bit-for-bit.
 */
export function patchGlbImages(
  glbBuffer: ArrayBuffer,
  imageReplacements: Record<number, Uint8Array>
): ArrayBuffer {
  const replacementEntries = Object.entries(imageReplacements)
    .map(([k, v]) => [Number(k), v] as [number, Uint8Array])
    .filter(([, v]) => v && v.byteLength > 0);

  if (replacementEntries.length === 0) {
    return glbBuffer;
  }

  const { json, bin } = parseGlb(glbBuffer);
  if (!Array.isArray(json.images) || !Array.isArray(json.bufferViews)) {
    return glbBuffer;
  }

  // Pad existing BIN to 4 bytes before appending updated image payloads
  const baseLen = bin.byteLength;
  const basePad = (4 - (baseLen % 4)) % 4;
  let extraBytes = basePad;
  const alignedEntries: Array<{ imgIdx: number; bytes: Uint8Array; pad: number }> = [];

  for (const [imgIdx, bytes] of replacementEntries) {
    const img = json.images[imgIdx];
    if (!img || typeof img.bufferView !== 'number') continue;
    const pad = (4 - (bytes.byteLength % 4)) % 4;
    alignedEntries.push({ imgIdx, bytes, pad });
    extraBytes += bytes.byteLength + pad;
  }

  const newBin = new Uint8Array(baseLen + extraBytes);
  newBin.set(bin, 0);
  let cursor = baseLen + basePad;

  for (const { imgIdx, bytes, pad } of alignedEntries) {
    const img = json.images[imgIdx];
    const bv = json.bufferViews[img.bufferView];
    newBin.set(bytes, cursor);
    bv.byteOffset = cursor;
    bv.byteLength = bytes.byteLength;
    img.mimeType = 'image/png';
    cursor += bytes.byteLength + pad;
  }

  if (Array.isArray(json.buffers) && json.buffers[0]) {
    json.buffers[0].byteLength = newBin.byteLength;
  }

  return packGlb(json, newBin);
}

/**
 * Classifies a VRM spring-bone chain name into Hair, Clothes, or Accessories.
 */
export function classifySpringChain(name: string): 'hair' | 'clothes' | 'accessories' {
  const lower = (name || '').toLowerCase();
  if (lower.includes('hair') || lower.includes('bang') || lower.includes('ahoge')) {
    return 'hair';
  }
  if (
    lower.includes('top') ||
    lower.includes('coat') ||
    lower.includes('skirt') ||
    lower.includes('jacket') ||
    lower.includes('cloth') ||
    lower.includes('sleeve')
  ) {
    return 'clothes';
  }
  return 'accessories';
}

/**
 * Upgrades a real VRM 1.0 binary (`VRMC_vrm`, `VRMC_springBone`, `VRMC_materials_mtoon`) with:
 * 1. Complete facial expression morph targets (blinking, 5 lip-sync vowels, basic emotions, and
 *    Makise Kurisu's 6 reference-sheet expressions including custom Thinking & Serious).
 * 2. Comprehensive body, chest, hip, and upper-leg spring-bone colliders attached to all Hair,
 *    Clothes/Jacket, and Accessory spring chains with tuned stiffness, drag, and gravity.
 * 3. Calibrated MToon shading factors when reference-jacket restyling is enabled.
 */
export function patchVrm1ExpressionsAndPhysics(
  vrmBuffer: ArrayBuffer,
  physics: SpringPhysicsConfig = DEFAULT_SPRING_PHYSICS,
  restyleMaterials = true
): ArrayBuffer {
  const { json, bin } = parseGlb(vrmBuffer);
  const vrmcVrm = json.extensions?.VRMC_vrm;
  if (!vrmcVrm) {
    throw new Error('Input binary is missing VRMC_vrm 1.0 extension');
  }

  const nodes: Array<{ name?: string; mesh?: number }> = Array.isArray(json.nodes)
    ? json.nodes
    : [];
  const nodeIndexByName = new Map<string, number>();
  nodes.forEach((n, idx) => {
    if (n.name) nodeIndexByName.set(n.name, idx);
  });

  // -------------------------------------------------------------------------
  // 1. Discover Face mesh node & build name -> morph target index lookup
  // -------------------------------------------------------------------------
  let faceNodeIdx: number | undefined;
  const targetIndexByName = new Map<string, number>();

  for (let ni = 0; ni < nodes.length; ni++) {
    const meshIdx = nodes[ni].mesh;
    if (typeof meshIdx !== 'number') continue;
    const mesh = json.meshes?.[meshIdx];
    const targetNames: string[] | undefined =
      mesh?.extras?.targetNames || mesh?.primitives?.[0]?.extras?.targetNames;
    if (Array.isArray(targetNames) && targetNames.some((t) => t.startsWith('Fcl_'))) {
      faceNodeIdx = ni;
      targetNames.forEach((t, idx) => targetIndexByName.set(t, idx));
      break;
    }
  }

  if (faceNodeIdx !== undefined) {
    const makeBinds = (pairs: Array<[string, number]>) =>
      pairs
        .map(([targetName, weight]) => {
          const index = targetIndexByName.get(targetName);
          if (index === undefined) return null;
          return { node: faceNodeIdx!, index, weight };
        })
        .filter((x): x is { node: number; index: number; weight: number } => x !== null);

    const makeExpr = (
      pairs: Array<[string, number]>,
      opts: { overrideBlink?: string; overrideMouth?: string } = {}
    ) => ({
      isBinary: false,
      overrideBlink: opts.overrideBlink ?? 'none',
      overrideLookAt: 'none',
      overrideMouth: opts.overrideMouth ?? 'none',
      morphTargetBinds: makeBinds(pairs),
    });

    const preset = {
      ...(vrmcVrm.expressions?.preset || {}),
      neutral: makeExpr([['Fcl_ALL_Neutral', 1.0]]),
      // Blinking (both, left, right)
      blink: makeExpr([['Fcl_EYE_Close', 1.0]]),
      blinkLeft: makeExpr([['Fcl_EYE_Close_L', 1.0]]),
      blinkRight: makeExpr([['Fcl_EYE_Close_R', 1.0]]),
      // Lip-sync vowels (A, I, U, E, O)
      aa: makeExpr([['Fcl_MTH_A', 1.0]]),
      ih: makeExpr([['Fcl_MTH_I', 1.0]]),
      ou: makeExpr([['Fcl_MTH_U', 1.0]]),
      ee: makeExpr([['Fcl_MTH_E', 1.0]]),
      oh: makeExpr([['Fcl_MTH_O', 1.0]]),
      // Basic emotions strictly tuned to Makise Kurisu reference expressions
      happy: makeExpr(
        [
          ['Fcl_EYE_Joy', 1.0],
          ['Fcl_MTH_Joy', 0.92],
          ['Fcl_BRW_Joy', 0.65],
        ],
        { overrideBlink: 'block' }
      ),
      sad: makeExpr([
        ['Fcl_BRW_Sorrow', 1.0],
        ['Fcl_EYE_Sorrow', 0.85],
        ['Fcl_MTH_Sorrow', 0.85],
      ]),
      angry: makeExpr([
        ['Fcl_BRW_Angry', 1.0],
        ['Fcl_EYE_Angry', 0.8],
        ['Fcl_MTH_Angry', 0.72],
      ]),
      surprised: makeExpr([
        ['Fcl_BRW_Surprised', 1.0],
        ['Fcl_EYE_Surprised', 0.9],
        ['Fcl_MTH_Surprised', 0.95],
      ]),
      relaxed: makeExpr(
        [
          ['Fcl_EYE_Fun', 0.85],
          ['Fcl_MTH_Fun', 0.7],
          ['Fcl_BRW_Fun', 0.55],
        ],
        { overrideBlink: 'block' }
      ),
    };

    const custom = {
      ...(vrmcVrm.expressions?.custom || {}),
      // Reference Sheet custom expressions: Thinking & Serious
      thinking: makeExpr([
        ['Fcl_BRW_Sorrow', 0.35],
        ['Fcl_BRW_Angry', 0.28],
        ['Fcl_MTH_Small', 0.55],
        ['Fcl_MTH_Up', 0.2],
      ]),
      serious: makeExpr([
        ['Fcl_BRW_Angry', 0.8],
        ['Fcl_EYE_Angry', 0.55],
        ['Fcl_MTH_Down', 0.35],
        ['Fcl_MTH_Close', 0.4],
      ]),
    };

    vrmcVrm.expressions = { preset, custom };
  }

  // -------------------------------------------------------------------------
  // 2. Configure Spring Bones & Body/Hip/Leg Colliders (`VRMC_springBone`)
  // -------------------------------------------------------------------------
  const sb = json.extensions?.VRMC_springBone;
  if (sb && Array.isArray(sb.springs)) {
    sb.colliders = Array.isArray(sb.colliders) ? sb.colliders : [];
    sb.colliderGroups = Array.isArray(sb.colliderGroups) ? sb.colliderGroups : [];

    const addSphereCollider = (
      boneName: string,
      offset: [number, number, number],
      radius: number
    ): number | null => {
      const nodeIdx = nodeIndexByName.get(boneName);
      if (nodeIdx === undefined) return null;
      const idx = sb.colliders.length;
      sb.colliders.push({
        node: nodeIdx,
        shape: {
          sphere: { offset, radius },
        },
      });
      return idx;
    };

    // Add missing torso/chest/hips and thigh colliders so jacket & long hair never clip body/legs
    const torsoHipsColIndices = [
      addSphereCollider('J_Bip_C_Chest', [0, 0.04, 0.012], 0.105),
      addSphereCollider('J_Bip_C_Hips', [0, 0.015, -0.008], 0.115),
    ].filter((i): i is number => i !== null);

    const legsColIndices = [
      addSphereCollider('J_Bip_L_UpperLeg', [0, -0.08, 0.0], 0.078),
      addSphereCollider('J_Bip_L_UpperLeg', [0, -0.22, 0.0], 0.068),
      addSphereCollider('J_Bip_R_UpperLeg', [0, -0.08, 0.0], 0.078),
      addSphereCollider('J_Bip_R_UpperLeg', [0, -0.22, 0.0], 0.068),
    ].filter((i): i is number => i !== null);

    const existingGroupCount = sb.colliderGroups.length;
    const allExistingGroupIndices = Array.from({ length: existingGroupCount }, (_, i) => i);

    let torsoHipsGroupIdx: number | null = null;
    if (torsoHipsColIndices.length > 0) {
      torsoHipsGroupIdx = sb.colliderGroups.length;
      sb.colliderGroups.push({
        name: 'TorsoHipsCollider',
        colliders: torsoHipsColIndices,
      });
    }

    let legsGroupIdx: number | null = null;
    if (legsColIndices.length > 0) {
      legsGroupIdx = sb.colliderGroups.length;
      sb.colliderGroups.push({
        name: 'UpperLegsCollider',
        colliders: legsColIndices,
      });
    }

    // Attach proper collider groups and tuned physics parameters to every spring chain
    for (const spring of sb.springs) {
      const cat = classifySpringChain(spring.name || '');
      const params = physics[cat];
      const joints: any[] = Array.isArray(spring.joints) ? spring.joints : [];

      for (let ji = 0; ji < joints.length; ji++) {
        const t = joints.length > 1 ? ji / (joints.length - 1) : 0;
        // Root joints are slightly firmer to hold hairstyle/silhouette; tips flow naturally
        const taper = 1.08 - t * 0.22;
        joints[ji].stiffness = Number(
          Math.max(0.05, Math.min(4.0, params.stiffness * taper)).toFixed(4)
        );
        joints[ji].dragForce = Number(
          Math.max(0.05, Math.min(1.0, params.dragForce)).toFixed(4)
        );
        joints[ji].gravityPower = Number(
          Math.max(0.0, Math.min(1.5, params.gravityPower)).toFixed(4)
        );
        joints[ji].gravityDir = [0, -1, 0];
        if (!joints[ji].hitRadius || joints[ji].hitRadius < 0.015) {
          joints[ji].hitRadius = cat === 'clothes' ? 0.024 : 0.02;
        }
      }

      const groupSet = new Set<number>(
        Array.isArray(spring.colliderGroups) ? spring.colliderGroups : []
      );
      if (cat === 'hair') {
        for (const gi of allExistingGroupIndices) groupSet.add(gi);
        if (torsoHipsGroupIdx !== null) groupSet.add(torsoHipsGroupIdx);
      } else if (cat === 'clothes') {
        // Attach torso, hips, legs, and arm colliders to jacket skirt panels!
        for (const gi of allExistingGroupIndices) groupSet.add(gi);
        if (torsoHipsGroupIdx !== null) groupSet.add(torsoHipsGroupIdx);
        if (legsGroupIdx !== null) groupSet.add(legsGroupIdx);
      } else {
        if (torsoHipsGroupIdx !== null) groupSet.add(torsoHipsGroupIdx);
      }
      spring.colliderGroups = Array.from(groupSet).sort((a, b) => a - b);
    }
  }

  // -------------------------------------------------------------------------
  // 2b. Comprehensive 3D Binary GLB Reference Sculpting (Face, Hair, Body/Chest/Legs, Jacket)
  // -------------------------------------------------------------------------
  let workingBin = bin;
  if (restyleMaterials && Array.isArray(json.meshes) && Array.isArray(json.materials)) {
    workingBin = new Uint8Array(bin);
    sculptKurisuFaceGeometry(json, workingBin);
    sculptKurisuHairGeometry(json, workingBin);
    sculptKurisuBodyAndOutfitGeometry(json, workingBin);

    const jacketMatIdx = json.materials.findIndex((m: any) =>
      String(m?.name || '').includes('N00_007_01_Tops_01_CLOTH')
    );
    if (jacketMatIdx >= 0) {
      sculptKurisuJacketGeometry(json, workingBin, jacketMatIdx);
    }
  }

  // -------------------------------------------------------------------------
  // 3. Calibrate MToon Anime Cel Shading, Strip Plastic Matcap Glare & Color Outlines
  // -------------------------------------------------------------------------
  if (restyleMaterials && Array.isArray(json.materials)) {
    for (const mat of json.materials) {
      const mname: string = mat.name || '';
      const mtoon = mat.extensions?.VRMC_materials_mtoon;
      if (!mtoon) continue;

      // Remove VRoid's harsh white plastic matcap texture so anime cel shading reads crisp & silky
      if (mtoon.matcapTexture) {
        delete mtoon.matcapTexture;
      }
      mtoon.matcapFactor = [0, 0, 0];
      mtoon.giEqualizationFactor = 0.82;

      if (mname.includes('N00_007_01_Tops_01_CLOTH')) {
        // Off-shoulder khaki-tan bomber jacket: warm balanced shadow + smooth curved alpha cutout
        mat.alphaMode = 'MASK';
        mat.alphaCutoff = 0.48;
        mtoon.shadeColorFactor = hexToLinearRgb('#B89674');
        mtoon.shadingToonyFactor = 0.84;
        mtoon.shadingShiftFactor = -0.05;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#D9B48B');
        mtoon.parametricRimFresnelPowerFactor = 4.6;
        mtoon.parametricRimLiftFactor = 0.04;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = 0.00085;
        mtoon.outlineColorFactor = hexToLinearRgb('#593D22');
      } else if (mname.includes('N00_001_01_Bottoms_01_CLOTH')) {
        // High-waisted matte charcoal shorts
        mtoon.shadeColorFactor = hexToLinearRgb('#9B98A4');
        mtoon.shadingToonyFactor = 0.85;
        mtoon.shadingShiftFactor = -0.04;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#4E4B56');
        mtoon.parametricRimFresnelPowerFactor = 5.0;
        mtoon.parametricRimLiftFactor = 0.03;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = 0.0008;
        mtoon.outlineColorFactor = hexToLinearRgb('#19171C');
      } else if (mname.includes('N00_007_02_Tops_01_CLOTH')) {
        // Crisp fitted white dress shirt with cool-lavender anime shadow
        mtoon.shadeColorFactor = hexToLinearRgb('#C8CCE0');
        mtoon.shadingToonyFactor = 0.85;
        mtoon.shadingShiftFactor = -0.05;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#E4E6F2');
        mtoon.parametricRimFresnelPowerFactor = 5.2;
        mtoon.parametricRimLiftFactor = 0.02;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = 0.00065;
        mtoon.outlineColorFactor = hexToLinearRgb('#5C6074');
      } else if (mname.includes('Accessory_Tie')) {
        // Steins;Gate crimson necktie
        mtoon.shadeColorFactor = hexToLinearRgb('#A6686C');
        mtoon.shadingToonyFactor = 0.85;
        mtoon.shadingShiftFactor = -0.05;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#B84046');
        mtoon.parametricRimFresnelPowerFactor = 5.0;
        mtoon.parametricRimLiftFactor = 0.03;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = 0.00065;
        mtoon.outlineColorFactor = hexToLinearRgb('#4D1114');
      } else if (mname.includes('Hair_00_HAIR') || mname.includes('HairBack_00_HAIR')) {
        // Silky chestnut-auburn anime hair: replace VRoid's blinding [1,1,1] emissive specular glare
        // with a delicate warm copper-auburn anime angel-ring sheen and refined lineart
        if (mname.includes('HairBack')) {
          mat.emissiveFactor = [0, 0, 0];
          delete mat.emissiveTexture;
        } else {
          mat.emissiveFactor = [0.14, 0.048, 0.018];
        }
        mtoon.shadeColorFactor = hexToLinearRgb('#B27F6B');
        mtoon.shadingToonyFactor = 0.84;
        mtoon.shadingShiftFactor = -0.06;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#C97246');
        mtoon.parametricRimFresnelPowerFactor = 4.8;
        mtoon.parametricRimLiftFactor = 0.05;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = mname.includes('HairBack') ? 0.0004 : 0.00044;
        mtoon.outlineColorFactor = hexToLinearRgb('#4D2012');
      } else if (mname.includes('Face_00_SKIN') || mname.includes('Body_00_SKIN')) {
        // Porcelain anime skin, delicate hands & sheer espresso tights: soft rose-peach shadow, fine ink outline
        mtoon.shadeColorFactor = hexToLinearRgb('#DEC4B8');
        mtoon.shadingToonyFactor = 0.82;
        mtoon.shadingShiftFactor = -0.08;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#8E746B');
        mtoon.parametricRimFresnelPowerFactor = 5.4;
        mtoon.parametricRimLiftFactor = 0.02;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = mname.includes('Face') ? 0.00042 : 0.00038;
        mtoon.outlineColorFactor = hexToLinearRgb(mname.includes('Face') ? '#946A5B' : '#5A4640');
      } else if (mname.includes('Shoes_01_CLOTH')) {
        // Dark chocolate-brown laced combat boots
        mtoon.shadeColorFactor = hexToLinearRgb('#A6958E');
        mtoon.shadingToonyFactor = 0.85;
        mtoon.parametricRimColorFactor = hexToLinearRgb('#5E4E48');
        mtoon.parametricRimFresnelPowerFactor = 4.8;
        mtoon.parametricRimLiftFactor = 0.04;
        mtoon.outlineWidthMode = 'worldCoordinates';
        mtoon.outlineWidthFactor = 0.0008;
        mtoon.outlineColorFactor = hexToLinearRgb('#201815');
      }
    }
  }

  // Preserve required CC BY-NC 4.0 credit to ShiningFinger
  if (vrmcVrm.meta) {
    vrmcVrm.meta.name = 'Makise Kurisu (Reference Edition)';
    vrmcVrm.meta.version = '4.0-studio';
    const authors: string[] = Array.isArray(vrmcVrm.meta.authors)
      ? [...vrmcVrm.meta.authors]
      : ['ShiningFinger'];
    if (!authors.includes('Kurisu VRM Studio')) {
      authors.push('Kurisu VRM Studio');
    }
    vrmcVrm.meta.authors = authors;
  }

  return packGlb(json, workingBin);
}

/**
 * Pure binary GLB vertex sculptor that transforms the flat lab-coat primitive (`Tops_01`) into
 * Makise Kurisu's authentic loose, draped off-shoulder bomber jacket silhouette:
 * - Blouson forearm sleeve puff tapering cleanly into the 3D ribbed wrist cuffs
 * - Subtle bicep-strap cloth cinch right beneath the 3D black leather straps
 * - Relaxed lower bomber torso blouson gathering gently back at the ribbed hip hem
 * - Soft outward open-lapel flare framing the white dress shirt, crimson tie, and 3D white belt
 */
export function sculptKurisuJacketGeometry(
  json: Record<string, any>,
  bin: Uint8Array,
  jacketMatIdx: number
): number {
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  let sculptedCount = 0;

  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      if (prim.material !== jacketMatIdx) continue;
      const posAccIdx = prim.attributes?.POSITION;
      const idxAccIdx = prim.indices;
      if (typeof posAccIdx !== 'number' || typeof idxAccIdx !== 'number') continue;

      const posAcc = json.accessors?.[posAccIdx];
      const idxAcc = json.accessors?.[idxAccIdx];
      if (!posAcc || !idxAcc) continue;

      const posBv = json.bufferViews?.[posAcc.bufferView];
      const idxBv = json.bufferViews?.[idxAcc.bufferView];
      if (!posBv || !idxBv) continue;

      const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
      const posStride = posBv.byteStride ?? 12;

      const idxBase = (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
      const idxIsUint32 = idxAcc.componentType === 5125;
      const idxBytes = idxIsUint32 ? 4 : 2;
      const idxStride = idxBv.byteStride ?? idxBytes;

      // Collect unique vertex indices belonging strictly to the jacket primitive
      const uniqueVerts = new Set<number>();
      for (let i = 0; i < idxAcc.count; i++) {
        const off = idxBase + i * idxStride;
        const vi = idxIsUint32 ? view.getUint32(off, true) : view.getUint16(off, true);
        uniqueVerts.add(vi);
      }

      const minPos = [Infinity, Infinity, Infinity];
      const maxPos = [-Infinity, -Infinity, -Infinity];

      for (const vi of uniqueVerts) {
        const off = posBase + vi * posStride;
        let x = view.getFloat32(off, true);
        let y = view.getFloat32(off + 4, true);
        let z = view.getFloat32(off + 8, true);

        const ax = Math.abs(x);

        // 1. Sleeve sculpting (|X| > 0.145, Y > 1.20)
        if (ax > 0.145 && y > 1.20) {
          const cy = 1.294;
          const cz = -0.012;
          const dy = y - cy;
          const dz = z - cz;
          const r = Math.hypot(dy, dz);
          if (r > 0.005) {
            let dr = 0;
            // Subtle cinch right under the 3D bicep strap (|X| ≈ 0.217)
            const dBicep = (ax - 0.217) / 0.018;
            dr -= Math.exp(-dBicep * dBicep) * 0.0048;

            // Loose bomber blouson forearm puff (|X| in 0.235..0.388)
            if (ax > 0.235 && ax < 0.388) {
              const t = (ax - 0.235) / (0.388 - 0.235);
              dr += Math.sin(t * Math.PI) * 0.0135;
              // Slight gravity hang on lower sleeve belly
              y -= Math.sin(t * Math.PI) * 0.0065;
            }

            // Taper sleeve neatly into the 3D ribbed knit wrist cuff (|X| >= 0.382)
            if (ax >= 0.382) {
              const t = Math.min(1, (ax - 0.382) / 0.032);
              dr -= t * 0.0085;
            }

            const scale = (r + dr) / r;
            y = cy + dy * scale;
            z = cz + dz * scale;
          }
        }
        // 2. Torso bomber blouson & open lapel drape (|X| <= 0.165, Y in 0.80..1.24)
        else if (ax <= 0.165 && y >= 0.80 && y <= 1.24) {
          const cz = 0.004;
          const dz = z - cz;
          const r = Math.hypot(x, dz);
          if (r > 0.01) {
            let dr = 0;
            // Bomber waist blouson puff peaking at Y = 0.935, gathering gently back at hem Y = 0.82
            if (y >= 0.82 && y <= 1.14) {
              const t = (y - 0.82) / (1.14 - 0.82);
              const bell = Math.sin(t * Math.PI);
              dr += bell * 0.0145;
            }
            const scale = (r + dr) / r;
            x *= scale;
            z = cz + dz * scale;
          }

          // Gently drape open front jacket lapels slightly outward to frame white shirt & 3D belt
          if (z > 0.035 && ax > 0.045) {
            const lapelT = Math.min(1, (z - 0.035) / 0.07);
            const signX = x >= 0 ? 1 : -1;
            x += signX * lapelT * 0.0085;
            z += lapelT * 0.0045;
          }
        }

        view.setFloat32(off, x, true);
        view.setFloat32(off + 4, y, true);
        view.setFloat32(off + 8, z, true);
        sculptedCount++;

        if (x < minPos[0]) minPos[0] = x;
        if (y < minPos[1]) minPos[1] = y;
        if (z < minPos[2]) minPos[2] = z;
        if (x > maxPos[0]) maxPos[0] = x;
        if (y > maxPos[1]) maxPos[1] = y;
        if (z > maxPos[2]) maxPos[2] = z;
      }

      // Expand accessor bounding box conservatively so frustum culling never clips sculpted sleeves
      if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
        for (let k = 0; k < 3; k++) {
          posAcc.min[k] = Math.min(posAcc.min[k], minPos[k]);
          posAcc.max[k] = Math.max(posAcc.max[k], maxPos[k]);
        }
      }
    }
  }

  return sculptedCount;
}

/**
 * Helper to collect unique vertex indices for a glTF primitive into a target Set.
 */
function collectPrimitiveVertices(
  json: Record<string, any>,
  view: DataView,
  prim: Record<string, any>,
  outSet: Set<number>
): void {
  const idxAccIdx = prim.indices;
  if (typeof idxAccIdx !== 'number') return;
  const idxAcc = json.accessors?.[idxAccIdx];
  if (!idxAcc) return;
  const idxBv = json.bufferViews?.[idxAcc.bufferView];
  if (!idxBv) return;
  const idxBase = (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
  const isUint32 = idxAcc.componentType === 5125;
  const stride = idxBv.byteStride ?? (isUint32 ? 4 : 2);
  for (let i = 0; i < idxAcc.count; i++) {
    const off = idxBase + i * stride;
    outSet.add(isUint32 ? view.getUint32(off, true) : view.getUint16(off, true));
  }
}

/**
 * Pure binary GLB vertex sculptor transforming VRoid's generic round moe face (`Mesh 0 Face`)
 * into Makise Kurisu's exact Steins;Gate reference facial structure while preserving all 57 morph targets:
 * - Sleeker, intelligent almond `tsurime` eye aperture (~17% narrower vertically + subtle upward outer flick)
 * - Lowered, sharp composed Steins;Gate eyebrow line sitting closer to the upper lashes
 * - Refined oval-V mature anime jawline & cheekbones (removing lower-cheek puffiness)
 * - Crisper delicate anime nose bridge & tip peak
 */
export function sculptKurisuFaceGeometry(json: Record<string, any>, bin: Uint8Array): number {
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const faceMesh = (json.meshes || []).find((m: any) => String(m?.name || '').includes('Face'));
  if (!faceMesh || !Array.isArray(faceMesh.primitives) || faceMesh.primitives.length === 0) return 0;

  const posAccIdx = faceMesh.primitives[0]?.attributes?.POSITION;
  if (typeof posAccIdx !== 'number') return 0;
  const posAcc = json.accessors?.[posAccIdx];
  const posBv = posAcc ? json.bufferViews?.[posAcc.bufferView] : null;
  if (!posAcc || !posBv) return 0;

  const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
  const posStride = posBv.byteStride ?? 12;

  const eyeVerts = new Set<number>();
  const eyelineVerts = new Set<number>();
  const browVerts = new Set<number>();
  const skinVerts = new Set<number>();
  const allFaceVerts = new Set<number>();

  for (const prim of faceMesh.primitives) {
    if (prim.attributes?.POSITION !== posAccIdx) continue;
    const matName = String(json.materials?.[prim.material]?.name || '');
    collectPrimitiveVertices(json, view, prim, allFaceVerts);
    if (matName.includes('EyeIris') || matName.includes('EyeHighlight') || matName.includes('EyeWhite')) {
      collectPrimitiveVertices(json, view, prim, eyeVerts);
    } else if (matName.includes('FaceEyeline') || matName.includes('FaceEyelash')) {
      collectPrimitiveVertices(json, view, prim, eyelineVerts);
    } else if (matName.includes('FaceBrow')) {
      collectPrimitiveVertices(json, view, prim, browVerts);
    } else if (matName.includes('Face_00_SKIN')) {
      collectPrimitiveVertices(json, view, prim, skinVerts);
    }
  }

  let sculptedCount = 0;
  const minPos = [Infinity, Infinity, Infinity];
  const maxPos = [-Infinity, -Infinity, -Infinity];

  const eyeCenterY = 1.4545;

  for (const vi of allFaceVerts) {
    const off = posBase + vi * posStride;
    let x = view.getFloat32(off, true);
    let y = view.getFloat32(off + 4, true);
    let z = view.getFloat32(off + 8, true);
    const ax = Math.abs(x);

    if (eyeVerts.has(vi) || eyelineVerts.has(vi)) {
      // Transform round moe eyes into Kurisu's sleek almond tsurime eyes
      const dy = y - eyeCenterY;
      y = eyeCenterY + dy * 0.835;
      if (ax > 0.025) {
        const outerT = Math.min(1, (ax - 0.025) / 0.032);
        y += outerT * 0.0028;
      }
      if (eyelineVerts.has(vi) && dy > 0.003) {
        // Slightly hood upper lash rim over the top edge of the iris
        y -= 0.0018;
      }
    } else if (browVerts.has(vi)) {
      // Lower eyebrows closer to the eyes with Kurisu's sharp, composed inward-downward angle
      y -= 0.0052;
      if (ax < 0.028) {
        const innerT = Math.max(0, (0.028 - ax) / 0.018);
        y -= innerT * 0.0016;
      } else if (ax > 0.04) {
        const outerT = Math.min(1, (ax - 0.04) / 0.022);
        y += outerT * 0.0014;
      }
    } else if (skinVerts.has(vi)) {
      // Match surrounding eye-socket skin seamlessly to the sleeker almond eyes
      if (ax > 0.014 && ax < 0.062 && y > 1.432 && y < 1.484 && z > 0.04) {
        const ex = (ax - 0.036) / 0.026;
        const ey = (y - eyeCenterY) / 0.026;
        const w = Math.max(0, 1 - (ex * ex + ey * ey));
        const smoothW = w * w * (3 - 2 * w);
        const dy = y - eyeCenterY;
        let targetY = eyeCenterY + dy * 0.835;
        if (ax > 0.025) {
          targetY += Math.min(1, (ax - 0.025) / 0.032) * 0.0028;
        }
        y = y + (targetY - y) * smoothW;
      }

      // Refine jawline & lower cheeks into a sleeker mature Steins;Gate oval-V silhouette
      if (y >= 1.38 && y <= 1.45 && ax > 0.016 && z > -0.015) {
        const t = (y - 1.38) / (1.45 - 1.38);
        const bell = Math.sin(t * Math.PI);
        const sideT = Math.min(1, (ax - 0.016) / 0.045);
        x *= 1 - 0.068 * bell * sideT;
      }

      // Delicate, crisp anime nose bridge & tip peak (peak measured at Y=1.4307, Z=0.0775)
      if (ax < 0.011 && y >= 1.423 && y <= 1.455 && z > 0.066) {
        const nx = ax / 0.011;
        const ny = (y - 1.434) / 0.016;
        const nw = Math.exp(-(nx * nx * 1.4 + ny * ny * 1.2));
        z += nw * 0.0026;
        x *= 1 - nw * 0.14;
      }

      // Subtle chin refinement
      if (ax < 0.022 && y >= 1.379 && y <= 1.404 && z > 0.048) {
        const cw = Math.exp(-Math.pow(ax / 0.016, 2)) * Math.sin(((y - 1.379) / 0.025) * Math.PI);
        z += cw * 0.0014;
      }
    }

    view.setFloat32(off, x, true);
    view.setFloat32(off + 4, y, true);
    view.setFloat32(off + 8, z, true);
    sculptedCount++;

    if (x < minPos[0]) minPos[0] = x;
    if (y < minPos[1]) minPos[1] = y;
    if (z < minPos[2]) minPos[2] = z;
    if (x > maxPos[0]) maxPos[0] = x;
    if (y > maxPos[1]) maxPos[1] = y;
    if (z > maxPos[2]) maxPos[2] = z;
  }

  if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
    for (let k = 0; k < 3; k++) {
      posAcc.min[k] = Math.min(posAcc.min[k], minPos[k]);
      posAcc.max[k] = Math.max(posAcc.max[k], maxPos[k]);
    }
  }

  return sculptedCount;
}

/**
 * Pure binary GLB vertex sculptor upgrading VRoid's short/splayed hair (`Mesh 2 Hair001`) to
 * Makise Kurisu's exact Steins;Gate reference hair silhouette:
 * - Tucks outward-floating side strands sleekly along cheeks and inward across the upper chest
 * - Elongates and V-tapers the back hair curtain down to her lower jacket hem (Y ≈ 0.85)
 * - Lowers center forehead bangs slightly to frame her sharp almond eyes
 */
export function sculptKurisuHairGeometry(json: Record<string, any>, bin: Uint8Array): number {
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const hairMesh = (json.meshes || []).find((m: any) => String(m?.name || '').includes('Hair001'));
  if (!hairMesh || !Array.isArray(hairMesh.primitives) || hairMesh.primitives.length === 0) return 0;

  const prim = hairMesh.primitives[0];
  const posAccIdx = prim?.attributes?.POSITION;
  if (typeof posAccIdx !== 'number') return 0;
  const posAcc = json.accessors?.[posAccIdx];
  const posBv = posAcc ? json.bufferViews?.[posAcc.bufferView] : null;
  if (!posAcc || !posBv) return 0;

  const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
  const posStride = posBv.byteStride ?? 12;

  const hairVerts = new Set<number>();
  collectPrimitiveVertices(json, view, prim, hairVerts);

  let sculptedCount = 0;
  const minPos = [Infinity, Infinity, Infinity];
  const maxPos = [-Infinity, -Infinity, -Infinity];

  const smoothstep = (e0: number, e1: number, val: number) => {
    const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (const vi of hairVerts) {
    const off = posBase + vi * posStride;
    let x = view.getFloat32(off, true);
    let y = view.getFloat32(off + 4, true);
    let z = view.getFloat32(off + 8, true);
    const ax = Math.abs(x);
    const signX = x >= 0 ? 1 : -1;

    // 1. C2-smooth inward tuck of front/side cheek strands so they drape sleekly with zero kinks
    const frontMask = smoothstep(-0.038, 0.028, z);
    if (frontMask > 0 && y >= 1.06 && y <= 1.54 && ax > 0.056) {
      const cheekDrop = smoothstep(1.54, 1.34, y);
      const chestDrop = smoothstep(1.38, 1.14, y);
      const sideExcess = Math.max(0, ax - 0.060) * smoothstep(0.056, 0.076, ax);
      x -= signX * sideExcess * frontMask * (0.34 * cheekDrop + 0.16 * chestDrop);

      // Gentle smooth forward clearance over the sculpted shirt bust (no abrupt Z step)
      const bustClear = smoothstep(1.35, 1.21, y) * smoothstep(1.06, 1.18, y);
      z += 0.011 * frontMask * bustClear;
    }

    // 2. Refine center forehead bangs slightly lower to frame her sharp almond eyes cleanly
    if (z > 0.055 && ax < 0.052 && y >= 1.448 && y <= 1.54) {
      const bT = Math.sin(((y - 1.448) / (1.54 - 1.448)) * Math.PI);
      const xW = Math.exp(-Math.pow(ax / 0.042, 2));
      y -= 0.0048 * bT * xW;
    }

    // 3. Smoothly lengthen & V-taper back hair curtain all the way down to lower jacket hem (Y ≈ 0.85)
    const backMask = smoothstep(0.004, -0.036, z);
    if (backMask > 0 && y < 1.385) {
      const t = Math.max(0, Math.min(1, (1.385 - y) / (1.385 - 1.094)));
      const centerBoost = Math.exp(-Math.pow(ax / 0.072, 2));
      // Elongate tips downward cleanly to match Back T-Pose reference (reaches jacket ribbed hem)
      const drop = Math.pow(t, 1.12) * (0.205 + 0.052 * centerBoost) * backMask;
      y -= drop;
      // Graceful inward anime V-taper along lower cascading locks
      x *= 1 - 0.24 * Math.pow(t, 1.25) * backMask;
      // Drape cleanly clear of the sculpted bomber jacket back with zero clipping
      z -= 0.028 * Math.sin(t * Math.PI * 0.82) * backMask;
    }

    view.setFloat32(off, x, true);
    view.setFloat32(off + 4, y, true);
    view.setFloat32(off + 8, z, true);
    sculptedCount++;

    if (x < minPos[0]) minPos[0] = x;
    if (y < minPos[1]) minPos[1] = y;
    if (z < minPos[2]) minPos[2] = z;
    if (x > maxPos[0]) maxPos[0] = x;
    if (y > maxPos[1]) maxPos[1] = y;
    if (z > maxPos[2]) maxPos[2] = z;
  }

  if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
    for (let k = 0; k < 3; k++) {
      posAcc.min[k] = Math.min(posAcc.min[k], minPos[k]);
      posAcc.max[k] = Math.max(posAcc.max[k], maxPos[k]);
    }
  }

  return sculptedCount;
}

/**
 * Pure binary GLB vertex sculptor refining full-body anatomy, chest/bust contour, sleek crimson tie,
 * graceful anime leg curves, and delicate hands on `Mesh 1 Body (merged)` strictly matching the
 * Makise Kurisu Front/3-4/Back references while preserving 100% flush alignment with 3D accessories.
 */
export function sculptKurisuBodyAndOutfitGeometry(
  json: Record<string, any>,
  bin: Uint8Array
): number {
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const bodyMesh = (json.meshes || []).find((m: any) => String(m?.name || '').includes('Body'));
  if (!bodyMesh || !Array.isArray(bodyMesh.primitives) || bodyMesh.primitives.length === 0) return 0;

  const posAccIdx = bodyMesh.primitives[0]?.attributes?.POSITION;
  if (typeof posAccIdx !== 'number') return 0;
  const posAcc = json.accessors?.[posAccIdx];
  const posBv = posAcc ? json.bufferViews?.[posAcc.bufferView] : null;
  if (!posAcc || !posBv) return 0;

  const posBase = (posBv.byteOffset ?? 0) + (posAcc.byteOffset ?? 0);
  const posStride = posBv.byteStride ?? 12;

  const skinVerts = new Set<number>();
  const bottomsVerts = new Set<number>();
  const shirtVerts = new Set<number>();
  const tieVerts = new Set<number>();
  const targetVerts = new Set<number>();

  for (const prim of bodyMesh.primitives) {
    if (prim.attributes?.POSITION !== posAccIdx) continue;
    const matName = String(json.materials?.[prim.material]?.name || '');
    if (matName.includes('Body_00_SKIN')) {
      collectPrimitiveVertices(json, view, prim, skinVerts);
      collectPrimitiveVertices(json, view, prim, targetVerts);
    } else if (matName.includes('Bottoms_01')) {
      collectPrimitiveVertices(json, view, prim, bottomsVerts);
      collectPrimitiveVertices(json, view, prim, targetVerts);
    } else if (matName.includes('N00_007_02_Tops_01')) {
      collectPrimitiveVertices(json, view, prim, shirtVerts);
      collectPrimitiveVertices(json, view, prim, targetVerts);
    } else if (matName.includes('Accessory_Tie')) {
      collectPrimitiveVertices(json, view, prim, tieVerts);
      collectPrimitiveVertices(json, view, prim, targetVerts);
    }
  }

  let sculptedCount = 0;
  const minPos = [Infinity, Infinity, Infinity];
  const maxPos = [-Infinity, -Infinity, -Infinity];

  for (const vi of targetVerts) {
    const off = posBase + vi * posStride;
    let x = view.getFloat32(off, true);
    let y = view.getFloat32(off + 4, true);
    let z = view.getFloat32(off + 8, true);
    const ax = Math.abs(x);
    const signX = x >= 0 ? 1 : -1;

    const isSkin = skinVerts.has(vi);
    const isBottoms = bottomsVerts.has(vi);
    const isShirt = shirtVerts.has(vi);
    const isTie = tieVerts.has(vi);

    // 1. Graceful anime leg curves (fuller thighs & subtle feminine calves; ankles & boot area untouched!)
    if ((isSkin || isBottoms) && ax > 0.004 && y >= 0.215 && y <= 0.90) {
      if (y >= 0.50 && y <= 0.895) {
        // Thigh fullness bell curve peaking at upper-mid thigh (Y ≈ 0.71)
        const t = (y - 0.50) / (0.895 - 0.50);
        const bell = Math.pow(Math.sin(t * Math.PI), 0.85);
        const cx = signX * 0.068;
        const cz = 0.002;
        const dx = x - cx;
        const dz = z - cz;
        const expand = 1 + 0.135 * bell;
        x = cx + dx * expand;
        z = cz + dz * (1 + 0.11 * bell);
      } else if (y >= 0.215 && y < 0.47) {
        // Subtle feminine calf curve peaking at Y ≈ 0.34, smoothly 0 at ankle (0.215) & knee (0.47)
        const t = (y - 0.215) / (0.47 - 0.215);
        const bell = Math.sin(t * Math.PI);
        const cx = signX * 0.066;
        const cz = -0.04;
        const dx = x - cx;
        const dz = z - cz;
        x = cx + dx * (1 + 0.095 * bell);
        z = cz + dz * (1 + 0.095 * bell);
      }
    }

    // 2. Natural tailored hip silhouette on shorts (smoothly 0 at belt height Y = 0.993)
    if ((isSkin || isBottoms) && y >= 0.83 && y <= 0.965) {
      const t = (y - 0.83) / (0.965 - 0.83);
      const bell = Math.sin(t * Math.PI);
      x *= 1 + 0.045 * bell;
    }

    // 3. Hourglass fitted waist taper on dress shirt & torso (smoothly 0 at belt Y = 0.998)
    if ((isSkin || isShirt) && ax < 0.145 && y >= 0.998 && y <= 1.135) {
      const t = (y - 0.998) / (1.135 - 0.998);
      const bell = Math.sin(t * Math.PI);
      x *= 1 - 0.058 * bell;
      if (z > -0.04) {
        z *= 1 - 0.045 * bell;
      }
    }

    // 4. Natural tailored anime chest/bust contour & crisp underbust tuck
    if ((isSkin || isShirt) && ax < 0.135 && y >= 1.125 && y <= 1.295 && z > 0.025) {
      const bx = (ax - 0.046) / 0.044;
      const by = (y - 1.212) / 0.052;
      const bustW = Math.exp(-(bx * bx + by * by));
      z += bustW * 0.0075;
      y += bustW * 0.002;

      // Crisp tailored underbust shirt tuck right below bust
      const uy = (y - 1.142) / 0.024;
      const ux = ax / 0.088;
      const underW = Math.exp(-(ux * ux + uy * uy));
      z -= underW * 0.0046;
    }

    // 5. Sleek, sharper Steins;Gate crimson necktie following sculpted chest contour cleanly
    if (isTie) {
      x *= 0.78;
      if (y >= 1.14 && y <= 1.29) {
        const ty = (y - 1.212) / 0.058;
        z += Math.exp(-ty * ty) * 0.0062;
      }
      // Keep tie tip hovering crisply just above the 3D white belt (Y >= 1.022)
      if (y < 1.022) {
        y = 1.022 + (y - 1.009) * 0.35;
      }
    }

    // 6. Slender, delicate anime hands (|X| > 0.405)
    if (isSkin && ax > 0.405 && y > 1.24 && y < 1.36) {
      const handCy = 1.309;
      y = handCy + (y - handCy) * 0.92;
    }

    view.setFloat32(off, x, true);
    view.setFloat32(off + 4, y, true);
    view.setFloat32(off + 8, z, true);
    sculptedCount++;

    if (x < minPos[0]) minPos[0] = x;
    if (y < minPos[1]) minPos[1] = y;
    if (z < minPos[2]) minPos[2] = z;
    if (x > maxPos[0]) maxPos[0] = x;
    if (y > maxPos[1]) maxPos[1] = y;
    if (z > maxPos[2]) maxPos[2] = z;
  }

  if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
    for (let k = 0; k < 3; k++) {
      posAcc.min[k] = Math.min(posAcc.min[k], minPos[k]);
      posAcc.max[k] = Math.max(posAcc.max[k], maxPos[k]);
    }
  }

  return sculptedCount;
}

/**
 * Pure helper to compute target expression weights map across all managed VRM 1.0 expressions
 * (emotions + blinking + lip-sync vowels).
 */
export function resolveExpressionWeights(
  activeExpression: ExpressionId,
  autoBlinkAmount: number,
  overrides: ExpressionOverrideState = {}
): Record<string, number> {
  const allNames = [
    'happy',
    'sad',
    'angry',
    'surprised',
    'relaxed',
    'thinking',
    'serious',
    'blink',
    'blinkLeft',
    'blinkRight',
    'aa',
    'ih',
    'ou',
    'ee',
    'oh',
  ];
  const result: Record<string, number> = {};
  for (const name of allNames) {
    result[name] = 0;
  }

  const def = EXPRESSION_DEFINITIONS[activeExpression];
  for (const [k, v] of Object.entries(def.weights)) {
    result[k] = v;
  }

  // Smile / Relaxed use closed happy eyes, so suppress auto-blink unless manually overridden
  const suppressAutoBlink = activeExpression === 'smile' || activeExpression === 'relaxed';
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

  const manualBlink = overrides.blink ?? 0;
  const manualBlinkL = overrides.blinkLeft ?? 0;
  const manualBlinkR = overrides.blinkRight ?? 0;

  if (manualBlink > 0 || manualBlinkL > 0 || manualBlinkR > 0) {
    result.blink = clamp01(manualBlink);
    result.blinkLeft = clamp01(manualBlinkL);
    result.blinkRight = clamp01(manualBlinkR);
  } else {
    result.blink = suppressAutoBlink ? 0 : clamp01(autoBlinkAmount);
  }

  // Lip-sync vowel weights (can layer cleanly over any emotion)
  if (overrides.vowels) {
    for (const v of ['aa', 'ih', 'ou', 'ee', 'oh'] as VowelId[]) {
      const w = overrides.vowels[v];
      if (typeof w === 'number' && w > 0) {
        result[v] = clamp01(w);
      }
    }
  }

  return result;
}

/**
 * Validates that a pose definition only references valid VRM humanoid bones.
 */
export function validatePoseBones(poseId: PoseId): string[] {
  const validSet = new Set<string>(REQUIRED_VRM_HUMANOID_BONES);
  const pose = POSE_DEFINITIONS[poseId];
  return Object.keys(pose.bones).filter((b) => !validSet.has(b));
}
