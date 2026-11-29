import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, HardDrive, RotateCcw, Scissors, Sparkles, X } from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import type { CropRegion, MountRole, MountType } from '../../types/lagrange';
import { CroppedAssetPreview } from '../common/CroppedAssetPreview';

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const ASPECT_PRESETS: {
  id: NonNullable<CropRegion['aspectPreset']>;
  label: string;
  ratio: number | null;
}[] = [
  { id: 'free', label: '自由裁剪', ratio: null },
  { id: '1:1', label: '1:1 徽标', ratio: 1 },
  { id: '4:3', label: '4:3 细节', ratio: 4 / 3 },
  { id: '16:9', label: '16:9 横幅', ratio: 16 / 9 },
];

function clampRegion(r: CropRegion, ratio: number | null): CropRegion {
  const minSize = 0.14;
  let w = Math.max(minSize, Math.min(1, r.w));
  let h = Math.max(minSize, Math.min(1, r.h));
  if (ratio !== null) {
    h = w / ratio;
    if (h > 1) {
      h = 1;
      w = h * ratio;
    }
    if (h < minSize) {
      h = minSize;
      w = Math.min(1, h * ratio);
    }
  }
  const x = Math.max(0, Math.min(1 - w, r.x));
  const y = Math.max(0, Math.min(1 - h, r.y));
  return {
    x: Number(x.toFixed(3)),
    y: Number(y.toFixed(3)),
    w: Number(w.toFixed(3)),
    h: Number(h.toFixed(3)),
    aspectPreset: r.aspectPreset,
  };
}

export const CropForDocModal: React.FC = () => {
  const {
    cropModalState,
    closeCropModal,
    assets,
    docs,
    mounts,
    mountAssetToDoc,
    pushToast,
    selectedDocId,
  } = useLagrange();

  const asset = useMemo(
    () => (cropModalState.assetId ? assets.find((a) => a.id === cropModalState.assetId) ?? null : null),
    [assets, cropModalState.assetId]
  );

  const editMount = useMemo(
    () =>
      cropModalState.editMountId
        ? mounts.find((m) => m.id === cropModalState.editMountId) ?? null
        : null,
    [cropModalState.editMountId, mounts]
  );

  const [crop, setCrop] = useState<CropRegion>({
    x: 0.22,
    y: 0.16,
    w: 0.56,
    h: 0.56,
    aspectPreset: '1:1',
  });
  const [targetDocId, setTargetDocId] = useState<string>('');
  const [renditionId, setRenditionId] = useState<string>('');
  const [cropLabel, setCropLabel] = useState<string>('');
  const [mountType, setMountType] = useState<MountType>('canonical');
  const [mountRole, setMountRole] = useState<MountRole>('standard_ref');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    originCrop: CropRegion;
  } | null>(null);

  useEffect(() => {
    if (!cropModalState.open || !asset) return;
    const defaultDocId =
      editMount?.targetDocId ??
      cropModalState.presetDocId ??
      asset.boundDocIds[0] ??
      selectedDocId ??
      docs[0]?.id ??
      '';
    const docObj = docs.find((d) => d.id === defaultDocId) ?? docs[0];
    setTargetDocId(docObj?.id ?? '');

    if (editMount) {
      setMountType(editMount.mountType);
      setMountRole(editMount.role);
      setCropLabel(editMount.cropLabel ?? `${asset.nameZh} 局部切片`);
      setCrop(
        editMount.cropRegion ?? { x: 0.22, y: 0.16, w: 0.56, h: 0.56, aspectPreset: '1:1' }
      );
      setRenditionId(
        editMount.renditionId ??
          asset.renditions.find((r) => r.isPrimary)?.id ??
          asset.renditions[0]?.id ??
          ''
      );
    } else {
      const isTpl = docObj?.namespace === 'template';
      setMountType(isTpl ? 'case_attachment' : 'canonical');
      setMountRole(isTpl ? 'positive_case' : 'standard_ref');
      setCropLabel(`${asset.nameZh} 主体裁剪区`);
      setCrop({ x: 0.2, y: 0.15, w: 0.6, h: 0.6, aspectPreset: '1:1' });
      setRenditionId(
        asset.renditions.find((r) => r.isPrimary)?.id ?? asset.renditions[0]?.id ?? ''
      );
    }
  }, [cropModalState, asset, editMount, docs, selectedDocId]);

  const activeRendition = useMemo(
    () =>
      asset?.renditions.find((r) => r.id === renditionId) ??
      asset?.renditions.find((r) => r.isPrimary) ??
      asset?.renditions[0],
    [asset, renditionId]
  );

  const selectedDoc = useMemo(
    () => docs.find((d) => d.id === targetDocId) ?? null,
    [docs, targetDocId]
  );

  const wikiDocs = useMemo(() => docs.filter((d) => d.namespace === 'wiki'), [docs]);
  const templateDocs = useMemo(() => docs.filter((d) => d.namespace === 'template'), [docs]);

  if (!cropModalState.open || !asset) return null;

  const activeRatio =
    ASPECT_PRESETS.find((p) => p.id === (crop.aspectPreset ?? 'free'))?.ratio ?? null;

  const baseW = activeRendition?.width ?? asset.width;
  const baseH = activeRendition?.height ?? asset.height;
  const outW = Math.round(crop.w * baseW);
  const outH = Math.round(crop.h * baseH);

  const handleStagePointerDown = (mode: DragMode, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originCrop: { ...crop },
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!drag || !rect || rect.width === 0 || rect.height === 0) return;

    const dx = (e.clientX - drag.startClientX) / rect.width;
    const dy = (e.clientY - drag.startClientY) / rect.height;
    const o = drag.originCrop;
    const min = 0.14;

    let next: CropRegion = { ...o };
    if (drag.mode === 'move') {
      next.x = Math.max(0, Math.min(1 - o.w, o.x + dx));
      next.y = Math.max(0, Math.min(1 - o.h, o.y + dy));
    } else if (drag.mode === 'se') {
      const w = Math.max(min, Math.min(1 - o.x, o.w + dx));
      const h = activeRatio ? w / activeRatio : Math.max(min, Math.min(1 - o.y, o.h + dy));
      next.w = w;
      next.h = Math.min(1 - o.y, h);
    } else if (drag.mode === 'nw') {
      const maxDx = o.w - min;
      const clampedDx = Math.max(-o.x, Math.min(maxDx, dx));
      const newW = o.w - clampedDx;
      const newH = activeRatio ? newW / activeRatio : Math.max(min, o.h - Math.max(-o.y, Math.min(o.h - min, dy)));
      const newY = Math.max(0, o.y + (o.h - newH));
      next = { ...o, x: o.x + clampedDx, y: newY, w: newW, h: newH };
    } else if (drag.mode === 'ne') {
      const w = Math.max(min, Math.min(1 - o.x, o.w + dx));
      const newH = activeRatio ? w / activeRatio : Math.max(min, o.h - Math.max(-o.y, Math.min(o.h - min, dy)));
      const newY = Math.max(0, o.y + (o.h - newH));
      next = { ...o, y: newY, w, h: newH };
    } else if (drag.mode === 'sw') {
      const clampedDx = Math.max(-o.x, Math.min(o.w - min, dx));
      const newW = o.w - clampedDx;
      const newH = activeRatio ? newW / activeRatio : Math.max(min, Math.min(1 - o.y, o.h + dy));
      next = { ...o, x: o.x + clampedDx, w: newW, h: Math.min(1 - o.y, newH) };
    }
    setCrop(clampRegion(next, activeRatio));
  };

  const handleStagePointerUp = () => {
    dragStateRef.current = null;
  };

  const handleAspectChange = (presetId: NonNullable<CropRegion['aspectPreset']>) => {
    const ratio = ASPECT_PRESETS.find((p) => p.id === presetId)?.ratio ?? null;
    setCrop((prev) => clampRegion({ ...prev, aspectPreset: presetId }, ratio));
  };

  const handleExportPng = () => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const targetSize = 768;
      const aspect = crop.w / crop.h;
      canvas.width = aspect >= 1 ? targetSize : Math.round(targetSize * aspect);
      canvas.height = aspect >= 1 ? Math.round(targetSize / aspect) : targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(
        img,
        crop.x * img.naturalWidth,
        crop.y * img.naturalHeight,
        crop.w * img.naturalWidth,
        crop.h * img.naturalHeight,
        0,
        0,
        canvas.width,
        canvas.height
      );
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${asset.id}_crop_${outW}x${outH}.png`;
      a.click();
      pushToast({
        title: `已导出局部裁剪 PNG (${canvas.width}×${canvas.height})`,
        description: cropLabel || asset.nameZh,
        tone: 'success',
      });
    };
    img.src = asset.previewUrl;
  };

  const handleConfirmMount = async () => {
    if (!targetDocId) return;
    await mountAssetToDoc(asset.id, targetDocId, mountType, mountRole, 'confirmed', {
      cropRegion: crop,
      cropLabel: cropLabel.trim() || `${asset.nameZh} 局部裁剪`,
      renditionId: activeRendition?.id,
      editMountId: cropModalState.editMountId,
    });
    closeCropModal();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1B18]/45 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="w-full max-w-4xl rounded-3xl bg-[#FAF8F4]/96 backdrop-blur-2xl border border-white shadow-[0_24px_60px_rgba(28,27,24,0.22)] overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-[#1C1B18]/8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#D97757]/14 text-[#D97757] flex items-center justify-center shrink-0">
                <Scissors className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-serif text-lg font-semibold text-[#1C1B18] truncate">
                    非破坏性图片裁剪与 RAG Doc 精确挂载
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                      asset.mediaKind === 'vector'
                        ? 'bg-[#6B46C1]/14 text-[#553C9A]'
                        : 'bg-[#1C1B18]/8 text-[#5F5C55]'
                    }`}
                  >
                    {asset.mediaKind === 'vector' ? 'SVG 矢量无损切片' : `${asset.format} 位图`}
                  </span>
                </div>
                <p className="text-xs text-[#5F5C55] truncate">
                  源 Inode：{asset.nameZh} ({asset.id}) · 仅记录归一化裁剪框至挂载表，不复制磁盘源文件
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeCropModal}
              className="p-2 rounded-xl text-[#8C887F] hover:text-[#1C1B18] hover:bg-white/80"
              aria-label="关闭裁剪弹窗"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 max-h-[82vh] overflow-y-auto">
            {/* Left Interactive Crop Stage */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              {/* Aspect & Quick Presets */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {ASPECT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleAspectChange(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                        (crop.aspectPreset ?? 'free') === p.id
                          ? 'bg-[#1C1B18] text-white'
                          : 'bg-white/80 text-[#5F5C55] hover:bg-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setCrop({ x: 0.22, y: 0.16, w: 0.56, h: 0.56, aspectPreset: '1:1' })
                    }
                    className="px-2 py-1 rounded-lg bg-white/80 hover:bg-white text-[10.5px] text-[#5F5C55] border border-[#1C1B18]/8"
                  >
                    居中核心 56%
                  </button>
                  <button
                    type="button"
                    onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1, aspectPreset: 'free' })}
                    className="px-2 py-1 rounded-lg bg-white/80 hover:bg-white text-[10.5px] text-[#5F5C55] border border-[#1C1B18]/8 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    全图
                  </button>
                </div>
              </div>

              {/* Interactive Square Canvas */}
              <div
                ref={stageRef}
                onPointerMove={handleStagePointerMove}
                onPointerUp={handleStagePointerUp}
                onPointerCancel={handleStagePointerUp}
                className="relative w-full aspect-square max-w-[430px] mx-auto rounded-2xl overflow-hidden bg-[#EFEAE0] border border-[#1C1B18]/12 select-none touch-none shadow-inner"
              >
                <img
                  src={asset.previewUrl}
                  alt={asset.nameZh}
                  draggable={false}
                  className="w-full h-full object-fill pointer-events-none select-none"
                />

                {/* Dimmed backdrop via clip / 4 bars */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: 'rgba(28, 27, 24, 0.42)',
                    clipPath: `polygon(
                      0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%,
                      ${crop.x * 100}% ${crop.y * 100}%,
                      ${crop.x * 100}% ${(crop.y + crop.h) * 100}%,
                      ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%,
                      ${(crop.x + crop.w) * 100}% ${crop.y * 100}%,
                      ${crop.x * 100}% ${crop.y * 100}%
                    )`,
                  }}
                />

                {/* Draggable Crop Box */}
                <div
                  onPointerDown={(e) => handleStagePointerDown('move', e)}
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  className="absolute border-2 border-[#D97757] shadow-[0_0_0_1px_rgba(255,255,255,0.8)] cursor-move"
                >
                  {/* Rule-of-thirds gridlines */}
                  <div className="absolute inset-x-0 top-1/3 border-t border-white/45 pointer-events-none" />
                  <div className="absolute inset-x-0 top-2/3 border-t border-white/45 pointer-events-none" />
                  <div className="absolute inset-y-0 left-1/3 border-l border-white/45 pointer-events-none" />
                  <div className="absolute inset-y-0 left-2/3 border-l border-white/45 pointer-events-none" />

                  {/* Live dimension tag */}
                  <div className="absolute -top-6 left-0 px-1.5 py-0.5 rounded bg-[#D97757] text-white font-mono text-[10px] whitespace-nowrap pointer-events-none">
                    {asset.mediaKind === 'vector' ? `Vector Slice (${outW}×${outH})` : `${outW}×${outH} px`}
                  </div>

                  {/* 4 Corner Resize Handles */}
                  {(
                    [
                      { id: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
                      { id: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
                      { id: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                      { id: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                    ] as const
                  ).map((handle) => (
                    <div
                      key={handle.id}
                      onPointerDown={(e) => handleStagePointerDown(handle.id, e)}
                      className={`absolute w-3.5 h-3.5 rounded-full bg-white border-2 border-[#D97757] shadow ${handle.pos}`}
                    />
                  ))}
                </div>
              </div>

              {/* Fine Sliders */}
              <div className="grid grid-cols-4 gap-2 p-2.5 rounded-2xl bg-white/75 border border-white text-[10.5px] font-mono">
                <div>
                  <div className="flex justify-between text-[#8C887F]">
                    <span>X</span>
                    <span className="text-[#1C1B18]">{Math.round(crop.x * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, Math.round((1 - crop.w) * 100))}
                    value={Math.round(crop.x * 100)}
                    onChange={(e) =>
                      setCrop((prev) =>
                        clampRegion({ ...prev, x: Number(e.target.value) / 100 }, activeRatio)
                      )
                    }
                    className="w-full accent-[#D97757]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[#8C887F]">
                    <span>Y</span>
                    <span className="text-[#1C1B18]">{Math.round(crop.y * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, Math.round((1 - crop.h) * 100))}
                    value={Math.round(crop.y * 100)}
                    onChange={(e) =>
                      setCrop((prev) =>
                        clampRegion({ ...prev, y: Number(e.target.value) / 100 }, activeRatio)
                      )
                    }
                    className="w-full accent-[#D97757]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[#8C887F]">
                    <span>W</span>
                    <span className="text-[#1C1B18]">{Math.round(crop.w * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={100}
                    value={Math.round(crop.w * 100)}
                    onChange={(e) =>
                      setCrop((prev) =>
                        clampRegion({ ...prev, w: Number(e.target.value) / 100 }, activeRatio)
                      )
                    }
                    className="w-full accent-[#D97757]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[#8C887F]">
                    <span>H</span>
                    <span className="text-[#1C1B18]">{Math.round(crop.h * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={100}
                    value={Math.round(crop.h * 100)}
                    onChange={(e) =>
                      setCrop((prev) =>
                        clampRegion(
                          { ...prev, h: Number(e.target.value) / 100, aspectPreset: 'free' },
                          null
                        )
                      )
                    }
                    className="w-full accent-[#D97757]"
                  />
                </div>
              </div>
            </div>

            {/* Right Live Preview & Doc Binding Config */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {/* Live Cropped Output Preview */}
              <div className="p-3.5 rounded-2xl bg-white/80 border border-white flex items-center gap-3.5">
                <CroppedAssetPreview
                  src={asset.previewUrl}
                  alt={asset.nameZh}
                  cropRegion={crop}
                  showCropBadge
                  className="w-24 h-24 rounded-2xl border border-[#1C1B18]/10 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-xs font-semibold text-[#1C1B18] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#D97757]" />
                    挂载生效区域实时预览
                  </div>
                  <div className="text-[11px] font-mono text-[#5F5C55]">
                    bbox:[{crop.y.toFixed(2)}, {crop.x.toFixed(2)}, {(crop.y + crop.h).toFixed(2)},{' '}
                    {(crop.x + crop.w).toFixed(2)}]
                  </div>
                  <div className="text-[11px] text-[#246A47] font-medium">
                    {asset.mediaKind === 'vector'
                      ? `SVG 矢量无损裁剪 · 导出基准 ${outW}×${outH}`
                      : `等效裁剪像素 ${outW}×${outH} px`}
                  </div>
                </div>
              </div>

              {/* Source Rendition Selector */}
              <div>
                <label className="block text-xs font-medium text-[#1C1B18] mb-1">
                  裁剪来源规格变体 (Rendition)
                </label>
                <select
                  value={renditionId}
                  onChange={(e) => setRenditionId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                >
                  {asset.renditions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label} · {r.width}×{r.height} {r.format}
                    </option>
                  ))}
                </select>
              </div>

              {/* Target Doc Selector */}
              <div>
                <label className="block text-xs font-medium text-[#1C1B18] mb-1">
                  目标挂载 RAG 文档 (/wiki 或 /templates)
                </label>
                <select
                  value={targetDocId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTargetDocId(nextId);
                    const found = docs.find((d) => d.id === nextId);
                    if (found) {
                      setMountType(found.namespace === 'template' ? 'case_attachment' : 'canonical');
                      setMountRole(found.namespace === 'template' ? 'positive_case' : 'standard_ref');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                >
                  <optgroup label="Wiki 百科空间 (/wiki)">
                    {wikiDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [/wiki] {d.title}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="审核模板空间 (/templates)">
                    {templateDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [/templates] {d.title}
                      </option>
                    ))}
                  </optgroup>
                </select>
                {selectedDoc && (
                  <div className="text-[10.5px] font-mono text-[#8C887F] mt-1 truncate">
                    {selectedDoc.mountPath}
                  </div>
                )}
              </div>

              {/* Crop Label */}
              <div>
                <label className="block text-xs font-medium text-[#1C1B18] mb-1">
                  局部裁剪语义标签 (用于区分同图多处挂载)
                </label>
                <input
                  type="text"
                  value={cropLabel}
                  onChange={(e) => setCropLabel(e.target.value)}
                  placeholder="例：左胸狮冠核心纹样 / 帽檐侧边字标"
                  className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                />
              </div>

              {/* Mount Type & Role */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#5F5C55] mb-1">
                    挂载类型
                  </label>
                  <select
                    value={mountType}
                    onChange={(e) => setMountType(e.target.value as MountType)}
                    className="w-full px-2.5 py-1.5 rounded-xl glass-inset text-xs text-[#1C1B18]"
                  >
                    <option value="canonical">canonical (权威标准)</option>
                    <option value="symlink">symlink (局部变体)</option>
                    <option value="case_attachment">case_attachment (判例)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5F5C55] mb-1">
                    图文角色
                  </label>
                  <select
                    value={mountRole}
                    onChange={(e) => setMountRole(e.target.value as MountRole)}
                    className="w-full px-2.5 py-1.5 rounded-xl glass-inset text-xs text-[#1C1B18]"
                  >
                    <option value="standard_ref">standard_ref</option>
                    <option value="variant_ref">variant_ref</option>
                    <option value="positive_case">positive_case</option>
                    <option value="negative_case">negative_case</option>
                  </select>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="pt-2 mt-auto flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={handleExportPng}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-white/90 text-[#1C1B18] border border-[#1C1B18]/12 text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  导出裁剪 PNG
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMount}
                  disabled={!targetDocId}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#D97757] hover:bg-[#C66343] text-white text-xs font-medium shadow-[0_6px_16px_rgba(217,119,87,0.28)] flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  确认裁剪并挂载至 Doc
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
