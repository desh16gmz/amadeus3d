import { useState } from 'react';
import { X } from 'lucide-react';
import { REFERENCE_IMAGES } from '../vrm/kurisuConfig';

interface ReferenceDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function ReferenceDrawer({ open, onClose }: ReferenceDrawerProps) {
  const [selectedId, setSelectedId] = useState<(typeof REFERENCE_IMAGES)[number]['id']>('sheet');

  if (!open) return null;

  const activeImg = REFERENCE_IMAGES.find((img) => img.id === selectedId) ?? REFERENCE_IMAGES[0];

  return (
    <aside
      aria-label="Character reference sheets"
      className="fixed right-4 top-16 bottom-28 z-30 flex w-[min(420px,92vw)] flex-col overflow-hidden rounded-xl border border-[#DCD8D0] bg-[#FAF9F7] shadow-[0_14px_40px_rgba(28,27,26,0.14)]"
    >
      <div className="flex items-center justify-between border-b border-[#EAE6DF] px-4 py-3">
        <div>
          <h2
            className="text-sm font-semibold text-[#1C1B1A]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Reference Comparison
          </h2>
          <p className="text-[11px] text-[#6E6A64]">
            Original turnaround &amp; expression sheets
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close reference sheet"
          className="rounded-md p-1.5 text-[#5A5650] hover:bg-[#EFECE6] hover:text-[#1C1B1A] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-center gap-1 border-b border-[#EAE6DF] px-3 py-2">
        {REFERENCE_IMAGES.map((img) => {
          const active = img.id === selectedId;
          return (
            <button
              key={img.id}
              type="button"
              onClick={() => setSelectedId(img.id)}
              aria-pressed={active}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1C1B1A] text-white'
                  : 'text-[#5A5650] hover:bg-[#EFECE6] hover:text-[#1C1B1A]'
              }`}
            >
              {img.label}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-auto bg-white p-3">
        <img
          src={activeImg.src}
          alt={activeImg.alt}
          referrerPolicy="no-referrer"
          className="h-auto w-full rounded-md object-contain"
        />
      </div>
    </aside>
  );
}
