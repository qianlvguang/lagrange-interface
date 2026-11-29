export type NavTab = 'dashboard' | 'rag-studio' | 'assets-audit' | 'infra';

export type RagSubTab = 'review' | 'tree' | 'query';
export type AssetsAuditSubTab = 'assets' | 'audit';
export type InfraSubTab = 'models' | 'api';

export type PipelineId = 'asset' | 'rag' | 'imggen' | 'model';

export type SignalStatus = 'connected' | 'degraded' | 'disconnected' | 'syncing';

export type ConnectionMode = 'mock' | 'live';

export interface PipelineEndpointConfig {
  id: PipelineId;
  name: string;
  shortName: string;
  description: string;
  mode: ConnectionMode;
  status: SignalStatus;
  baseUrl: string;
  healthPath: string;
  authType: 'none' | 'bearer' | 'api-key';
  apiKeyHeader: string;
  tokenPreview: string;
  timeoutMs: number;
  pollIntervalSec: number;
  latencyMs: number | null;
  lastCheckedAt: string;
  version: string;
  endpointCount: number;
}

export type AssetUsage = 'imggen' | 'rag' | 'both';

export type AssetReviewStatus = 'approved' | 'pending_review' | 'rejected';

export type AssetMediaKind = 'vector' | 'raster';

export interface SvgVectorMeta {
  viewBox: string;
  pathCount: number;
  hasEmbeddedRaster: boolean;
  cleanAlphaRasterizable: boolean;
  colorMode: 'flat_spot' | 'gradient' | 'full_color';
}

export type RenditionTier =
  | 'vector_master'
  | 'master'
  | 'gen_edit'
  | 'rag_embed'
  | 'web_thumb';

export interface AssetRendition {
  id: string;
  tier: RenditionTier;
  label: string;
  width: number;
  height: number;
  format: 'SVG' | 'PNG' | 'JPG' | 'WEBP';
  fileSizeKb: number;
  sha256Short: string;
  isPrimary: boolean;
  targetPipelines: ('wiki' | 'gen_ref' | 'gen_edit' | 'ui_thumb')[];
  derivedFromVector?: boolean;
  createdAt: string;
}

export type AssetRoutingClass = 'wiki_only' | 'gen_only' | 'dual_ref_only' | 'dual_full';

export type EditMaterialRole = 'foreground_motif' | 'product_substrate' | 'none';

export type SubjectIsolation =
  | 'single_clean'
  | 'multi_object'
  | 'complex_scene'
  | 'blank_substrate';

export interface AssetQualityProfile {
  hasAlpha: boolean;
  alphaCleanliness: number;
  subjectIsolation: SubjectIsolation;
  hasWatermarkOrOverlay: boolean;
  hasWikiEntityValue: boolean;
  printableZoneReady?: boolean;
  lightingCleanliness: number;
}

export interface EligibilityGateCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
  severity: 'pass' | 'warn' | 'block';
}

export interface AssetEligibilityEvaluation {
  routingClass: AssetRoutingClass;
  eligibleWiki: boolean;
  eligibleGenReference: boolean;
  eligibleGenEdit: boolean;
  editMaterialRole: EditMaterialRole;
  overallScore: number;
  effectiveWidth: number;
  effectiveHeight: number;
  isResolutionIndependent: boolean;
  gateChecks: EligibilityGateCheck[];
  rationale: string;
  recommendedAction: string;
}

export interface CropRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  aspectPreset?: 'free' | '1:1' | '4:3' | '16:9';
}

export interface ImageAsset {
  id: string;
  sha256: string;
  nameZh: string;
  nameEn: string;
  category: string;
  usage: AssetUsage;
  tags: string[];
  width: number;
  height: number;
  format: 'PNG' | 'JPG' | 'SVG' | 'WEBP';
  mediaKind: AssetMediaKind;
  svgMeta?: SvgVectorMeta;
  qualityProfile: AssetQualityProfile;
  renditions: AssetRendition[];
  eligibilityOverride?: AssetRoutingClass;
  previewUrl: string;
  sourceTier: string;
  reviewStatus: AssetReviewStatus;
  boundDocIds: string[];
  genReferenceCount: number;
  createdAt: string;
}

export type DocNamespace = 'wiki' | 'template';
export type DocPriority = 'P0' | 'P1' | 'P2' | 'P3';
export type DocMatchStatus = 'matched' | 'pending' | 'unmatched';
export type DocReviewState = 'unreviewed' | 'approved' | 'needs_revision';

export interface DocChunk {
  id: string;
  heading: string;
  content: string;
  tokens: number;
}

export interface RagDoc {
  id: string;
  namespace: DocNamespace;
  mountPath: string;
  blockName: string;
  title: string;
  domain: string;
  priority: DocPriority;
  reviewState: DocReviewState;
  summary: string;
  bodyMarkdown: string;
  chunks: DocChunk[];
  rules: string[];
  aliases: string[];
  linkedDocIds: string[];
  primaryAssetId: string | null;
  boundAssetIds: string[];
  candidateAssetIds: string[];
  matchStatus: DocMatchStatus;
  updatedAt: string;
  createdFromImage?: boolean;
}

export type MountType = 'canonical' | 'symlink' | 'case_attachment';
export type MountRole = 'standard_ref' | 'variant_ref' | 'positive_case' | 'negative_case';
export type MountConfirmState = 'confirmed' | 'proposed' | 'conflict';

export interface AlignmentSignals {
  l0Anchor: number;
  l1Lexical: number;
  l2LocalVisual: number;
  l3VlmScore?: number;
}

export interface AssetMount {
  id: string;
  assetId: string;
  targetDocId: string;
  namespace: DocNamespace;
  mountPath: string;
  mountType: MountType;
  role: MountRole;
  confirmState: MountConfirmState;
  confidence: number;
  alignmentSignals: AlignmentSignals;
  vlmVerdict?: string;
  confirmedAt?: string;
  cropRegion?: CropRegion;
  cropLabel?: string;
  renditionId?: string;
}

export interface RagModelBindings {
  embeddingModelId: string;
  rerankerModelId: string;
  vlmModelId: string;
}

export interface RagQueryHit {
  doc: RagDoc;
  score: number;
  matchedChunk: DocChunk;
  mountedAssets: { asset: ImageAsset; mountType: MountType; confirmState: MountConfirmState }[];
  scoreDetail: {
    lexical: number;
    embedding: number;
    rerank: number;
  };
}

export interface RagQueryResponse {
  queryId: string;
  latencyMs: number;
  usedModels: {
    embedding: string;
    reranker: string | null;
    vlm: string | null;
  };
  hits: RagQueryHit[];
  vlmSynthesis: string | null;
  rawRequest: Record<string, unknown>;
  rawResponse: Record<string, unknown>;
}

/** [ymin, xmin, ymax, xmax] normalized 0-1000 */
export type BBoxNorm = [number, number, number, number];

export type AuditStatus = 'pending' | 'approved' | 'rejected' | 'flagged';

export interface GenAuditSample {
  id: string;
  batchName: string;
  stage: string;
  prompt: string;
  qaQuestion: string;
  qaAnswer: string;
  imageUrl: string;
  sourceAssetId: string;
  bbox: BBoxNorm;
  metrics: {
    bboxAlign: number;
    alphaBlend: number;
    promptConsistency: number;
    hallucinationRisk: number;
  };
  status: AuditStatus;
  defectTags: string[];
  auditorNote: string;
  createdAt: string;
  modelUsed: string;
}

export type ModelRole = 'vlm_audit' | 'embedding' | 'reranker' | 'image_gen';

export type ModelRuntimeStatus = 'running' | 'loading' | 'degraded' | 'offline';

export interface ModelRuntime {
  id: string;
  name: string;
  family: string;
  role: ModelRole;
  status: ModelRuntimeStatus;
  endpoint: string;
  gpuNode: string;
  vramUsedGb: number;
  vramTotalGb: number;
  latencyMs: number;
  qps: number;
  uptime: string;
  latencyHistory: number[];
  lastHeartbeat: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  pipeline: PipelineId;
  title: string;
  detail: string;
  tone: 'success' | 'warning' | 'info' | 'danger';
}

export interface ThroughputPoint {
  hour: string;
  genCount: number;
  matchCount: number;
  auditCount: number;
}

export interface ApiEndpointSpec {
  id: string;
  pipeline: PipelineId;
  name: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  summary: string;
  queryOrParams?: Record<string, string>;
  requestBody?: Record<string, unknown>;
  responseSample: Record<string, unknown>;
  fieldMapping: string[];
  fallbackPolicy: string;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'warning' | 'info' | 'danger';
}

export interface ProbeResult {
  ok: boolean;
  status: SignalStatus;
  latencyMs: number | null;
  message: string;
  httpStatus?: number;
}
