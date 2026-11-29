import type {
  AssetEligibilityEvaluation,
  AssetRoutingClass,
  AssetUsage,
  EditMaterialRole,
  EligibilityGateCheck,
  ImageAsset,
  RenditionTier,
} from '../types/lagrange';

export const ROUTING_CLASS_META: Record<
  AssetRoutingClass,
  {
    label: string;
    shortLabel: string;
    badgeCls: string;
    cardTintCls: string;
    description: string;
  }
> = {
  dual_full: {
    label: '全能双属性 (百科+二创+编辑)',
    shortLabel: '全能双属性',
    badgeCls: 'bg-[#2F855A]/15 text-[#246A47] border border-[#2F855A]/25',
    cardTintCls: 'from-[#2F855A]/10 to-white/80 border-[#2F855A]/30',
    description: '可入 /wiki 百科、作为生图二创参考，并直接作为前景贴图参与商品构造。',
  },
  dual_ref_only: {
    label: '百科 + 二创参考 (禁直接商品编辑)',
    shortLabel: '百科 + 二创参考',
    badgeCls: 'bg-[#4C7A94]/15 text-[#2E5972] border border-[#4C7A94]/25',
    cardTintCls: 'from-[#4C7A94]/10 to-white/80 border-[#4C7A94]/30',
    description: '具备百科与参考二创语义，但缺少干净 Alpha 通道或 ≥768px 像素，禁止直接合成商品图。',
  },
  gen_only: {
    label: '仅生图素材 (底材 / 纯创意贴图)',
    shortLabel: '仅生图素材',
    badgeCls: 'bg-[#C07A28]/15 text-[#9C611B] border border-[#C07A28]/25',
    cardTintCls: 'from-[#C07A28]/10 to-white/80 border-[#C07A28]/30',
    description: '无独立 /wiki 版权实体语义或属于空白商品载体，仅供给 ImageGen 管线使用。',
  },
  wiki_only: {
    label: '仅百科参考 (禁止进入生图)',
    shortLabel: '仅百科参考',
    badgeCls: 'bg-[#8A5A44]/14 text-[#6F412D] border border-[#8A5A44]/25',
    cardTintCls: 'from-[#8A5A44]/10 to-white/80 border-[#8A5A44]/25',
    description: '存在水印、多主体干扰、复杂场景或分辨率过低，仅用于 /wiki 存档与审核判例比对。',
  },
};

export const EDIT_ROLE_META: Record<
  EditMaterialRole,
  {
    label: string;
    shortLabel: string;
    badgeCls: string;
  }
> = {
  foreground_motif: {
    label: '前景纹样 / 徽标贴图',
    shortLabel: '前景贴图',
    badgeCls: 'bg-[#D97757]/14 text-[#B85B3B] border border-[#D97757]/25',
  },
  product_substrate: {
    label: '商品底材 / 空白载体',
    shortLabel: '商品底材',
    badgeCls: 'bg-[#5B6B7C]/15 text-[#3F4D5C] border border-[#5B6B7C]/25',
  },
  none: {
    label: '不支持直接商品编辑',
    shortLabel: '不可编辑构造',
    badgeCls: 'bg-[#1C1B18]/8 text-[#5F5C55] border border-[#1C1B18]/12',
  },
};

export const RENDITION_TIER_META: Record<
  RenditionTier,
  {
    label: string;
    shortLabel: string;
    badgeCls: string;
  }
> = {
  vector_master: {
    label: 'SVG 矢量源母版',
    shortLabel: '矢量母版',
    badgeCls: 'bg-[#6B46C1]/14 text-[#553C9A] border border-[#6B46C1]/25',
  },
  master: {
    label: '超清像素母版 (Master)',
    shortLabel: '超清母版',
    badgeCls: 'bg-[#2F855A]/14 text-[#246A47] border border-[#2F855A]/25',
  },
  gen_edit: {
    label: '生图与商品编辑规格',
    shortLabel: '生图编辑版',
    badgeCls: 'bg-[#D97757]/14 text-[#B85B3B] border border-[#D97757]/25',
  },
  rag_embed: {
    label: 'RAG 向量与审核切片规格',
    shortLabel: 'RAG 检索版',
    badgeCls: 'bg-[#4C7A94]/14 text-[#2E5972] border border-[#4C7A94]/25',
  },
  web_thumb: {
    label: '工作台轻量化缩略图',
    shortLabel: '列表缩略图',
    badgeCls: 'bg-[#1C1B18]/8 text-[#5F5C55] border border-[#1C1B18]/12',
  },
};

export function deriveUsageFromRoutingClass(routing: AssetRoutingClass): AssetUsage {
  if (routing === 'wiki_only') return 'rag';
  if (routing === 'gen_only') return 'imggen';
  return 'both';
}

export function getEffectiveAssetDimensions(asset: ImageAsset): {
  width: number;
  height: number;
} {
  if (!asset.renditions || asset.renditions.length === 0) {
    return { width: asset.width, height: asset.height };
  }
  let maxW = asset.width;
  let maxH = asset.height;
  for (const r of asset.renditions) {
    if (r.width * r.height > maxW * maxH) {
      maxW = r.width;
      maxH = r.height;
    }
  }
  return { width: maxW, height: maxH };
}

/**
 * Deterministic closed-world evaluator classifying each asset into:
 * - wiki_only / gen_only / dual_ref_only / dual_full
 * plus ImageGen two-track checks (gen_reference vs gen_edit_material) and SVG immunity.
 */
export function evaluateAssetEligibility(asset: ImageAsset): AssetEligibilityEvaluation {
  const { qualityProfile: qp, mediaKind, svgMeta } = asset;
  const isPureVector = mediaKind === 'vector' && !(svgMeta?.hasEmbeddedRaster ?? false);
  const { width: effectiveWidth, height: effectiveHeight } = getEffectiveAssetDimensions(asset);
  const minEdge = Math.min(effectiveWidth, effectiveHeight);

  // 1. Resolution / Vector gate
  const hasAnyDerivedEditPng = asset.renditions.some(
    (r) => r.format !== 'SVG' && Math.min(r.width, r.height) >= 768
  );
  const resScore = isPureVector
    ? 100
    : minEdge >= 1024
      ? 96
      : minEdge >= 768
        ? 82
        : minEdge >= 512
          ? 56
          : 28;
  const resGate: EligibilityGateCheck = {
    id: 'media_vector_or_res',
    label: isPureVector ? 'SVG 矢量无限缩放门禁' : '最高规格像素分辨率门禁',
    passed: isPureVector || minEdge >= 768,
    severity: isPureVector || minEdge >= 768 ? 'pass' : minEdge >= 512 ? 'warn' : 'block',
    detail: isPureVector
      ? `纯矢量 SVG (${svgMeta?.viewBox ?? '0 0 320 320'}, ${svgMeta?.pathCount ?? 8} paths)，免疫像素下限${
          hasAnyDerivedEditPng ? ' · 已派生位图编辑缓存' : ''
        }`
      : mediaKind === 'vector' && svgMeta?.hasEmbeddedRaster
        ? `混合 SVG（含内嵌位图），按实际等效 ${effectiveWidth}×${effectiveHeight}px 降级校验`
        : `最高规格 ${effectiveWidth}×${effectiveHeight}px（编辑构造需 ≥768px，底材需 ≥1024px）`,
  };

  // 2. Alpha / Clean mask gate
  const hasCleanMask =
    (isPureVector && (svgMeta?.cleanAlphaRasterizable ?? true)) ||
    (qp.hasAlpha && qp.alphaCleanliness >= 80);
  const isBlankSubstrate = qp.subjectIsolation === 'blank_substrate';
  const alphaGate: EligibilityGateCheck = {
    id: 'alpha_mask',
    label: isBlankSubstrate ? '商品底材棚拍洁净度' : 'Alpha 透明通道与抠图纯净度',
    passed: isBlankSubstrate ? qp.lightingCleanliness >= 78 : hasCleanMask,
    severity: isBlankSubstrate
      ? qp.lightingCleanliness >= 78
        ? 'pass'
        : 'warn'
      : hasCleanMask
        ? 'pass'
        : qp.hasAlpha
          ? 'warn'
          : 'block',
    detail: isBlankSubstrate
      ? `棚拍光影洁净度 ${qp.lightingCleanliness}/100，适合作为底层商品载体`
      : isPureVector
        ? '纯矢量路径可按需无锯齿光栅化任意分辨率 Alpha 蒙版'
        : qp.hasAlpha
          ? `含 Alpha 透明通道 · 边缘洁净度 ${qp.alphaCleanliness}/100`
          : `格式 ${asset.format} 无透明通道，直接贴图合成易产生硬边白底框`,
  };

  // 3. Subject isolation gate
  const isolationLabelMap: Record<typeof qp.subjectIsolation, string> = {
    single_clean: '单主体居中洁净构图',
    blank_substrate: '空白标准商品载体底板',
    multi_object: '包含多个并列主体或对比元素',
    complex_scene: '复杂实拍背景 / 侵权取证拼图',
  };
  const isolationPassed =
    qp.subjectIsolation === 'single_clean' || qp.subjectIsolation === 'blank_substrate';
  const isolationGate: EligibilityGateCheck = {
    id: 'subject_isolation',
    label: '主体孤立度与场景纯净度',
    passed: isolationPassed,
    severity: isolationPassed
      ? 'pass'
      : qp.subjectIsolation === 'multi_object'
        ? 'warn'
        : 'block',
    detail: isolationLabelMap[qp.subjectIsolation],
  };

  // 4. Watermark / overlay gate
  const watermarkGate: EligibilityGateCheck = {
    id: 'watermark_free',
    label: '水印 / 标注文字干扰拦截',
    passed: !qp.hasWatermarkOrOverlay,
    severity: !qp.hasWatermarkOrOverlay ? 'pass' : 'block',
    detail: qp.hasWatermarkOrOverlay
      ? '存在角标文字、取证标注框或平台水印，严禁作为生图参考或编辑素材'
      : '无外部水印与非主体文本干扰',
  };

  // 5. Wiki semantic value gate
  const wikiGate: EligibilityGateCheck = {
    id: 'wiki_semantic_value',
    label: 'RAG /wiki 版权实体词条价值',
    passed: qp.hasWikiEntityValue,
    severity: qp.hasWikiEntityValue ? 'pass' : 'warn',
    detail: qp.hasWikiEntityValue
      ? '具备明确的赛事、品牌、IP 版权视觉特征，适合入库 /wiki 与 /templates'
      : '属于通用空白载体或纯风格元素，无独立商标/IP 百科归档意义',
  };

  // 6. Edit compositing readiness gate
  const canForeground =
    !qp.hasWatermarkOrOverlay &&
    qp.subjectIsolation === 'single_clean' &&
    hasCleanMask &&
    (isPureVector || minEdge >= 768);
  const canSubstrate =
    !qp.hasWatermarkOrOverlay &&
    qp.subjectIsolation === 'blank_substrate' &&
    Boolean(qp.printableZoneReady) &&
    minEdge >= 1024;
  const editMaterialRole: EditMaterialRole = canSubstrate
    ? 'product_substrate'
    : canForeground
      ? 'foreground_motif'
      : 'none';

  const editGate: EligibilityGateCheck = {
    id: 'edit_compositing_ready',
    label: '商品图编辑与场景构造准入',
    passed: editMaterialRole !== 'none',
    severity: editMaterialRole !== 'none' ? 'pass' : 'warn',
    detail:
      editMaterialRole === 'foreground_motif'
        ? '通过前景纹样门禁：可直接合成到卫衣/球衣/帆布包等商品可印区'
        : editMaterialRole === 'product_substrate'
          ? '通过商品底材门禁：可作为承载体与前景纹样构建真实商品图场景'
          : '未满足高清透明前景或标准商品底材门禁，仅可作二创参考或百科留档',
  };

  const gateChecks = [
    resGate,
    alphaGate,
    isolationGate,
    watermarkGate,
    wikiGate,
    editGate,
  ];

  // Capabilities
  const eligibleWiki = qp.hasWikiEntityValue || asset.boundDocIds.length > 0;
  const eligibleGenReference =
    !qp.hasWatermarkOrOverlay &&
    qp.subjectIsolation !== 'complex_scene' &&
    (isPureVector || minEdge >= 512);
  const eligibleGenEdit = editMaterialRole !== 'none';

  // Auto routing class
  let autoRoutingClass: AssetRoutingClass;
  if (!eligibleGenReference && !eligibleGenEdit) {
    autoRoutingClass = 'wiki_only';
  } else if (!qp.hasWikiEntityValue) {
    autoRoutingClass = 'gen_only';
  } else if (eligibleGenEdit) {
    autoRoutingClass = 'dual_full';
  } else {
    autoRoutingClass = 'dual_ref_only';
  }

  const routingClass = asset.eligibilityOverride ?? autoRoutingClass;

  // Compute overall score weighted toward usability across dimensions
  const scoreComponents = [
    resScore * 0.25,
    (isBlankSubstrate ? qp.lightingCleanliness : isPureVector ? 100 : qp.hasAlpha ? qp.alphaCleanliness : 35) *
      0.25,
    (isolationPassed ? 100 : qp.subjectIsolation === 'multi_object' ? 55 : 20) * 0.2,
    (!qp.hasWatermarkOrOverlay ? 100 : 10) * 0.2,
    qp.lightingCleanliness * 0.1,
  ];
  const overallScore = Math.round(scoreComponents.reduce((a, b) => a + b, 0));

  let rationale = '';
  let recommendedAction = '';
  if (routingClass === 'dual_full') {
    rationale = isPureVector
      ? '纯矢量 SVG 免疫像素限制且可无损派生任意尺寸 Alpha 蒙版，兼具高敏感百科实体识别价值，满足三端全能准入。'
      : '高分辨率干净透明前景与独立版权主体并存，既可作为 /wiki 权威标准图，也可用于参考二创与真实商品图贴合构造。';
    recommendedAction = '保持双管线共享；可直接挂载 /wiki Canonical，并同步供给二创及商品编辑流。';
  } else if (routingClass === 'dual_ref_only') {
    rationale =
      '主体语义明确，适合作为百科标准图与 IP-Adapter 二创参考；但因分辨率 <768px 或缺乏洁净 Alpha 边缘，直接贴合商品易产生锯齿或糊边。';
    recommendedAction =
      '建议作为「二创参考 + 百科」使用；如需用于商品合成，请补充 ≥1024px 透明抠图版或矢量 SVG 规格。';
  } else if (routingClass === 'gen_only') {
    rationale =
      editMaterialRole === 'product_substrate'
        ? '标准空白商品底材（含明确可印区域），无独立品牌/IP 版权词条语义，应专供 ImageGen 商品场景构造管线。'
        : '纯风格或非注册 IP 创意贴图，不具备 /wiki 百科归档必要性，专供生图管线参考与编辑。';
    recommendedAction =
      editMaterialRole === 'product_substrate'
        ? '在生图构造管线作为底板载体与 `foreground_motif` 纹样自由组合渲染；模板侧仅可作背景案例对照。'
        : '保持仅生图素材标记，避免污染 /wiki 知识树。';
  } else {
    rationale =
      '图像含水印/多主体拼图或清晰度不足，存在显著生图污染风险，仅允许作为百科视觉存档与模板侵权反例。';
    recommendedAction = '拦截生图调用；在 /wiki 或 /templates 挂载后，使用裁剪工具截取干净局部作对比判例。';
  }

  return {
    routingClass,
    eligibleWiki,
    eligibleGenReference,
    eligibleGenEdit,
    editMaterialRole,
    overallScore,
    effectiveWidth,
    effectiveHeight,
    isResolutionIndependent: isPureVector,
    gateChecks,
    rationale,
    recommendedAction,
  };
}
