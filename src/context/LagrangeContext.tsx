import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  INITIAL_ASSETS,
  INITIAL_AUDIT_SAMPLES,
  INITIAL_DOCS,
  INITIAL_EVENTS,
  INITIAL_MODELS,
  INITIAL_MOUNTS,
  INITIAL_PIPELINES,
  INITIAL_RAG_MODEL_BINDINGS,
  INITIAL_THROUGHPUT,
} from '../data/seedData';
import {
  deriveUsageFromRoutingClass,
  evaluateAssetEligibility,
} from '../services/assetEligibility';
import {
  probeModelRuntime,
  probePipelineHealth,
  runDocIntelligenceSummary,
  runEligibilityVlmAudit,
  runLocalAlignmentBreakdown,
  runVlmMountVerify,
  syncBindAssetToDoc,
  syncCreateDocFromImage,
  syncSubmitAuditVerdict,
  type DocIntelligenceSummaryResult,
} from '../services/pipelineAdapter';
import type {
  ActivityEvent,
  AssetMount,
  AssetQualityProfile,
  AssetRendition,
  AssetRoutingClass,
  AssetUsage,
  AssetsAuditSubTab,
  AuditStatus,
  CropRegion,
  DocNamespace,
  DocPriority,
  DocReviewState,
  GenAuditSample,
  ImageAsset,
  InfraSubTab,
  ModelRuntime,
  ModelRuntimeStatus,
  MountConfirmState,
  MountRole,
  MountType,
  NavTab,
  PipelineEndpointConfig,
  PipelineId,
  ProbeResult,
  RagDoc,
  RagModelBindings,
  RagSubTab,
  SignalStatus,
  ThroughputPoint,
  ToastItem,
} from '../types/lagrange';

const STORAGE_KEY = 'lagrange_console_state_v4';

interface PersistedState {
  pipelines: PipelineEndpointConfig[];
  assets: ImageAsset[];
  docs: RagDoc[];
  mounts: AssetMount[];
  samples: GenAuditSample[];
  models: ModelRuntime[];
  ragModelBindings: RagModelBindings;
  events: ActivityEvent[];
}

interface CreateDocPayload {
  id: string;
  namespace: DocNamespace;
  title: string;
  domain: string;
  priority: DocPriority;
  summary: string;
  bodyMarkdown?: string;
  rules: string[];
  aliases: string[];
  assetIds: string[];
  primaryAssetId: string | null;
}

interface UploadAssetPayload {
  nameZh: string;
  nameEn: string;
  category: string;
  usage: AssetUsage;
  tags: string[];
  width: number;
  height: number;
  format: 'PNG' | 'JPG' | 'SVG' | 'WEBP';
  previewUrl: string;
}

interface CropModalState {
  open: boolean;
  assetId: string | null;
  presetDocId?: string;
  editMountId?: string;
}

interface MountOptions {
  cropRegion?: CropRegion;
  cropLabel?: string;
  renditionId?: string;
  editMountId?: string;
}

interface LagrangeContextValue {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  ragSubTab: RagSubTab;
  setRagSubTab: (tab: RagSubTab) => void;
  ragNamespace: DocNamespace;
  setRagNamespace: (ns: DocNamespace) => void;
  assetsAuditTab: AssetsAuditSubTab;
  setAssetsAuditTab: (tab: AssetsAuditSubTab) => void;
  infraTab: InfraSubTab;
  setInfraTab: (tab: InfraSubTab) => void;

  pipelines: PipelineEndpointConfig[];
  assets: ImageAsset[];
  docs: RagDoc[];
  mounts: AssetMount[];
  samples: GenAuditSample[];
  models: ModelRuntime[];
  ragModelBindings: RagModelBindings;
  events: ActivityEvent[];
  throughput: ThroughputPoint[];
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;

  selectedDocId: string;
  setSelectedDocId: (id: string) => void;
  selectedSampleId: string;
  setSelectedSampleId: (id: string) => void;
  selectedAssetId: string | null;
  setSelectedAssetId: (id: string | null) => void;

  // Cross-view & cross-namespace contextual navigation
  openDocInStudio: (docId: string, subTab?: RagSubTab) => void;
  inspectAssetInHub: (assetId: string) => void;
  inspectSampleInAudit: (sampleId: string) => void;

  createDocModalOpen: boolean;
  createDocPresetAssetIds: string[];
  openCreateDocModal: (presetAssetIds?: string[]) => void;
  closeCreateDocModal: () => void;

  // Crop-for-Doc Modal
  cropModalState: CropModalState;
  openCropModal: (
    assetId: string,
    options?: { presetDocId?: string; editMountId?: string }
  ) => void;
  closeCropModal: () => void;

  // Pipeline controls
  updatePipelineConfig: (id: PipelineId, patch: Partial<PipelineEndpointConfig>) => void;
  setPipelineStatus: (id: PipelineId, status: SignalStatus) => void;
  pingPipeline: (id: PipelineId) => Promise<ProbeResult>;
  pingAllPipelines: () => Promise<void>;
  isPingingAll: boolean;

  // Asset Hub, Rendition & Eligibility actions
  uploadImageAsset: (payload: UploadAssetPayload) => ImageAsset;
  updateAssetUsage: (assetId: string, usage: AssetUsage) => void;
  addAssetRendition: (
    assetId: string,
    rendition: Omit<AssetRendition, 'id' | 'sha256Short' | 'createdAt'>
  ) => void;
  setPrimaryRendition: (assetId: string, renditionId: string) => void;
  removeAssetRendition: (assetId: string, renditionId: string) => void;
  updateAssetQualityProfile: (assetId: string, patch: Partial<AssetQualityProfile>) => void;
  setAssetEligibilityOverride: (
    assetId: string,
    override: AssetRoutingClass | undefined
  ) => void;
  auditAssetEligibilityWithVlm: (assetId: string) => Promise<{
    ok: boolean;
    verdict: string;
    recommendedRouting: AssetRoutingClass;
  }>;

  // Filesystem Mount & RAG Studio actions
  mountAssetToDoc: (
    assetId: string,
    docId: string,
    mountType: MountType,
    role: MountRole,
    confirmState?: MountConfirmState,
    options?: MountOptions
  ) => Promise<void>;
  confirmAssetMount: (mountId: string) => Promise<void>;
  unmountAsset: (mountId: string) => Promise<void>;
  markDocReviewState: (docId: string, state: DocReviewState) => void;
  linkDocsBidirectional: (docAId: string, docBId: string) => void;
  verifyMountWithDeployedVlm: (docId: string, assetId: string) => Promise<{
    ok: boolean;
    vlmScore: number;
    verdict: string;
    recommendedMountType: MountType;
  }>;
  summarizeDocWithModel: (docId: string) => Promise<DocIntelligenceSummaryResult>;
  createDocFromImages: (payload: CreateDocPayload) => Promise<RagDoc>;

  // Legacy aliases kept for compatibility
  bindAssetToDoc: (docId: string, assetId: string, makePrimary?: boolean) => Promise<void>;
  unbindAssetFromDoc: (docId: string, assetId: string) => Promise<void>;
  setDocPrimaryAsset: (docId: string, assetId: string) => Promise<void>;

  // Gen Audit actions
  submitAuditVerdict: (
    sampleId: string,
    status: AuditStatus,
    defectTags: string[],
    auditorNote: string
  ) => Promise<void>;

  // Model runtime & RAG bindings
  pingModel: (modelId: string) => Promise<void>;
  setModelStatus: (modelId: string, status: ModelRuntimeStatus) => void;
  updateRagModelBindings: (patch: Partial<RagModelBindings>) => void;

  // State reset
  resetWorkspaceData: () => void;
}

const LagrangeContext = createContext<LagrangeContextValue | null>(null);

function nowTimeStr(): string {
  return new Date().toTimeString().slice(0, 8);
}

function nowDateTimeStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function loadInitialState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        Array.isArray(parsed.pipelines) &&
        Array.isArray(parsed.assets) &&
        Array.isArray(parsed.docs) &&
        Array.isArray(parsed.mounts) &&
        Array.isArray(parsed.samples) &&
        Array.isArray(parsed.models)
      ) {
        return {
          pipelines: parsed.pipelines,
          assets: parsed.assets,
          docs: parsed.docs,
          mounts: parsed.mounts,
          samples: parsed.samples,
          models: parsed.models,
          ragModelBindings: parsed.ragModelBindings ?? INITIAL_RAG_MODEL_BINDINGS,
          events: Array.isArray(parsed.events) ? parsed.events : INITIAL_EVENTS,
        };
      }
    }
  } catch {
    // Fallback to seed data
  }
  return {
    pipelines: INITIAL_PIPELINES,
    assets: INITIAL_ASSETS,
    docs: INITIAL_DOCS,
    mounts: INITIAL_MOUNTS,
    samples: INITIAL_AUDIT_SAMPLES,
    models: INITIAL_MODELS,
    ragModelBindings: INITIAL_RAG_MODEL_BINDINGS,
    events: INITIAL_EVENTS,
  };
}

export const LagrangeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadInitialState(), []);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [ragSubTab, setRagSubTab] = useState<RagSubTab>('review');
  const [ragNamespace, setRagNamespace] = useState<DocNamespace>('wiki');
  const [assetsAuditTab, setAssetsAuditTab] = useState<AssetsAuditSubTab>('assets');
  const [infraTab, setInfraTab] = useState<InfraSubTab>('models');

  const [pipelines, setPipelines] = useState<PipelineEndpointConfig[]>(initial.pipelines);
  const [assets, setAssets] = useState<ImageAsset[]>(initial.assets);
  const [docs, setDocs] = useState<RagDoc[]>(initial.docs);
  const [mounts, setMounts] = useState<AssetMount[]>(initial.mounts);
  const [samples, setSamples] = useState<GenAuditSample[]>(initial.samples);
  const [models, setModels] = useState<ModelRuntime[]>(initial.models);
  const [ragModelBindings, setRagModelBindings] = useState<RagModelBindings>(
    initial.ragModelBindings
  );
  const [events, setEvents] = useState<ActivityEvent[]>(initial.events);
  const [throughput] = useState<ThroughputPoint[]>(INITIAL_THROUGHPUT);

  const [selectedDocId, setSelectedDocId] = useState<string>(
    initial.docs[3]?.id ?? initial.docs[0]?.id ?? ''
  );
  const [selectedSampleId, setSelectedSampleId] = useState<string>(
    initial.samples[0]?.id ?? ''
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  const [createDocModalOpen, setCreateDocModalOpen] = useState(false);
  const [createDocPresetAssetIds, setCreateDocPresetAssetIds] = useState<string[]>([]);
  const [cropModalState, setCropModalState] = useState<CropModalState>({
    open: false,
    assetId: null,
  });
  const [isPingingAll, setIsPingingAll] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        pipelines,
        assets,
        docs,
        mounts,
        samples,
        models,
        ragModelBindings,
        events: events.slice(0, 24),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [pipelines, assets, docs, mounts, samples, models, ragModelBindings, events]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismissToast(id), 3600);
    },
    [dismissToast]
  );

  const appendEvent = useCallback(
    (event: Omit<ActivityEvent, 'id' | 'timestamp'>) => {
      const entry: ActivityEvent = {
        ...event,
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimeStr(),
      };
      setEvents((prev) => [entry, ...prev].slice(0, 24));
    },
    []
  );

  const openDocInStudio = useCallback(
    (docId: string, subTab: RagSubTab = 'review') => {
      const target = docs.find((d) => d.id === docId);
      if (target) {
        setRagNamespace(target.namespace);
      }
      setSelectedDocId(docId);
      setRagSubTab(subTab);
      setActiveTab('rag-studio');
    },
    [docs]
  );

  const inspectAssetInHub = useCallback((assetId: string) => {
    setSelectedAssetId(assetId);
    setAssetsAuditTab('assets');
    setActiveTab('assets-audit');
  }, []);

  const inspectSampleInAudit = useCallback((sampleId: string) => {
    setSelectedSampleId(sampleId);
    setAssetsAuditTab('audit');
    setActiveTab('assets-audit');
  }, []);

  const openCreateDocModal = useCallback((presetAssetIds: string[] = []) => {
    setCreateDocPresetAssetIds(presetAssetIds);
    setCreateDocModalOpen(true);
  }, []);

  const closeCreateDocModal = useCallback(() => {
    setCreateDocModalOpen(false);
  }, []);

  const openCropModal = useCallback(
    (assetId: string, options?: { presetDocId?: string; editMountId?: string }) => {
      setCropModalState({
        open: true,
        assetId,
        presetDocId: options?.presetDocId,
        editMountId: options?.editMountId,
      });
    },
    []
  );

  const closeCropModal = useCallback(() => {
    setCropModalState({ open: false, assetId: null });
  }, []);

  const updatePipelineConfig = useCallback(
    (id: PipelineId, patch: Partial<PipelineEndpointConfig>) => {
      setPipelines((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    },
    []
  );

  const setPipelineStatus = useCallback(
    (id: PipelineId, status: SignalStatus) => {
      setPipelines((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status,
                latencyMs:
                  status === 'disconnected'
                    ? null
                    : status === 'degraded'
                      ? Math.max(p.latencyMs ?? 120, 118)
                      : Math.min(p.latencyMs ?? 28, 48),
                lastCheckedAt: nowTimeStr(),
              }
            : p
        )
      );
      const targetName = pipelines.find((p) => p.id === id)?.name ?? id;
      const statusLabel =
        status === 'connected'
          ? '已接入'
          : status === 'degraded'
            ? '降级延迟'
            : status === 'syncing'
              ? '同步中'
              : '已断开';
      appendEvent({
        pipeline: id,
        title: `${targetName}信号灯切换为「${statusLabel}」`,
        detail: '拓扑流光与工作台连接指示器已实时同步。',
        tone:
          status === 'connected'
            ? 'success'
            : status === 'disconnected'
              ? 'danger'
              : 'warning',
      });
    },
    [appendEvent, pipelines]
  );

  const pingPipeline = useCallback(
    async (id: PipelineId): Promise<ProbeResult> => {
      const current = pipelines.find((p) => p.id === id);
      if (!current) {
        return { ok: false, status: 'disconnected', latencyMs: null, message: '未找到管线' };
      }
      setPipelines((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status: 'syncing' } : p))
      );
      const res = await probePipelineHealth(current);
      setPipelines((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status: res.status,
                latencyMs: res.latencyMs,
                lastCheckedAt: nowTimeStr(),
              }
            : p
        )
      );
      return res;
    },
    [pipelines]
  );

  const pingAllPipelines = useCallback(async () => {
    setIsPingingAll(true);
    try {
      const results = await Promise.all(pipelines.map((p) => pingPipeline(p.id)));
      const okCount = results.filter((r) => r.ok).length;
      pushToast({
        title: `全量管线探测完成 (${okCount}/${pipelines.length} 响应正常)`,
        description: '各管线信号灯与实时延迟已更新。',
        tone: okCount === pipelines.length ? 'success' : 'warning',
      });
    } finally {
      setIsPingingAll(false);
    }
  }, [pingPipeline, pipelines, pushToast]);

  const uploadImageAsset = useCallback(
    (payload: UploadAssetPayload): ImageAsset => {
      const num = assets.length + 1;
      const id = `ast_${String(num).padStart(3, '0')}`;
      const pseudoHash = Array.from({ length: 64 }, (_, i) =>
        ((payload.nameZh.charCodeAt(i % payload.nameZh.length) + i * 17 + num * 31) % 16).toString(16)
      ).join('');
      const isVector = payload.format === 'SVG';
      const hasAlpha = payload.format === 'PNG' || payload.format === 'SVG' || payload.format === 'WEBP';
      const now = nowDateTimeStr();

      const primaryRendition: AssetRendition = {
        id: `rnd_${id}_primary`,
        tier: isVector ? 'vector_master' : 'gen_edit',
        label: isVector
          ? 'SVG 矢量源母版'
          : `${payload.width}×${payload.height} 初始入库规格`,
        width: payload.width,
        height: payload.height,
        format: payload.format,
        fileSizeKb: isVector ? 18 : 640,
        sha256Short: pseudoHash.slice(0, 8),
        isPrimary: true,
        targetPipelines: isVector ? ['wiki', 'gen_ref', 'gen_edit'] : ['wiki', 'gen_ref'],
        createdAt: now,
      };

      const newAsset: ImageAsset = {
        id,
        sha256: pseudoHash,
        nameZh: payload.nameZh,
        nameEn: payload.nameEn || payload.nameZh,
        category: payload.category,
        usage: payload.usage,
        tags: payload.tags,
        width: payload.width,
        height: payload.height,
        format: payload.format,
        mediaKind: isVector ? 'vector' : 'raster',
        svgMeta: isVector
          ? {
              viewBox: `0 0 ${payload.width} ${payload.height}`,
              pathCount: 12,
              hasEmbeddedRaster: false,
              cleanAlphaRasterizable: true,
              colorMode: 'full_color',
            }
          : undefined,
        qualityProfile: {
          hasAlpha,
          alphaCleanliness: isVector ? 100 : hasAlpha ? 88 : 20,
          subjectIsolation: 'single_clean',
          hasWatermarkOrOverlay: false,
          hasWikiEntityValue: payload.usage !== 'imggen',
          lightingCleanliness: isVector ? 100 : 88,
        },
        renditions: [primaryRendition],
        previewUrl: payload.previewUrl,
        sourceTier: isVector ? 'svg_upload_master' : 'console_upload',
        reviewStatus: 'pending_review',
        boundDocIds: [],
        genReferenceCount: 0,
        createdAt: now,
      };
      setAssets((prev) => [newAsset, ...prev]);
      appendEvent({
        pipeline: 'asset',
        title: `新图片 Inode 入库：${newAsset.nameZh} (${newAsset.mediaKind === 'vector' ? 'SVG 矢量' : newAsset.format})`,
        detail: `ID ${newAsset.id} · 已完成准入门禁评估与主规格注册。`,
        tone: 'success',
      });
      pushToast({
        title: `已入库图片资产「${newAsset.nameZh}」`,
        description: '可在详情抽屉查看准入评分、派生多尺寸或裁剪挂载。',
        tone: 'success',
      });
      return newAsset;
    },
    [appendEvent, assets.length, pushToast]
  );

  const updateAssetUsage = useCallback(
    (assetId: string, usage: AssetUsage) => {
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, usage } : a))
      );
      pushToast({
        title: '资产管线用途已更新',
        description: `资产 ${assetId} 已标记为 ${
          usage === 'both' ? '生图 + RAG 双管线共享' : usage === 'imggen' ? '仅生图管线' : '仅 RAG 管线'
        }`,
        tone: 'info',
      });
    },
    [pushToast]
  );

  const addAssetRendition = useCallback(
    (
      assetId: string,
      rendition: Omit<AssetRendition, 'id' | 'sha256Short' | 'createdAt'>
    ) => {
      const target = assets.find((a) => a.id === assetId);
      if (!target) return;
      const newRendition: AssetRendition = {
        ...rendition,
        id: `rnd_${assetId}_${Date.now().toString(36)}`,
        sha256Short: Math.random().toString(16).slice(2, 10),
        createdAt: nowDateTimeStr(),
      };
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== assetId) return a;
          const nextRenditions = rendition.isPrimary
            ? [...a.renditions.map((r) => ({ ...r, isPrimary: false })), newRendition]
            : [...a.renditions, newRendition];
          const updated: ImageAsset = {
            ...a,
            renditions: nextRenditions,
            width: rendition.isPrimary ? rendition.width : a.width,
            height: rendition.isPrimary ? rendition.height : a.height,
          };
          const evalRes = evaluateAssetEligibility(updated);
          return {
            ...updated,
            usage: deriveUsageFromRoutingClass(evalRes.routingClass),
          };
        })
      );
      appendEvent({
        pipeline: 'asset',
        title: `${rendition.derivedFromVector ? '矢量光栅化派生' : '新增同图尺寸'}：${target.nameZh}`,
        detail: `${rendition.width}×${rendition.height} ${rendition.format} (${rendition.tier})`,
        tone: 'success',
      });
      pushToast({
        title: rendition.derivedFromVector
          ? `已从 SVG 无损光栅化派生 ${rendition.width}×${rendition.height} ${rendition.format}`
          : `已为「${target.nameZh}」登记新尺寸 ${rendition.width}×${rendition.height}`,
        description: '同图多尺寸家族与分辨率门禁已即时更新。',
        tone: 'success',
      });
    },
    [appendEvent, assets, pushToast]
  );

  const setPrimaryRendition = useCallback(
    (assetId: string, renditionId: string) => {
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== assetId) return a;
          const targetR = a.renditions.find((r) => r.id === renditionId);
          if (!targetR) return a;
          return {
            ...a,
            width: targetR.width,
            height: targetR.height,
            format: targetR.format,
            mediaKind: targetR.format === 'SVG' ? 'vector' : a.mediaKind,
            renditions: a.renditions.map((r) => ({
              ...r,
              isPrimary: r.id === renditionId,
            })),
          };
        })
      );
      pushToast({ title: '已切换主使用规格变体', tone: 'info' });
    },
    [pushToast]
  );

  const removeAssetRendition = useCallback(
    (assetId: string, renditionId: string) => {
      const target = assets.find((a) => a.id === assetId);
      if (!target || target.renditions.length <= 1) {
        pushToast({
          title: '至少需保留 1 个物理规格变体',
          tone: 'warning',
        });
        return;
      }
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== assetId) return a;
          const remaining = a.renditions.filter((r) => r.id !== renditionId);
          const hasPrimary = remaining.some((r) => r.isPrimary);
          const normalized = hasPrimary
            ? remaining
            : remaining.map((r, i) => (i === 0 ? { ...r, isPrimary: true } : r));
          const updated: ImageAsset = { ...a, renditions: normalized };
          const evalRes = evaluateAssetEligibility(updated);
          return {
            ...updated,
            usage: deriveUsageFromRoutingClass(evalRes.routingClass),
          };
        })
      );
      pushToast({ title: '已移除该尺寸规格变体', tone: 'info' });
    },
    [assets, pushToast]
  );

  const updateAssetQualityProfile = useCallback(
    (assetId: string, patch: Partial<AssetQualityProfile>) => {
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== assetId) return a;
          const updated: ImageAsset = {
            ...a,
            qualityProfile: { ...a.qualityProfile, ...patch },
          };
          const evalRes = evaluateAssetEligibility(updated);
          return {
            ...updated,
            usage: deriveUsageFromRoutingClass(evalRes.routingClass),
          };
        })
      );
      pushToast({
        title: '资产质量属性与准入路由已重算',
        tone: 'info',
      });
    },
    [pushToast]
  );

  const setAssetEligibilityOverride = useCallback(
    (assetId: string, override: AssetRoutingClass | undefined) => {
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== assetId) return a;
          const updated: ImageAsset = { ...a, eligibilityOverride: override };
          const evalRes = evaluateAssetEligibility(updated);
          return {
            ...updated,
            usage: deriveUsageFromRoutingClass(evalRes.routingClass),
          };
        })
      );
      pushToast({
        title: override ? '已应用人工准入覆写' : '已恢复规则引擎自动准入判定',
        tone: 'info',
      });
    },
    [pushToast]
  );

  const auditAssetEligibilityWithVlm = useCallback(
    async (assetId: string) => {
      const asset = assets.find((a) => a.id === assetId);
      const vlmModel = models.find((m) => m.id === ragModelBindings.vlmModelId);
      const assetConfig = pipelines.find((p) => p.id === 'asset') ?? INITIAL_PIPELINES[0];
      if (!asset) {
        return {
          ok: false,
          verdict: '未找到目标资产。',
          recommendedRouting: 'wiki_only' as AssetRoutingClass,
        };
      }
      const evaluation = evaluateAssetEligibility(asset);
      const res = await runEligibilityVlmAudit(asset, evaluation, vlmModel, assetConfig);
      pushToast({
        title: res.ok ? `${res.modelName} 准入复核完成` : '模型复核不可用',
        description: res.verdict,
        tone: res.ok ? 'success' : 'warning',
      });
      return {
        ok: res.ok,
        verdict: res.verdict,
        recommendedRouting: res.recommendedRouting,
      };
    },
    [assets, models, pipelines, pushToast, ragModelBindings.vlmModelId]
  );

  const mountAssetToDoc = useCallback(
    async (
      assetId: string,
      docId: string,
      mountType: MountType,
      role: MountRole,
      confirmState: MountConfirmState = 'confirmed',
      options?: MountOptions
    ) => {
      const targetDoc = docs.find((d) => d.id === docId);
      const targetAsset = assets.find((a) => a.id === assetId);
      if (!targetDoc || !targetAsset) return;

      const { total, signals } = runLocalAlignmentBreakdown(targetDoc, targetAsset);
      const existingByEditId = options?.editMountId
        ? mounts.find((m) => m.id === options.editMountId)
        : undefined;
      const existingSameNonCrop = !options?.cropRegion
        ? mounts.find(
            (m) => m.assetId === assetId && m.targetDocId === docId && !m.cropRegion
          )
        : undefined;
      const existing = existingByEditId ?? existingSameNonCrop;

      if (existing) {
        setMounts((prev) =>
          prev.map((m) =>
            m.id === existing.id
              ? {
                  ...m,
                  targetDocId: docId,
                  namespace: targetDoc.namespace,
                  mountPath: targetDoc.mountPath,
                  mountType,
                  role,
                  confirmState,
                  confirmedAt: confirmState === 'confirmed' ? nowDateTimeStr() : m.confirmedAt,
                  cropRegion: options?.cropRegion ?? m.cropRegion,
                  cropLabel: options?.cropLabel ?? m.cropLabel,
                  renditionId: options?.renditionId ?? m.renditionId,
                }
              : m
          )
        );
      } else {
        const newMount: AssetMount = {
          id: `mnt_${Date.now().toString(36)}`,
          assetId,
          targetDocId: docId,
          namespace: targetDoc.namespace,
          mountPath: targetDoc.mountPath,
          mountType,
          role,
          confirmState,
          confidence: Number((total / 100).toFixed(2)),
          alignmentSignals: signals,
          confirmedAt: confirmState === 'confirmed' ? nowDateTimeStr() : undefined,
          cropRegion: options?.cropRegion,
          cropLabel: options?.cropLabel,
          renditionId: options?.renditionId,
        };
        setMounts((prev) => [newMount, ...prev]);
      }

      const nextBound = targetDoc.boundAssetIds.includes(assetId)
        ? targetDoc.boundAssetIds
        : [...targetDoc.boundAssetIds, assetId];
      const nextPrimary =
        mountType === 'canonical' || !targetDoc.primaryAssetId
          ? assetId
          : targetDoc.primaryAssetId;

      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                boundAssetIds: nextBound,
                primaryAssetId: nextPrimary,
                candidateAssetIds: d.candidateAssetIds.filter((c) => c !== assetId),
                matchStatus: confirmState === 'confirmed' ? 'matched' : 'pending',
                updatedAt: nowDateTimeStr(),
              }
            : d
        )
      );

      setAssets((prev) =>
        prev.map((a) =>
          a.id === assetId
            ? {
                ...a,
                boundDocIds: a.boundDocIds.includes(docId)
                  ? a.boundDocIds
                  : [...a.boundDocIds, docId],
                usage: a.usage === 'imggen' ? 'both' : a.usage,
              }
            : a
        )
      );

      const ragConfig = pipelines.find((p) => p.id === 'rag') ?? INITIAL_PIPELINES[1];
      await syncBindAssetToDoc(ragConfig, docId, nextBound, nextPrimary);

      const cropTag = options?.cropLabel ? ` [${options.cropLabel}]` : '';
      appendEvent({
        pipeline: 'rag',
        title: `${options?.cropRegion ? '裁剪挂载' : '图片挂载'}：${targetAsset.nameZh}${cropTag} → ${
          targetDoc.namespace === 'wiki' ? '/wiki' : '/templates'
        }`,
        detail: `挂载路径 ${targetDoc.mountPath} (${mountType} · ${confirmState})`,
        tone: 'success',
      });
      pushToast({
        title: `已${options?.cropRegion ? '裁剪并挂载' : '挂载'}「${targetAsset.nameZh}」至 ${
          targetDoc.namespace === 'wiki' ? 'Wiki' : 'Template'
        }`,
        description: `${options?.cropLabel ? `${options.cropLabel} · ` : ''}${targetDoc.mountPath}`,
        tone: 'success',
      });
    },
    [appendEvent, assets, docs, mounts, pipelines, pushToast]
  );

  const confirmAssetMount = useCallback(
    async (mountId: string) => {
      const m = mounts.find((x) => x.id === mountId);
      if (!m) return;
      await mountAssetToDoc(m.assetId, m.targetDocId, m.mountType, m.role, 'confirmed');
    },
    [mountAssetToDoc, mounts]
  );

  const unmountAsset = useCallback(
    async (mountId: string) => {
      const target = mounts.find((m) => m.id === mountId);
      if (!target) return;
      const remainingForDoc = mounts.filter(
        (m) => m.targetDocId === target.targetDocId && m.id !== mountId
      );
      setMounts((prev) => prev.filter((m) => m.id !== mountId));

      const nextBound = remainingForDoc.map((m) => m.assetId);
      const nextPrimary = remainingForDoc[0]?.assetId ?? null;
      const nextStatus =
        remainingForDoc.some((m) => m.confirmState === 'confirmed')
          ? 'matched'
          : remainingForDoc.length > 0
            ? 'pending'
            : 'unmatched';

      setDocs((prev) =>
        prev.map((d) =>
          d.id === target.targetDocId
            ? {
                ...d,
                boundAssetIds: nextBound,
                primaryAssetId: nextPrimary,
                matchStatus: nextStatus,
                updatedAt: nowDateTimeStr(),
              }
            : d
        )
      );
      setAssets((prev) =>
        prev.map((a) =>
          a.id === target.assetId
            ? {
                ...a,
                boundDocIds: a.boundDocIds.filter((id) => id !== target.targetDocId),
              }
            : a
        )
      );
      pushToast({ title: '已卸载图片挂载点', tone: 'info' });
    },
    [mounts, pushToast]
  );

  const markDocReviewState = useCallback(
    (docId: string, state: DocReviewState) => {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, reviewState: state, updatedAt: nowDateTimeStr() } : d
        )
      );
      const label =
        state === 'approved' ? '审阅通过' : state === 'needs_revision' ? '标记需修订' : '重置未审';
      pushToast({ title: `文档状态更新为「${label}」`, tone: state === 'approved' ? 'success' : 'warning' });
    },
    [pushToast]
  );

  const linkDocsBidirectional = useCallback(
    (docAId: string, docBId: string) => {
      if (docAId === docBId) return;
      setDocs((prev) =>
        prev.map((d) => {
          if (d.id === docAId && !d.linkedDocIds.includes(docBId)) {
            return { ...d, linkedDocIds: [...d.linkedDocIds, docBId] };
          }
          if (d.id === docBId && !d.linkedDocIds.includes(docAId)) {
            return { ...d, linkedDocIds: [...d.linkedDocIds, docAId] };
          }
          return d;
        })
      );
      pushToast({ title: '已建立 Wiki ↔ Template 双向符号链接', tone: 'success' });
    },
    [pushToast]
  );

  const verifyMountWithDeployedVlm = useCallback(
    async (docId: string, assetId: string) => {
      const doc = docs.find((d) => d.id === docId);
      const asset = assets.find((a) => a.id === assetId);
      const vlmModel = models.find((m) => m.id === ragModelBindings.vlmModelId);
      const ragConfig = pipelines.find((p) => p.id === 'rag') ?? INITIAL_PIPELINES[1];

      if (!doc || !asset) {
        return {
          ok: false,
          vlmScore: 0,
          verdict: '未找到目标文档或图片资产。',
          recommendedMountType: 'canonical' as MountType,
        };
      }

      const result = await runVlmMountVerify(doc, asset, vlmModel, ragConfig);

      if (result.ok) {
        setMounts((prev) => {
          const existing = prev.find(
            (m) => m.targetDocId === docId && m.assetId === assetId
          );
          if (existing) {
            return prev.map((m) =>
              m.id === existing.id
                ? {
                    ...m,
                    alignmentSignals: {
                      ...m.alignmentSignals,
                      l3VlmScore: result.vlmScore,
                    },
                    vlmVerdict: result.verdict,
                  }
                : m
            );
          }
          const { signals } = runLocalAlignmentBreakdown(doc, asset);
          return [
            {
              id: `mnt_${Date.now().toString(36)}`,
              assetId,
              targetDocId: docId,
              namespace: doc.namespace,
              mountPath: doc.mountPath,
              mountType: result.recommendedMountType,
              role: doc.namespace === 'wiki' ? 'standard_ref' : 'positive_case',
              confirmState: 'proposed',
              confidence: result.vlmScore,
              alignmentSignals: { ...signals, l3VlmScore: result.vlmScore },
              vlmVerdict: result.verdict,
            },
            ...prev,
          ];
        });
      }

      pushToast({
        title: result.ok ? `${vlmModel?.name} 核验完成` : 'VLM 核验不可用',
        description: result.verdict,
        tone: result.ok ? 'success' : 'warning',
      });
      return result;
    },
    [assets, docs, models, pipelines, pushToast, ragModelBindings.vlmModelId]
  );

  const summarizeDocWithModel = useCallback(
    async (docId: string): Promise<DocIntelligenceSummaryResult> => {
      const doc = docs.find((d) => d.id === docId);
      const model = models.find((m) => m.id === ragModelBindings.vlmModelId);
      const ragConfig = pipelines.find((p) => p.id === 'rag') ?? INITIAL_PIPELINES[1];
      if (!doc) {
        return {
          ok: false,
          modelName: model?.name ?? '未知',
          closedWorldMode: true,
          tldr: '未找到目标文档',
          keyVisualPoints: [],
          suggestedAliases: [],
          consistencyNote: '',
        };
      }
      const linkedDocs = doc.linkedDocIds
        .map((id) => docs.find((d) => d.id === id))
        .filter((d): d is RagDoc => Boolean(d));
      const directAssets = mounts
        .filter((m) => m.targetDocId === doc.id)
        .map((m) => assets.find((a) => a.id === m.assetId))
        .filter((a): a is ImageAsset => Boolean(a));
      const inheritedAssets =
        doc.namespace === 'template'
          ? mounts
              .filter(
                (m) =>
                  doc.linkedDocIds.includes(m.targetDocId) &&
                  m.confirmState === 'confirmed'
              )
              .map((m) => assets.find((a) => a.id === m.assetId))
              .filter((a): a is ImageAsset => Boolean(a))
          : [];
      const mountedAssets = Array.from(
        new Map([...directAssets, ...inheritedAssets].map((a) => [a.id, a])).values()
      );

      const res = await runDocIntelligenceSummary({
        doc,
        linkedDocs,
        mountedAssets,
        model,
        ragConfig,
      });
      pushToast({
        title: res.ok ? `${res.modelName} 上下文总结完成` : '模型总结不可用',
        description: res.ok ? '已基于封闭世界 RAG 上下文生成摘要与一致性检查。' : res.tldr,
        tone: res.ok ? 'success' : 'warning',
      });
      return res;
    },
    [assets, docs, models, mounts, pipelines, pushToast, ragModelBindings.vlmModelId]
  );

  // Legacy wrappers mapped onto filesystem mount protocol
  const bindAssetToDoc = useCallback(
    async (docId: string, assetId: string, makePrimary = false) => {
      const targetDoc = docs.find((d) => d.id === docId);
      const mType: MountType =
        targetDoc?.namespace === 'template' ? 'case_attachment' : 'canonical';
      const role: MountRole =
        targetDoc?.namespace === 'template'
          ? 'positive_case'
          : makePrimary
            ? 'standard_ref'
            : 'variant_ref';
      await mountAssetToDoc(assetId, docId, mType, role, 'confirmed');
    },
    [docs, mountAssetToDoc]
  );

  const unbindAssetFromDoc = useCallback(
    async (docId: string, assetId: string) => {
      const m = mounts.find((x) => x.targetDocId === docId && x.assetId === assetId);
      if (m) await unmountAsset(m.id);
    },
    [mounts, unmountAsset]
  );

  const setDocPrimaryAsset = useCallback(
    async (docId: string, assetId: string) => {
      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, primaryAssetId: assetId, updatedAt: nowDateTimeStr() } : d
        )
      );
      pushToast({ title: '已设为主参考图', tone: 'success' });
    },
    [pushToast]
  );

  const createDocFromImages = useCallback(
    async (payload: CreateDocPayload): Promise<RagDoc> => {
      const cleanId =
        payload.id.trim() ||
        `${payload.namespace === 'wiki' ? 'kb' : 'tpl'}_custom_${Date.now().toString(36)}`;
      const prefix = payload.namespace === 'wiki' ? '/wiki' : '/templates';
      const mountPath = `${prefix}/${payload.domain}/${cleanId}`;
      const blockName =
        payload.namespace === 'wiki'
          ? `${payload.domain}百科`
          : '行业专项审核模板';

      const body =
        payload.bodyMarkdown?.trim() ||
        `### ${payload.namespace === 'wiki' ? '实体视觉档案' : '审核 Prompt 模板'}\n${payload.summary}\n\n- 主挂载路径：\`${mountPath}\``;

      const newDoc: RagDoc = {
        id: cleanId,
        namespace: payload.namespace,
        mountPath,
        blockName,
        title: payload.title.trim(),
        domain: payload.domain,
        priority: payload.priority,
        reviewState: 'unreviewed',
        summary: payload.summary.trim(),
        bodyMarkdown: body,
        chunks: [
          {
            id: `chk_${cleanId}_1`,
            heading: payload.namespace === 'wiki' ? '视觉识别特征' : '核心审核规则',
            content: payload.summary.trim() || payload.title.trim(),
            tokens: 42,
          },
        ],
        rules: payload.rules.filter(Boolean),
        aliases: payload.aliases.filter(Boolean),
        linkedDocIds: [],
        primaryAssetId: payload.primaryAssetId ?? payload.assetIds[0] ?? null,
        boundAssetIds: payload.assetIds,
        candidateAssetIds: [],
        matchStatus: payload.assetIds.length > 0 ? 'matched' : 'unmatched',
        updatedAt: nowDateTimeStr(),
        createdFromImage: true,
      };

      setDocs((prev) => [newDoc, ...prev]);

      if (payload.assetIds.length > 0) {
        const newMounts: AssetMount[] = payload.assetIds.map((aid, idx) => ({
          id: `mnt_${Date.now().toString(36)}_${idx}`,
          assetId: aid,
          targetDocId: newDoc.id,
          namespace: newDoc.namespace,
          mountPath,
          mountType: newDoc.namespace === 'wiki' ? 'canonical' : 'case_attachment',
          role:
            newDoc.namespace === 'wiki'
              ? idx === 0
                ? 'standard_ref'
                : 'variant_ref'
              : 'positive_case',
          confirmState: 'confirmed',
          confidence: 0.96,
          alignmentSignals: { l0Anchor: 0.95, l1Lexical: 0.96, l2LocalVisual: 0.95 },
          confirmedAt: nowDateTimeStr(),
        }));
        setMounts((prev) => [...newMounts, ...prev]);

        setAssets((prev) =>
          prev.map((a) =>
            payload.assetIds.includes(a.id)
              ? {
                  ...a,
                  boundDocIds: a.boundDocIds.includes(newDoc.id)
                    ? a.boundDocIds
                    : [...a.boundDocIds, newDoc.id],
                  usage: a.usage === 'imggen' ? 'both' : a.usage,
                }
              : a
          )
        );
      }

      const ragConfig = pipelines.find((p) => p.id === 'rag') ?? INITIAL_PIPELINES[1];
      const sync = await syncCreateDocFromImage(ragConfig, newDoc);

      setRagNamespace(newDoc.namespace);
      setSelectedDocId(newDoc.id);
      setRagSubTab('review');
      setActiveTab('rag-studio');

      appendEvent({
        pipeline: 'rag',
        title: `从图片新建 ${newDoc.namespace === 'wiki' ? 'Wiki' : 'Template'}：${newDoc.title}`,
        detail: `${mountPath} · 已挂载 ${newDoc.boundAssetIds.length} 张资产图。${sync.note}`,
        tone: 'success',
      });
      pushToast({
        title: `已创建新 ${newDoc.namespace === 'wiki' ? 'Wiki Doc' : '审核模板'}「${newDoc.title}」`,
        description: `${mountPath}`,
        tone: 'success',
      });
      return newDoc;
    },
    [appendEvent, pipelines, pushToast]
  );

  const submitAuditVerdict = useCallback(
    async (
      sampleId: string,
      status: AuditStatus,
      defectTags: string[],
      auditorNote: string
    ) => {
      setSamples((prev) =>
        prev.map((s) =>
          s.id === sampleId ? { ...s, status, defectTags, auditorNote } : s
        )
      );
      const genConfig = pipelines.find((p) => p.id === 'imggen') ?? INITIAL_PIPELINES[2];
      const sync = await syncSubmitAuditVerdict(
        genConfig,
        sampleId,
        status,
        defectTags,
        auditorNote
      );

      const labelMap: Record<AuditStatus, string> = {
        approved: '审计通过',
        rejected: '审计驳回',
        flagged: '标记复核',
        pending: '重置待审',
      };
      appendEvent({
        pipeline: 'imggen',
        title: `${sampleId} ${labelMap[status]}`,
        detail: defectTags.length
          ? `缺陷标签：${defectTags.join('、')}。${sync.note}`
          : sync.note,
        tone:
          status === 'approved'
            ? 'success'
            : status === 'rejected'
              ? 'danger'
              : 'warning',
      });
      pushToast({
        title: `${sampleId} 已标记为「${labelMap[status]}」`,
        description: sync.note,
        tone:
          status === 'approved'
            ? 'success'
            : status === 'rejected'
              ? 'danger'
              : 'info',
      });
    },
    [appendEvent, pipelines, pushToast]
  );

  const pingModel = useCallback(
    async (modelId: string) => {
      const target = models.find((m) => m.id === modelId);
      if (!target) return;
      const clusterConfig = pipelines.find((p) => p.id === 'model') ?? INITIAL_PIPELINES[3];
      const res = await probeModelRuntime(target, clusterConfig);
      setModels((prev) =>
        prev.map((m) =>
          m.id === modelId
            ? {
                ...m,
                latencyMs: res.ok ? res.latencyMs : m.latencyMs,
                latencyHistory: res.ok
                  ? [...m.latencyHistory.slice(1), res.latencyMs]
                  : m.latencyHistory,
                lastHeartbeat: res.ok ? '刚刚' : '超时',
              }
            : m
        )
      );
      pushToast({
        title: res.ok ? '模型心跳探活成功' : '模型探活失败',
        description: res.message,
        tone: res.ok ? 'success' : 'danger',
      });
    },
    [models, pipelines, pushToast]
  );

  const setModelStatus = useCallback(
    (modelId: string, status: ModelRuntimeStatus) => {
      setModels((prev) => {
        const updated = prev.map((m) =>
          m.id === modelId
            ? {
                ...m,
                status,
                qps: status === 'offline' ? 0 : m.qps || 8.5,
                lastHeartbeat: status === 'offline' ? '已离线' : '刚刚',
              }
            : m
        );
        const hasOfflineOrDegraded = updated.some(
          (m) => m.status === 'offline' || m.status === 'degraded'
        );
        const allOffline = updated.every((m) => m.status === 'offline');
        setPipelines((pList) =>
          pList.map((p) =>
            p.id === 'model'
              ? {
                  ...p,
                  status: allOffline
                    ? 'disconnected'
                    : hasOfflineOrDegraded
                      ? 'degraded'
                      : 'connected',
                  lastCheckedAt: nowTimeStr(),
                }
              : p
          )
        );
        return updated;
      });
      const target = models.find((m) => m.id === modelId);
      appendEvent({
        pipeline: 'model',
        title: `模型 ${target?.name ?? modelId} 状态变更为 ${status}`,
        detail: 'RAG 检索/VLM 核验绑定状态已随节点健康度同步刷新。',
        tone: status === 'running' ? 'success' : status === 'offline' ? 'danger' : 'warning',
      });
    },
    [appendEvent, models]
  );

  const updateRagModelBindings = useCallback(
    (patch: Partial<RagModelBindings>) => {
      setRagModelBindings((prev) => ({ ...prev, ...patch }));
      pushToast({ title: '已更新 RAG 链路模型绑定', tone: 'info' });
    },
    [pushToast]
  );

  const resetWorkspaceData = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    setPipelines(INITIAL_PIPELINES);
    setAssets(INITIAL_ASSETS);
    setDocs(INITIAL_DOCS);
    setMounts(INITIAL_MOUNTS);
    setSamples(INITIAL_AUDIT_SAMPLES);
    setModels(INITIAL_MODELS);
    setRagModelBindings(INITIAL_RAG_MODEL_BINDINGS);
    setEvents(INITIAL_EVENTS);
    setSelectedDocId(INITIAL_DOCS[3].id);
    setSelectedSampleId(INITIAL_AUDIT_SAMPLES[0].id);
    setSelectedAssetId(null);
    pushToast({
      title: '已重置为初始演示数据',
      description: '双空间 Doc、文件系统挂载表与模型绑定已恢复默认。',
      tone: 'info',
    });
  }, [pushToast]);

  const value: LagrangeContextValue = {
    activeTab,
    setActiveTab,
    ragSubTab,
    setRagSubTab,
    ragNamespace,
    setRagNamespace,
    assetsAuditTab,
    setAssetsAuditTab,
    infraTab,
    setInfraTab,
    pipelines,
    assets,
    docs,
    mounts,
    samples,
    models,
    ragModelBindings,
    events,
    throughput,
    toasts,
    dismissToast,
    pushToast,
    selectedDocId,
    setSelectedDocId,
    selectedSampleId,
    setSelectedSampleId,
    selectedAssetId,
    setSelectedAssetId,
    openDocInStudio,
    inspectAssetInHub,
    inspectSampleInAudit,
    createDocModalOpen,
    createDocPresetAssetIds,
    openCreateDocModal,
    closeCreateDocModal,
    cropModalState,
    openCropModal,
    closeCropModal,
    updatePipelineConfig,
    setPipelineStatus,
    pingPipeline,
    pingAllPipelines,
    isPingingAll,
    uploadImageAsset,
    updateAssetUsage,
    addAssetRendition,
    setPrimaryRendition,
    removeAssetRendition,
    updateAssetQualityProfile,
    setAssetEligibilityOverride,
    auditAssetEligibilityWithVlm,
    mountAssetToDoc,
    confirmAssetMount,
    unmountAsset,
    markDocReviewState,
    linkDocsBidirectional,
    verifyMountWithDeployedVlm,
    summarizeDocWithModel,
    createDocFromImages,
    bindAssetToDoc,
    unbindAssetFromDoc,
    setDocPrimaryAsset,
    submitAuditVerdict,
    pingModel,
    setModelStatus,
    updateRagModelBindings,
    resetWorkspaceData,
  };

  return <LagrangeContext.Provider value={value}>{children}</LagrangeContext.Provider>;
};

export function useLagrange(): LagrangeContextValue {
  const ctx = useContext(LagrangeContext);
  if (!ctx) {
    throw new Error('useLagrange must be used within LagrangeProvider');
  }
  return ctx;
}
