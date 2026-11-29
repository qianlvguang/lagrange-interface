import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Cpu,
  Image as ImageIcon,
  Play,
  Search,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import { INITIAL_PIPELINES } from '../../data/seedData';
import { runRagQueryWithModels } from '../../services/pipelineAdapter';
import type { DocNamespace, RagQueryResponse } from '../../types/lagrange';
import { GlassCard } from '../common/GlassCard';
import { SignalLight } from '../common/SignalLight';

export const RagQueryPlayground: React.FC = () => {
  const {
    docs,
    assets,
    mounts,
    models,
    pipelines,
    ragModelBindings,
    updateRagModelBindings,
    openDocInStudio,
    setInfraTab,
    setActiveTab,
  } = useLagrange();

  const [query, setQuery] = useState('球衣左胸狮冠徽标侵权判定');
  const [namespace, setNamespace] = useState<'all' | DocNamespace>('all');
  const [queryAssetId, setQueryAssetId] = useState<string>('');
  const [useReranker, setUseReranker] = useState(true);
  const [useVlm, setUseVlm] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RagQueryResponse | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const embedModels = models.filter((m) => m.role === 'embedding');
  const rerankModels = models.filter((m) => m.role === 'reranker');
  const vlmModels = models.filter((m) => m.role === 'vlm_audit');

  const activeEmbed = models.find((m) => m.id === ragModelBindings.embeddingModelId);
  const activeRerank = models.find((m) => m.id === ragModelBindings.rerankerModelId);
  const activeVlm = models.find((m) => m.id === ragModelBindings.vlmModelId);

  const toSignal = (status?: string) =>
    status === 'running'
      ? 'connected'
      : status === 'offline'
        ? 'disconnected'
        : 'degraded';

  const handleRunQuery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    try {
      const ragConfig = pipelines.find((p) => p.id === 'rag') ?? INITIAL_PIPELINES[1];
      const res = await runRagQueryWithModels({
        query,
        namespace,
        queryAssetId: queryAssetId || null,
        useReranker,
        useVlm,
        docs,
        assets,
        mounts,
        models,
        bindings: ragModelBindings,
        ragConfig,
      });
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Bound Models Live Status Bar */}
      <GlassCard padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#D97757]" />
            <span className="text-xs font-semibold text-[#1C1B18]">
              RAG 检索链路已部署模型绑定状态
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setInfraTab('models');
              setActiveTab('infra');
            }}
            className="text-xs font-medium text-[#D97757] hover:underline flex items-center gap-1"
          >
            前往模型运行监控 <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              label: '多模态向量 Embedding',
              value: ragModelBindings.embeddingModelId,
              options: embedModels,
              current: activeEmbed,
              onChange: (val: string) =>
                updateRagModelBindings({ embeddingModelId: val }),
            },
            {
              label: '检索重排 Reranker',
              value: ragModelBindings.rerankerModelId,
              options: rerankModels,
              current: activeRerank,
              onChange: (val: string) =>
                updateRagModelBindings({ rerankerModelId: val }),
            },
            {
              label: '图文精排与综合研判 VLM',
              value: ragModelBindings.vlmModelId,
              options: vlmModels,
              current: activeVlm,
              onChange: (val: string) =>
                updateRagModelBindings({ vlmModelId: val }),
            },
          ].map((slot) => (
            <div
              key={slot.label}
              className="p-3 rounded-2xl bg-white/68 border border-white flex flex-col gap-2"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#5F5C55] font-medium">{slot.label}</span>
                <SignalLight
                  status={toSignal(slot.current?.status)}
                  size="sm"
                  showText
                  label={
                    slot.current?.status === 'running'
                      ? `${slot.current.latencyMs}ms`
                      : slot.current?.status ?? '未绑定'
                  }
                />
              </div>
              <select
                value={slot.value}
                onChange={(e) => slot.onChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-xl glass-inset text-xs font-mono text-[#1C1B18] focus:outline-none"
              >
                {slot.options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.status})
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </GlassCard>

      {/* Query Console */}
      <GlassCard padding="lg" className="flex flex-col gap-4">
        <form onSubmit={handleRunQuery} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-[#8C887F] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="输入检索问题、实体关键词或审核场景，例如：球衣左胸狮冠徽标侵权判定"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/40"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-2xl bg-[#D97757] hover:bg-[#C66343] text-white text-xs font-medium shadow-[0_6px_16px_rgba(217,119,87,0.28)] flex items-center gap-1.5 transition-all disabled:opacity-60"
            >
              <Play className="w-3.5 h-3.5" />
              {loading ? '检索推理中...' : '执行双空间检索'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: '双空间联合 (/wiki + /templates)' },
                { id: 'wiki', label: '仅 Wiki 百科 (/wiki)' },
                { id: 'template', label: '仅审核模板 (/templates)' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNamespace(tab.id as typeof namespace)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                    namespace === tab.id
                      ? 'bg-[#1C1B18] text-white'
                      : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#D97757]" />
                <select
                  value={queryAssetId}
                  onChange={(e) => setQueryAssetId(e.target.value)}
                  className="px-2.5 py-1 rounded-xl glass-inset text-[11px] text-[#1C1B18] focus:outline-none"
                >
                  <option value="">纯文本查询（不附带图片）</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      附带图片：{a.nameZh} ({a.id})
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5F5C55] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useReranker}
                  onChange={(e) => setUseReranker(e.target.checked)}
                  className="accent-[#D97757]"
                />
                启用 Reranker
              </label>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[#5F5C55] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useVlm}
                  onChange={(e) => setUseVlm(e.target.checked)}
                  className="accent-[#D97757]"
                />
                启用 VLM 研判
              </label>
            </div>
          </div>
        </form>

        {/* Results */}
        {result && (
          <div className="pt-3 border-t border-[#1C1B18]/8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#5F5C55]">
                <span className="px-2 py-0.5 rounded bg-[#1C1B18]/6 text-[#1C1B18]">
                  {result.queryId}
                </span>
                <span>耗时 {result.latencyMs}ms</span>
                <span>·</span>
                <span>Embed: {result.usedModels.embedding}</span>
                {result.usedModels.reranker && (
                  <>
                    <span>·</span>
                    <span>Rerank: {result.usedModels.reranker}</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="px-2.5 py-1 rounded-xl bg-white/75 hover:bg-white text-[11px] font-mono text-[#1C1B18] border border-[#1C1B18]/10 flex items-center gap-1"
              >
                <Terminal className="w-3 h-3 text-[#D97757]" />
                POST /api/v1/rag/query
                {showRawJson ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
            </div>

            {result.vlmSynthesis && (
              <div className="p-3.5 rounded-2xl bg-[#D97757]/10 border border-[#D97757]/25 flex items-start gap-2.5 text-xs text-[#1C1B18] leading-relaxed">
                <Sparkles className="w-4 h-4 text-[#D97757] shrink-0 mt-0.5" />
                <span>{result.vlmSynthesis}</span>
              </div>
            )}

            {showRawJson && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl glass-inset">
                  <div className="text-[11px] font-semibold text-[#1C1B18] mb-1.5">
                    Request Payload
                  </div>
                  <pre className="font-mono text-[10.5px] text-[#5F5C55] overflow-x-auto">
                    {JSON.stringify(result.rawRequest, null, 2)}
                  </pre>
                </div>
                <div className="p-3 rounded-2xl glass-inset">
                  <div className="text-[11px] font-semibold text-[#1C1B18] mb-1.5">
                    Response JSON
                  </div>
                  <pre className="font-mono text-[10.5px] text-[#5F5C55] overflow-x-auto">
                    {JSON.stringify(result.rawResponse, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {result.hits.map((hit, idx) => (
                <div
                  key={hit.doc.id}
                  className="p-4 rounded-2xl bg-white/72 border border-white flex flex-col gap-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-[#8C887F]">
                          #{idx + 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold ${
                            hit.doc.namespace === 'wiki'
                              ? 'bg-[#2F855A]/15 text-[#246A47]'
                              : 'bg-[#D97757]/15 text-[#B85B3B]'
                          }`}
                        >
                          {hit.doc.namespace === 'wiki' ? '/wiki' : '/templates'}
                        </span>
                        <span className="text-sm font-semibold text-[#1C1B18]">
                          {hit.doc.title}
                        </span>
                      </div>
                      <div className="text-[10.5px] font-mono text-[#8C887F] mt-0.5 truncate">
                        {hit.doc.mountPath}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-xl bg-[#2F855A]/12 text-[#246A47] font-mono text-xs font-semibold">
                        {(hit.score * 100).toFixed(0)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => openDocInStudio(hit.doc.id, 'review')}
                        className="px-2.5 py-1 rounded-xl bg-white hover:bg-[#1C1B18] hover:text-white text-xs font-medium text-[#1C1B18] border border-[#1C1B18]/10 transition-colors"
                      >
                        打开审阅
                      </button>
                    </div>
                  </div>

                  {/* Matched Chunk */}
                  <div className="p-2.5 rounded-xl glass-inset text-xs space-y-1">
                    <div className="text-[11px] font-semibold text-[#1C1B18]">
                      命中切片：{hit.matchedChunk.heading}
                    </div>
                    <p className="text-[#5F5C55]">{hit.matchedChunk.content}</p>
                  </div>

                  {/* Score Breakdown + Mounted Images */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2 text-[10.5px] font-mono text-[#5F5C55]">
                      <span>词法 {(hit.scoreDetail.lexical * 100).toFixed(0)}</span>
                      <span>·</span>
                      <span>向量 {(hit.scoreDetail.embedding * 100).toFixed(0)}</span>
                      <span>·</span>
                      <span>重排 {(hit.scoreDetail.rerank * 100).toFixed(0)}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {hit.mountedAssets.map((ma) => (
                        <span
                          key={ma.asset.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white border border-[#1C1B18]/8 text-[11px]"
                        >
                          <img
                            src={ma.asset.previewUrl}
                            alt={ma.asset.nameZh}
                            className="w-4 h-4 rounded object-cover"
                          />
                          <span className="text-[#1C1B18]">{ma.asset.nameZh}</span>
                          <span className="font-mono text-[9.5px] text-[#8C887F]">
                            {ma.mountType}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  );
};
