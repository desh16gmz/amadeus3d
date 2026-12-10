import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Image as ImageIcon,
  Layers,
  RotateCw,
  Smile,
  Sun,
  User,
  Wind,
} from 'lucide-react';
import {
  CAMERA_PRESETS,
  EXPRESSION_DEFINITIONS,
  LIGHTING_PRESETS,
  POSE_DEFINITIONS,
  VOWEL_DEFINITIONS,
  type BlinkChannelId,
  type CameraPresetId,
  type ExpressionId,
  type LightingPresetId,
  type OutfitVariant,
  type PoseId,
  type SpringCategoryParams,
  type SpringPhysicsConfig,
  type VowelId,
} from '../vrm/kurisuConfig';
import type { CompiledVrmAsset } from '../vrm/exportVrm';
import type { VrmViewportState } from './VrmStudioCanvas';

type DockTab = 'pose' | 'expressions' | 'physics' | 'lighting' | 'camera' | 'rig';

interface StudioDockProps {
  state: VrmViewportState;
  stats: CompiledVrmAsset['stats'] | null;
  hudCollapsed: boolean;
  referenceOpen: boolean;
  exportMessage: string | null;
  onToggleHud: () => void;
  onToggleReference: () => void;
  onDownloadVrm: () => void;
  onSelectPose: (pose: PoseId) => void;
  onSelectExpression: (expr: ExpressionId) => void;
  onChangeBlink: (channel: BlinkChannelId, value: number) => void;
  onChangeVowel: (vowel: VowelId, value: number) => void;
  onResetFaceOverrides: () => void;
  onToggleLipSyncDemo: () => void;
  onChangePhysics: (
    category: keyof SpringPhysicsConfig,
    field: keyof SpringCategoryParams,
    value: number
  ) => void;
  onResetPhysics: () => void;
  onTriggerWind: () => void;
  onToggleColliders: () => void;
  onSelectLighting: (preset: LightingPresetId) => void;
  onSelectCamera: (cam: CameraPresetId) => void;
  onToggleTurntable: () => void;
  onSelectOutfit: (outfit: OutfitVariant) => void;
  onToggleSkeleton: () => void;
  onToggleWireframe: () => void;
  onToggleOutlines: () => void;
  onToggleBreathing: () => void;
}

const POSE_ORDER: PoseId[] = ['standing', 'tpose', 'thinking', 'apose', 'casual'];
const EXPR_ORDER: ExpressionId[] = [
  'neutral',
  'smile',
  'sad',
  'annoyed',
  'surprised',
  'thinking',
  'serious',
  'relaxed',
];
const LIGHTING_ORDER: LightingPresetId[] = ['studio-softbox', 'cyberpunk-neon', 'sunset-rim'];
const CAM_ORDER: CameraPresetId[] = [
  'front',
  'threeQuarterFront',
  'side',
  'threeQuarterBack',
  'back',
  'face',
];

export function StudioDock({
  state,
  stats,
  hudCollapsed,
  referenceOpen,
  exportMessage,
  onToggleHud,
  onToggleReference,
  onDownloadVrm,
  onSelectPose,
  onSelectExpression,
  onChangeBlink,
  onChangeVowel,
  onResetFaceOverrides,
  onToggleLipSyncDemo,
  onChangePhysics,
  onResetPhysics,
  onTriggerWind,
  onToggleColliders,
  onSelectLighting,
  onSelectCamera,
  onToggleTurntable,
  onSelectOutfit,
  onToggleSkeleton,
  onToggleWireframe,
  onToggleOutlines,
  onToggleBreathing,
}: StudioDockProps) {
  const [activeTab, setActiveTab] = useState<DockTab>('pose');
  const [physicsCategory, setPhysicsCategory] = useState<keyof SpringPhysicsConfig>('hair');

  const activePhysics = state.physics[physicsCategory];
  const isDarkStage = LIGHTING_PRESETS[state.lightingPreset].uiTheme === 'dark';

  return (
    <>
      {/* Minimal Top Bar */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 sm:px-7">
        <div className="pointer-events-auto flex items-baseline gap-3">
          <h1
            className={`text-base font-semibold tracking-tight whitespace-nowrap sm:text-lg transition-colors ${
              isDarkStage ? 'text-[#F5F4F0]' : 'text-[#1C1B1A]'
            }`}
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Makise Kurisu
          </h1>
          <span
            className={`hidden text-xs sm:inline whitespace-nowrap transition-colors ${
              isDarkStage ? 'text-[#B5B0A8]' : 'text-[#6E6A64]'
            }`}
          >
            VRM 1.0 · Steins;Gate Reference Model
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onToggleReference}
            aria-pressed={referenceOpen}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A62428] ${
              referenceOpen
                ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#FAF9F7]'
                : isDarkStage
                ? 'border-[#3A3A48] bg-[#1B1D2A] text-[#F2F1EE] hover:bg-[#26293B]'
                : 'border-[#DCD8D0] bg-[#FAF9F7] text-[#1C1B1A] hover:bg-[#EFECE6]'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reference Sheet</span>
          </button>

          <button
            type="button"
            onClick={onDownloadVrm}
            disabled={!stats}
            className="inline-flex items-center gap-2 rounded-lg bg-[#A62428] px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-[#8E1C20] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A62428]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{exportMessage ? exportMessage : 'Download .VRM'}</span>
          </button>
        </div>
      </header>

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-3">
        <div className="pointer-events-auto flex flex-col items-center max-w-[min(920px,96vw)] w-full">
          <button
            type="button"
            onClick={onToggleHud}
            aria-expanded={!hudCollapsed}
            aria-label={hudCollapsed ? 'Show studio controls' : 'Hide studio controls'}
            className="mb-1 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-[#DCD8D0] bg-[#FAF9F7] px-3 py-1 text-[11px] font-medium text-[#5A5650] hover:text-[#1C1B1A] transition-colors cursor-pointer"
          >
            {hudCollapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          {!hudCollapsed && (
            <section
              aria-label="VRM model controls"
              className="w-full rounded-xl border border-[#DCD8D0] bg-[#FAF9F7] shadow-[0_8px_28px_rgba(28,27,26,0.16)]"
            >
              {/* Tab Strip + Quiet Spec Readout */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE6DF] px-3 py-2">
                <div role="tablist" aria-label="Control categories" className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'pose', label: 'Pose', icon: User },
                      { id: 'expressions', label: 'Expressions', icon: Smile },
                      { id: 'physics', label: 'Physics', icon: Wind },
                      { id: 'lighting', label: 'Lighting', icon: Sun },
                      { id: 'camera', label: 'Camera', icon: Camera },
                      { id: 'rig', label: 'VRM Rig', icon: Layers },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#1C1B1A] text-[#FAF9F7]'
                            : 'text-[#5A5650] hover:bg-[#EFECE6] hover:text-[#1C1B1A]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {stats && (
                  <div
                    className="hidden items-center gap-2 text-[11px] text-[#6E6A64] lg:flex tabular-nums"
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    <span>{stats.humanoidBoneCount} bones</span>
                    <span aria-hidden="true">·</span>
                    <span>{stats.morphTargetCount} morphs</span>
                    <span aria-hidden="true">·</span>
                    <span>{stats.colliderCount} colliders</span>
                    <span aria-hidden="true">·</span>
                    <span>{stats.triangleCount.toLocaleString()} tris</span>
                  </div>
                )}
              </div>

              {/* Active Tab Panel */}
              <div className="px-3 py-2.5">
                {activeTab === 'pose' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {POSE_ORDER.map((id) => {
                      const p = POSE_DEFINITIONS[id];
                      const active = state.pose === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectPose(id)}
                          aria-pressed={active}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-[#A62428] text-white'
                              : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                    <span className="ml-2 hidden text-xs text-[#6E6A64] lg:inline">
                      {POSE_DEFINITIONS[state.pose].description}
                    </span>
                  </div>
                )}

                {activeTab === 'expressions' && (
                  <div className="flex flex-col gap-2.5">
                    {/* Row 1: Emotions + Lip-Sync Demo + Reset */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {EXPR_ORDER.map((id) => {
                          const expr = EXPRESSION_DEFINITIONS[id];
                          const active = state.expression === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onSelectExpression(id)}
                              aria-pressed={active}
                              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                active
                                  ? 'bg-[#A62428] text-white'
                                  : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                              }`}
                            >
                              {expr.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={onToggleLipSyncDemo}
                          aria-pressed={state.lipSyncDemo}
                          className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            state.lipSyncDemo
                              ? 'border-[#1C1B1A] bg-[#1C1B1A] text-white'
                              : 'border-[#DCD8D0] bg-white text-[#2C2A27] hover:bg-[#F0EDE7]'
                          }`}
                        >
                          {state.lipSyncDemo ? 'Stop Lip-Sync' : 'Test Lip-Sync'}
                        </button>
                        <button
                          type="button"
                          onClick={onResetFaceOverrides}
                          className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#5A5650] hover:bg-[#EFECE6] hover:text-[#1C1B1A] transition-colors cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Compact Lip-Sync Vowel & Blink Blendshape Sliders */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[#EAE6DF] pt-2 sm:grid-cols-4 lg:grid-cols-8">
                      {VOWEL_DEFINITIONS.map((v) => (
                        <label key={v.id} className="flex flex-col gap-0.5 text-[11px] text-[#4A4640]">
                          <span className="flex items-center justify-between font-medium">
                            <span>{v.label}</span>
                            <span className="tabular-nums text-[#7A756E]">
                              {Math.round(state.manualVowels[v.id] * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={state.manualVowels[v.id]}
                            onChange={(e) => onChangeVowel(v.id, parseFloat(e.target.value))}
                            aria-label={`Lip-sync vowel ${v.label}`}
                            className="h-1.5 w-full accent-[#A62428] cursor-pointer"
                          />
                        </label>
                      ))}
                      {(
                        [
                          { id: 'blink', label: 'Blink' },
                          { id: 'blinkLeft', label: 'Blink L' },
                          { id: 'blinkRight', label: 'Blink R' },
                        ] as const
                      ).map((b) => (
                        <label key={b.id} className="flex flex-col gap-0.5 text-[11px] text-[#4A4640]">
                          <span className="flex items-center justify-between font-medium">
                            <span>{b.label}</span>
                            <span className="tabular-nums text-[#7A756E]">
                              {Math.round(state.manualBlink[b.id] * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={state.manualBlink[b.id]}
                            onChange={(e) => onChangeBlink(b.id, parseFloat(e.target.value))}
                            aria-label={b.label}
                            className="h-1.5 w-full accent-[#1C1B1A] cursor-pointer"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {activeTab === 'physics' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'hair', label: 'Hair (28 chains)' },
                            { id: 'clothes', label: 'Jacket & Clothes (12)' },
                            { id: 'accessories', label: 'Accessories (2)' },
                          ] as const
                        ).map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setPhysicsCategory(cat.id)}
                            aria-pressed={physicsCategory === cat.id}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                              physicsCategory === cat.id
                                ? 'bg-[#A62428] text-white'
                                : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={onTriggerWind}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#DCD8D0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1C1B1A] hover:bg-[#F0EDE7] transition-colors cursor-pointer"
                        >
                          <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Wind Gust</span>
                        </button>
                        <button
                          type="button"
                          onClick={onToggleColliders}
                          aria-pressed={state.showColliders}
                          className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            state.showColliders
                              ? 'bg-[#0F8A5F] text-white'
                              : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                          }`}
                        >
                          Colliders &amp; Springs: {state.showColliders ? 'Visible' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          onClick={onResetPhysics}
                          className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#5A5650] hover:bg-[#EFECE6] hover:text-[#1C1B1A] transition-colors cursor-pointer"
                        >
                          Defaults
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 border-t border-[#EAE6DF] pt-2 sm:grid-cols-3">
                      <label className="flex flex-col gap-0.5 text-[11px] text-[#4A4640]">
                        <span className="flex items-center justify-between font-medium">
                          <span>Stiffness</span>
                          <span className="tabular-nums text-[#7A756E]">
                            {activePhysics.stiffness.toFixed(2)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0.1}
                          max={2.0}
                          step={0.05}
                          value={activePhysics.stiffness}
                          onChange={(e) =>
                            onChangePhysics(physicsCategory, 'stiffness', parseFloat(e.target.value))
                          }
                          aria-label="Spring stiffness"
                          className="h-1.5 w-full accent-[#A62428] cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5 text-[11px] text-[#4A4640]">
                        <span className="flex items-center justify-between font-medium">
                          <span>Drag / Damping</span>
                          <span className="tabular-nums text-[#7A756E]">
                            {activePhysics.dragForce.toFixed(2)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0.05}
                          max={0.95}
                          step={0.05}
                          value={activePhysics.dragForce}
                          onChange={(e) =>
                            onChangePhysics(physicsCategory, 'dragForce', parseFloat(e.target.value))
                          }
                          aria-label="Spring drag damping"
                          className="h-1.5 w-full accent-[#A62428] cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5 text-[11px] text-[#4A4640]">
                        <span className="flex items-center justify-between font-medium">
                          <span>Gravity</span>
                          <span className="tabular-nums text-[#7A756E]">
                            {activePhysics.gravityPower.toFixed(2)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0.0}
                          max={0.8}
                          step={0.02}
                          value={activePhysics.gravityPower}
                          onChange={(e) =>
                            onChangePhysics(physicsCategory, 'gravityPower', parseFloat(e.target.value))
                          }
                          aria-label="Spring gravity power"
                          className="h-1.5 w-full accent-[#A62428] cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {activeTab === 'lighting' && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {LIGHTING_ORDER.map((id) => {
                        const preset = LIGHTING_PRESETS[id];
                        const active = state.lightingPreset === id;
                        const swatchBg =
                          id === 'studio-softbox'
                            ? 'bg-[#F2EFEA] border-[#BDB7AE]'
                            : id === 'cyberpunk-neon'
                            ? 'bg-[#00D2FF] border-[#D91B9B]'
                            : 'bg-[#FF8C3B] border-[#424E8A]';
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSelectLighting(id)}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#A62428] text-white'
                                : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                            }`}
                          >
                            <span
                              className={`h-2.5 w-2.5 rounded-xs border ${swatchBg}`}
                              aria-hidden="true"
                            />
                            <span>{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="hidden text-xs text-[#6E6A64] lg:inline">
                      {LIGHTING_PRESETS[state.lightingPreset].description} (Press L to cycle)
                    </span>
                  </div>
                )}

                {activeTab === 'camera' && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CAM_ORDER.map((id) => {
                        const cam = CAMERA_PRESETS[id];
                        const active = state.cameraPreset === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSelectCamera(id)}
                            aria-pressed={active}
                            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              active
                                ? 'bg-[#A62428] text-white'
                                : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                            }`}
                          >
                            {cam.label}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={onToggleTurntable}
                      aria-pressed={state.turntable}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        state.turntable
                          ? 'border-[#1C1B1A] bg-[#1C1B1A] text-white'
                          : 'border-[#DCD8D0] bg-white text-[#2C2A27] hover:bg-[#F0EDE7]'
                      }`}
                    >
                      <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Turntable</span>
                    </button>
                  </div>
                )}

                {activeTab === 'rig' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectOutfit(
                            state.outfit === 'reference-jacket'
                              ? 'amadeus-coat'
                              : 'reference-jacket'
                          )
                        }
                        className="rounded-md bg-[#A62428] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#8E1C20] whitespace-nowrap cursor-pointer"
                      >
                        Outfit: {state.outfit === 'reference-jacket' ? 'Reference Jacket' : 'Amadeus Coat'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleOutlines}
                        aria-pressed={state.outlines}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          state.outlines
                            ? 'bg-[#1C1B1A] text-white'
                            : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                        }`}
                      >
                        Outlines: {state.outlines ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleSkeleton}
                        aria-pressed={state.showSkeleton}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          state.showSkeleton
                            ? 'bg-[#A62428] text-white'
                            : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                        }`}
                      >
                        Skeleton: {state.showSkeleton ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleWireframe}
                        aria-pressed={state.wireframe}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          state.wireframe
                            ? 'bg-[#1C1B1A] text-white'
                            : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                        }`}
                      >
                        Wireframe: {state.wireframe ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleBreathing}
                        aria-pressed={state.breathing}
                        className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          state.breathing
                            ? 'bg-[#1C1B1A] text-white'
                            : 'bg-[#F0EDE7] text-[#2C2A27] hover:bg-[#E5E0D8]'
                        }`}
                      >
                        Idle: {state.breathing ? 'On' : 'Off'}
                      </button>
                    </div>
                    <span className="text-[11px] text-[#7A756E] whitespace-nowrap">
                      Base VRM © ShiningFinger (CC BY-NC 4.0)
                    </span>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
