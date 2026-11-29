import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCircle2,
  Cpu,
  FileCode2,
  FilePlus2,
  FolderTree,
  HardDrive,
  Link2,
  Scissors,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  AlertCircle,
  Wand2,
  X,
} from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import {
  ROUTING_CLASS_META,
  evaluateAssetEligibility,
} from '../../services/assetEligibility';
import {
  runLocalAlignmentBreakdown,
  type DocIntelligenceSummaryResult,
} from '../../services/pipelineAdapter';
import type { MountRole, MountType, RagDoc } from '../../types/lagrange';
import { CroppedAssetPreview } from '../common/CroppedAssetPreview';
import { GlassCard } from '../common/GlassCard';
import { SignalLight } from '../common/SignalLight';
import { RagQueryPlayground } from './RagQueryPlayground';
import { RagTreeExplorer } from './RagTreeExplorer';

export const RagStudioView: React.FC = () => {
  const {
    docs,
    assets,
    mounts,
    models,
    pipelines,
    ragSubTab,
    setRagSubTab,
    ragNamespace,
    setRagNamespace,
    ragModelBindings,
    selectedDocId,
    setSelectedDocId,
    openDocInStudio,
    openCreateDocModal,
    openCropModal,
    mountAssetToDoc,
    confirmAssetMount,
    unmountAsset,
    markDocReviewState,
    linkDocsBidirectional,
    verifyMountWithDeployedVlm,
    summarizeDocWithModel,
    inspectAssetInHub,
  } = useLagrange();

  const [selectedBlock, setSelectedBlock] = useState<string>('all');
  const [docSearch, setDocSearch] = useState('');
  const [assetSearch, setAssetSearch] = useState('');
  const [docContentTab, setDocContentTab] = useState<'full' | 'chunks'>('full');
  const [verifyingAssetId, setVerifyingAssetId] = useState<string | null>(null);
  const [vlmFeedback, setVlmFeedback] = useState<
    Record<string, { ok: boolean; score: number; verdict: string }>
  >({});
  const [summarizing, setSummarizing] = useState(false);
  const [summaryMap, setSummaryMap] = useState<Record<string, DocIntelligenceSummaryResult>>({});
  const [linkCandidateId, setLinkCandidateId] = useState('');

  const ragPipeline = pipelines.find((p) => p.id === 'rag')!;
  const vlmModel = models.find((m) => m.id === ragModelBindings.vlmModelId);

  const wikiCount = docs.filter((d) => d.namespace === 'wiki').length;
  const templateCount = docs.filter((d) => d.namespace === 'template').length;

  const nsDocs = useMemo(
    () => docs.filter((d) => d.namespace === ragNamespace),
    [docs, ragNamespace]
  );

  const blockStats = useMemo(() => {
    const map = new Map<string, { total: number; approved: number }>();
    for (const d of nsDocs) {
      const cur = map.get(d.blockName) ?? { total: 0, approved: 0 };
      cur.total += 1;
      if (d.reviewState === 'approved') cur.approved += 1;
      map.set(d.blockName, cur);
    }
    return Array.from(map.entries()).map(([name, st]) => ({ name, ...st }));
  }, [nsDocs]);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return nsDocs.filter((d) => {
      if (selectedBlock !== 'all' && d.blockName !== selectedBlock) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.mountPath.toLowerCase().includes(q) ||
        d.aliases.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [nsDocs, selectedBlock, docSearch]);

  const currentDoc: RagDoc | undefined =
    nsDocs.find((d) => d.id === selectedDocId) ?? filteredDocs[0] ?? nsDocs[0];

  // Direct mounts on currentDoc
  const directMounts = useMemo(() => {
    if (!currentDoc) return [];
    return mounts.filter((m) => m.targetDocId === currentDoc.id);
  }, [mounts, currentDoc]);

  // Symlink inherited mounts (for templates reading linked wiki docs)
  const symlinkMounts = useMemo(() => {
    if (!currentDoc || currentDoc.namespace !== 'template') return [];
    const list: {
      sourceDoc: RagDoc;
      asset: (typeof assets)[number];
      mountId: string;
    }[] = [];
    for (const wid of currentDoc.linkedDocIds) {
      const wDoc = docs.find((d) => d.id === wid);
      if (!wDoc) continue;
      const wMounts = mounts.filter(
        (m) => m.targetDocId === wid && m.confirmState === 'confirmed'
      );
      for (const wm of wMounts) {
        const asset = assets.find((a) => a.id === wm.assetId);
        if (asset) {
          list.push({ sourceDoc: wDoc, asset, mountId: wm.id });
        }
      }
    }
    return list;
  }, [assets, currentDoc, docs, mounts]);

  const linkedDocs = useMemo(() => {
    if (!currentDoc) return [];
    return currentDoc.linkedDocIds
      .map((id) => docs.find((d) => d.id === id))
      .filter((d): d is RagDoc => Boolean(d));
  }, [currentDoc, docs]);

  const linkableCounterpartDocs = useMemo(() => {
    if (!currentDoc) return [];
    return docs.filter(
      (d) =>
        d.namespace !== currentDoc.namespace &&
        !currentDoc.linkedDocIds.includes(d.id)
    );
  }, [currentDoc, docs]);

  // Offline-first 5-layer candidate pool
  const alignmentPool = useMemo(() => {
    if (!currentDoc) return [];
    const q = assetSearch.trim().toLowerCase();
    const alreadyMountedIds = new Set(directMounts.map((m) => m.assetId));
    return assets
      .filter((a) => !alreadyMountedIds.has(a.id))
      .filter((a) => {
        if (!q) return true;
        return (
          a.nameZh.toLowerCase().includes(q) ||
          a.nameEn.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          a.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .map((asset) => {
        const { total, signals } = runLocalAlignmentBreakdown(currentDoc, asset);
        return {
          asset,
          total,
          signals,
          isCandidate: currentDoc.candidateAssetIds.includes(asset.id),
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [assets, assetSearch, currentDoc, directMounts]);

  const handleVlmVerify = async (assetId: string) => {
    if (!currentDoc) return;
    setVerifyingAssetId(assetId);
    try {
      const res = await verifyMountWithDeployedVlm(currentDoc.id, assetId);
      setVlmFeedback((prev) => ({
        ...prev,
        [`${currentDoc.id}:${assetId}`]: {
          ok: res.ok,
          score: res.vlmScore,
          verdict: res.verdict,
        },
      }));
    } finally {
      setVerifyingAssetId(null);
    }
  };

  const handleSummarizeDoc = async () => {
    if (!currentDoc) return;
    setSummarizing(true);
    try {
      const res = await summarizeDocWithModel(currentDoc.id);
      setSummaryMap((prev) => ({ ...prev, [currentDoc.id]: res }));
    } finally {
      setSummarizing(false);
    }
  };

  const handleSwitchNamespace = (ns: 'wiki' | 'template') => {
    setRagNamespace(ns);
    setSelectedBlock('all');
    const first = docs.find((d) => d.namespace === ns);
    if (first) setSelectedDocId(first.id);
  };

  const reviewBadge = (state: RagDoc['reviewState']) => {
    if (state === 'approved') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#2F855A]/14 text-[#246A47] whitespace-nowrap shrink-0">
          审阅通过
        </span>
      );
    }
    if (state === 'needs_revision') {
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#C54B38]/14 text-[#B33D2B] whitespace-nowrap shrink-0">
          需修订
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#1C1B18]/8 text-[#5F5C55] whitespace-nowrap shrink-0">
        待审阅
      </span>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="flex flex-col gap-5"
    >
      {/* Header & Sub-mode Switcher */}
      <div className="flex flex-wrap items-end justify-between gap-4 px-1">
        <div>
          <div className="flex items-center gap-2.5 mb-1.5">
            <SignalLight
              status={ragPipeline.status}
              size="sm"
              showText
              label={`RAG 管线 · ${
                ragPipeline.status === 'connected' ? '双空间在线' : ragPipeline.status
              }`}
            />
            <span className="text-xs font-mono text-[#8C887F]">
              /wiki ({wikiCount}) · /templates ({templateCount})
            </span>
          </div>
          <h1 className="font-serif text-3xl font-semibold text-[#1C1B18]">
            RAG 知识审阅、挂载与检索联调
          </h1>
          <p className="text-sm text-[#5F5C55] mt-1">
            物理隔离百科知识 (/wiki) 与审核 Prompt 模板 (/templates)，基于类文件系统挂载与本地 5 层对齐管线维护图文关系
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="glass-pill p-1 rounded-xl flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRagSubTab('review')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                ragSubTab === 'review'
                  ? 'bg-[#1C1B18] text-white'
                  : 'text-[#5F5C55] hover:text-[#1C1B18]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              分块审阅与挂载
            </button>
            <button
              type="button"
              onClick={() => setRagSubTab('tree')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                ragSubTab === 'tree'
                  ? 'bg-[#1C1B18] text-white'
                  : 'text-[#5F5C55] hover:text-[#1C1B18]'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              目录树全景 (7,983)
            </button>
            <button
              type="button"
              onClick={() => setRagSubTab('query')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                ragSubTab === 'query'
                  ? 'bg-[#1C1B18] text-white'
                  : 'text-[#5F5C55] hover:text-[#1C1B18]'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              检索与模型联调
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateDocModal([])}
            className="px-4 py-2 rounded-xl text-xs font-medium bg-[#D97757] hover:bg-[#C66343] text-white shadow-[0_6px_16px_rgba(217,119,87,0.28)] flex items-center gap-1.5 transition-all"
          >
            <FilePlus2 className="w-4 h-4" />
            从图片新建 Doc
          </button>
        </div>
      </div>

      {ragSubTab === 'tree' && <RagTreeExplorer />}
      {ragSubTab === 'query' && <RagQueryPlayground />}

      {ragSubTab === 'review' && (
        <>
          {/* Namespace Isolation Bar + Block Chunks Filter */}
          <div className="glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSwitchNamespace('wiki')}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                  ragNamespace === 'wiki'
                    ? 'bg-[#2F855A] text-white shadow-sm'
                    : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Wiki 百科空间 (/wiki)
                <span className="font-mono text-[10px] opacity-85">{wikiCount}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchNamespace('template')}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-all ${
                  ragNamespace === 'template'
                    ? 'bg-[#D97757] text-white shadow-sm'
                    : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                审核模板空间 (/templates)
                <span className="font-mono text-[10px] opacity-85">{templateCount}</span>
              </button>
            </div>

            {/* Block review chunks */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedBlock('all')}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                  selectedBlock === 'all'
                    ? 'bg-[#1C1B18] text-white'
                    : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                }`}
              >
                全部分块 ({nsDocs.length})
              </button>
              {blockStats.map((blk) => (
                <button
                  key={blk.name}
                  type="button"
                  onClick={() => setSelectedBlock(blk.name)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors flex items-center gap-1.5 ${
                    selectedBlock === blk.name
                      ? 'bg-[#1C1B18] text-white'
                      : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                  }`}
                >
                  <span>{blk.name}</span>
                  <span className="font-mono text-[10px] opacity-75">
                    {blk.approved}/{blk.total}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Split Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Doc Queue (4 cols) */}
            <GlassCard padding="md" className="lg:col-span-4 flex flex-col gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8C887F] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder={`检索 ${ragNamespace === 'wiki' ? 'Wiki 实体' : '审核模板'}、挂载路径或别名...`}
                  className="w-full pl-8 pr-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] placeholder:text-[#8C887F] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                />
              </div>

              <div className="flex flex-col gap-2 max-h-[680px] overflow-y-auto pr-1">
                {filteredDocs.map((doc) => {
                  const active = currentDoc?.id === doc.id;
                  const docDirectMounts = mounts.filter((m) => m.targetDocId === doc.id);
                  const firstMount = docDirectMounts[0];
                  const thumbAssetId =
                    firstMount?.assetId ?? doc.primaryAssetId;
                  const thumb = thumbAssetId
                    ? assets.find((a) => a.id === thumbAssetId)?.previewUrl
                    : null;

                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`p-3 rounded-2xl text-left border transition-all flex items-start gap-3 ${
                        active
                          ? 'bg-white/94 border-[#D97757]/60 shadow-[0_6px_18px_rgba(217,119,87,0.12)]'
                          : 'bg-white/48 border-white/75 hover:bg-white/78'
                      }`}
                    >
                      <div className="w-11 h-11 rounded-xl bg-[#EFEAE0] overflow-hidden shrink-0 flex items-center justify-center border border-[#1C1B18]/8">
                        {thumb ? (
                          <CroppedAssetPreview
                            src={thumb}
                            alt={doc.title}
                            cropRegion={firstMount?.cropRegion}
                            className="w-full h-full"
                          />
                        ) : doc.namespace === 'wiki' ? (
                          <BookOpen className="w-4 h-4 text-[#8C887F]" />
                        ) : (
                          <FileCode2 className="w-4 h-4 text-[#8C887F]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-semibold text-[#1C1B18] truncate">
                            {doc.title}
                          </span>
                          {reviewBadge(doc.reviewState)}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#8C887F] truncate mt-1">
                          {doc.mountPath}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[10px] text-[#5F5C55]">
                          <span>直接挂载 {docDirectMounts.length}</span>
                          <span>·</span>
                          <span>跨空间链接 {doc.linkedDocIds.length}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </GlassCard>

            {/* Right Main Reviewer + Filesystem Mounts (8 cols) */}
            <div className="lg:col-span-8 flex flex-col gap-5">
              {currentDoc && (
                <>
                  {/* 1. Document Content & Bidirectional Links */}
                  <GlassCard padding="lg" className="flex flex-col gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold ${
                              currentDoc.namespace === 'wiki'
                                ? 'bg-[#2F855A] text-white'
                                : 'bg-[#D97757] text-white'
                            }`}
                          >
                            {currentDoc.namespace === 'wiki' ? '/wiki' : '/templates'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#1C1B18] text-white text-[10px] font-mono">
                            {currentDoc.priority}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white/80 text-[#5F5C55] text-[11px] border border-[#1C1B18]/8">
                            {currentDoc.blockName}
                          </span>
                          {reviewBadge(currentDoc.reviewState)}
                        </div>
                        <h2 className="font-serif text-2xl font-semibold text-[#1C1B18] mt-2">
                          {currentDoc.title}
                        </h2>
                        <div className="text-[11px] font-mono text-[#8C887F] mt-1 break-all flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
                          <span>{currentDoc.mountPath}</span>
                        </div>
                      </div>

                      {/* Review & Model Summary Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={summarizing}
                          onClick={handleSummarizeDoc}
                          title={`使用部署模型 ${vlmModel?.name ?? 'Qwen3.8-Flash-Next'} 总结上下文`}
                          className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[#D97757]/12 hover:bg-[#D97757] text-[#C66343] hover:text-white border border-[#D97757]/25 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          {summarizing ? '总结中...' : 'Flash-Next 总结'}
                        </button>
                        <button
                          type="button"
                          onClick={() => markDocReviewState(currentDoc.id, 'approved')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors ${
                            currentDoc.reviewState === 'approved'
                              ? 'bg-[#2F855A] text-white'
                              : 'bg-white/75 hover:bg-white text-[#246A47] border border-[#2F855A]/25'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          审阅通过
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            markDocReviewState(currentDoc.id, 'needs_revision')
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 transition-colors ${
                            currentDoc.reviewState === 'needs_revision'
                              ? 'bg-[#C54B38] text-white'
                              : 'bg-white/75 hover:bg-white text-[#B33D2B] border border-[#C54B38]/25'
                          }`}
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          需修订
                        </button>
                      </div>
                    </div>

                    {/* Closed-world Qwen3.8-Flash-Next Summary Panel */}
                    {summaryMap[currentDoc.id] && (
                      <div className="p-4 rounded-2xl bg-gradient-to-br from-[#FFFDF8]/90 to-[#F6EAE1]/75 border border-[#D97757]/30 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1B18]">
                            <Wand2 className="w-3.5 h-3.5 text-[#D97757]" />
                            <span>{summaryMap[currentDoc.id].modelName} 上下文智能总结</span>
                            <span className="px-2 py-0.5 rounded-full bg-white/85 text-[10px] font-mono text-[#5F5C55] border border-[#1C1B18]/8">
                              封闭世界上下文 · 零外部知识幻觉
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSummaryMap((prev) => {
                                const next = { ...prev };
                                delete next[currentDoc.id];
                                return next;
                              })
                            }
                            className="p-1 rounded-lg text-[#8C887F] hover:text-[#1C1B18]"
                            aria-label="收起总结"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-xs text-[#1C1B18] leading-relaxed">
                          {summaryMap[currentDoc.id].tldr}
                        </p>

                        {summaryMap[currentDoc.id].keyVisualPoints.length > 0 && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {summaryMap[currentDoc.id].keyVisualPoints.map((pt, i) => (
                              <div
                                key={i}
                                className="px-2.5 py-1.5 rounded-xl bg-white/75 text-[11px] text-[#5F5C55]"
                              >
                                • {pt}
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="text-[11px] text-[#246A47] font-medium pt-1 border-t border-[#1C1B18]/8">
                          {summaryMap[currentDoc.id].consistencyNote}
                        </div>
                      </div>
                    )}

                    {/* Content / Chunks Tabs */}
                    <div className="flex items-center justify-between border-b border-[#1C1B18]/8 pb-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDocContentTab('full')}
                          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                            docContentTab === 'full'
                              ? 'bg-[#1C1B18] text-white'
                              : 'text-[#5F5C55] hover:bg-white/70'
                          }`}
                        >
                          完整正文与规则
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocContentTab('chunks')}
                          className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                            docContentTab === 'chunks'
                              ? 'bg-[#1C1B18] text-white'
                              : 'text-[#5F5C55] hover:bg-white/70'
                          }`}
                        >
                          检索切片 Chunks ({currentDoc.chunks.length})
                        </button>
                      </div>
                      <span className="text-[11px] font-mono text-[#8C887F]">
                        更新于 {currentDoc.updatedAt}
                      </span>
                    </div>

                    {docContentTab === 'full' ? (
                      <div className="space-y-3">
                        <div className="p-4 rounded-2xl glass-inset text-xs text-[#1C1B18] leading-relaxed whitespace-pre-line font-sans">
                          {currentDoc.bodyMarkdown}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-2xl bg-white/60 border border-white">
                            <div className="text-[11px] font-semibold text-[#1C1B18] mb-1.5">
                              约束规则 ({currentDoc.rules.length})
                            </div>
                            <ul className="space-y-1 text-xs text-[#5F5C55]">
                              {currentDoc.rules.map((r, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                  <span className="text-[#D97757]">•</span>
                                  <span>{r}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div className="p-3 rounded-2xl bg-white/60 border border-white">
                            <div className="text-[11px] font-semibold text-[#1C1B18] mb-1.5">
                              本地归一化别名 ({currentDoc.aliases.length})
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {currentDoc.aliases.map((al) => (
                                <span
                                  key={al}
                                  className="px-2 py-0.5 rounded-full bg-white text-[11px] text-[#5F5C55] border border-[#1C1B18]/8"
                                >
                                  {al}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {currentDoc.chunks.map((chk, idx) => (
                          <div
                            key={chk.id}
                            className="p-3.5 rounded-2xl bg-white/68 border border-white space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#1C1B18]">
                                #{idx + 1} · {chk.heading}
                              </span>
                              <span className="font-mono text-[10.5px] text-[#8C887F]">
                                {chk.id} · {chk.tokens} tokens
                              </span>
                            </div>
                            <p className="text-xs text-[#5F5C55] leading-relaxed">
                              {chk.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Bidirectional Wiki <-> Template Links */}
                    <div className="pt-3 border-t border-[#1C1B18]/8 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1C1B18] flex items-center gap-1.5">
                          <Link2 className="w-3.5 h-3.5 text-[#D97757]" />
                          {currentDoc.namespace === 'wiki'
                            ? `引用此 Wiki 实体的审核模板 (${linkedDocs.length})`
                            : `此模板符号链接关联的 Wiki 实体 (${linkedDocs.length})`}
                        </span>

                        {linkableCounterpartDocs.length > 0 && (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={linkCandidateId}
                              onChange={(e) => setLinkCandidateId(e.target.value)}
                              className="px-2.5 py-1 rounded-xl glass-inset text-[11px] text-[#1C1B18] focus:outline-none"
                            >
                              <option value="">
                                + 添加{currentDoc.namespace === 'wiki' ? '关联模板' : '关联 Wiki'}...
                              </option>
                              {linkableCounterpartDocs.map((cd) => (
                                <option key={cd.id} value={cd.id}>
                                  {cd.title}
                                </option>
                              ))}
                            </select>
                            {linkCandidateId && (
                              <button
                                type="button"
                                onClick={() => {
                                  linkDocsBidirectional(currentDoc.id, linkCandidateId);
                                  setLinkCandidateId('');
                                }}
                                className="px-2.5 py-1 rounded-xl bg-[#1C1B18] text-white text-[11px] font-medium"
                              >
                                建立链接
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {linkedDocs.length === 0 ? (
                        <div className="text-xs text-[#8C887F]">
                          暂无跨空间双向关联，可通过上方下拉建立 Wiki ↔ Template 链接。
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {linkedDocs.map((ld) => (
                            <button
                              key={ld.id}
                              type="button"
                              onClick={() => openDocInStudio(ld.id)}
                              className="p-2.5 rounded-2xl bg-white/75 hover:bg-white border border-white text-left flex items-center justify-between gap-2 transition-all group"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-semibold ${
                                      ld.namespace === 'wiki'
                                        ? 'bg-[#2F855A]/14 text-[#246A47]'
                                        : 'bg-[#D97757]/14 text-[#B85B3B]'
                                    }`}
                                  >
                                    {ld.namespace === 'wiki' ? '/wiki' : '/templates'}
                                  </span>
                                  <span className="text-xs font-medium text-[#1C1B18] truncate">
                                    {ld.title}
                                  </span>
                                </div>
                                <div className="text-[10px] font-mono text-[#8C887F] truncate mt-0.5">
                                  {ld.mountPath}
                                </div>
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-[#D97757] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </GlassCard>

                  {/* 2. Filesystem Mount Table + 5-Layer Local Alignment Funnel */}
                  <GlassCard padding="lg" className="flex flex-col gap-5">
                    {/* Active Mounts */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div>
                          <h3 className="font-serif text-lg font-semibold text-[#1C1B18] flex items-center gap-2">
                            <HardDrive className="w-4 h-4 text-[#2F855A]" />
                            类文件系统图片挂载表
                          </h3>
                          <p className="text-xs text-[#5F5C55]">
                            {currentDoc.namespace === 'wiki'
                              ? 'Wiki 空间持有标准参考图 (canonical) 权威挂载点'
                              : 'Template 空间通过 symlink 继承 Wiki 标准图，仅在此存放判例附件 (case_attachment)'}
                          </p>
                        </div>
                      </div>

                      {directMounts.length === 0 && symlinkMounts.length === 0 ? (
                        <div className="p-4 rounded-2xl border border-dashed border-[#1C1B18]/18 bg-white/40 text-center text-xs text-[#8C887F]">
                          当前文档尚无任何挂载或符号链接继承的图片，请在下方本地对齐池选择图片挂载
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {directMounts.map((mnt) => {
                            const asset = assets.find((a) => a.id === mnt.assetId);
                            if (!asset) return null;
                            const isConfirmed = mnt.confirmState === 'confirmed';
                            const ev = evaluateAssetEligibility(asset);
                            const routingMeta = ROUTING_CLASS_META[ev.routingClass];
                            return (
                              <div
                                key={mnt.id}
                                className="p-3 rounded-2xl bg-white/80 border border-white flex flex-wrap items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <CroppedAssetPreview
                                    src={asset.previewUrl}
                                    alt={asset.nameZh}
                                    cropRegion={mnt.cropRegion}
                                    showCropBadge={Boolean(mnt.cropRegion)}
                                    onClick={() => inspectAssetInHub(asset.id)}
                                    className="w-14 h-14 rounded-xl shrink-0 border border-[#1C1B18]/8"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-semibold text-[#1C1B18]">
                                        {asset.nameZh}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-semibold ${
                                          asset.mediaKind === 'vector'
                                            ? 'bg-[#6B46C1]/14 text-[#553C9A]'
                                            : 'bg-[#1C1B18]/8 text-[#5F5C55]'
                                        }`}
                                      >
                                        {asset.mediaKind === 'vector' ? 'SVG 矢量' : asset.format}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-medium ${routingMeta.badgeCls}`}
                                      >
                                        {routingMeta.shortLabel}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-[#1C1B18]/8 font-mono text-[10px] text-[#1C1B18]">
                                        {mnt.mountType}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                          isConfirmed
                                            ? 'bg-[#2F855A]/14 text-[#246A47]'
                                            : 'bg-[#C07A28]/14 text-[#9C611B]'
                                        }`}
                                      >
                                        {isConfirmed ? '已确认挂载' : '待人工确认'}
                                      </span>
                                    </div>
                                    <div className="text-[10.5px] font-mono text-[#8C887F] mt-0.5 truncate">
                                      inode:{asset.sha256.slice(0, 10)} · {asset.renditions.length} 尺寸 · role:
                                      {mnt.role} · 置信 {Math.round(mnt.confidence * 100)}%
                                    </div>
                                    {mnt.cropRegion && (
                                      <div className="text-[10.5px] font-mono text-[#C66343] mt-0.5 flex flex-wrap items-center gap-1.5">
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#D97757]/12">
                                          <Scissors className="w-2.5 h-2.5" />
                                          局部裁剪 · {mnt.cropLabel ?? '自定义区域'}
                                        </span>
                                        <span className="text-[#8C887F]">
                                          ({Math.round(mnt.cropRegion.x * 100)}%,{' '}
                                          {Math.round(mnt.cropRegion.y * 100)}%,{' '}
                                          {Math.round(mnt.cropRegion.w * 100)}%×
                                          {Math.round(mnt.cropRegion.h * 100)}%)
                                        </span>
                                      </div>
                                    )}
                                    {mnt.vlmVerdict && (
                                      <div className="text-[11px] text-[#246A47] mt-1">
                                        {mnt.vlmVerdict}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCropModal(asset.id, {
                                        presetDocId: currentDoc.id,
                                        editMountId: mnt.id,
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-[#D97757]/10 text-[#1C1B18] hover:text-[#C66343] border border-[#1C1B18]/10 text-xs font-medium flex items-center gap-1 transition-colors"
                                    title="调整此挂载点的局部裁剪框"
                                  >
                                    <Scissors className="w-3.5 h-3.5 text-[#D97757]" />
                                    裁剪
                                  </button>
                                  {!isConfirmed && (
                                    <button
                                      type="button"
                                      onClick={() => confirmAssetMount(mnt.id)}
                                      className="px-3 py-1.5 rounded-xl bg-[#2F855A] hover:bg-[#256D49] text-white text-xs font-medium flex items-center gap-1"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      确认挂载
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => unmountAsset(mnt.id)}
                                    className="p-2 rounded-xl bg-white hover:bg-[#C54B38]/10 text-[#8C887F] hover:text-[#C54B38] border border-[#1C1B18]/8 transition-colors"
                                    title="卸载此挂载点"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {/* Inherited symlink mounts on templates */}
                          {symlinkMounts.map((sym) => (
                            <div
                              key={`${sym.mountId}_${sym.sourceDoc.id}`}
                              className="p-3 rounded-2xl bg-[#2F855A]/6 border border-[#2F855A]/15 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <img
                                  src={sym.asset.previewUrl}
                                  alt={sym.asset.nameZh}
                                  className="w-12 h-12 rounded-xl object-cover bg-[#F3EFE6] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-semibold text-[#1C1B18]">
                                      {sym.asset.nameZh}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-[#2F855A]/15 text-[#246A47] font-mono text-[10px]">
                                      symlink (只读继承)
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] font-mono text-[#5F5C55] truncate mt-0.5">
                                    继承自 {sym.sourceDoc.mountPath}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openDocInStudio(sym.sourceDoc.id)}
                                className="px-2.5 py-1 rounded-xl bg-white/85 text-[11px] font-medium text-[#246A47] hover:bg-white border border-[#2F855A]/20"
                              >
                                查看原 Wiki 挂载
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Offline-First 5-Layer Alignment Candidate Pool */}
                    <div className="pt-4 border-t border-[#1C1B18]/8">
                      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                        <div>
                          <h3 className="font-serif text-lg font-semibold text-[#1C1B18] flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-[#D97757]" />
                            离线优先 5 层图文对齐候选池
                          </h3>
                          <p className="text-xs text-[#5F5C55] flex items-center gap-2 mt-0.5">
                            <span>L0 结构锚点 + L1 别名词法 + L2 本地特征实时打分；灰区可直调已部署 VLM</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 font-mono text-[10px]">
                              <Cpu className="w-3 h-3 text-[#D97757]" />
                              {vlmModel?.name ?? '未绑定 VLM'}
                              <SignalLight
                                status={
                                  vlmModel?.status === 'running'
                                    ? 'connected'
                                    : vlmModel?.status === 'offline'
                                      ? 'disconnected'
                                      : 'degraded'
                                }
                                size="sm"
                              />
                            </span>
                          </p>
                        </div>

                        <div className="relative w-full sm:w-56">
                          <Search className="w-3.5 h-3.5 text-[#8C887F] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={assetSearch}
                            onChange={(e) => setAssetSearch(e.target.value)}
                            placeholder="检索资产名称或标签..."
                            className="w-full pl-8 pr-3 py-1.5 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
                        {alignmentPool.slice(0, 8).map(({ asset, total, signals, isCandidate }) => {
                          const key = `${currentDoc.id}:${asset.id}`;
                          const fb = vlmFeedback[key];
                          const ev = evaluateAssetEligibility(asset);
                          const routingMeta = ROUTING_CLASS_META[ev.routingClass];
                          const targetMountType: MountType =
                            currentDoc.namespace === 'wiki' ? 'canonical' : 'case_attachment';
                          const targetRole: MountRole =
                            currentDoc.namespace === 'wiki' ? 'standard_ref' : 'positive_case';

                          return (
                            <div
                              key={asset.id}
                              className={`p-3 rounded-2xl border flex flex-col gap-2.5 ${
                                isCandidate
                                  ? 'bg-white/90 border-[#C07A28]/45 shadow-xs'
                                  : 'bg-white/58 border-white/85'
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <img
                                  src={asset.previewUrl}
                                  alt={asset.nameZh}
                                  className="w-13 h-13 rounded-xl object-cover bg-[#F3EFE6] shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-xs font-semibold text-[#1C1B18] truncate">
                                      {asset.nameZh}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md font-mono text-[10.5px] font-semibold ${
                                        total >= 75
                                          ? 'bg-[#2F855A]/14 text-[#246A47]'
                                          : 'bg-[#1C1B18]/7 text-[#5F5C55]'
                                      }`}
                                    >
                                      {total}%
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1 mt-1">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${
                                        asset.mediaKind === 'vector'
                                          ? 'bg-[#6B46C1]/14 text-[#553C9A]'
                                          : 'bg-[#1C1B18]/8 text-[#5F5C55]'
                                      }`}
                                    >
                                      {asset.mediaKind === 'vector' ? 'SVG 矢量' : asset.format}
                                    </span>
                                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${routingMeta.badgeCls}`}>
                                      {routingMeta.shortLabel}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 grid grid-cols-3 gap-1 text-[10px] font-mono text-[#5F5C55]">
                                    <span className="bg-white/75 px-1.5 py-0.5 rounded">
                                      L0 {(signals.l0Anchor * 100).toFixed(0)}
                                    </span>
                                    <span className="bg-white/75 px-1.5 py-0.5 rounded">
                                      L1 {(signals.l1Lexical * 100).toFixed(0)}
                                    </span>
                                    <span className="bg-white/75 px-1.5 py-0.5 rounded">
                                      L2 {(signals.l2LocalVisual * 100).toFixed(0)}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {currentDoc.namespace === 'wiki' &&
                                ev.routingClass === 'gen_only' && (
                                  <div className="px-2 py-1 rounded-lg bg-[#C07A28]/10 text-[#9C611B] text-[10px]">
                                    提示：该图为仅生图底材/贴图，挂载 /wiki 前请确认仅作对照。
                                  </div>
                                )}

                              {fb && (
                                <div
                                  className={`p-2 rounded-xl text-[11px] leading-snug ${
                                    fb.ok
                                      ? 'bg-[#2F855A]/10 text-[#246A47]'
                                      : 'bg-[#C54B38]/10 text-[#B33D2B]'
                                  }`}
                                >
                                  {fb.verdict}
                                </div>
                              )}

                              <div className="flex items-center gap-1.5 mt-auto">
                                <button
                                  type="button"
                                  disabled={verifyingAssetId === asset.id}
                                  onClick={() => handleVlmVerify(asset.id)}
                                  className="px-2 py-1.5 rounded-xl bg-white/85 hover:bg-white text-[11px] font-medium text-[#1C1B18] border border-[#1C1B18]/10 flex items-center gap-1 transition-colors disabled:opacity-50"
                                >
                                  <Cpu className="w-3 h-3 text-[#D97757]" />
                                  {verifyingAssetId === asset.id ? '核验中...' : 'VLM'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openCropModal(asset.id, { presetDocId: currentDoc.id })
                                  }
                                  className="px-2 py-1.5 rounded-xl bg-white/85 hover:bg-white text-[11px] font-medium text-[#1C1B18] border border-[#1C1B18]/10 flex items-center gap-1 transition-colors"
                                >
                                  <Scissors className="w-3 h-3 text-[#D97757]" />
                                  裁剪挂载
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    mountAssetToDoc(
                                      asset.id,
                                      currentDoc.id,
                                      targetMountType,
                                      targetRole,
                                      'confirmed'
                                    )
                                  }
                                  className="flex-1 py-1.5 px-2 rounded-xl bg-[#D97757] hover:bg-[#C66343] text-white text-[11px] font-medium flex items-center justify-center gap-1 transition-colors"
                                >
                                  <HardDrive className="w-3 h-3" />
                                  整图挂载
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </GlassCard>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
};
