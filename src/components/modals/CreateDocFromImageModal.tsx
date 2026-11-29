import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  FileCode2,
  FilePlus2,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useLagrange } from '../../context/LagrangeContext';
import type { DocNamespace, DocPriority } from '../../types/lagrange';

const WIKI_DOMAINS = ['体育联赛', 'IP 角色', '品牌标识', '商品类目', '纹样与工艺'];
const TEMPLATE_DOMAINS = ['通用审核', '体育审核', '动漫审核', '品牌审核', '奢侈品审核'];
const PRIORITY_OPTIONS: DocPriority[] = ['P0', 'P1', 'P2', 'P3'];

function slugifyId(name: string, ns: DocNamespace): string {
  const prefix = ns === 'wiki' ? 'kb_' : 'tpl_';
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned ? `${prefix}${cleaned}` : `${prefix}asset_${Date.now().toString(36).slice(-4)}`;
}

export const CreateDocFromImageModal: React.FC = () => {
  const {
    createDocModalOpen,
    createDocPresetAssetIds,
    closeCreateDocModal,
    ragNamespace,
    assets,
    createDocFromImages,
  } = useLagrange();

  const [namespace, setNamespace] = useState<DocNamespace>(ragNamespace);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [assetQuery, setAssetQuery] = useState('');
  const [docId, setDocId] = useState('');
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState('品牌标识');
  const [priority, setPriority] = useState<DocPriority>('P1');
  const [aliasesText, setAliasesText] = useState('');
  const [summary, setSummary] = useState('');
  const [rulesText, setRulesText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!createDocModalOpen) return;
    const ns = ragNamespace;
    setNamespace(ns);
    const preset = createDocPresetAssetIds.length
      ? createDocPresetAssetIds
      : assets[0]
        ? [assets[0].id]
        : [];
    setSelectedAssetIds(preset);
    setAssetQuery('');

    const primary = assets.find((a) => a.id === preset[0]);
    if (primary) {
      setTitle(
        ns === 'wiki'
          ? `${primary.nameZh}（${primary.nameEn}）`
          : `${primary.nameZh} 专项审核模板`
      );
      setDocId(slugifyId(primary.nameEn || primary.id, ns));
      setDomain(
        ns === 'wiki'
          ? WIKI_DOMAINS.includes(primary.category)
            ? primary.category
            : '品牌标识'
          : '品牌审核'
      );
      setPriority('P1');
      setAliasesText([primary.nameZh, primary.nameEn, ...primary.tags.slice(0, 2)].join(', '));
      setSummary(
        ns === 'wiki'
          ? `基于图片 Inode ${primary.id}（${primary.nameZh}）建立的 Wiki 百科实体，图片将以 canonical 权威挂载。`
          : `基于图片样本 ${primary.id}（${primary.nameZh}）创建的审核 Prompt 模板，图片将以判例附件挂载。`
      );
      setRulesText(
        ns === 'wiki'
          ? `核验商品表面印刷图案与权威图 ${primary.id} 的几何及配色一致性\n未取得官方授权白名单时触发侵权复核`
          : `对照关联 Wiki 标准图核验图文结构\n局部变体需标注置信度与 BBox 坐标`
      );
    } else {
      setTitle('');
      setDocId(slugifyId('', ns));
      setDomain(ns === 'wiki' ? '品牌标识' : '品牌审核');
      setPriority('P1');
      setAliasesText('');
      setSummary('');
      setRulesText('');
    }
  }, [createDocModalOpen, createDocPresetAssetIds, assets, ragNamespace]);

  const switchNamespace = (nextNs: DocNamespace) => {
    setNamespace(nextNs);
    const baseName = docId.replace(/^(kb_|tpl_)/, '');
    setDocId(`${nextNs === 'wiki' ? 'kb_' : 'tpl_'}${baseName}`);
    setDomain(nextNs === 'wiki' ? WIKI_DOMAINS[0] : TEMPLATE_DOMAINS[0]);
  };

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(
      (a) =>
        a.nameZh.toLowerCase().includes(q) ||
        a.nameEn.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [assets, assetQuery]);

  const toggleAsset = (assetId: string) => {
    setSelectedAssetIds((prev) =>
      prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || selectedAssetIds.length === 0) return;
    setSubmitting(true);
    try {
      await createDocFromImages({
        id: docId,
        namespace,
        title,
        domain,
        priority,
        summary: summary || `基于图片资产 ${selectedAssetIds.join(', ')} 新建。`,
        rules: rulesText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        aliases: aliasesText
          .split(/[,，]/)
          .map((s) => s.trim())
          .filter(Boolean),
        assetIds: selectedAssetIds,
        primaryAssetId: selectedAssetIds[0] ?? null,
      });
      closeCreateDocModal();
    } finally {
      setSubmitting(false);
    }
  };

  const domainOptions = namespace === 'wiki' ? WIKI_DOMAINS : TEMPLATE_DOMAINS;

  return (
    <AnimatePresence>
      {createDocModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCreateDocModal}
            className="absolute inset-0 bg-[#1C1B18]/28 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.22 }}
            className="relative w-full max-w-4xl max-h-[90vh] overflow-hidden glass-panel rounded-3xl flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#1C1B18]/8 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-[#D97757]/14 text-[#D97757] flex items-center justify-center">
                  <FilePlus2 className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#1C1B18]">
                    根据图片创建并挂载新 Doc
                  </h2>
                  <p className="text-xs text-[#5F5C55]">
                    选择挂载至 Wiki 百科空间（权威参考图）或审核模板空间（判例附件）
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCreateDocModal}
                className="p-2 rounded-xl text-[#8C887F] hover:text-[#1C1B18] hover:bg-white/60 transition-colors"
                aria-label="关闭弹窗"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Body */}
            <form
              onSubmit={handleSubmit}
              className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              {/* Left: Asset picker */}
              <div className="lg:col-span-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1C1B18] flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#D97757]" />
                    选择挂载图片（首张为主挂载）
                  </span>
                  <span className="text-[11px] font-mono text-[#8C887F]">
                    已选 {selectedAssetIds.length} 张
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#8C887F] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={assetQuery}
                    onChange={(e) => setAssetQuery(e.target.value)}
                    placeholder="检索资产名称、ID 或标签..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] placeholder:text-[#8C887F] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                  {filteredAssets.map((asset) => {
                    const selectedIdx = selectedAssetIds.indexOf(asset.id);
                    const isSelected = selectedIdx >= 0;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => toggleAsset(asset.id)}
                        className={`relative p-2 rounded-2xl text-left border transition-all ${
                          isSelected
                            ? 'bg-white/90 border-[#D97757] shadow-[0_4px_14px_rgba(217,119,87,0.16)]'
                            : 'bg-white/50 border-white/80 hover:bg-white/80'
                        }`}
                      >
                        <div className="aspect-square rounded-xl overflow-hidden bg-[#F3EFE6] mb-1.5 relative">
                          <img
                            src={asset.previewUrl}
                            alt={asset.nameZh}
                            className="w-full h-full object-cover"
                          />
                          {isSelected && (
                            <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#D97757] text-white flex items-center justify-center shadow">
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                          {selectedIdx === 0 && (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#1C1B18]/80 text-[9px] text-white font-medium">
                              主挂载
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-medium text-[#1C1B18] truncate">
                          {asset.nameZh}
                        </div>
                        <div className="text-[10px] font-mono text-[#8C887F] truncate">
                          {asset.id}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Namespace & Metadata form */}
              <div className="lg:col-span-7 flex flex-col gap-3.5">
                {/* Namespace isolation switch */}
                <div>
                  <label className="block text-xs font-medium text-[#5F5C55] mb-1.5">
                    目标命名空间（物理隔离）
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => switchNamespace('wiki')}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all ${
                        namespace === 'wiki'
                          ? 'bg-[#2F855A]/12 border-[#2F855A]/50 text-[#1C1B18]'
                          : 'bg-white/60 border-white text-[#5F5C55]'
                      }`}
                    >
                      <BookOpen className="w-4 h-4 text-[#2F855A] shrink-0" />
                      <div>
                        <div className="text-xs font-semibold">Wiki 百科 (/wiki)</div>
                        <div className="text-[10px] text-[#5F5C55]">挂载类型: canonical</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchNamespace('template')}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all ${
                        namespace === 'template'
                          ? 'bg-[#D97757]/12 border-[#D97757]/50 text-[#1C1B18]'
                          : 'bg-white/60 border-white text-[#5F5C55]'
                      }`}
                    >
                      <FileCode2 className="w-4 h-4 text-[#D97757] shrink-0" />
                      <div>
                        <div className="text-xs font-semibold">审核模板 (/templates)</div>
                        <div className="text-[10px] text-[#5F5C55]">挂载类型: case_attachment</div>
                      </div>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                      文档标题 *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                      Doc ID
                    </label>
                    <input
                      type="text"
                      value={docId}
                      onChange={(e) => setDocId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl glass-inset text-xs font-mono text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                      所属分类目录
                    </label>
                    <select
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                    >
                      {domainOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                      优先级
                    </label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {PRIORITY_OPTIONS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`py-2 rounded-xl text-xs font-mono font-medium transition-colors ${
                            priority === p
                              ? 'bg-[#1C1B18] text-white'
                              : 'bg-white/60 text-[#5F5C55] hover:bg-white'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                    别名与对齐关键词（逗号分隔）
                  </label>
                  <input
                    type="text"
                    value={aliasesText}
                    onChange={(e) => setAliasesText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                    语义摘要 / 模板指令
                  </label>
                  <textarea
                    rows={2}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35 resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5F5C55] mb-1">
                    结构化判定规则（每行一条）
                  </label>
                  <textarea
                    rows={2}
                    value={rulesText}
                    onChange={(e) => setRulesText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl glass-inset text-xs text-[#1C1B18] focus:outline-none focus:ring-2 focus:ring-[#D97757]/35 resize-none"
                  />
                </div>

                <div className="p-3 rounded-2xl bg-[#D97757]/8 border border-[#D97757]/18 flex items-center gap-2 text-xs text-[#5F5C55]">
                  <Sparkles className="w-4 h-4 text-[#D97757] shrink-0" />
                  <span className="font-mono text-[11px] truncate">
                    挂载路径预览：{namespace === 'wiki' ? '/wiki' : '/templates'}/{domain}/{docId || 'new_doc'}
                  </span>
                </div>
              </div>
            </form>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-[#1C1B18]/8 flex items-center justify-between bg-white/35">
              <div className="text-xs text-[#5F5C55]">
                {selectedAssetIds.length === 0 ? (
                  <span className="text-[#C54B38]">请至少选择 1 张图片资产</span>
                ) : (
                  <span>
                    主挂载 Inode：<strong className="font-mono text-[#1C1B18]">{selectedAssetIds[0]}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={closeCreateDocModal}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-white/70 hover:bg-white text-[#5F5C55] transition-colors"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={submitting || !title.trim() || selectedAssetIds.length === 0}
                  onClick={handleSubmit}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-[#D97757] hover:bg-[#C66343] text-white shadow-[0_6px_16px_rgba(217,119,87,0.28)] flex items-center gap-1.5 transition-all disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {submitting ? '正在建档...' : '确认建档并挂载'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
