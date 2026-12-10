export type PoseId = 'standing' | 'tpose' | 'thinking' | 'apose' | 'casual';

export type ExpressionId =
  | 'neutral'
  | 'thinking'
  | 'surprised'
  | 'annoyed'
  | 'smile'
  | 'serious'
  | 'sad'
  | 'relaxed';

export type VowelId = 'aa' | 'ih' | 'ou' | 'ee' | 'oh';
export type BlinkChannelId = 'blink' | 'blinkLeft' | 'blinkRight';
export type OutfitVariant = 'reference-jacket' | 'amadeus-coat';

export type CameraPresetId =
  | 'front'
  | 'threeQuarterFront'
  | 'side'
  | 'threeQuarterBack'
  | 'back'
  | 'face';

export type LightingPresetId = 'studio-softbox' | 'cyberpunk-neon' | 'sunset-rim';

export interface LightingPresetConfig {
  id: LightingPresetId;
  label: string;
  shortLabel: string;
  description: string;
  uiTheme: 'light' | 'dark';
  bgHex: string;
  fogNear: number;
  fogFar: number;
  floorHex: string;
  floorRoughness: number;
  floorMetalness: number;
  ringHex: string;
  ringOpacity: number;
  contactShadowOpacity: number;
  exposure: number;
  hemiSkyHex: string;
  hemiGroundHex: string;
  hemiIntensity: number;
  keyHex: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  rimHex: string;
  rimIntensity: number;
  rimPosition: [number, number, number];
  kickerHex: string;
  kickerIntensity: number;
  kickerPosition: [number, number, number];
  mtoonRimHex: string;
  mtoonRimLift: number;
  mtoonRimPower: number;
}

export const LIGHTING_PRESETS: Record<LightingPresetId, LightingPresetConfig> = {
  'studio-softbox': {
    id: 'studio-softbox',
    label: 'Studio Softbox',
    shortLabel: 'Studio Softbox',
    description: 'Clean warm-key / cool-fill architectural figure cyclorama',
    uiTheme: 'light',
    bgHex: '#ECEAE5',
    fogNear: 6.5,
    fogFar: 16.0,
    floorHex: '#E6E3DD',
    floorRoughness: 0.9,
    floorMetalness: 0.0,
    ringHex: '#C7C2B9',
    ringOpacity: 0.85,
    contactShadowOpacity: 0.54,
    exposure: 1.04,
    hemiSkyHex: '#DDE8FF',
    hemiGroundHex: '#D8C8B8',
    hemiIntensity: 0.9,
    keyHex: '#FFF6EB',
    keyIntensity: 1.48,
    keyPosition: [1.7, 3.0, 2.7],
    rimHex: '#FFEAD2',
    rimIntensity: 0.82,
    rimPosition: [-1.7, 2.3, -2.5],
    kickerHex: '#E0EBFF',
    kickerIntensity: 0.36,
    kickerPosition: [-2.2, 1.5, 1.6],
    mtoonRimHex: '#D18962',
    mtoonRimLift: 0.05,
    mtoonRimPower: 4.8,
  },
  'cyberpunk-neon': {
    id: 'cyberpunk-neon',
    label: 'Cyberpunk Neon',
    shortLabel: 'Cyberpunk Neon',
    description: 'Akihabara midnight electric cyan key with hot magenta rim edge',
    uiTheme: 'dark',
    bgHex: '#0C0F1E',
    fogNear: 4.8,
    fogFar: 13.5,
    floorHex: '#13182D',
    floorRoughness: 0.3,
    floorMetalness: 0.32,
    ringHex: '#2BE8FF',
    ringOpacity: 0.92,
    contactShadowOpacity: 0.78,
    exposure: 1.14,
    hemiSkyHex: '#5E46B8',
    hemiGroundHex: '#1B0E2A',
    hemiIntensity: 0.82,
    keyHex: '#3AEBFF',
    keyIntensity: 1.85,
    keyPosition: [2.1, 2.4, 2.3],
    rimHex: '#FF2A85',
    rimIntensity: 2.35,
    rimPosition: [-2.0, 2.1, -2.2],
    kickerHex: '#00D8FF',
    kickerIntensity: 1.15,
    kickerPosition: [1.9, 1.5, 1.4],
    mtoonRimHex: '#FF3898',
    mtoonRimLift: 0.15,
    mtoonRimPower: 3.2,
  },
  'sunset-rim': {
    id: 'sunset-rim',
    label: 'Sunset Rim',
    shortLabel: 'Sunset Rim',
    description: 'Golden-hour amber backlight against cool twilight sky fill',
    uiTheme: 'dark',
    bgHex: '#231824',
    fogNear: 5.5,
    fogFar: 14.5,
    floorHex: '#2A1E26',
    floorRoughness: 0.58,
    floorMetalness: 0.1,
    ringHex: '#F59B4E',
    ringOpacity: 0.88,
    contactShadowOpacity: 0.68,
    exposure: 1.1,
    hemiSkyHex: '#8C9AD6',
    hemiGroundHex: '#542E25',
    hemiIntensity: 0.92,
    keyHex: '#FFD5AB',
    keyIntensity: 1.24,
    keyPosition: [1.9, 1.8, 2.5],
    rimHex: '#FF7B29',
    rimIntensity: 2.55,
    rimPosition: [-1.6, 1.9, -2.4],
    kickerHex: '#FFA45B',
    kickerIntensity: 0.68,
    kickerPosition: [1.8, 0.9, -1.4],
    mtoonRimHex: '#FF9244',
    mtoonRimLift: 0.14,
    mtoonRimPower: 3.3,
  },
};

export interface SpringCategoryParams {
  stiffness: number;
  dragForce: number;
  gravityPower: number;
}

export interface SpringPhysicsConfig {
  hair: SpringCategoryParams;
  clothes: SpringCategoryParams;
  accessories: SpringCategoryParams;
}

export const DEFAULT_SPRING_PHYSICS: SpringPhysicsConfig = {
  hair: { stiffness: 0.72, dragForce: 0.48, gravityPower: 0.22 },
  clothes: { stiffness: 0.85, dragForce: 0.46, gravityPower: 0.16 },
  accessories: { stiffness: 0.82, dragForce: 0.52, gravityPower: 0.12 },
};

/**
 * Exact Makise Kurisu color palette sampled strictly from the
 * Character Design Sheet swatches and Front/Back T-pose references.
 */
export const KURISU_PALETTE = {
  // Hair: rich auburn / reddish-chestnut brown
  hairBase: '#7E3921',
  hairShade: '#4F1F11',
  hairHighlight: '#B95E36',
  hairOutline: '#38150B',

  // Skin: pale anime porcelain
  skinBase: '#FCE9DD',
  skinShade: '#EBC6B4',
  skinBlush: '#F1A69B',
  skinOutline: '#9B7566',

  // Eyes: slate violet-blue / indigo
  eyeUpper: '#4B5074',
  eyeMid: '#737AA3',
  eyeLower: '#ADB5DA',
  eyePupil: '#1B1D2E',
  eyeLash: '#231A1D',
  eyeSclera: '#FAF9FC',

  // White fitted dress shirt
  shirtBase: '#F2F1F5',
  shirtShade: '#D2D1DE',
  shirtCollarTrim: '#B7B8C8',
  shirtPocketStripe: '#47506E',
  shirtOutline: '#666572',

  // Crimson necktie
  tieBase: '#AA2328',
  tieShade: '#6E1317',
  tieOutline: '#4A0C0F',

  // Tan / khaki-camel off-shoulder bomber jacket
  jacketBase: '#BF9668',
  jacketShade: '#8E6942',
  jacketLining: '#9B754C',
  jacketOutline: '#5C4227',

  // Jacket sleeve straps & buckles
  strapBlack: '#252326',
  strapShade: '#151417',
  buckleGold: '#C9A150',
  buckleShade: '#8A6B2D',

  // Ribbed cuffs & bottom hem stripes
  ribWhite: '#F4F3F6',
  ribBlack: '#242327',

  // Belt
  beltWhite: '#F3F2F6',
  beltShade: '#CFCED8',
  beltBuckle: '#CFA754',
  beltBuckleRim: '#8C6C2C',

  // High-waisted dark charcoal shorts
  shortsBase: '#2C292D',
  shortsShade: '#1B191C',
  shortsOutline: '#121013',

  // Sheer dark espresso-brown tights
  tightsBase: '#4B3E3A',
  tightsShade: '#302623',
  tightsSheen: '#6B5750',
  tightsOutline: '#241C1A',

  // Dark chocolate-brown lace-up combat boots
  bootsBase: '#352B28',
  bootsShade: '#211A18',
  bootsSole: '#221B19',
  bootsLace: '#231D1B',
  bootsHardware: '#9E804A',
  bootsOutline: '#161110',

  // Mouth interior (for Surprised / Smile)
  mouthInterior: '#A94D54',
  mouthTongue: '#D97B80',
} as const;

export interface BoneEulerPose {
  /** Euler angles in radians (XYZ order) applied to VRM normalized bone */
  x?: number;
  y?: number;
  z?: number;
}

export interface PoseDefinition {
  id: PoseId;
  label: string;
  description: string;
  hipsYOffset?: number;
  bones: Record<string, BoneEulerPose>;
}

const DEG = Math.PI / 180;

/**
 * Natural relaxed anime hand curl for all 30 VRM 1.0 finger bones (eliminates stiff splayed mannequin hands
 * in Standing, A-Pose, Thinking, and Casual poses while keeping T-Pose strictly flat open per reference).
 */
const RELAXED_HAND_BONES: Record<string, BoneEulerPose> = {
  leftThumbMetacarpal: { y: -12 * DEG, z: -8 * DEG },
  leftThumbProximal: { y: -14 * DEG, z: -6 * DEG },
  leftThumbDistal: { y: -12 * DEG },
  leftIndexProximal: { z: -12 * DEG },
  leftIndexIntermediate: { z: -16 * DEG },
  leftIndexDistal: { z: -10 * DEG },
  leftMiddleProximal: { z: -16 * DEG },
  leftMiddleIntermediate: { z: -20 * DEG },
  leftMiddleDistal: { z: -12 * DEG },
  leftRingProximal: { z: -20 * DEG },
  leftRingIntermediate: { z: -24 * DEG },
  leftRingDistal: { z: -14 * DEG },
  leftLittleProximal: { z: -24 * DEG },
  leftLittleIntermediate: { z: -26 * DEG },
  leftLittleDistal: { z: -16 * DEG },
  rightThumbMetacarpal: { y: 12 * DEG, z: 8 * DEG },
  rightThumbProximal: { y: 14 * DEG, z: 6 * DEG },
  rightThumbDistal: { y: 12 * DEG },
  rightIndexProximal: { z: 12 * DEG },
  rightIndexIntermediate: { z: 16 * DEG },
  rightIndexDistal: { z: 10 * DEG },
  rightMiddleProximal: { z: 16 * DEG },
  rightMiddleIntermediate: { z: 20 * DEG },
  rightMiddleDistal: { z: 12 * DEG },
  rightRingProximal: { z: 20 * DEG },
  rightRingIntermediate: { z: 24 * DEG },
  rightRingDistal: { z: 14 * DEG },
  rightLittleProximal: { z: 24 * DEG },
  rightLittleIntermediate: { z: 26 * DEG },
  rightLittleDistal: { z: 16 * DEG },
};

/**
 * VRM 1.0 normalized bone rotations:
 * Facing +Z, +Y up, +X is character's LEFT, -X is character's RIGHT.
 * For leftUpperArm (extending +X in T-pose): rotating around Z by NEGATIVE angle lowers arm toward -Y.
 * For rightUpperArm (extending -X in T-pose): rotating around Z by POSITIVE angle lowers arm toward -Y.
 */
export const POSE_DEFINITIONS: Record<PoseId, PoseDefinition> = {
  standing: {
    id: 'standing',
    label: 'Standing',
    description: 'Reference Front turnaround standing posture',
    hipsYOffset: 0,
    bones: {
      ...RELAXED_HAND_BONES,
      hips: { x: 0, y: 0, z: 0 },
      spine: { x: 1.5 * DEG, y: 0, z: 0 },
      chest: { x: -1 * DEG, y: 0, z: 0 },
      neck: { x: 0, y: 0, z: 0 },
      head: { x: 1.5 * DEG, y: 0, z: 0 },
      leftShoulder: { z: -3 * DEG },
      leftUpperArm: { x: 2 * DEG, y: 0, z: -69 * DEG },
      leftLowerArm: { x: 0, y: 10 * DEG, z: -5 * DEG },
      leftHand: { x: 0, y: 0, z: 4 * DEG },
      rightShoulder: { z: 3 * DEG },
      rightUpperArm: { x: 2 * DEG, y: 0, z: 69 * DEG },
      rightLowerArm: { x: 0, y: -10 * DEG, z: 5 * DEG },
      rightHand: { x: 0, y: 0, z: -4 * DEG },
      leftUpperLeg: { x: 0, y: 2 * DEG, z: -1.5 * DEG },
      leftLowerLeg: { x: 0, y: 0, z: 0 },
      leftFoot: { x: 0, y: 0, z: 1.5 * DEG },
      rightUpperLeg: { x: 0, y: -2 * DEG, z: 1.5 * DEG },
      rightLowerLeg: { x: 0, y: 0, z: 0 },
      rightFoot: { x: 0, y: 0, z: -1.5 * DEG },
    },
  },
  tpose: {
    id: 'tpose',
    label: 'T-Pose',
    description: 'Strict VRM 1.0 bind T-Pose matching Front & Back references',
    hipsYOffset: 0,
    bones: {},
  },
  apose: {
    id: 'apose',
    label: 'A-Pose',
    description: '45-degree arms relaxed calibration pose',
    hipsYOffset: 0,
    bones: {
      ...RELAXED_HAND_BONES,
      leftShoulder: { z: -2 * DEG },
      leftUpperArm: { z: -42 * DEG },
      rightShoulder: { z: 2 * DEG },
      rightUpperArm: { z: 42 * DEG },
      leftUpperLeg: { z: -2 * DEG },
      rightUpperLeg: { z: 2 * DEG },
      leftFoot: { z: 2 * DEG },
      rightFoot: { z: -2 * DEG },
    },
  },
  thinking: {
    id: 'thinking',
    label: 'Thinking',
    description: 'Hand resting beneath chin matching the Thinking reference panel',
    hipsYOffset: -0.005,
    bones: {
      ...RELAXED_HAND_BONES,
      spine: { x: 2 * DEG, y: -4 * DEG, z: 0 },
      chest: { x: 1 * DEG, y: -3 * DEG, z: 1 * DEG },
      neck: { x: 2 * DEG, y: 4 * DEG, z: -2 * DEG },
      head: { x: 5 * DEG, y: 5 * DEG, z: -5 * DEG },
      leftShoulder: { z: -4 * DEG },
      leftUpperArm: { x: 5 * DEG, y: 4 * DEG, z: -72 * DEG },
      leftLowerArm: { x: 0, y: 18 * DEG, z: -8 * DEG },
      leftHand: { z: 6 * DEG },
      rightShoulder: { y: -10 * DEG, z: 8 * DEG },
      rightUpperArm: { x: -34 * DEG, y: -30 * DEG, z: 42 * DEG },
      rightLowerArm: { x: -16 * DEG, y: -96 * DEG, z: 18 * DEG },
      rightHand: { x: 12 * DEG, y: 10 * DEG, z: -10 * DEG },
      leftUpperLeg: { x: -2 * DEG, y: 3 * DEG, z: -2 * DEG },
      rightUpperLeg: { x: 3 * DEG, y: -5 * DEG, z: 2.5 * DEG },
      rightLowerLeg: { x: -5 * DEG },
    },
  },
  casual: {
    id: 'casual',
    label: 'Casual',
    description: 'Relaxed contrapposto stance with slight head tilt',
    hipsYOffset: -0.008,
    bones: {
      ...RELAXED_HAND_BONES,
      hips: { x: 0, y: 8 * DEG, z: -2.5 * DEG },
      spine: { x: 2 * DEG, y: -4 * DEG, z: 2.5 * DEG },
      chest: { x: -2 * DEG, y: -5 * DEG, z: 1.5 * DEG },
      head: { x: 2 * DEG, y: -7 * DEG, z: 4 * DEG },
      leftShoulder: { z: -5 * DEG },
      leftUpperArm: { x: 8 * DEG, y: 8 * DEG, z: -70 * DEG },
      leftLowerArm: { x: 0, y: 24 * DEG, z: -10 * DEG },
      rightShoulder: { z: 4 * DEG },
      rightUpperArm: { x: -4 * DEG, y: -6 * DEG, z: 72 * DEG },
      rightLowerArm: { x: 0, y: -16 * DEG, z: 8 * DEG },
      leftUpperLeg: { x: -4 * DEG, y: 6 * DEG, z: -1 * DEG },
      leftLowerLeg: { x: 5 * DEG },
      rightUpperLeg: { x: 2 * DEG, y: -8 * DEG, z: 4.5 * DEG },
      rightFoot: { x: -2 * DEG, z: -2 * DEG },
    },
  },
};

export interface ExpressionDefinition {
  id: ExpressionId;
  label: string;
  vrmPreset: string;
  weights: Record<string, number>;
}

/**
 * All 6 expressions from the Character Design Sheet + Sad & Relaxed standard VRM 1.0 emotions
 */
export const EXPRESSION_DEFINITIONS: Record<ExpressionId, ExpressionDefinition> = {
  neutral: {
    id: 'neutral',
    label: 'Neutral',
    vrmPreset: 'neutral',
    weights: {},
  },
  smile: {
    id: 'smile',
    label: 'Happy',
    vrmPreset: 'happy',
    weights: { happy: 1 },
  },
  sad: {
    id: 'sad',
    label: 'Sad',
    vrmPreset: 'sad',
    weights: { sad: 1 },
  },
  annoyed: {
    id: 'annoyed',
    label: 'Annoyed',
    vrmPreset: 'angry',
    weights: { angry: 1 },
  },
  surprised: {
    id: 'surprised',
    label: 'Surprised',
    vrmPreset: 'surprised',
    weights: { surprised: 1 },
  },
  thinking: {
    id: 'thinking',
    label: 'Thinking',
    vrmPreset: 'thinking',
    weights: { thinking: 1 },
  },
  serious: {
    id: 'serious',
    label: 'Serious',
    vrmPreset: 'serious',
    weights: { serious: 1 },
  },
  relaxed: {
    id: 'relaxed',
    label: 'Relaxed',
    vrmPreset: 'relaxed',
    weights: { relaxed: 1 },
  },
};

export const VOWEL_DEFINITIONS: Array<{ id: VowelId; label: string; hint: string }> = [
  { id: 'aa', label: 'A (aa)', hint: 'Open jaw' },
  { id: 'ih', label: 'I (ih)', hint: 'Wide lips' },
  { id: 'ou', label: 'U (ou)', hint: 'Pursed' },
  { id: 'ee', label: 'E (ee)', hint: 'Mid open' },
  { id: 'oh', label: 'O (oh)', hint: 'Rounded' },
];

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraPreset> = {
  front: {
    id: 'front',
    label: 'Front',
    position: [0, 0.88, 3.35],
    target: [0, 0.72, 0],
  },
  threeQuarterFront: {
    id: 'threeQuarterFront',
    label: '3/4 Front',
    position: [2.0, 0.90, 2.68],
    target: [0, 0.72, 0],
  },
  side: {
    id: 'side',
    label: 'Side',
    position: [3.35, 0.88, 0.001],
    target: [0, 0.72, 0],
  },
  threeQuarterBack: {
    id: 'threeQuarterBack',
    label: '3/4 Back',
    position: [2.0, 0.90, -2.68],
    target: [0, 0.72, 0],
  },
  back: {
    id: 'back',
    label: 'Back',
    position: [0.001, 0.88, -3.35],
    target: [0, 0.72, 0],
  },
  face: {
    id: 'face',
    label: 'Face',
    position: [0, 1.46, 0.62],
    target: [0, 1.44, 0.02],
  },
};

export const REFERENCE_IMAGES = [
  {
    id: 'sheet',
    label: 'Design Sheet',
    src: '/assets/aistudio/WhatsApp_Image_2026-12-10_at_6.11.21_PM_59744aa0.jpeg',
    alt: 'Makise Kurisu full character turnaround design sheet with color palette and six facial expressions',
  },
  {
    id: 'front-tpose',
    label: 'Front T-Pose',
    src: '/assets/aistudio/WhatsApp_Image_2026-12-10_at_6.11.22_PM_aa3a9d81.jpeg',
    alt: 'Makise Kurisu front T-Pose reference showing shirt, red tie, off-shoulder tan jacket, shorts, tights, and boots',
  },
  {
    id: 'back-tpose',
    label: 'Back T-Pose',
    src: '/assets/aistudio/WhatsApp_Image_2026-12-10_at_6.11.22_PM__1__945d21cc.jpeg',
    alt: 'Makise Kurisu back T-Pose reference showing long layered auburn hair, off-shoulder jacket, arm straps, and boots',
  },
] as const;

export const REQUIRED_VRM_HUMANOID_BONES = [
  'hips',
  'spine',
  'chest',
  'upperChest',
  'neck',
  'head',
  'leftEye',
  'rightEye',
  'leftShoulder',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightShoulder',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'leftToes',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot',
  'rightToes',
  'leftThumbMetacarpal',
  'leftThumbProximal',
  'leftThumbDistal',
  'leftIndexProximal',
  'leftIndexIntermediate',
  'leftIndexDistal',
  'leftMiddleProximal',
  'leftMiddleIntermediate',
  'leftMiddleDistal',
  'leftRingProximal',
  'leftRingIntermediate',
  'leftRingDistal',
  'leftLittleProximal',
  'leftLittleIntermediate',
  'leftLittleDistal',
  'rightThumbMetacarpal',
  'rightThumbProximal',
  'rightThumbDistal',
  'rightIndexProximal',
  'rightIndexIntermediate',
  'rightIndexDistal',
  'rightMiddleProximal',
  'rightMiddleIntermediate',
  'rightMiddleDistal',
  'rightRingProximal',
  'rightRingIntermediate',
  'rightRingDistal',
  'rightLittleProximal',
  'rightLittleIntermediate',
  'rightLittleDistal',
] as const;
