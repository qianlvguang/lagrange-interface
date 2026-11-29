import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FileCode2,
  Folder,
  FolderOpen,
  FolderTree,
  Layers,
  Link2,
  Search,
} from 'lucide-react';
import {
  RAG_QUARANTINE_TREE,
  RAG_TEMPLATE_TREE,
  RAG_TREE_SUMMARY,
  RAG_WIKI_TREE,
  type RagTreeNode,
} from '../../data/ragDocTree';
import { GlassCard } from '../common/GlassCard';

type TreeSpace = 'wiki' | 'template' | 'quarantine';

function collectAllPaths(nodes: RagTreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.children.length > 0) {
      out.push(n.path);
      out.push(...collectAllPaths(n.children));
    }
  }
  return out;
}

function findNodeByPath(nodes: RagTreeNode[], path: string): RagTreeNode | null {
  for (const n of nodes) {
    if (n.path === path) return n;
    const found = findNodeByPath(n.children, path);
    if (found) return found;
  }
  return null;
}

function collectLeafSamples(node: RagTreeNode): RagTreeNode['samples'] {
  if (node.samples.length > 0) return node.samples;
  const out: RagTreeNode['samples'] = [];
  for (const c of node.children) {
    out.push(...collectLeafSamples(c));
    if (out.length >= 12) break;
  }
  return out.slice(0, 12);
}

function filterTree(
  nodes: RagTreeNode[],
  query: string,
  statusMode: 'all' | 'has_unmatched' | 'has_pending'
): RagTreeNode[] {
  const q = query.trim().toLowerCase();
  const result: RagTreeNode[] = [];

  for (const node of nodes) {
    const filteredChildren = filterTree(node.children, query, statusMode);

    const statusOk =
      statusMode === 'all' ||
      (statusMode === 'has_unmatched' && node.unmatched > 0) ||
      (statusMode === 'has_pending' && node.pending > 0);

    const selfMatchesQuery =
      !q ||
      node.name.toLowerCase().includes(q) ||
      node.path.toLowerCase().includes(q) ||
      node.legacyFolders.some((lf) => lf.folder.toLowerCase().includes(q)) ||
      node.samples.some(
        (s) =>
          s.title.toLowerCase().includes(q) || s.docId.toLowerCase().includes(q)
      );

    if ((statusOk && selfMatchesQuery) || filteredChildren.length > 0) {
      result.push({
        ...node,
        children: filteredChildren.length > 0 ? filteredChildren : node.children,
      });
    }
  }
  return result;
}

export const RagTreeExplorer: React.FC = () => {
  const [space, setSpace] = useState<TreeSpace>('wiki');
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set(RAG_WIKI_TREE.slice(0, 2).map((n) => n.path))
  );
  const [selectedPath, setSelectedPath] = useState<string>(
    RAG_WIKI_TREE[0]?.path ?? ''
  );
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'has_unmatched' | 'has_pending'
  >('all');

  const activeRoots = useMemo(() => {
    if (space === 'wiki') return RAG_WIKI_TREE;
    if (space === 'template') return RAG_TEMPLATE_TREE;
    return RAG_QUARANTINE_TREE;
  }, [space]);

  const switchSpace = (next: TreeSpace) => {
    setSpace(next);
    const roots =
      next === 'wiki'
        ? RAG_WIKI_TREE
        : next === 'template'
          ? RAG_TEMPLATE_TREE
          : RAG_QUARANTINE_TREE;
    setExpandedPaths(new Set(roots.slice(0, 2).map((r) => r.path)));
    setSelectedPath(roots[0]?.path ?? '');
  };

  const allExpandablePaths = useMemo(
    () => collectAllPaths(activeRoots),
    [activeRoots]
  );

  const visibleTree = useMemo(
    () => filterTree(activeRoots, query, statusFilter),
    [activeRoots, query, statusFilter]
  );

  const selectedNode = useMemo(
    () => findNodeByPath(activeRoots, selectedPath) ?? activeRoots[0] ?? null,
    [activeRoots, selectedPath]
  );

  const toggleExpand = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const expandAll = () => setExpandedPaths(new Set(allExpandablePaths));
  const collapseAll = () => setExpandedPaths(new Set());

  const renderTreeNodes = (nodes: RagTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isExpanded =
        query.trim().length > 0 ? true : expandedPaths.has(node.path);
      const isSelected = selectedNode?.path === node.path;
      const matchedPct = Math.round(
        (node.matched / Math.max(1, node.count)) * 100
      );

      return (
        <div key={node.path} className="select-none">
          <div
            onClick={() => {
              setSelectedPath(node.path);
              if (hasChildren && !expandedPaths.has(node.path)) {
                toggleExpand(node.path);
              }
            }}
            style={{ paddingLeft: `${depth * 16 + 10}px` }}
            className={`group pr-2.5 py-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition-all ${
              isSelected
                ? 'bg-white/92 border border-[#D97757]/55 shadow-[0_4px_14px_rgba(217,119,87,0.12)]'
                : 'border border-transparent hover:bg-white/60'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpand(node.path);
                  }}
                  className="p-0.5 rounded-md text-[#8C887F] hover:text-[#1C1B18] hover:bg-[#1C1B18]/6 shrink-0"
                  aria-label={isExpanded ? '折叠目录' : '展开目录'}
                >
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <span className="w-4.5 shrink-0" />
              )}

              {node.anomalyCount > 0 && depth === 0 ? (
                <AlertTriangle className="w-3.5 h-3.5 text-[#C07A28] shrink-0" />
              ) : hasChildren && isExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-[#D97757] shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-[#5F5C55] shrink-0" />
              )}

              <span
                className={`text-xs truncate ${
                  depth === 0
                    ? 'font-semibold text-[#1C1B18]'
                    : 'font-medium text-[#1C1B18]'
                }`}
              >
                {node.name}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {node.crossLinkCount > 0 && (
                <span className="hidden xl:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#D97757]/10 text-[#C66343] font-mono text-[10px]">
                  <Link2 className="w-2.5 h-2.5" />
                  {node.crossLinkCount}
                </span>
              )}
              <div className="hidden sm:flex w-11 h-1.5 rounded-full bg-[#1C1B18]/8 overflow-hidden">
                <div
                  className="h-full bg-[#2F855A]"
                  style={{ width: `${matchedPct}%` }}
                />
              </div>
              <span className="text-[10.5px] font-mono text-[#5F5C55] min-w-[38px] text-right">
                {node.count.toLocaleString()}
              </span>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {hasChildren && isExpanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18 }}
                className="overflow-hidden"
              >
                <div className="mt-0.5 space-y-0.5">
                  {renderTreeNodes(node.children, depth + 1)}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      );
    });
  };

  const previewSamples = useMemo(
    () => (selectedNode ? collectLeafSamples(selectedNode) : []),
    [selectedNode]
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Dual-Namespace Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <GlassCard padding="sm">
          <div className="text-[11px] text-[#5F5C55]">Wiki 百科空间 (/wiki)</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1C1B18]">
            {RAG_TREE_SUMMARY.wikiDocCount.toLocaleString()}
            <span className="text-xs font-sans font-normal text-[#8C887F] ml-1.5">
              {RAG_TREE_SUMMARY.wikiRootCount} 根域 / {RAG_TREE_SUMMARY.wikiLeafCount} 叶子
            </span>
          </div>
        </GlassCard>
        <GlassCard padding="sm">
          <div className="text-[11px] text-[#5F5C55]">审核模板空间 (/templates)</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1C1B18]">
            {RAG_TREE_SUMMARY.templateDocCount.toLocaleString()}
            <span className="text-xs font-sans font-normal text-[#8C887F] ml-1.5">
              {RAG_TREE_SUMMARY.templateRootCount} 根域 / {RAG_TREE_SUMMARY.templateLeafCount} 叶子
            </span>
          </div>
        </GlassCard>
        <GlassCard padding="sm">
          <div className="text-[11px] text-[#5F5C55]">跨空间自动符号链接</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1C1B18]">
            {RAG_TREE_SUMMARY.crossLinkPairs}
            <span className="text-xs font-sans font-normal text-[#8C887F] ml-1.5">
              对 ({RAG_TREE_SUMMARY.crossLinkedTemplates} 模板 ↔ {RAG_TREE_SUMMARY.crossLinkedWikis} Wiki)
            </span>
          </div>
        </GlassCard>
        <GlassCard padding="sm">
          <div className="text-[11px] text-[#5F5C55]">收敛前原始目录</div>
          <div className="mt-1 font-serif text-2xl font-semibold text-[#1C1B18]">
            {RAG_TREE_SUMMARY.legacyFolderCount} → 8
            <span className="text-xs font-sans font-normal text-[#8C887F] ml-1.5">
              + {RAG_TREE_SUMMARY.quarantineDocCount} 条异常隔离
            </span>
          </div>
        </GlassCard>
      </div>

      {/* Physical Isolation Tabs */}
      <div className="glass-panel rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => switchSpace('wiki')}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              space === 'wiki'
                ? 'bg-[#2F855A] text-white shadow-sm'
                : 'bg-white/60 text-[#5F5C55] hover:bg-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Wiki 百科树 ({RAG_TREE_SUMMARY.wikiDocCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => switchSpace('template')}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              space === 'template'
                ? 'bg-[#D97757] text-white shadow-sm'
                : 'bg-white/60 text-[#5F5C55] hover:bg-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            审核模板树 ({RAG_TREE_SUMMARY.templateDocCount.toLocaleString()})
          </button>
          <button
            type="button"
            onClick={() => switchSpace('quarantine')}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
              space === 'quarantine'
                ? 'bg-[#1C1B18] text-white shadow-sm'
                : 'bg-white/60 text-[#5F5C55] hover:bg-white'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            异常隔离区 ({RAG_TREE_SUMMARY.quarantineDocCount})
          </button>
        </div>

        <span className="text-[11px] font-mono text-[#8C887F] px-2">
          Total {RAG_TREE_SUMMARY.totalDocs.toLocaleString()} Docs · 100% Isolated
        </span>
      </div>

      {/* Interactive Split Tree + Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <GlassCard padding="md" className="lg:col-span-6 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1B18]">
              <FolderTree className="w-4 h-4 text-[#D97757]" />
              {space === 'wiki'
                ? '/wiki 百科目录树'
                : space === 'template'
                  ? '/templates 审核模板目录树'
                  : '/_quarantine 异常隔离树'}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAll}
                className="px-2.5 py-1 rounded-lg bg-white/70 hover:bg-white text-[11px] text-[#5F5C55] border border-[#1C1B18]/8 flex items-center gap-1"
              >
                <ChevronsUpDown className="w-3 h-3" />
                展开全部
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-2.5 py-1 rounded-lg bg-white/70 hover:bg-white text-[11px] text-[#5F5C55] border border-[#1C1B18]/8 flex items-center gap-1"
              >
                <ChevronsDownUp className="w-3 h-3" />
                收起
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#8C887F] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="检索新目录名、旧目录名或样例实体..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
              />
            </div>
            <div className="flex items-center gap-1">
              {[
                { id: 'all', label: '全部' },
                { id: 'has_unmatched', label: '含未配图' },
                { id: 'has_pending', label: '含待确认' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setStatusFilter(t.id as typeof statusFilter)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors ${
                    statusFilter === t.id
                      ? 'bg-[#1C1B18] text-white'
                      : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto pr-1 space-y-1">
            {visibleTree.length > 0 ? (
              renderTreeNodes(visibleTree)
            ) : (
              <div className="py-10 text-center text-xs text-[#8C887F]">
                未找到匹配的目录或文档样例
              </div>
            )}
          </div>
        </GlassCard>

        <GlassCard padding="lg" className="lg:col-span-6 flex flex-col gap-4">
          {selectedNode ? (
            <>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#8C887F] flex-wrap">
                  <Layers className="w-3.5 h-3.5 text-[#D97757]" />
                  <span>{selectedNode.path}</span>
                </div>
                <h2 className="font-serif text-2xl font-semibold text-[#1C1B18] mt-1.5">
                  {selectedNode.name}
                </h2>
                {selectedNode.description && (
                  <p className="text-xs text-[#5F5C55] mt-1.5 leading-relaxed">
                    {selectedNode.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#2F855A]/10 border border-[#2F855A]/15">
                  <div className="text-[11px] text-[#246A47]">已匹配</div>
                  <div className="font-mono text-lg font-semibold text-[#1C1B18] mt-0.5">
                    {selectedNode.matched.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#C07A28]/10 border border-[#C07A28]/15">
                  <div className="text-[11px] text-[#9C611B]">待确认</div>
                  <div className="font-mono text-lg font-semibold text-[#1C1B18] mt-0.5">
                    {selectedNode.pending.toLocaleString()}
                  </div>
                </div>
                <div className="p-3 rounded-2xl bg-[#C54B38]/10 border border-[#C54B38]/15">
                  <div className="text-[11px] text-[#B33D2B]">未配图</div>
                  <div className="font-mono text-lg font-semibold text-[#1C1B18] mt-0.5">
                    {selectedNode.unmatched.toLocaleString()}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#1C1B18] mb-2">
                  整合的原始目录溯源 ({selectedNode.legacyFolders.length})
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                  {selectedNode.legacyFolders.map((lf) => (
                    <span
                      key={lf.folder}
                      className="px-2.5 py-1 rounded-full bg-white/80 border border-[#1C1B18]/8 text-[11px] text-[#5F5C55] font-mono"
                    >
                      {lf.folder}{' '}
                      <strong className="text-[#1C1B18]">({lf.count})</strong>
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#1C1B18] mb-2">
                  代表性文档样例 ({previewSamples.length})
                </div>
                <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
                  {previewSamples.map((s) => (
                    <div
                      key={s.docId}
                      className="p-2.5 rounded-xl bg-white/65 border border-white flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-[#1C1B18] truncate">
                            {s.title}
                          </span>
                          {s.linkedIds && s.linkedIds.length > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#D97757]/12 text-[#C66343] text-[9.5px] font-mono shrink-0">
                              跨链 {s.linkedIds.length}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#8C887F] truncate">
                          {s.docId} · 原目录 {s.legacyFolder}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                          s.status === 'matched'
                            ? 'bg-[#2F855A]/14 text-[#246A47]'
                            : s.status === 'pending'
                              ? 'bg-[#C07A28]/14 text-[#9C611B]'
                              : 'bg-[#C54B38]/12 text-[#B33D2B]'
                        }`}
                      >
                        {s.status === 'matched'
                          ? '已匹配'
                          : s.status === 'pending'
                            ? '待确认'
                            : '未配图'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-xs text-[#8C887F]">
              请在左侧选择任意目录节点查看详情
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
};
