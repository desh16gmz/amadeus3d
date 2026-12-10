import { useCallback, useEffect, useRef, useState } from 'react';
import { VrmStudioCanvas, type VrmViewportState } from './components/VrmStudioCanvas';
import { StudioDock } from './components/StudioDock';
import { ReferenceDrawer } from './components/ReferenceDrawer';
import {
  buildPatchedKurisuVrmBuffer,
  downloadVrmBinary,
  type CompiledVrmAsset,
} from './vrm/exportVrm';
import {
  DEFAULT_SPRING_PHYSICS,
  LIGHTING_PRESETS,
  type BlinkChannelId,
  type CameraPresetId,
  type ExpressionId,
  type LightingPresetId,
  type OutfitVariant,
  type PoseId,
  type SpringCategoryParams,
  type SpringPhysicsConfig,
  type VowelId,
} from './vrm/kurisuConfig';

const ZERO_BLINK: Record<BlinkChannelId, number> = {
  blink: 0,
  blinkLeft: 0,
  blinkRight: 0,
};

const ZERO_VOWELS: Record<VowelId, number> = {
  aa: 0,
  ih: 0,
  ou: 0,
  ee: 0,
  oh: 0,
};

const LIGHTING_ORDER: LightingPresetId[] = ['studio-softbox', 'cyberpunk-neon', 'sunset-rim'];

export default function App() {
  const [viewportState, setViewportState] = useState<VrmViewportState>({
    pose: 'standing',
    expression: 'neutral',
    manualBlink: { ...ZERO_BLINK },
    manualVowels: { ...ZERO_VOWELS },
    lipSyncDemo: false,
    outfit: 'reference-jacket',
    lightingPreset: 'studio-softbox',
    physics: {
      hair: { ...DEFAULT_SPRING_PHYSICS.hair },
      clothes: { ...DEFAULT_SPRING_PHYSICS.clothes },
      accessories: { ...DEFAULT_SPRING_PHYSICS.accessories },
    },
    windNonce: 0,
    cameraPreset: 'front',
    cameraNonce: 0,
    turntable: false,
    showSkeleton: false,
    showColliders: false,
    wireframe: false,
    outlines: true,
    breathing: true,
  });

  const [vrmStats, setVrmStats] = useState<CompiledVrmAsset['stats'] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [referenceOpen, setReferenceOpen] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const vrmBufferRef = useRef<ArrayBuffer | null>(null);

  const handleLoaded = useCallback((asset: CompiledVrmAsset) => {
    vrmBufferRef.current = asset.vrmBuffer;
    setVrmStats(asset.stats);
    setLoadError(null);
  }, []);

  const handleError = useCallback((message: string) => {
    setLoadError(message);
  }, []);

  const handleSelectPose = useCallback((pose: PoseId) => {
    setViewportState((prev) => ({
      ...prev,
      pose,
      expression: pose === 'thinking' ? 'thinking' : prev.expression,
    }));
  }, []);

  const handleSelectExpression = useCallback((expression: ExpressionId) => {
    setViewportState((prev) => ({
      ...prev,
      expression,
      lipSyncDemo: false,
    }));
  }, []);

  const handleChangeBlink = useCallback((channel: BlinkChannelId, value: number) => {
    setViewportState((prev) => ({
      ...prev,
      manualBlink: {
        ...prev.manualBlink,
        [channel]: value,
      },
    }));
  }, []);

  const handleChangeVowel = useCallback((vowel: VowelId, value: number) => {
    setViewportState((prev) => ({
      ...prev,
      lipSyncDemo: false,
      manualVowels: {
        ...prev.manualVowels,
        [vowel]: value,
      },
    }));
  }, []);

  const handleResetFaceOverrides = useCallback(() => {
    setViewportState((prev) => ({
      ...prev,
      expression: 'neutral',
      lipSyncDemo: false,
      manualBlink: { ...ZERO_BLINK },
      manualVowels: { ...ZERO_VOWELS },
    }));
  }, []);

  const handleChangePhysics = useCallback(
    (
      category: keyof SpringPhysicsConfig,
      field: keyof SpringCategoryParams,
      value: number
    ) => {
      setViewportState((prev) => ({
        ...prev,
        physics: {
          ...prev.physics,
          [category]: {
            ...prev.physics[category],
            [field]: value,
          },
        },
      }));
    },
    []
  );

  const handleResetPhysics = useCallback(() => {
    setViewportState((prev) => ({
      ...prev,
      physics: {
        hair: { ...DEFAULT_SPRING_PHYSICS.hair },
        clothes: { ...DEFAULT_SPRING_PHYSICS.clothes },
        accessories: { ...DEFAULT_SPRING_PHYSICS.accessories },
      },
    }));
  }, []);

  const handleSelectLighting = useCallback((lightingPreset: LightingPresetId) => {
    setViewportState((prev) => ({ ...prev, lightingPreset }));
  }, []);

  const handleSelectCamera = useCallback((cameraPreset: CameraPresetId) => {
    setViewportState((prev) => ({
      ...prev,
      cameraPreset,
      cameraNonce: prev.cameraNonce + 1,
    }));
  }, []);

  const handleSelectOutfit = useCallback((outfit: OutfitVariant) => {
    setVrmStats(null);
    setViewportState((prev) => ({ ...prev, outfit }));
  }, []);

  const handleDownloadVrm = useCallback(async () => {
    setExportMessage('Packing .VRM…');
    try {
      const patched = await buildPatchedKurisuVrmBuffer(
        viewportState.outfit,
        viewportState.physics
      );
      vrmBufferRef.current = patched;
      downloadVrmBinary(patched, 'makise_kurisu.vrm');
      setExportMessage('Saved makise_kurisu.vrm');
      window.setTimeout(() => setExportMessage(null), 2400);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Export failed');
      window.setTimeout(() => setExportMessage(null), 2800);
    }
  }, [viewportState.outfit, viewportState.physics]);

  // Keyboard shortcuts: H hides HUD, R toggles Reference Sheet, L cycles Lighting, 1-6 camera presets
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === 'h') {
        setHudCollapsed((v) => !v);
      } else if (key === 'r') {
        setReferenceOpen((v) => !v);
      } else if (key === 'l') {
        setViewportState((prev) => {
          const nextIdx = (LIGHTING_ORDER.indexOf(prev.lightingPreset) + 1) % LIGHTING_ORDER.length;
          return { ...prev, lightingPreset: LIGHTING_ORDER[nextIdx] };
        });
      } else if (key === '1') {
        handleSelectCamera('front');
      } else if (key === '2') {
        handleSelectCamera('threeQuarterFront');
      } else if (key === '3') {
        handleSelectCamera('side');
      } else if (key === '4') {
        handleSelectCamera('threeQuarterBack');
      } else if (key === '5') {
        handleSelectCamera('back');
      } else if (key === '6') {
        handleSelectCamera('face');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSelectCamera]);

  const activeLighting = LIGHTING_PRESETS[viewportState.lightingPreset];

  return (
    <main
      data-vrm-loaded={vrmStats ? 'true' : 'false'}
      data-pose={viewportState.pose}
      data-expression={viewportState.expression}
      data-lighting={viewportState.lightingPreset}
      data-camera={viewportState.cameraPreset}
      data-outfit={viewportState.outfit}
      className="relative h-screen w-screen overflow-hidden transition-colors duration-300"
      style={{ backgroundColor: activeLighting.bgHex }}
    >
      <VrmStudioCanvas
        state={viewportState}
        onLoaded={handleLoaded}
        onError={handleError}
      />

      {!vrmStats && !loadError && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="rounded-lg border border-[#DCD8D0] bg-[#FAF9F7] px-5 py-3 text-xs font-medium text-[#4A4640] shadow-xs">
            Loading Makise Kurisu VRM 1.0 model, morph targets &amp; spring physics…
          </div>
        </div>
      )}

      {loadError && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-[#E5C5C6] bg-[#FAF9F7] p-5 text-sm text-[#731619] shadow-md">
            <h2 className="font-semibold">Unable to initialize 3D VRM model</h2>
            <p className="mt-1.5 text-xs text-[#5A5650]">{loadError}</p>
          </div>
        </div>
      )}

      <StudioDock
        state={viewportState}
        stats={vrmStats}
        hudCollapsed={hudCollapsed}
        referenceOpen={referenceOpen}
        exportMessage={exportMessage}
        onToggleHud={() => setHudCollapsed((v) => !v)}
        onToggleReference={() => setReferenceOpen((v) => !v)}
        onDownloadVrm={handleDownloadVrm}
        onSelectPose={handleSelectPose}
        onSelectExpression={handleSelectExpression}
        onChangeBlink={handleChangeBlink}
        onChangeVowel={handleChangeVowel}
        onResetFaceOverrides={handleResetFaceOverrides}
        onToggleLipSyncDemo={() =>
          setViewportState((prev) => ({ ...prev, lipSyncDemo: !prev.lipSyncDemo }))
        }
        onChangePhysics={handleChangePhysics}
        onResetPhysics={handleResetPhysics}
        onTriggerWind={() =>
          setViewportState((prev) => ({ ...prev, windNonce: prev.windNonce + 1 }))
        }
        onToggleColliders={() =>
          setViewportState((prev) => ({ ...prev, showColliders: !prev.showColliders }))
        }
        onSelectLighting={handleSelectLighting}
        onSelectCamera={handleSelectCamera}
        onToggleTurntable={() =>
          setViewportState((prev) => ({ ...prev, turntable: !prev.turntable }))
        }
        onSelectOutfit={handleSelectOutfit}
        onToggleSkeleton={() =>
          setViewportState((prev) => ({ ...prev, showSkeleton: !prev.showSkeleton }))
        }
        onToggleWireframe={() =>
          setViewportState((prev) => ({ ...prev, wireframe: !prev.wireframe }))
        }
        onToggleOutlines={() =>
          setViewportState((prev) => ({ ...prev, outlines: !prev.outlines }))
        }
        onToggleBreathing={() =>
          setViewportState((prev) => ({ ...prev, breathing: !prev.breathing }))
        }
      />

      <ReferenceDrawer
        open={referenceOpen}
        onClose={() => setReferenceOpen(false)}
      />
    </main>
  );
}
