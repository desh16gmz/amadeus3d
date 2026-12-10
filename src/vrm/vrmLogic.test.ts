import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySpringChain,
  hexToLinearRgb,
  packGlb,
  parseGlb,
  patchGlbImages,
  patchVrm1ExpressionsAndPhysics,
  resolveExpressionWeights,
  sculptKurisuBodyAndOutfitGeometry,
  sculptKurisuFaceGeometry,
  sculptKurisuHairGeometry,
  sculptKurisuJacketGeometry,
  validatePoseBones,
} from './vrmLogic';
import {
  DEFAULT_SPRING_PHYSICS,
  EXPRESSION_DEFINITIONS,
  LIGHTING_PRESETS,
  POSE_DEFINITIONS,
  type PoseId,
} from './kurisuConfig';

test('hexToLinearRgb converts sRGB hex values accurately', () => {
  assert.deepEqual(hexToLinearRgb('#000000'), [0, 0, 0]);
  const [r1, g1, b1] = hexToLinearRgb('#FFFFFF');
  assert.ok(Math.abs(r1 - 1) < 1e-6 && Math.abs(g1 - 1) < 1e-6 && Math.abs(b1 - 1) < 1e-6);
  const [rm] = hexToLinearRgb('#808080');
  assert.ok(rm > 0.21 && rm < 0.22);
});

test('packGlb, parseGlb, and patchGlbImages preserve 4-byte alignment and update image bufferViews', () => {
  const sampleJson = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 8 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 8 }],
    images: [{ bufferView: 0, mimeType: 'image/png' }],
  };
  const sampleBin = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const glb = packGlb(sampleJson, sampleBin);
  assert.equal(glb.byteLength % 4, 0);

  const newPng = new Uint8Array([137, 80, 78, 71, 13, 10, 26]); // 7 bytes -> needs 1-byte pad
  const patched = patchGlbImages(glb, { 0: newPng });
  assert.equal(patched.byteLength % 4, 0);

  const parsed = parseGlb(patched);
  assert.equal(parsed.json.bufferViews[0].byteOffset, 8);
  assert.equal(parsed.json.bufferViews[0].byteLength, 7);
  assert.equal(parsed.bin[8], 137);
  assert.equal(parsed.bin[14], 26);
});

test('patchVrm1ExpressionsAndPhysics wires blinking, vowels, emotions, and hip/leg/chest colliders', () => {
  const faceTargets = [
    'Fcl_ALL_Neutral',
    'Fcl_EYE_Close',
    'Fcl_EYE_Close_L',
    'Fcl_EYE_Close_R',
    'Fcl_EYE_Joy',
    'Fcl_EYE_Sorrow',
    'Fcl_EYE_Angry',
    'Fcl_EYE_Surprised',
    'Fcl_EYE_Fun',
    'Fcl_BRW_Joy',
    'Fcl_BRW_Sorrow',
    'Fcl_BRW_Angry',
    'Fcl_BRW_Surprised',
    'Fcl_BRW_Fun',
    'Fcl_MTH_Joy',
    'Fcl_MTH_Sorrow',
    'Fcl_MTH_Angry',
    'Fcl_MTH_Surprised',
    'Fcl_MTH_Fun',
    'Fcl_MTH_Small',
    'Fcl_MTH_Up',
    'Fcl_MTH_Down',
    'Fcl_MTH_Close',
    'Fcl_MTH_A',
    'Fcl_MTH_I',
    'Fcl_MTH_U',
    'Fcl_MTH_E',
    'Fcl_MTH_O',
  ];

  const baseJson = {
    asset: { version: '2.0' },
    nodes: [
      { name: 'Face', mesh: 0 },
      { name: 'J_Bip_C_Chest' },
      { name: 'J_Bip_C_Hips' },
      { name: 'J_Bip_L_UpperLeg' },
      { name: 'J_Bip_R_UpperLeg' },
      { name: 'J_Bip_C_Head' },
      { name: 'HairBone1' },
      { name: 'CoatBone1' },
      { name: 'BustBone1' },
    ],
    meshes: [{ name: 'Face (merged)', extras: { targetNames: faceTargets } }],
    materials: [
      {
        name: 'N00_007_01_Tops_01_CLOTH (Instance)',
        extensions: { VRMC_materials_mtoon: { shadeColorFactor: [0.5, 0.5, 0.9] } },
      },
    ],
    extensions: {
      VRMC_vrm: {
        specVersion: '1.0',
        meta: { name: 'Makise KurisuV3', authors: ['ShiningFinger'] },
        expressions: { preset: {}, custom: {} },
      },
      VRMC_springBone: {
        specVersion: '1.0',
        colliders: [{ node: 5, shape: { sphere: { offset: [0, 0, 0], radius: 0.1 } } }],
        colliderGroups: [{ name: 'Head', colliders: [0] }],
        springs: [
          { name: 'Hair', joints: [{ node: 6 }, { node: 6 }], colliderGroups: [0] },
          { name: 'TopsUpperArm', joints: [{ node: 7 }, { node: 7 }] },
          { name: 'Bust', joints: [{ node: 8 }, { node: 8 }] },
        ],
      },
    },
  };

  const baseGlb = packGlb(baseJson, new Uint8Array([0, 0, 0, 0]));
  const patched = patchVrm1ExpressionsAndPhysics(baseGlb, DEFAULT_SPRING_PHYSICS, true);
  const { json } = parseGlb(patched);

  const preset = json.extensions.VRMC_vrm.expressions.preset;
  const custom = json.extensions.VRMC_vrm.expressions.custom;
  for (const req of ['blink', 'blinkLeft', 'blinkRight', 'aa', 'ih', 'ou', 'ee', 'oh', 'happy', 'sad', 'angry', 'surprised', 'relaxed', 'neutral']) {
    assert.ok(preset[req]?.morphTargetBinds?.length >= 1, `Missing preset ${req}`);
  }
  assert.ok(custom.thinking?.morphTargetBinds?.length >= 2);
  assert.ok(custom.serious?.morphTargetBinds?.length >= 2);

  // Colliders upgraded with chest, hips, and upper legs (1 original + 6 added = 7)
  const sb = json.extensions.VRMC_springBone;
  assert.equal(sb.colliders.length, 7);
  assert.equal(sb.colliderGroups.length, 3);
  // Coat spring chain now has TorsoHips + UpperLegs colliders attached!
  assert.ok(sb.springs[1].colliderGroups.length === 3);
  assert.equal(json.materials[0].alphaMode, 'MASK');
  assert.ok(json.extensions.VRMC_vrm.meta.authors.includes('ShiningFinger'));
});

test('classifySpringChain categorizes hair, clothes, and accessories accurately', () => {
  assert.equal(classifySpringChain('Hair'), 'hair');
  assert.equal(classifySpringChain('TopsUpperArm'), 'clothes');
  assert.equal(classifySpringChain('CoatSkirtFront'), 'clothes');
  assert.equal(classifySpringChain('Bust'), 'accessories');
});

test('all pose definitions reference only valid VRM humanoid bones', () => {
  for (const poseId of Object.keys(POSE_DEFINITIONS) as PoseId[]) {
    assert.deepEqual(validatePoseBones(poseId), []);
  }
});

test('resolveExpressionWeights handles emotions, manual blink, and lip-sync vowels', () => {
  assert.equal(Object.keys(EXPRESSION_DEFINITIONS).length, 8);

  const smile = resolveExpressionWeights('smile', 1.0);
  assert.equal(smile.happy, 1);
  assert.equal(smile.blink, 0);

  const sadWithVowel = resolveExpressionWeights('sad', 0.4, {
    vowels: { aa: 0.85, oh: 0.2 },
    blinkLeft: 0.9,
  });
  assert.equal(sadWithVowel.sad, 1);
  assert.equal(sadWithVowel.aa, 0.85);
  assert.equal(sadWithVowel.oh, 0.2);
  assert.equal(sadWithVowel.blinkLeft, 0.9);
  assert.equal(sadWithVowel.blink, 0);
});

test('sculptKurisuJacketGeometry applies bicep cinch, forearm blouson, wrist taper, and torso volume', () => {
  // 4 test vertices: bicep (x=0.217), forearm (x=0.31), wrist (x=0.405), torso (x=0.14, y=0.98)
  const verts = new Float32Array([
    0.217, 1.344, -0.012, // v0: bicep top (r=0.05) -> should cinch inward
    0.310, 1.344, -0.012, // v1: forearm top (r=0.05) -> should puff outward
    0.405, 1.344, -0.012, // v2: wrist top (r=0.05) -> should taper inward
    0.140, 0.980, 0.050,  // v3: lower torso side -> should blouson outward
  ]);
  const indices = new Uint16Array([0, 1, 2, 1, 2, 3]);
  const bin = new Uint8Array(verts.byteLength + indices.byteLength);
  bin.set(new Uint8Array(verts.buffer), 0);
  bin.set(new Uint8Array(indices.buffer), verts.byteLength);

  const sampleJson = {
    meshes: [
      {
        primitives: [
          {
            material: 15,
            attributes: { POSITION: 0 },
            indices: 1,
          },
        ],
      },
    ],
    accessors: [
      {
        bufferView: 0,
        byteOffset: 0,
        componentType: 5126,
        count: 4,
        type: 'VEC3',
        min: [0.14, 0.98, -0.012],
        max: [0.405, 1.344, 0.05],
      },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
      { buffer: 0, byteOffset: verts.byteLength, byteLength: indices.byteLength },
    ],
  };

  const count = sculptKurisuJacketGeometry(sampleJson, bin, 15);
  assert.equal(count, 4);

  const out = new Float32Array(bin.buffer, bin.byteOffset, 12);
  // Bicep radius cinched inward (y < 1.344)
  assert.ok(out[1] < 1.344, `Expected bicep cinch, got y=${out[1]}`);
  // Forearm puffed outward (r > 0.05 -> y > 1.344 - gravity, radial offset > 0)
  assert.ok(out[4] > 1.344, `Expected forearm blouson puff, got y=${out[4]}`);
  // Wrist tapered inward (y < 1.344)
  assert.ok(out[7] < 1.344, `Expected wrist taper, got y=${out[7]}`);
  // Torso blouson pushed outward in X/Z
  assert.ok(out[9] > 0.140, `Expected torso outward blouson, got x=${out[9]}`);
  assert.ok((sampleJson.accessors[0].max?.[1] ?? 0) > 1.344);
});

test('LIGHTING_PRESETS defines Studio Softbox, Cyberpunk Neon, and Sunset Rim with valid configs', () => {
  const keys = Object.keys(LIGHTING_PRESETS);
  assert.deepEqual(keys.sort(), ['cyberpunk-neon', 'studio-softbox', 'sunset-rim']);
  for (const preset of Object.values(LIGHTING_PRESETS)) {
    assert.ok(preset.label.length > 0);
    assert.ok(preset.exposure > 0.5 && preset.exposure < 2.0);
    assert.ok(preset.keyIntensity > 0);
    assert.ok(preset.rimIntensity > 0);
    assert.ok(preset.uiTheme === 'light' || preset.uiTheme === 'dark');
  }
});

test('sculptKurisuFaceGeometry, sculptKurisuHairGeometry, and sculptKurisuBodyAndOutfitGeometry sculpt reference anatomy accurately', () => {
  // 1. Face: eye top vertex (should lower), brow vertex (should lower), cheek vertex (should slim), nose vertex (should project +Z)
  const faceVerts = new Float32Array([
    0.022, 1.468, 0.055, // v0: eye iris top
    0.022, 1.483, 0.068, // v1: eyebrow
    0.065, 1.415, 0.030, // v2: lower cheek skin
    0.000, 1.432, 0.077, // v3: nose tip skin
  ]);
  const fIdx = new Uint16Array([0, 1, 2, 3]);
  const fBin = new Uint8Array(faceVerts.byteLength + fIdx.byteLength);
  fBin.set(new Uint8Array(faceVerts.buffer), 0);
  fBin.set(new Uint8Array(fIdx.buffer), faceVerts.byteLength);
  const fJson = {
    materials: [
      { name: 'EyeIris_00_EYE' },
      { name: 'FaceBrow_00_FACE' },
      { name: 'Face_00_SKIN' },
    ],
    meshes: [
      {
        name: 'Face (merged)',
        primitives: [
          { material: 0, attributes: { POSITION: 0 }, indices: 1 },
          { material: 1, attributes: { POSITION: 0 }, indices: 2 },
          { material: 2, attributes: { POSITION: 0 }, indices: 3 },
        ],
      },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 1.4, 0], max: [0.1, 1.5, 0.1] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 1, type: 'SCALAR' },
      { bufferView: 1, byteOffset: 2, componentType: 5123, count: 1, type: 'SCALAR' },
      { bufferView: 1, byteOffset: 4, componentType: 5123, count: 2, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: faceVerts.byteLength },
      { buffer: 0, byteOffset: faceVerts.byteLength, byteLength: fIdx.byteLength },
    ],
  };
  assert.equal(sculptKurisuFaceGeometry(fJson, fBin), 4);
  const fOut = new Float32Array(fBin.buffer, fBin.byteOffset, 12);
  assert.ok(fOut[1] < 1.468, 'Eye aperture should narrow vertically into almond shape');
  assert.ok(fOut[4] < 1.480, 'Eyebrow should sit lower toward the eye');
  assert.ok(fOut[6] < 0.065, 'Lower cheek should slim into oval-V jaw');
  assert.ok(fOut[11] > 0.077, 'Nose tip should project cleanly forward');

  // 2. Hair: stick-out cheek strand (should pull inward), back hair tip (should lengthen down below Y=0.92)
  const hairVerts = new Float32Array([
    0.105, 1.380, 0.045,  // v0: sticking-out front side strand
    0.020, 1.095, -0.100, // v1: short back hair tip
  ]);
  const hIdx = new Uint16Array([0, 1]);
  const hBin = new Uint8Array(hairVerts.byteLength + hIdx.byteLength);
  hBin.set(new Uint8Array(hairVerts.buffer), 0);
  hBin.set(new Uint8Array(hIdx.buffer), hairVerts.byteLength);
  const hJson = {
    meshes: [{ name: 'Hair001 (merged)', primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 2, type: 'VEC3', min: [0, 1.09, -0.1], max: [0.11, 1.38, 0.05] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 2, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: hairVerts.byteLength },
      { buffer: 0, byteOffset: hairVerts.byteLength, byteLength: hIdx.byteLength },
    ],
  };
  assert.equal(sculptKurisuHairGeometry(hJson, hBin), 2);
  const hOut = new Float32Array(hBin.buffer, hBin.byteOffset, 6);
  assert.ok(hOut[0] < 0.095, 'Floating side hair strand should tuck inward');
  assert.ok(hOut[4] < 0.90, `Back hair should lengthen to lower jacket hem, got y=${hOut[4]}`);

  // 3. Body: outer thigh (should fuller), bust front (should project +Z), tie (should slim X)
  const bodyVerts = new Float32Array([
    0.110, 0.720, 0.002, // v0: left outer mid-thigh
    0.046, 1.212, 0.120, // v1: shirt chest bust
    0.040, 1.180, 0.125, // v2: crimson tie edge
  ]);
  const bIdx = new Uint16Array([0, 1, 2]);
  const bBin = new Uint8Array(bodyVerts.byteLength + bIdx.byteLength);
  bBin.set(new Uint8Array(bodyVerts.buffer), 0);
  bBin.set(new Uint8Array(bIdx.buffer), bodyVerts.byteLength);
  const bJson = {
    materials: [
      { name: 'Body_00_SKIN' },
      { name: 'N00_007_02_Tops_01_CLOTH' },
      { name: 'Accessory_Tie_01_CLOTH' },
    ],
    meshes: [
      {
        name: 'Body (merged)',
        primitives: [
          { material: 0, attributes: { POSITION: 0 }, indices: 1 },
          { material: 1, attributes: { POSITION: 0 }, indices: 2 },
          { material: 2, attributes: { POSITION: 0 }, indices: 3 },
        ],
      },
    ],
    accessors: [
      { bufferView: 0, byteOffset: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0.7, 0], max: [0.12, 1.22, 0.13] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 1, type: 'SCALAR' },
      { bufferView: 1, byteOffset: 2, componentType: 5123, count: 1, type: 'SCALAR' },
      { bufferView: 1, byteOffset: 4, componentType: 5123, count: 1, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: bodyVerts.byteLength },
      { buffer: 0, byteOffset: bodyVerts.byteLength, byteLength: bIdx.byteLength },
    ],
  };
  assert.equal(sculptKurisuBodyAndOutfitGeometry(bJson, bBin), 3);
  const bOut = new Float32Array(bBin.buffer, bBin.byteOffset, 9);
  assert.ok(bOut[0] > 0.112, 'Thigh should expand to natural anime leg proportion');
  assert.ok(bOut[5] > 0.125, 'Shirt chest should have sculpted anime bust contour');
  assert.ok(bOut[6] < 0.035, 'Crimson tie should be sleeker');
});

