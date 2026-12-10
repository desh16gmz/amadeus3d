import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import {
  CAMERA_PRESETS,
  LIGHTING_PRESETS,
  POSE_DEFINITIONS,
  REQUIRED_VRM_HUMANOID_BONES,
  type BlinkChannelId,
  type CameraPresetId,
  type ExpressionId,
  type LightingPresetId,
  type OutfitVariant,
  type PoseId,
  type SpringPhysicsConfig,
  type VowelId,
} from '../vrm/kurisuConfig';
import { compileAndLoadKurisuVrm, type CompiledVrmAsset } from '../vrm/exportVrm';
import { attachKurisu3DAccessories, type KurisuAccessoriesRig } from '../vrm/kurisuAccessories';
import { classifySpringChain, resolveExpressionWeights } from '../vrm/vrmLogic';

export interface VrmViewportState {
  pose: PoseId;
  expression: ExpressionId;
  manualBlink: Record<BlinkChannelId, number>;
  manualVowels: Record<VowelId, number>;
  lipSyncDemo: boolean;
  outfit: OutfitVariant;
  lightingPreset: LightingPresetId;
  physics: SpringPhysicsConfig;
  windNonce: number;
  cameraPreset: CameraPresetId;
  cameraNonce: number;
  turntable: boolean;
  showSkeleton: boolean;
  showColliders: boolean;
  wireframe: boolean;
  outlines: boolean;
  breathing: boolean;
}

interface VrmStudioCanvasProps {
  state: VrmViewportState;
  onLoaded: (asset: CompiledVrmAsset) => void;
  onError: (message: string) => void;
}

// Reusable scratch math objects allocated once outside animation loop (zero GC)
const _targetQuat = new THREE.Quaternion();
const _targetEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _windDir = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _tmpColor2 = new THREE.Color();
const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    g.addColorStop(0, 'rgba(28, 24, 22, 0.42)');
    g.addColorStop(0.45, 'rgba(28, 24, 22, 0.22)');
    g.addColorStop(0.75, 'rgba(28, 24, 22, 0.07)');
    g.addColorStop(1, 'rgba(28, 24, 22, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Live VRM Humanoid skeleton link visualizer.
 */
function createSkeletonOverlay(vrm: VRM): {
  lines: THREE.LineSegments;
  update: () => void;
  dispose: () => void;
} {
  const pairs: Array<[THREE.Object3D, THREE.Object3D]> = [];
  const boneNodes = new Set<THREE.Object3D>();
  for (const name of REQUIRED_VRM_HUMANOID_BONES) {
    const node = vrm.humanoid.getRawBoneNode(name as VRMHumanBoneName);
    if (node) boneNodes.add(node);
  }

  for (const node of boneNodes) {
    if (node.parent && boneNodes.has(node.parent)) {
      pairs.push([node.parent, node]);
    }
  }

  const positions = new Float32Array(pairs.length * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xa62428,
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.renderOrder = 999;
  lines.frustumCulled = false;

  const update = () => {
    const attr = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pairs.length; i++) {
      pairs[i][0].getWorldPosition(_vA);
      pairs[i][1].getWorldPosition(_vB);
      attr.setXYZ(i * 2, _vA.x, _vA.y, _vA.z);
      attr.setXYZ(i * 2 + 1, _vB.x, _vB.y, _vB.z);
    }
    attr.needsUpdate = true;
  };

  return {
    lines,
    update,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Live 3D Spring-Bone Chain & Collision Sphere Visualizer so users can verify every
 * hair/clothes/accessory spring chain and head/torso/hip/leg/arm collider sphere in real time.
 */
function createColliderAndSpringOverlay(vrm: VRM): {
  group: THREE.Group;
  update: () => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'SpringColliderOverlay';
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Collider wireframe spheres
  const sphereGeo = new THREE.SphereGeometry(1, 12, 8);
  const sphereMat = new THREE.MeshBasicMaterial({
    color: 0x0f8a5f,
    wireframe: true,
    transparent: true,
    opacity: 0.52,
    depthTest: false,
  });
  disposables.push(sphereGeo, sphereMat);

  const colliderMeshes: Array<{ collider: any; mesh: THREE.Mesh }> = [];
  if (vrm.springBoneManager) {
    for (const col of vrm.springBoneManager.colliders) {
      const shape = (col as any).shape;
      const radius = shape?.radius ?? 0.05;
      const mesh = new THREE.Mesh(sphereGeo, sphereMat);
      mesh.scale.setScalar(radius);
      mesh.renderOrder = 998;
      group.add(mesh);
      colliderMeshes.push({ collider: col, mesh });
    }
  }

  // 2. Spring-bone chain segments (amber-orange)
  const springPairs: Array<[THREE.Object3D, THREE.Object3D]> = [];
  if (vrm.springBoneManager) {
    for (const joint of vrm.springBoneManager.joints) {
      if (joint.bone && joint.child) {
        springPairs.push([joint.bone, joint.child]);
      }
    }
  }
  const linePos = new Float32Array(springPairs.length * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: 0xd97706,
    depthTest: false,
    transparent: true,
    opacity: 0.9,
  });
  disposables.push(lineGeo, lineMat);
  const springLines = new THREE.LineSegments(lineGeo, lineMat);
  springLines.renderOrder = 999;
  springLines.frustumCulled = false;
  group.add(springLines);

  const update = () => {
    for (const { collider, mesh } of colliderMeshes) {
      const offset = collider.shape?.offset;
      if (offset) {
        _vA.set(offset.x ?? 0, offset.y ?? 0, offset.z ?? 0);
        collider.localToWorld(_vA);
      } else {
        collider.getWorldPosition(_vA);
      }
      mesh.position.copy(_vA);
    }
    const attr = lineGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < springPairs.length; i++) {
      springPairs[i][0].getWorldPosition(_vA);
      springPairs[i][1].getWorldPosition(_vB);
      attr.setXYZ(i * 2, _vA.x, _vA.y, _vA.z);
      attr.setXYZ(i * 2 + 1, _vB.x, _vB.y, _vB.z);
    }
    attr.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Classifies a runtime VRMSpringBoneJoint by walking up its bone name.
 */
function classifyJointBone(bone: THREE.Object3D): 'hair' | 'clothes' | 'accessories' {
  const name = `${bone.name} ${bone.parent?.name ?? ''}`;
  return classifySpringChain(name);
}

/**
 * Applies live stiffness, dragForce, gravityPower, and optional wind gust vector
 * to every @pixiv/three-vrm spring-bone joint.
 */
function applyLiveSpringPhysics(
  vrm: VRM,
  physics: SpringPhysicsConfig,
  windStrength: number
) {
  if (!vrm.springBoneManager) return;
  for (const joint of vrm.springBoneManager.joints) {
    const cat = classifyJointBone(joint.bone);
    const params = physics[cat];
    const settings = joint.settings;
    settings.stiffness = params.stiffness;
    settings.dragForce = params.dragForce;
    if (windStrength > 0.01) {
      _windDir.set(windStrength * 1.1, -Math.max(0.1, params.gravityPower), windStrength * 0.45).normalize();
      settings.gravityDir.copy(_windDir);
      settings.gravityPower = params.gravityPower + windStrength * 0.85;
    } else {
      settings.gravityDir.set(0, -1, 0);
      settings.gravityPower = params.gravityPower;
    }
  }
}

export function VrmStudioCanvas({ state, onLoaded, onError }: VrmStudioCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<VrmViewportState>(state);
  const onLoadedRef = useRef(onLoaded);
  const onErrorRef = useRef(onError);
  const lastCameraNonceRef = useRef<number>(-1);
  const cameraTransitionActiveRef = useRef<boolean>(false);
  const lastWindNonceRef = useRef<number>(state.windNonce);
  const windTimerRef = useRef<number>(0);

  stateRef.current = state;
  onLoadedRef.current = onLoaded;
  onErrorRef.current = onError;

  useEffect(() => {
    if (lastCameraNonceRef.current !== state.cameraNonce) {
      lastCameraNonceRef.current = state.cameraNonce;
      const preset = CAMERA_PRESETS[state.cameraPreset];
      _camGoalPos.set(...preset.position);
      _camGoalTarget.set(...preset.target);
      cameraTransitionActiveRef.current = true;
    }
  }, [state.cameraPreset, state.cameraNonce]);

  useEffect(() => {
    if (lastWindNonceRef.current !== state.windNonce) {
      lastWindNonceRef.current = state.windNonce;
      windTimerRef.current = 1.6;
    }
  }, [state.windNonce]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let frameId = 0;
    let loadTicket = 0;
    let vrmInstance: VRM | null = null;
    let accessoriesRig: KurisuAccessoriesRig | null = null;
    let loadedOutfit: OutfitVariant | null = null;
    let restHipsY = 0.928;
    let skeletonOverlay: ReturnType<typeof createSkeletonOverlay> | null = null;
    let colliderOverlay: ReturnType<typeof createColliderAndSpringOverlay> | null = null;
    const _curSpherical = new THREE.Spherical();
    const _goalSpherical = new THREE.Spherical();
    const _offsetVec = new THREE.Vector3();

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const initLight = LIGHTING_PRESETS[stateRef.current.lightingPreset];
    renderer.toneMappingExposure = initLight.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initLight.bgHex);
    const fog = new THREE.Fog(initLight.bgHex, initLight.fogNear, initLight.fogFar);
    scene.fog = fog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 40);
    const initialPreset = CAMERA_PRESETS[stateRef.current.cameraPreset];
    camera.position.set(...initialPreset.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.36;
    controls.maxDistance = 5.5;
    controls.maxPolarAngle = Math.PI * 0.51;
    controls.minPolarAngle = 0.12;
    controls.update();

    const handleControlStart = () => {
      cameraTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', handleControlStart);

    // 4-Light Studio Rig supporting Studio Softbox, Cyberpunk Neon, and Sunset Rim presets
    const hemiLight = new THREE.HemisphereLight(
      initLight.hemiSkyHex,
      initLight.hemiGroundHex,
      initLight.hemiIntensity
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initLight.keyHex, initLight.keyIntensity);
    keyLight.position.set(...initLight.keyPosition);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 9;
    keyLight.shadow.camera.left = -1.35;
    keyLight.shadow.camera.right = 1.35;
    keyLight.shadow.camera.top = 2.0;
    keyLight.shadow.camera.bottom = -0.4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(initLight.rimHex, initLight.rimIntensity);
    rimLight.position.set(...initLight.rimPosition);
    scene.add(rimLight);

    const kickerLight = new THREE.DirectionalLight(initLight.kickerHex, initLight.kickerIntensity);
    kickerLight.position.set(...initLight.kickerPosition);
    scene.add(kickerLight);

    // Real Studio Softbox Area Lights on GPU (skipped on software WebGL per threejs skill)
    let softboxKeyRect: THREE.RectAreaLight | null = null;
    let softboxRimRect: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxKeyRect = new THREE.RectAreaLight(initLight.keyHex, 2.2, 2.0, 2.6);
      softboxKeyRect.position.set(1.8, 1.9, 2.2);
      softboxKeyRect.lookAt(0, 1.0, 0);
      scene.add(softboxKeyRect);

      softboxRimRect = new THREE.RectAreaLight(initLight.rimHex, 1.8, 1.8, 2.4);
      softboxRimRect.position.set(-1.9, 1.7, -1.9);
      softboxRimRect.lookAt(0, 1.0, 0);
      scene.add(softboxRimRect);
    }

    // Studio Pedestal Floor + Crisp Turntable Ring + Contact Shadow
    const floorGeo = new THREE.CircleGeometry(7.5, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initLight.floorHex),
      roughness: initLight.floorRoughness,
      metalness: initLight.floorMetalness,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.002;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const ringGeo = new THREE.RingGeometry(0.46, 0.474, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initLight.ringHex),
      transparent: true,
      opacity: initLight.ringOpacity,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.002;
    scene.add(ringMesh);

    const contactTex = createContactShadowTexture();
    const contactShadowGeo = new THREE.PlaneGeometry(0.68, 0.68);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      opacity: initLight.contactShadowOpacity,
    });
    const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    contactShadowMesh.position.y = 0.003;
    scene.add(contactShadowMesh);

    const originalOutlines = new Map<THREE.Material, number>();
    const syncMToonRimForLighting = (vrm: VRM, presetId: LightingPresetId) => {
      const lp = LIGHTING_PRESETS[presetId];
      _tmpColor.set(lp.mtoonRimHex);
      vrm.scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!('isMToonMaterial' in m && (m as any).isMToonMaterial)) continue;
          const mtoon = m as any;
          const mname = String(m.name || '');
          // Skip eyes, mouth, eyelashes, eyebrows so facial expression crispness stays pure
          if (
            mname.includes('Eye') ||
            mname.includes('Mouth') ||
            mname.includes('Brow') ||
            mname.includes('Eyelash') ||
            mname.includes('Eyeline')
          ) {
            continue;
          }
          const isFace = mname.includes('Face_00_SKIN');
          const strength = isFace ? 0.35 : mname.includes('Hair') ? 1.0 : 0.78;
          if (mtoon.parametricRimColorFactor && typeof mtoon.parametricRimColorFactor.copy === 'function') {
            mtoon.parametricRimColorFactor.copy(_tmpColor).multiplyScalar(strength);
          }
          mtoon.parametricRimLiftFactor = lp.mtoonRimLift * (isFace ? 0.45 : 1.0);
          mtoon.parametricRimFresnelPowerFactor = lp.mtoonRimPower;
          mtoon.needsUpdate = true;
        }
      });
    };

    const syncVrmDisplayFlags = (vrm: VRM, s: VrmViewportState) => {
      vrm.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if ('wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = s.wireframe;
            }
            if ('isMToonMaterial' in m && (m as any).isMToonMaterial) {
              const mtoon = m as any;
              if (!originalOutlines.has(m)) {
                originalOutlines.set(m, mtoon.outlineWidthFactor ?? 0);
              }
              const baseOutline = originalOutlines.get(m) ?? 0;
              const desiredOutline = s.outlines ? baseOutline : 0;
              if (mtoon.outlineWidthFactor !== desiredOutline) {
                mtoon.outlineWidthFactor = desiredOutline;
                mtoon.needsUpdate = true;
              }
            }
          }
        }
      });
      if (accessoriesRig) {
        accessoriesRig.setVisible(s.outfit === 'reference-jacket');
        accessoriesRig.setWireframe(s.wireframe);
      }
      if (skeletonOverlay) skeletonOverlay.lines.visible = s.showSkeleton;
      if (colliderOverlay) colliderOverlay.group.visible = s.showColliders;
    };

    const disposeActiveVrm = () => {
      if (accessoriesRig) {
        accessoriesRig.dispose();
        accessoriesRig = null;
      }
      if (skeletonOverlay) {
        scene.remove(skeletonOverlay.lines);
        skeletonOverlay.dispose();
        skeletonOverlay = null;
      }
      if (colliderOverlay) {
        scene.remove(colliderOverlay.group);
        colliderOverlay.dispose();
        colliderOverlay = null;
      }
      if (vrmInstance) {
        scene.remove(vrmInstance.scene);
        vrmInstance.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => {
              if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
              m.dispose();
            });
          }
        });
        vrmInstance = null;
      }
      originalOutlines.clear();
    };

    function applyPoseImmediate(vrm: VRM, poseId: PoseId) {
      const def = POSE_DEFINITIONS[poseId];
      for (const boneName of REQUIRED_VRM_HUMANOID_BONES) {
        const node = vrm.humanoid.getNormalizedBoneNode(boneName as VRMHumanBoneName);
        if (!node) continue;
        const rot = def.bones[boneName];
        _targetEuler.set(rot?.x ?? 0, rot?.y ?? 0, rot?.z ?? 0, 'XYZ');
        node.quaternion.setFromEuler(_targetEuler);
      }
      const hipsNode = vrm.humanoid.getNormalizedBoneNode('hips');
      if (hipsNode) {
        hipsNode.position.y = restHipsY + (def.hipsYOffset ?? 0);
      }
    }

    function applyExpressions(
      vrm: VRM,
      s: VrmViewportState,
      autoBlink: number,
      elapsedSec: number
    ) {
      if (!vrm.expressionManager) return;
      const vowels: Partial<Record<VowelId, number>> = { ...s.manualVowels };

      // Live Lip-Sync vowel sequence demo when toggled on
      if (s.lipSyncDemo) {
        const seq: VowelId[] = ['aa', 'ih', 'ou', 'ee', 'oh'];
        const phase = elapsedSec * 3.8;
        const idx = Math.floor(phase) % seq.length;
        const frac = phase - Math.floor(phase);
        const pulse = Math.sin(frac * Math.PI);
        for (const v of seq) {
          vowels[v] = v === seq[idx] ? pulse * 0.92 : 0;
        }
      }

      const weights = resolveExpressionWeights(s.expression, autoBlink, {
        blink: s.manualBlink.blink,
        blinkLeft: s.manualBlink.blinkLeft,
        blinkRight: s.manualBlink.blinkRight,
        vowels,
      });

      for (const [name, weight] of Object.entries(weights)) {
        vrm.expressionManager.setValue(name, weight);
      }
    }

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let lastLightingRimPreset: LightingPresetId | null = null;

    const loadVariant = (outfit: OutfitVariant) => {
      const ticket = ++loadTicket;
      loadedOutfit = outfit;
      compileAndLoadKurisuVrm(maxAniso, outfit, stateRef.current.physics)
        .then((compiled) => {
          if (disposed || ticket !== loadTicket) return;
          disposeActiveVrm();
          vrmInstance = compiled.vrm;
          scene.add(vrmInstance.scene);

          // Attach real 3D bone-rigged Kurisu reference accessories (belt, bicep straps, cuffs, boot straps)
          accessoriesRig = attachKurisu3DAccessories(vrmInstance);
          accessoriesRig.setVisible(outfit === 'reference-jacket');

          const initHips = vrmInstance.humanoid.getNormalizedBoneNode('hips');
          if (initHips) {
            restHipsY = initHips.position.y;
          }

          skeletonOverlay = createSkeletonOverlay(vrmInstance);
          skeletonOverlay.lines.visible = stateRef.current.showSkeleton;
          scene.add(skeletonOverlay.lines);

          colliderOverlay = createColliderAndSpringOverlay(vrmInstance);
          colliderOverlay.group.visible = stateRef.current.showColliders;
          scene.add(colliderOverlay.group);

          applyPoseImmediate(vrmInstance, stateRef.current.pose);
          applyExpressions(vrmInstance, stateRef.current, 0, 0);
          applyLiveSpringPhysics(vrmInstance, stateRef.current.physics, 0);
          syncVrmDisplayFlags(vrmInstance, stateRef.current);
          syncMToonRimForLighting(vrmInstance, stateRef.current.lightingPreset);
          lastLightingRimPreset = stateRef.current.lightingPreset;
          vrmInstance.update(0.016);
          vrmInstance.springBoneManager?.reset();
          skeletonOverlay.update();
          colliderOverlay.update();

          if (!isSoftwareGl) {
            renderer.compile(scene, camera);
          }

          onLoadedRef.current(compiled);
        })
        .catch((err) => {
          if (disposed || ticket !== loadTicket) return;
          onErrorRef.current(err instanceof Error ? err.message : 'Failed to load VRM model');
        });
    };

    loadVariant(stateRef.current.outfit);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      scheduleNextFrame();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 85);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    }

    let lastTime = performance.now();
    let elapsed = 0;
    let blinkTimer = 2.6;
    let lastFlagsKey = '';

    function scheduleNextFrame() {
      if (disposed) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      const s = stateRef.current;

      // Hot-swap outfit variant cleanly when toggled
      if (loadedOutfit && s.outfit !== loadedOutfit) {
        loadVariant(s.outfit);
      }

      // 0. Smoothly blend 3-Preset Studio Lighting Rig (instant snap on software WebGL for crisp frames)
      const lp = LIGHTING_PRESETS[s.lightingPreset];
      const lk = isSoftwareGl ? 1.0 : 1 - Math.exp(-7.5 * dt);

      _tmpColor.set(lp.bgHex);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(_tmpColor, lk);
      }
      fog.color.lerp(_tmpColor, lk);
      fog.near = THREE.MathUtils.lerp(fog.near, lp.fogNear, lk);
      fog.far = THREE.MathUtils.lerp(fog.far, lp.fogFar, lk);

      floorMat.color.lerp(_tmpColor2.set(lp.floorHex), lk);
      floorMat.roughness = THREE.MathUtils.lerp(floorMat.roughness, lp.floorRoughness, lk);
      floorMat.metalness = THREE.MathUtils.lerp(floorMat.metalness, lp.floorMetalness, lk);

      ringMat.color.lerp(_tmpColor2.set(lp.ringHex), lk);
      ringMat.opacity = THREE.MathUtils.lerp(ringMat.opacity, lp.ringOpacity, lk);
      contactShadowMat.opacity = THREE.MathUtils.lerp(
        contactShadowMat.opacity,
        lp.contactShadowOpacity,
        lk
      );
      renderer.toneMappingExposure = THREE.MathUtils.lerp(
        renderer.toneMappingExposure,
        lp.exposure,
        lk
      );

      hemiLight.color.lerp(_tmpColor2.set(lp.hemiSkyHex), lk);
      hemiLight.groundColor.lerp(_tmpColor2.set(lp.hemiGroundHex), lk);
      hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, lp.hemiIntensity, lk);

      keyLight.color.lerp(_tmpColor2.set(lp.keyHex), lk);
      keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, lp.keyIntensity, lk);
      keyLight.position.lerp(_tmpVec.set(...lp.keyPosition), lk);

      rimLight.color.lerp(_tmpColor2.set(lp.rimHex), lk);
      rimLight.intensity = THREE.MathUtils.lerp(rimLight.intensity, lp.rimIntensity, lk);
      rimLight.position.lerp(_tmpVec.set(...lp.rimPosition), lk);

      kickerLight.color.lerp(_tmpColor2.set(lp.kickerHex), lk);
      kickerLight.intensity = THREE.MathUtils.lerp(kickerLight.intensity, lp.kickerIntensity, lk);
      kickerLight.position.lerp(_tmpVec.set(...lp.kickerPosition), lk);

      if (softboxKeyRect && softboxRimRect) {
        softboxKeyRect.color.lerp(_tmpColor2.set(lp.keyHex), lk);
        softboxRimRect.color.lerp(_tmpColor2.set(lp.rimHex), lk);
        softboxKeyRect.intensity = THREE.MathUtils.lerp(
          softboxKeyRect.intensity,
          s.lightingPreset === 'studio-softbox' ? 2.2 : 3.0,
          lk
        );
        softboxRimRect.intensity = THREE.MathUtils.lerp(
          softboxRimRect.intensity,
          s.lightingPreset === 'studio-softbox' ? 1.6 : 3.8,
          lk
        );
      }

      if (vrmInstance && lastLightingRimPreset !== s.lightingPreset) {
        lastLightingRimPreset = s.lightingPreset;
        syncMToonRimForLighting(vrmInstance, s.lightingPreset);
      }

      // 1. Spherical damped camera orbit transition
      if (cameraTransitionActiveRef.current) {
        if (isSoftwareGl) {
          controls.target.copy(_camGoalTarget);
          camera.position.copy(_camGoalPos);
          cameraTransitionActiveRef.current = false;
        } else {
          const k = 1 - Math.exp(-8.5 * dt);
          controls.target.lerp(_camGoalTarget, k);

          _offsetVec.copy(camera.position).sub(controls.target);
          _curSpherical.setFromVector3(_offsetVec);

          _offsetVec.copy(_camGoalPos).sub(_camGoalTarget);
          _goalSpherical.setFromVector3(_offsetVec);

          let dTheta = _goalSpherical.theta - _curSpherical.theta;
          while (dTheta > Math.PI) dTheta -= Math.PI * 2;
          while (dTheta < -Math.PI) dTheta += Math.PI * 2;

          _curSpherical.theta += dTheta * k;
          _curSpherical.phi += (_goalSpherical.phi - _curSpherical.phi) * k;
          _curSpherical.radius += (_goalSpherical.radius - _curSpherical.radius) * k;

          _offsetVec.setFromSpherical(_curSpherical);
          camera.position.copy(controls.target).add(_offsetVec);

          if (
            camera.position.distanceTo(_camGoalPos) < 0.008 &&
            controls.target.distanceTo(_camGoalTarget) < 0.008
          ) {
            camera.position.copy(_camGoalPos);
            controls.target.copy(_camGoalTarget);
            cameraTransitionActiveRef.current = false;
          }
        }
      }

      if (s.turntable && vrmInstance) {
        vrmInstance.scene.rotation.y += dt * 0.55;
      } else if (vrmInstance && Math.abs(vrmInstance.scene.rotation.y) > 0.0005) {
        const k = 1 - Math.exp(-7 * dt);
        vrmInstance.scene.rotation.y = THREE.MathUtils.lerp(vrmInstance.scene.rotation.y, 0, k);
      }

      controls.update();

      // 2. Drive live VRM 1.0 humanoid bones, 57-target facial blendshapes, & 42 spring-bone chains
      if (vrmInstance) {
        const flagsKey = `${s.wireframe}|${s.outlines}|${s.showSkeleton}|${s.showColliders}|${s.outfit}`;
        if (flagsKey !== lastFlagsKey) {
          lastFlagsKey = flagsKey;
          syncVrmDisplayFlags(vrmInstance, s);
        }

        const poseDef = POSE_DEFINITIONS[s.pose];
        const poseBlend = isSoftwareGl ? 0.55 : 1 - Math.exp(-9.0 * dt);
        const breath = s.breathing && s.pose !== 'tpose' ? Math.sin(elapsed * 1.9) : 0;

        for (const boneName of REQUIRED_VRM_HUMANOID_BONES) {
          const node = vrmInstance.humanoid.getNormalizedBoneNode(boneName as VRMHumanBoneName);
          if (!node) continue;
          const rot = poseDef.bones[boneName];
          let rx = rot?.x ?? 0;
          let ry = rot?.y ?? 0;
          let rz = rot?.z ?? 0;

          if (breath !== 0) {
            if (boneName === 'chest') rx += breath * 0.012;
            if (boneName === 'head') rx -= breath * 0.007;
            if (boneName === 'leftUpperArm') rz -= breath * 0.006;
            if (boneName === 'rightUpperArm') rz += breath * 0.006;
          }

          _targetEuler.set(rx, ry, rz, 'XYZ');
          _targetQuat.setFromEuler(_targetEuler);
          node.quaternion.slerp(_targetQuat, poseBlend);
        }

        const hipsNode = vrmInstance.humanoid.getNormalizedBoneNode('hips');
        if (hipsNode) {
          const targetHipsY = restHipsY + (poseDef.hipsYOffset ?? 0);
          hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, targetHipsY, poseBlend);
        }

        // Natural auto-blink cycle
        let autoBlink = 0;
        if (s.pose !== 'tpose' && s.expression !== 'smile' && s.expression !== 'relaxed') {
          blinkTimer -= dt;
          if (blinkTimer <= 0) {
            const phase = -blinkTimer / 0.16;
            if (phase < 1) {
              autoBlink = Math.sin(phase * Math.PI);
            } else {
              blinkTimer = 3.2 + (Math.sin(elapsed * 3.1) + 1) * 1.1;
            }
          }
        }
        applyExpressions(vrmInstance, s, autoBlink, elapsed);

        // Live spring-bone physics & optional wind gust pulse
        let windStrength = 0;
        if (windTimerRef.current > 0) {
          windTimerRef.current = Math.max(0, windTimerRef.current - dt);
          windStrength = Math.sin((windTimerRef.current / 1.6) * Math.PI) * 1.25;
        }
        applyLiveSpringPhysics(vrmInstance, s.physics, windStrength);

        vrmInstance.update(dt);

        if (skeletonOverlay && s.showSkeleton) skeletonOverlay.update();
        if (colliderOverlay && s.showColliders) colliderOverlay.update();
      }

      renderer.render(scene, camera);
      scheduleNextFrame();
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', handleControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      disposeActiveVrm();
      floorGeo.dispose();
      floorMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      contactTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="vrm-canvas-container"
      className="fixed inset-0 h-full w-full overflow-hidden bg-[#F2F1EE]"
    />
  );
}
