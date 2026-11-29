import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FilePlus2,
  Grid2x2,
  HardDrive,
  Info,
  Layers,
  List,
  Plus,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import {
  EDIT_ROLE_META,
  RENDITION_TIER_META,
  ROUTING_CLASS_META,
  evaluateAssetEligibility,
} from '../../services/assetEligibility';
import type {
  AssetRoutingClass,
  ImageAsset,
  RenditionTier,
  SubjectIsolation,
} from '../../types/lagrange';
import { CroppedAssetPreview } from '../common/CroppedAssetPreview';
import { GlassCard } from '../common/GlassCard';
import { SignalLight } from '../common/SignalLight';

type DrawerTab = 'eligibility' | 'renditions' | 'mounts';
type MediaFilter = 'all' | 'vector_svg' | 'raster_alpha' | 'raster_jpg';
type GenCapFilter = 'all' | 'gen_ref' | 'foreground_motif' | 'product_substrate';

export const AssetHubView: React.FC = () => {
  const {
    assets,
    docs,
    mounts,
    samples,
    pipelines,
    models,
    ragModelBindings,
    selectedAssetId,
    setSelectedAssetId,
    uploadImageAsset,
    addAssetRendition,
    setPrimaryRendition,
    removeAssetRendition,
    updateAssetQualityProfile,
    setAssetEligibilityOverride,
    auditAssetEligibilityWithVlm,
    openCreateDocModal,
    openCropModal,
    openDocInStudio,
    inspectSampleInAudit,
  } = useLagrange();

  const [routingFilter, setRoutingFilter] = useState<'all' | AssetRoutingClass | 'unbound'>('all');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [genCapFilter, setGenCapFilter] = useState<GenCapFilter>('all');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showStandardMatrix, setShowStandardMatrix] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('eligibility');

  // New raster rendition quick-add state
  const [newSizePreset, setNewSizePreset] = useState<number>(2048);
  const [newFormat, setNewFormat] = useState<'PNG' | 'JPG' | 'WEBP'>('PNG');
  const [newTier, setNewTier] = useState<RenditionTier>('master');

  // VLM eligibility audit state
  const [auditingVlm, setAuditingVlm] = useState(false);
  const [vlmAuditResults, setVlmAuditResults] = useState<
    Record<string, { ok: boolean; verdict: string }>
  >({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const assetPipeline = pipelines.find((p) => p.id === 'asset')!;
  const vlmModel = models.find((m) => m.id === ragModelBindings.vlmModelId);

  const evaluationsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateAssetEligibility>>();
    for (const a of assets) {
      map.set(a.id, evaluateAssetEligibility(a));
    }
    return map;
  }, [assets]);

  const stats = useMemo(() => {
    let vectorCount = 0;
    let totalRenditions = 0;
    const routingCounts: Record<AssetRoutingClass, number> = {
      dual_full: 0,
      dual_ref_only: 0,
      gen_only: 0,
      wiki_only: 0,
    };
    for (const a of assets) {
      if (a.mediaKind === 'vector') vectorCount += 1;
      totalRenditions += a.renditions.length;
      const ev = evaluationsMap.get(a.id)!;
      routingCounts[ev.routingClass] += 1;
    }
    return {
      vectorCount,
      rasterCount: assets.length - vectorCount,
      totalRenditions,
      routingCounts,
    };
  }, [assets, evaluationsMap]);

  const inspectAsset = useMemo(
    () => (selectedAssetId ? assets.find((a) => a.id === selectedAssetId) ?? null : null),
    [assets, selectedAssetId]
  );

  const inspectEvaluation = useMemo(
    () => (inspectAsset ? evaluationsMap.get(inspectAsset.id) ?? null : null),
    [evaluationsMap, inspectAsset]
  );

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assets.filter((a) => {
      const ev = evaluationsMap.get(a.id)!;
      const assetMountCount = mounts.filter((m) => m.assetId === a.id).length;

      if (routingFilter === 'unbound' && assetMountCount > 0) return false;
      if (
        routingFilter !== 'all' &&
        routingFilter !== 'unbound' &&
        ev.routingClass !== routingFilter
      ) {
        return false;
      }

      if (mediaFilter === 'vector_svg' && a.mediaKind !== 'vector') return false;
      if (
        mediaFilter === 'raster_alpha' &&
        !(a.mediaKind === 'raster' && (a.format === 'PNG' || a.format === 'WEBP'))
      ) {
        return false;
      }
      if (mediaFilter === 'raster_jpg' && !(a.mediaKind === 'raster' && a.format === 'JPG')) {
        return false;
      }

      if (genCapFilter === 'gen_ref' && !ev.eligibleGenReference) return false;
      if (genCapFilter === 'foreground_motif' && ev.editMaterialRole !== 'foreground_motif') {
        return false;
      }
      if (genCapFilter === 'product_substrate' && ev.editMaterialRole !== 'product_substrate') {
        return false;
      }

      if (!q) return true;
      return (
        a.nameZh.toLowerCase().includes(q) ||
        a.nameEn.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.sha256.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [assets, evaluationsMap, genCapFilter, mediaFilter, mounts, query, routingFilter]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const baseName = file.name.replace(/\.[^.]+$/, '');
      const ext = file.name.split('.').pop()?.toUpperCase();
      const format: ImageAsset['format'] =
        ext === 'JPG' || ext === 'JPEG'
          ? 'JPG'
          : ext === 'SVG'
            ? 'SVG'
            : ext === 'WEBP'
              ? 'WEBP'
              : 'PNG';
      const created = uploadImageAsset({
        nameZh: baseName,
        nameEn: baseName,
        category: '品牌标识',
        usage: 'both',
        tags: ['本地入库', format === 'SVG' ? 'SVG 矢量' : '位图素材'],
        width: 1024,
        height: 1024,
        format,
        previewUrl: dataUrl,
      });
      setSelectedAssetId(created.id);
      setDrawerTab('eligibility');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const inspectAssetMounts = useMemo(() => {
    if (!inspectAsset) return [];
    return mounts.filter((m) => m.assetId === inspectAsset.id);
  }, [inspectAsset, mounts]);

  const handleRasterizeFromSvg = (size: number, tier: RenditionTier, label: string) => {
    if (!inspectAsset) return;
    addAssetRendition(inspectAsset.id, {
      tier,
      label,
      width: size,
      height: size,
      format: 'PNG',
      fileSizeKb: Math.round(size * 0.42),
      isPrimary: false,
      targetPipelines: size >= 1024 ? ['gen_edit', 'gen_ref'] : ['wiki', 'ui_thumb'],
      derivedFromVector: true,
    });
  };

  const handleAddRasterRendition = () => {
    if (!inspectAsset) return;
    addAssetRendition(inspectAsset.id, {
      tier: newTier,
      label: `${newSizePreset}×${newSizePreset} ${RENDITION_TIER_META[newTier].shortLabel}`,
      width: newSizePreset,
      height: newSizePreset,
      format: newFormat,
      fileSizeKb: Math.round((newSizePreset * newSizePreset) / 2200),
      isPrimary: false,
      targetPipelines:
        newTier === 'rag_embed'
          ? ['wiki']
          : newTier === 'web_thumb'
            ? ['ui_thumb']
            : ['gen_edit', 'gen_ref'],
    });
  };

  const handleRunVlmAudit = async () => {
    if (!inspectAsset) return;
    setAuditingVlm(true);
    try {
      const res = await auditAssetEligibilityWithVlm(inspectAsset.id);
      setVlmAuditResults((prev) => ({
        ...prev,
        [inspectAsset.id]: { ok: res.ok, verdict: res.verdict },
      }));
    } finally {
      setAuditingVlm(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 px-1">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <SignalLight
              status={assetPipeline.status}
              size="sm"
              showText
              label={`图片资产管理管线 · ${
                assetPipeline.status === 'connected' ? '统一存储在线' : assetPipeline.status
              }`}
            />
            <span className="text-xs font-mono text-[#8C887F]">
              {assets.length} Inodes · SVG 矢量 {stats.vectorCount} · 位图 {stats.rasterCount} ·{' '}
              {stats.totalRenditions} 尺寸变体
            </span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1B18]">
            资产准入、多尺寸规格与挂载池
          </h1>
          <p className="text-sm text-[#5F5C55] mt-1">
            精准判定百科参考 / 二创参考 / 商品编辑素材准入，统一管理同图多分辨率家族、SVG 矢量区分与局部裁剪挂载
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowStandardMatrix((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              showStandardMatrix
                ? 'bg-[#1C1B18] text-white border-[#1C1B18]'
                : 'bg-white/75 hover:bg-white text-[#1C1B18] border-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#D97757]" />
            准入与介质标准
            {showStandardMatrix ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.svg"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-[#D97757] hover:bg-[#C66343] text-white shadow-[0_6px_16px_rgba(217,119,87,0.28)] flex items-center gap-1.5 transition-all"
          >
            <Upload className="w-3.5 h-3.5" />
            上传图片入库
          </button>
        </div>
      </div>

      {/* Collapsible Eligibility Standard Matrix */}
      <AnimatePresence>
        {showStandardMatrix && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <GlassCard padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#D97757]" />
                  <h2 className="font-serif text-base font-semibold text-[#1C1B18]">
                    Lagrange 图片资产准入判定矩阵（生图二创 vs 商品构造 vs 百科留档）
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#8C887F]">
                  docs/ASSET_ELIGIBILITY_STANDARD.md
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {(
                  ['dual_full', 'dual_ref_only', 'gen_only', 'wiki_only'] as AssetRoutingClass[]
                ).map((rc) => {
                  const meta = ROUTING_CLASS_META[rc];
                  return (
                    <div
                      key={rc}
                      className={`p-3 rounded-2xl bg-gradient-to-br border ${meta.cardTintCls} space-y-1.5`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${meta.badgeCls}`}>
                          {meta.shortLabel}
                        </span>
                        <span className="font-mono text-[11px] text-[#5F5C55]">
                          {stats.routingCounts[rc]} 项
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5F5C55] leading-relaxed">
                        {meta.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
                <div className="p-3 rounded-xl bg-white/70 border border-white space-y-1">
                  <div className="font-semibold text-[#6B46C1]">1. SVG 矢量 vs 位图格式政策</div>
                  <p className="text-[#5F5C55]">
                    纯 SVG 免疫分辨率下限，可按需无损光栅化干净 Alpha 蒙版供给生图；若 SVG 内含位图则降级按位图像素校验。
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/70 border border-white space-y-1">
                  <div className="font-semibold text-[#B85B3B]">2. 生图两条子赛道：二创参考 vs 编辑构造</div>
                  <p className="text-[#5F5C55]">
                    「二创参考」仅需清晰语义与零水印；「商品编辑」细分「前景纹样 (Alpha≥80 且 ≥768px)」与「空白商品底材 (≥1024px)」。
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/70 border border-white space-y-1">
                  <div className="font-semibold text-[#246A47]">3. 同图多尺寸与非破坏性裁剪</div>
                  <p className="text-[#5F5C55]">
                    同一图的不同规格收拢在 Inode 下的 Renditions 家族中；局部裁剪直接绑定于 RAG 挂载点而不复制物理源文件。
                  </p>
                </div>
              </div>
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Two-Row Filters */}
      <div className="glass-panel rounded-2xl p-3 flex flex-col gap-2.5">
        {/* Row 1: Routing Class + Search + View Switch */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `全部 (${assets.length})` },
              { id: 'dual_full', label: `全能双属性 (${stats.routingCounts.dual_full})` },
              { id: 'dual_ref_only', label: `百科+二创 (${stats.routingCounts.dual_ref_only})` },
              { id: 'gen_only', label: `仅生图 (${stats.routingCounts.gen_only})` },
              { id: 'wiki_only', label: `仅百科 (${stats.routingCounts.wiki_only})` },
              {
                id: 'unbound',
                label: `未挂载 (${assets.filter((a) => !mounts.some((m) => m.assetId === a.id)).length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoutingFilter(tab.id as typeof routingFilter)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
                  routingFilter === tab.id
                    ? 'bg-[#1C1B18] text-white'
                    : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-[#8C887F] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索名称、ID、SHA256 或标签..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
              />
            </div>
            <div className="flex items-center bg-white/60 rounded-xl p-0.5 border border-white">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'grid' ? 'bg-[#1C1B18] text-white' : 'text-[#5F5C55]'
                }`}
                aria-label="网格视图"
              >
                <Grid2x2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'list' ? 'bg-[#1C1B18] text-white' : 'text-[#5F5C55]'
                }`}
                aria-label="列表视图"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Media Kind (SVG vs Raster) & ImageGen Track Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1C1B18]/6">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#8C887F] mr-1">介质类型:</span>
            {[
              { id: 'all', label: '全部格式' },
              { id: 'vector_svg', label: `矢量 SVG (${stats.vectorCount})` },
              { id: 'raster_alpha', label: '位图 PNG/WEBP' },
              { id: 'raster_jpg', label: '位图 JPG 底板' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMediaFilter(m.id as MediaFilter)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  mediaFilter === m.id
                    ? 'bg-[#6B46C1] text-white'
                    : 'bg-white/55 text-[#5F5C55] hover:bg-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#8C887F] mr-1">生图赛道:</span>
            {[
              { id: 'all', label: '全部生图能力' },
              { id: 'gen_ref', label: '二创参考图' },
              { id: 'foreground_motif', label: '前景纹样贴图' },
              { id: 'product_substrate', label: '商品底材载体' },
            ].map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGenCapFilter(g.id as GenCapFilter)}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  genCapFilter === g.id
                    ? 'bg-[#D97757] text-white'
                    : 'bg-white/55 text-[#5F5C55] hover:bg-white'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content + Detail Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className={inspectAsset ? 'xl:col-span-7' : 'xl:col-span-12'}>
          {filteredAssets.length === 0 ? (
            <GlassCard padding="lg" className="text-center text-xs text-[#8C887F]">
              当前筛选条件下暂无匹配资产，可尝试重置路由、介质或生图赛道筛选器。
            </GlassCard>
          ) : viewMode === 'grid' ? (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${
                inspectAsset ? 'lg:grid-cols-2' : 'lg:grid-cols-3 xl:grid-cols-4'
              } gap-4`}
            >
              {filteredAssets.map((asset) => {
                const ev = evaluationsMap.get(asset.id)!;
                const routingMeta = ROUTING_CLASS_META[ev.routingClass];
                const editMeta = EDIT_ROLE_META[ev.editMaterialRole];
                const isSelected = inspectAsset?.id === asset.id;
                const assetMounts = mounts.filter((m) => m.assetId === asset.id);
                const primaryMount = assetMounts[0];
                const isVector = asset.mediaKind === 'vector';

                return (
                  <GlassCard
                    key={asset.id}
                    interactive
                    padding="sm"
                    onClick={() => setSelectedAssetId(asset.id)}
                    className={`flex flex-col gap-2.5 ${
                      isSelected ? 'ring-2 ring-[#D97757]/60 bg-white/90' : ''
                    }`}
                  >
                    <div className="aspect-square rounded-xl overflow-hidden bg-[#F3EFE6] relative">
                      <img
                        src={asset.previewUrl}
                        alt={asset.nameZh}
                        className="w-full h-full object-cover"
                      />
                      {/* Top-left Routing Class */}
                      <span
                        className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md bg-white/88 ${routingMeta.badgeCls}`}
                      >
                        {routingMeta.shortLabel}
                      </span>
                      {/* Top-right SVG vs Raster Distinction */}
                      <span
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold backdrop-blur-md ${
                          isVector
                            ? 'bg-[#6B46C1] text-white'
                            : 'bg-[#1C1B18]/78 text-white'
                        }`}
                      >
                        {isVector ? 'SVG 矢量' : `${asset.format} 位图`}
                      </span>
                      {/* Bottom-right Multi-size Rendition Pill */}
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/88 text-[#1C1B18] border border-white shadow-xs">
                        {isVector ? `∞ 矢量` : `${ev.effectiveWidth}px`} · {asset.renditions.length} 尺寸
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#1C1B18] truncate">
                          {asset.nameZh}
                        </h3>
                        <span className="text-[10px] font-mono text-[#8C887F] shrink-0">
                          {asset.id}
                        </span>
                      </div>

                      {/* Capabilities row */}
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        {ev.eligibleWiki && (
                          <span className="px-1.5 py-0.5 rounded bg-[#2F855A]/12 text-[#246A47] text-[9.5px] font-medium">
                            百科
                          </span>
                        )}
                        {ev.eligibleGenReference && (
                          <span className="px-1.5 py-0.5 rounded bg-[#4C7A94]/12 text-[#2E5972] text-[9.5px] font-medium">
                            二创参考
                          </span>
                        )}
                        {ev.eligibleGenEdit && (
                          <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium ${editMeta.badgeCls}`}>
                            {editMeta.shortLabel}
                          </span>
                        )}
                      </div>

                      <div className="text-[10.5px] font-mono text-[#5F5C55] mt-1.5 truncate">
                        {primaryMount
                          ? `${primaryMount.cropRegion ? '✂ ' : ''}${primaryMount.mountType}: ${primaryMount.mountPath}`
                          : `未挂载 · 生图引用 ${asset.genReferenceCount}`}
                      </div>
                    </div>

                    <div
                      className="pt-1 mt-auto grid grid-cols-2 gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openCropModal(asset.id)}
                        className="py-1.5 px-2 rounded-xl bg-white/85 hover:bg-white text-[#1C1B18] border border-[#1C1B18]/10 text-[11px] font-medium flex items-center justify-center gap-1 transition-colors"
                      >
                        <Scissors className="w-3 h-3 text-[#D97757]" />
                        裁剪挂载
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateDocModal([asset.id])}
                        className="py-1.5 px-2 rounded-xl bg-[#D97757]/12 hover:bg-[#D97757] text-[#C66343] hover:text-white text-[11px] font-medium flex items-center justify-center gap-1 transition-colors"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        新建 Doc
                      </button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          ) : (
            <GlassCard padding="sm" className="divide-y divide-[#1C1B18]/6">
              {filteredAssets.map((asset) => {
                const ev = evaluationsMap.get(asset.id)!;
                const routingMeta = ROUTING_CLASS_META[ev.routingClass];
                const assetMounts = mounts.filter((m) => m.assetId === asset.id);
                return (
                  <div
                    key={asset.id}
                    onClick={() => setSelectedAssetId(asset.id)}
                    className="p-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/60 rounded-xl cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={asset.previewUrl}
                        alt={asset.nameZh}
                        className="w-12 h-12 rounded-xl object-cover bg-[#F3EFE6] shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#1C1B18] truncate">
                            {asset.nameZh}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold ${
                              asset.mediaKind === 'vector'
                                ? 'bg-[#6B46C1]/14 text-[#553C9A]'
                                : 'bg-[#1C1B18]/8 text-[#5F5C55]'
                            }`}
                          >
                            {asset.mediaKind === 'vector' ? 'SVG 矢量' : asset.format}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#8C887F] truncate mt-0.5">
                          {asset.id} · {asset.renditions.length} 尺寸 · 挂载 {assetMounts.length} · 最高{' '}
                          {ev.effectiveWidth}×{ev.effectiveHeight}
                        </div>
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${routingMeta.badgeCls}`}
                      >
                        {routingMeta.shortLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => openCropModal(asset.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-white text-[#1C1B18] border border-[#1C1B18]/10 text-[11px] font-medium flex items-center gap-1"
                      >
                        <Scissors className="w-3 h-3 text-[#D97757]" />
                        裁剪
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateDocModal([asset.id])}
                        className="px-2.5 py-1.5 rounded-xl bg-[#D97757] text-white text-[11px] font-medium"
                      >
                        新建 Doc
                      </button>
                    </div>
                  </div>
                );
              })}
            </GlassCard>
          )}
        </div>

        {/* Sticky Detail Drawer */}
        <AnimatePresence>
          {inspectAsset && inspectEvaluation && (
            <motion.div
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              className="xl:col-span-5"
            >
              <GlassCard padding="lg" className="sticky top-20 flex flex-col gap-4">
                {/* Drawer Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#8C887F]">
                      <span>{inspectAsset.id}</span>
                      <span>·</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          inspectAsset.mediaKind === 'vector'
                            ? 'bg-[#6B46C1]/15 text-[#553C9A]'
                            : 'bg-[#1C1B18]/8 text-[#1C1B18]'
                        }`}
                      >
                        {inspectAsset.mediaKind === 'vector'
                          ? 'SVG 矢量图 (无损缩放)'
                          : `${inspectAsset.format} 位图`}
                      </span>
                    </div>
                    <h2 className="font-serif text-xl font-semibold text-[#1C1B18] mt-0.5 truncate">
                      {inspectAsset.nameZh}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedAssetId(null)}
                    className="p-1.5 rounded-xl text-[#8C887F] hover:text-[#1C1B18] hover:bg-white/60"
                    aria-label="关闭详情"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Compact Top Preview + Dual CTA */}
                <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/65 border border-white">
                  <div className="w-24 h-24 rounded-xl overflow-hidden bg-[#F3EFE6] border border-[#1C1B18]/8 shrink-0">
                    <img
                      src={inspectAsset.previewUrl}
                      alt={inspectAsset.nameZh}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="text-[11px] text-[#5F5C55] truncate">
                      EN: <span className="font-medium text-[#1C1B18]">{inspectAsset.nameEn}</span>
                    </div>
                    <div className="text-[10.5px] font-mono text-[#8C887F] truncate">
                      sha256:{inspectAsset.sha256.slice(0, 16)}...
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCropModal(inspectAsset.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#1C1B18] hover:bg-[#34322C] text-white text-[11px] font-medium flex items-center gap-1"
                      >
                        <Scissors className="w-3 h-3 text-[#D97757]" />
                        裁剪挂载至 Doc
                      </button>
                      <button
                        type="button"
                        onClick={() => openCreateDocModal([inspectAsset.id])}
                        className="px-2.5 py-1.5 rounded-xl bg-[#D97757] hover:bg-[#C66343] text-white text-[11px] font-medium flex items-center gap-1"
                      >
                        <FilePlus2 className="w-3 h-3" />
                        新建 Doc
                      </button>
                    </div>
                  </div>
                </div>

                {/* Drawer Tabs */}
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#1C1B18]/6">
                  {[
                    { id: 'eligibility', label: '准入评估', icon: ShieldCheck },
                    {
                      id: 'renditions',
                      label: `多尺寸 (${inspectAsset.renditions.length})`,
                      icon: Layers,
                    },
                    {
                      id: 'mounts',
                      label: `挂载 (${inspectAssetMounts.length})`,
                      icon: HardDrive,
                    },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDrawerTab(tab.id as DrawerTab)}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                          drawerTab === tab.id
                            ? 'bg-white text-[#1C1B18] shadow-xs'
                            : 'text-[#5F5C55] hover:text-[#1C1B18]'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: ELIGIBILITY STANDARD */}
                {drawerTab === 'eligibility' && (
                  <div className="flex flex-col gap-3">
                    {/* Verdict Banner */}
                    <div
                      className={`p-3 rounded-2xl bg-gradient-to-br border ${
                        ROUTING_CLASS_META[inspectEvaluation.routingClass].cardTintCls
                      } space-y-2`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            ROUTING_CLASS_META[inspectEvaluation.routingClass].badgeCls
                          }`}
                        >
                          {ROUTING_CLASS_META[inspectEvaluation.routingClass].label}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#1C1B18]">
                          准入分 {inspectEvaluation.overallScore}/100
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5F5C55] leading-relaxed">
                        {inspectEvaluation.rationale}
                      </p>
                    </div>

                    {/* 3 Pipeline Role Status Cards */}
                    <div className="grid grid-cols-3 gap-2 text-[10.5px]">
                      <div className="p-2 rounded-xl bg-white/75 border border-white">
                        <div className="text-[#8C887F] flex items-center gap-1">
                          <BookOpen className="w-3 h-3 text-[#2F855A]" />
                          Wiki 百科
                        </div>
                        <div
                          className={`font-semibold mt-0.5 ${
                            inspectEvaluation.eligibleWiki ? 'text-[#246A47]' : 'text-[#8C887F]'
                          }`}
                        >
                          {inspectEvaluation.eligibleWiki ? '✅ 允许归档' : '⛔ 非百科主体'}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-white/75 border border-white">
                        <div className="text-[#8C887F] flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#4C7A94]" />
                          二创参考图
                        </div>
                        <div
                          className={`font-semibold mt-0.5 ${
                            inspectEvaluation.eligibleGenReference
                              ? 'text-[#2E5972]'
                              : 'text-[#B33D2B]'
                          }`}
                        >
                          {inspectEvaluation.eligibleGenReference ? '✅ 允许参考' : '⛔ 已拦截'}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-white/75 border border-white">
                        <div className="text-[#8C887F] flex items-center gap-1">
                          <Layers className="w-3 h-3 text-[#D97757]" />
                          商品构造素材
                        </div>
                        <div
                          className={`font-semibold mt-0.5 truncate ${
                            inspectEvaluation.eligibleGenEdit
                              ? 'text-[#B85B3B]'
                              : 'text-[#8C887F]'
                          }`}
                        >
                          {EDIT_ROLE_META[inspectEvaluation.editMaterialRole].shortLabel}
                        </div>
                      </div>
                    </div>

                    {/* 6 Gate Checks */}
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-[#1C1B18]">
                        6 维门禁判定明细
                      </div>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {inspectEvaluation.gateChecks.map((g) => (
                          <div
                            key={g.id}
                            className="p-2 rounded-xl bg-white/70 border border-white flex items-start gap-2 text-[11px]"
                          >
                            {g.severity === 'pass' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#2F855A] shrink-0 mt-0.5" />
                            ) : g.severity === 'warn' ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#C07A28] shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-[#C54B38] shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-[#1C1B18]">{g.label}</div>
                              <div className="text-[10.5px] text-[#5F5C55]">{g.detail}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Interactive Quality Controls & Manual Override */}
                    <div className="p-3 rounded-2xl glass-inset space-y-2.5 text-[11px]">
                      <div className="font-semibold text-[#1C1B18] flex items-center justify-between">
                        <span>质量标记调校与人工覆写</span>
                        {inspectAsset.eligibilityOverride && (
                          <button
                            type="button"
                            onClick={() => setAssetEligibilityOverride(inspectAsset.id, undefined)}
                            className="text-[10px] text-[#D97757] underline"
                          >
                            恢复自动判定
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateAssetQualityProfile(inspectAsset.id, {
                              hasWatermarkOrOverlay:
                                !inspectAsset.qualityProfile.hasWatermarkOrOverlay,
                            })
                          }
                          className={`px-2 py-1 rounded-lg border text-[10.5px] ${
                            inspectAsset.qualityProfile.hasWatermarkOrOverlay
                              ? 'bg-[#C54B38]/14 text-[#B33D2B] border-[#C54B38]/30'
                              : 'bg-white text-[#5F5C55] border-[#1C1B18]/10'
                          }`}
                        >
                          {inspectAsset.qualityProfile.hasWatermarkOrOverlay
                            ? '✓ 含水印/取证角标'
                            : '标记无水印'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAssetQualityProfile(inspectAsset.id, {
                              hasWikiEntityValue:
                                !inspectAsset.qualityProfile.hasWikiEntityValue,
                            })
                          }
                          className={`px-2 py-1 rounded-lg border text-[10.5px] ${
                            inspectAsset.qualityProfile.hasWikiEntityValue
                              ? 'bg-[#2F855A]/14 text-[#246A47] border-[#2F855A]/30'
                              : 'bg-white text-[#5F5C55] border-[#1C1B18]/10'
                          }`}
                        >
                          {inspectAsset.qualityProfile.hasWikiEntityValue
                            ? '✓ 具 Wiki 实体价值'
                            : '仅通用/风格图'}
                        </button>
                        <select
                          value={inspectAsset.qualityProfile.subjectIsolation}
                          onChange={(e) =>
                            updateAssetQualityProfile(inspectAsset.id, {
                              subjectIsolation: e.target.value as SubjectIsolation,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-white border border-[#1C1B18]/10 text-[10.5px] text-[#1C1B18]"
                        >
                          <option value="single_clean">单主体洁净构图</option>
                          <option value="blank_substrate">空白商品底材载体</option>
                          <option value="multi_object">多主体元素并列</option>
                          <option value="complex_scene">复杂场景/实拍拼图</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[#5F5C55] shrink-0">人工覆写路由:</span>
                        <select
                          value={inspectAsset.eligibilityOverride ?? ''}
                          onChange={(e) =>
                            setAssetEligibilityOverride(
                              inspectAsset.id,
                              (e.target.value || undefined) as AssetRoutingClass | undefined
                            )
                          }
                          className="flex-1 px-2 py-1 rounded-lg bg-white border border-[#1C1B18]/10 text-[10.5px] text-[#1C1B18]"
                        >
                          <option value="">自动门禁判定 ({ROUTING_CLASS_META[inspectEvaluation.routingClass].shortLabel})</option>
                          <option value="dual_full">强制设为：全能双属性</option>
                          <option value="dual_ref_only">强制设为：百科 + 二创参考</option>
                          <option value="gen_only">强制设为：仅生图素材</option>
                          <option value="wiki_only">强制设为：仅百科参考</option>
                        </select>
                      </div>
                    </div>

                    {/* Deployed Flash-Next Audit Button */}
                    <button
                      type="button"
                      disabled={auditingVlm}
                      onClick={handleRunVlmAudit}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-white/95 border border-[#D97757]/35 text-[#C66343] text-xs font-medium flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      {auditingVlm
                        ? '复核中...'
                        : `调用 ${vlmModel?.name ?? 'Qwen3.8-Flash-Next'} 封闭复核准入`}
                    </button>

                    {vlmAuditResults[inspectAsset.id] && (
                      <div
                        className={`p-2.5 rounded-xl text-[11px] leading-relaxed ${
                          vlmAuditResults[inspectAsset.id].ok
                            ? 'bg-[#2F855A]/10 text-[#246A47] border border-[#2F855A]/20'
                            : 'bg-[#C54B38]/10 text-[#B33D2B] border border-[#C54B38]/20'
                        }`}
                      >
                        {vlmAuditResults[inspectAsset.id].verdict}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: MULTI-SIZE RENDITIONS & SVG VS RASTER */}
                {drawerTab === 'renditions' && (
                  <div className="flex flex-col gap-3.5">
                    {inspectAsset.mediaKind === 'vector' ? (
                      <div className="p-3 rounded-2xl bg-[#6B46C1]/8 border border-[#6B46C1]/20 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#553C9A] flex items-center gap-1.5">
                            <Info className="w-3.5 h-3.5" />
                            SVG 矢量技术档案（免疫像素门禁）
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#6B46C1] text-white font-mono text-[10px]">
                            {inspectAsset.svgMeta?.hasEmbeddedRaster ? '混合 SVG' : '纯矢量路径'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-mono">
                          <div className="p-1.5 rounded-lg bg-white/80">
                            <div className="text-[#8C887F]">viewBox</div>
                            <div className="text-[#1C1B18]">{inspectAsset.svgMeta?.viewBox ?? '0 0 320 320'}</div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-white/80">
                            <div className="text-[#8C887F]">路径数量</div>
                            <div className="text-[#1C1B18]">{inspectAsset.svgMeta?.pathCount ?? 8} paths</div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-white/80">
                            <div className="text-[#8C887F]">Alpha 光栅化</div>
                            <div className="text-[#246A47]">无损透明</div>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10.5px] text-[#553C9A] font-medium mb-1.5">
                            按目标管线分辨率一键光栅化派生透明 PNG：
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRasterizeFromSvg(512, 'rag_embed', '512 RAG 光栅检索版')
                              }
                              className="py-1.5 px-2 rounded-xl bg-white hover:bg-[#6B46C1] hover:text-white text-[#553C9A] text-[10.5px] font-medium border border-[#6B46C1]/25 transition-colors"
                            >
                              + 512px RAG
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRasterizeFromSvg(1024, 'gen_edit', '1024 生图编辑 PNG')
                              }
                              className="py-1.5 px-2 rounded-xl bg-white hover:bg-[#6B46C1] hover:text-white text-[#553C9A] text-[10.5px] font-medium border border-[#6B46C1]/25 transition-colors"
                            >
                              + 1024px 编辑
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRasterizeFromSvg(2048, 'master', '2048 超清透明母版')
                              }
                              className="py-1.5 px-2 rounded-xl bg-white hover:bg-[#6B46C1] hover:text-white text-[#553C9A] text-[10.5px] font-medium border border-[#6B46C1]/25 transition-colors"
                            >
                              + 2048px 母版
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-2xl glass-inset space-y-2.5 text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#1C1B18]">
                            同图新尺寸规格登记 (Raster Inode 共享)
                          </span>
                          <span className="font-mono text-[10px] text-[#8C887F]">
                            {inspectAsset.format} · Alpha {inspectAsset.qualityProfile.alphaCleanliness}/100
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            value={newSizePreset}
                            onChange={(e) => setNewSizePreset(Number(e.target.value))}
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#1C1B18]/10 text-[11px]"
                          >
                            <option value={2048}>2048×2048</option>
                            <option value={1200}>1200×1200</option>
                            <option value={1024}>1024×1024</option>
                            <option value={512}>512×512</option>
                            <option value={256}>256×256</option>
                          </select>
                          <select
                            value={newFormat}
                            onChange={(e) =>
                              setNewFormat(e.target.value as 'PNG' | 'JPG' | 'WEBP')
                            }
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#1C1B18]/10 text-[11px]"
                          >
                            <option value="PNG">PNG</option>
                            <option value="JPG">JPG</option>
                            <option value="WEBP">WEBP</option>
                          </select>
                          <select
                            value={newTier}
                            onChange={(e) => setNewTier(e.target.value as RenditionTier)}
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#1C1B18]/10 text-[11px]"
                          >
                            <option value="master">超清母版</option>
                            <option value="gen_edit">生图编辑</option>
                            <option value="rag_embed">RAG 切片</option>
                            <option value="web_thumb">缩略图</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddRasterRendition}
                          className="w-full py-1.5 rounded-xl bg-[#1C1B18] hover:bg-[#34322C] text-white text-[11px] font-medium flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          添加至同图多尺寸家族
                        </button>
                      </div>
                    )}

                    {/* Renditions List */}
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {inspectAsset.renditions.map((r) => {
                        const tierMeta = RENDITION_TIER_META[r.tier];
                        return (
                          <div
                            key={r.id}
                            className="p-2.5 rounded-2xl bg-white/80 border border-white flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-medium ${tierMeta.badgeCls}`}>
                                  {tierMeta.shortLabel}
                                </span>
                                <span className="font-semibold text-[#1C1B18] truncate">
                                  {r.label}
                                </span>
                                {r.derivedFromVector && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#6B46C1]/12 text-[#553C9A] text-[9px] font-mono">
                                    Vector 派生
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-[#8C887F] mt-0.5">
                                {r.width}×{r.height} {r.format} · {r.fileSizeKb} KB · sha:{r.sha256Short}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPrimaryRendition(inspectAsset.id, r.id)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-medium ${
                                  r.isPrimary
                                    ? 'bg-[#2F855A] text-white'
                                    : 'bg-white border border-[#1C1B18]/10 text-[#5F5C55] hover:text-[#1C1B18]'
                                }`}
                              >
                                {r.isPrimary ? '主规格' : '设为主规格'}
                              </button>
                              {!r.isPrimary && (
                                <button
                                  type="button"
                                  onClick={() => removeAssetRendition(inspectAsset.id, r.id)}
                                  className="p-1.5 rounded-lg text-[#8C887F] hover:text-[#C54B38] hover:bg-[#C54B38]/10"
                                  title="移除此规格"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 3: FILESYSTEM MOUNTS & CROPS + GEN SAMPLES */}
                {drawerTab === 'mounts' && (
                  <div className="flex flex-col gap-3.5">
                    <div>
                      <div className="text-xs font-medium text-[#1C1B18] mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-[#2F855A]" />
                          文件系统挂载与局部裁剪点 ({inspectAssetMounts.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => openCropModal(inspectAsset.id)}
                          className="text-[11px] text-[#D97757] hover:underline font-medium"
                        >
                          + 新增裁剪挂载
                        </button>
                      </div>
                      {inspectAssetMounts.length === 0 ? (
                        <div className="p-3 rounded-xl bg-white/55 text-[11px] text-[#8C887F] text-center">
                          尚未挂载至任何 /wiki 或 /templates 路径
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-1">
                          {inspectAssetMounts.map((m) => {
                            const doc = docs.find((d) => d.id === m.targetDocId);
                            return (
                              <div
                                key={m.id}
                                className="p-2.5 rounded-xl bg-white/80 border border-white flex items-center gap-2.5"
                              >
                                <CroppedAssetPreview
                                  src={inspectAsset.previewUrl}
                                  alt={inspectAsset.nameZh}
                                  cropRegion={m.cropRegion}
                                  showCropBadge={Boolean(m.cropRegion)}
                                  onClick={() => openDocInStudio(m.targetDocId)}
                                  className="w-12 h-12 rounded-lg shrink-0 border border-[#1C1B18]/8"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openDocInStudio(m.targetDocId)}
                                      className="truncate text-xs font-medium text-[#1C1B18] hover:text-[#D97757]"
                                    >
                                      {doc?.title ?? m.targetDocId}
                                    </button>
                                    <span className="px-1.5 py-0.5 rounded bg-[#2F855A]/12 text-[#246A47] text-[9.5px] font-mono shrink-0">
                                      {m.mountType}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono text-[#8C887F] truncate">
                                    {m.cropLabel ? `✂ ${m.cropLabel} · ` : ''}
                                    {m.mountPath}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCropModal(inspectAsset.id, {
                                      presetDocId: m.targetDocId,
                                      editMountId: m.id,
                                    })
                                  }
                                  className="p-1.5 rounded-lg bg-white hover:bg-[#D97757]/12 text-[#5F5C55] hover:text-[#D97757] border border-[#1C1B18]/8 shrink-0"
                                  title="调整局部裁剪区域"
                                >
                                  <Scissors className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-xs font-medium text-[#1C1B18] mb-1.5 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#C07A28]" />
                        生图产出引用样本 (
                        {samples.filter((s) => s.sourceAssetId === inspectAsset.id).length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {samples
                          .filter((s) => s.sourceAssetId === inspectAsset.id)
                          .map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => inspectSampleInAudit(s.id)}
                              className="px-2 py-1 rounded-lg bg-white/80 text-[10.5px] font-mono text-[#1C1B18] hover:text-[#D97757] border border-white"
                            >
                              {s.id}
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                )}
              </GlassCard>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
