import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm';
import {
  DEFAULT_SPRING_PHYSICS,
  type OutfitVariant,
  type SpringPhysicsConfig,
} from './kurisuConfig';
import {
  patchGlbImages,
  patchVrm1ExpressionsAndPhysics,
} from './vrmLogic';
import { buildReferenceRestyledImages } from './restyleKurisuTextures';

export interface CompiledVrmAsset {
  vrm: VRM;
  vrmBuffer: ArrayBuffer;
  stats: {
    humanoidBoneCount: number;
    springChainCount: number;
    colliderCount: number;
    meshCount: number;
    triangleCount: number;
    fileSizeKb: number;
    expressionCount: number;
    morphTargetCount: number;
  };
}

let cachedBaseVrmPromise: Promise<ArrayBuffer> | null = null;
let cachedRestyledImagesPromise: Promise<Record<number, Uint8Array>> | null = null;

async function fetchBaseVrmBuffer(): Promise<ArrayBuffer> {
  if (!cachedBaseVrmPromise) {
    cachedBaseVrmPromise = fetch('/assets/models/kurisu_base.vrm').then(async (res) => {
      if (!res.ok) {
        throw new Error(`Failed to fetch base VRM model (${res.status})`);
      }
      return res.arrayBuffer();
    });
  }
  return cachedBaseVrmPromise;
}

async function getRestyledImages(baseBuffer: ArrayBuffer): Promise<Record<number, Uint8Array>> {
  if (!cachedRestyledImagesPromise) {
    cachedRestyledImagesPromise = buildReferenceRestyledImages(baseBuffer);
  }
  return cachedRestyledImagesPromise;
}

/**
 * Builds the patched binary `.vrm` 1.0 ArrayBuffer with the selected outfit variant,
 * all facial expression morph target presets/customs (blinking, lip-sync vowels, emotions),
 * and tuned spring-bone physics + body/hip/leg colliders ready for export or runtime loading.
 */
export async function buildPatchedKurisuVrmBuffer(
  outfit: OutfitVariant = 'reference-jacket',
  physics: SpringPhysicsConfig = DEFAULT_SPRING_PHYSICS
): Promise<ArrayBuffer> {
  const baseBuffer = await fetchBaseVrmBuffer();
  const useReferenceOutfit = outfit === 'reference-jacket';

  let workingBuffer = baseBuffer;
  if (useReferenceOutfit) {
    const restyledImages = await getRestyledImages(baseBuffer);
    workingBuffer = patchGlbImages(workingBuffer, restyledImages);
  }

  return patchVrm1ExpressionsAndPhysics(workingBuffer, physics, useReferenceOutfit);
}

/**
 * Loads the high-quality real anime Makise Kurisu VRM 1.0 model, applies reference texture
 * restyling, facial blendshape expression bindings, and spring-bone collider configuration,
 * and parses it through `@pixiv/three-vrm`'s `VRMLoaderPlugin`.
 */
export async function compileAndLoadKurisuVrm(
  maxAnisotropy = 4,
  outfit: OutfitVariant = 'reference-jacket',
  physics: SpringPhysicsConfig = DEFAULT_SPRING_PHYSICS
): Promise<CompiledVrmAsset> {
  const vrmBuffer = await buildPatchedKurisuVrmBuffer(outfit, physics);

  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  const gltf = await new Promise<any>((resolve, reject) => {
    loader.parse(vrmBuffer, '', resolve, reject);
  });

  const vrm: VRM | undefined = gltf.userData?.vrm;
  if (!vrm) {
    throw new Error('VRMLoaderPlugin did not produce a VRM instance from binary');
  }

  let meshCount = 0;
  let triangleCount = 0;
  let morphTargetCount = 0;

  vrm.scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshCount++;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;

      const geo = obj.geometry;
      if (geo) {
        if (geo.index) {
          triangleCount += Math.floor(geo.index.count / 3);
        } else if (geo.attributes.position) {
          triangleCount += Math.floor(geo.attributes.position.count / 3);
        }
        const morphPos = geo.morphAttributes?.position;
        if (Array.isArray(morphPos) && morphPos.length > morphTargetCount) {
          morphTargetCount = morphPos.length;
        }
      }

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if ('map' in m && m.map instanceof THREE.Texture) {
          m.map.anisotropy = maxAnisotropy;
        }
      }
    }
  });

  const humanoidBoneCount = Object.keys(vrm.humanoid.humanBones).length;
  const springChainCount = vrm.springBoneManager
    ? new Set(Array.from(vrm.springBoneManager.joints).map((j) => j.bone.parent?.name || j.bone.name)).size
    : 0;
  const colliderCount = vrm.springBoneManager ? vrm.springBoneManager.colliders.length : 0;
  const expressionCount = vrm.expressionManager
    ? vrm.expressionManager.expressions.length
    : 0;

  return {
    vrm,
    vrmBuffer,
    stats: {
      humanoidBoneCount,
      springChainCount,
      colliderCount,
      meshCount,
      triangleCount,
      fileSizeKb: Math.round(vrmBuffer.byteLength / 1024),
      expressionCount,
      morphTargetCount,
    },
  };
}

/**
 * Triggers browser download of the compiled `.vrm` 1.0 binary file.
 */
export function downloadVrmBinary(buffer: ArrayBuffer, filename = 'makise_kurisu.vrm'): void {
  const blob = new Blob([buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
