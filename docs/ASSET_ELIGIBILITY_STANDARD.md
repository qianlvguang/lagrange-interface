# Lagrange 图片资产准入、多尺寸规格与介质标准 (Asset Eligibility & Rendition Standard)

> 适用范围：Lagrange 系统 **图片资产管理管线 (Asset Hub)**、**RAG 双空间 (`/wiki` & `/templates`)** 与 **程序化生图管线 (ImageGen / Product Compositor)**

---

## 1. 四级资产路由标准 (Four-Class Routing Standard)

每张物理图片在注册为唯一 Inode (`ast_xxx`) 后，由确定性门禁规则引擎 (`evaluateAssetEligibility`) 与本地视觉模型（`Qwen3.8-Flash-Next` 封闭复核）共同判定其管线准入级别：

| 路由分类 (`routingClass`) | 中文标签 | `/wiki` & `/templates` 准入 | 生图：参考图二创 (`gen_reference`) | 生图：编辑/商品构造 (`gen_edit_material`) | 典型特征与准入依据 |
| --- | --- | --- | --- | --- | --- |
| **`wiki_only`** | 仅百科参考 | ✅ 允许 | ❌ 拦截 | ❌ 拦截 | 低分辨率位图 (`<512px`)、含平台水印/边框文字、多主体侵权拼图取证或复杂生活实拍场景；仅用于百科判据留档与审核模板对比案例。 |
| **`gen_only`** | 仅生图素材 | ❌ 拦截（非标准百科主体） | 按题材开放 | ✅ 允许 (`product_substrate` 或 `foreground_motif`) | 空白商品底材（卫衣/帆布包/棒球帽/空白球衣棚拍图）或无明确版权实体语义的纯风格/潮玩元素；不得污染 `/wiki` 知识图谱。 |
| **`dual_ref_only`** | 百科 + 二创参考 | ✅ 允许 | ✅ 允许 | ❌ 拦截 | 具有清晰百科实体与视觉语义，适合 IP-Adapter / Reference-Only 二创参考；但缺乏干净 Alpha 透明通道或等效分辨率 `<768px`，严禁直接进入商品局部贴图合成。 |
| **`dual_full`** | 全能双属性 | ✅ 允许 | ✅ 允许 | ✅ 允许 (`foreground_motif`) | 纯矢量 `SVG`（可无限无损光栅化）或 `≥1024px` 高清透明底 `PNG/WEBP`，单主体居中且零水印；可直接作为前景纹样参与商品真实场景构造。 |

---

## 2. 生图管线的两条子赛道划分 (ImageGen Two-Track Criterion)

为满足「**参考图产出二创图**」与「**图片编辑/真实商品图构造**」的不同物理质量要求，生图侧拆分两套独立门禁：

### 2.1 参考图二创 (`gen_reference`)
- **应用场景**：风格迁移、IP-Adapter 语义参考、多角度重构与衍生图生成。
- **准入硬门槛**：
  1. `hasWatermarkOrOverlay === false`（无文字水印、价格标签或评测拼接框）；
  2. 主体语义清晰（`subjectIsolation` 不为含多干扰物的 `complex_scene`，或有可提取核心焦点）。

### 2.2 图片编辑与商品图构造 (`gen_edit_material`)
进一步细分为两类互补角色 (`EditMaterialRole`)：

1. **`foreground_motif`（前景纹样 / 徽标 / 角色贴图）**
   - **矢量优先**：纯 SVG (`mediaKind === 'vector' && !hasEmbeddedRaster`) 自动通过分辨率门禁（`effectiveWidth = ∞`），按需光栅化为干净 Alpha 蒙版；
   - **位图约束**：等效最高规格分辨率 `min(W, H) >= 768px`（推荐 `>= 1024px`），具备透明通道且 `alphaCleanliness >= 80`，`subjectIsolation === 'single_clean'`，无水印。
2. **`product_substrate`（商品底材 / 空白载体）**
   - **分辨率约束**：最高规格分辨率 `min(W, H) >= 1024px`（推荐 `2400px` Studio Master）；
   - **场景约束**：`subjectIsolation === 'blank_substrate'` 且 `printableZoneReady === true`（胸前/帽檐/包面等可印区域平整、布光洁净 `lightingCleanliness >= 78`、无原有侵权图案遮挡、无需 Alpha 透明底）。

---

## 3. SVG 矢量图 vs 位图 (`PNG / JPG / WEBP`) 介质判定规范

| 介质类别 | 标识字段 | 分辨率门禁 | 透明蒙版与商品编辑能力 | 派生管理策略 |
| --- | --- | --- | --- | --- |
| **纯矢量 SVG** | `mediaKind: 'vector'`, `svgMeta.hasEmbeddedRaster: false` | **免疫像素门槛 (100/100)** | 支持任意目标 DPI 光栅化导出无锯齿 Alpha 蒙版 (`cleanAlphaRasterizable`) | 保留 1 份 `vector_master`，按需一键光栅化派生 `512 / 1024 / 2048px PNG` 供下游图像编辑节点直接消费 |
| **混合 SVG** | `mediaKind: 'vector'`, `svgMeta.hasEmbeddedRaster: true` | **退化为位图校验** | SVG 内嵌了 `<image>` 位图，放大仍会糊边，不能享受矢量免疫 | 标记警告提示人工替换纯矢量或高分辨率位图 |
| **透明通道位图 (`PNG` / 无损 `WEBP`)** | `mediaKind: 'raster'`, `hasAlpha: true` | `>= 768px` 准入编辑 | 结合 `alphaCleanliness`（白边/锯齿度）判断能否作为 `foreground_motif` | 与低分缩略图/RAG 切片共用同一 Logical Inode 的 `renditions[]` |
| **无透明通道位图 (`JPG` / 有损 `WEBP`)** | `mediaKind: 'raster'`, `hasAlpha: false` | `>= 1024px`（若为底材） | 无法直接作为无抠图前景徽标（降级为 `dual_ref_only` 或 `wiki_only`）；若是空白载体则判为 `product_substrate` | 通过多规格 `renditions[]` 同时供应棚拍母版与检索缩略图 |

---

## 4. 同图多尺寸家族模型 (Canonical Inode + Rendition Family)

同一视觉素材的不同尺寸、不同封装格式不再重复创建多个 `ImageAsset`，而是在同一个 **Canonical Inode** 下维护 `renditions[]` 家族：

- **`vector_master`**：SVG 矢量源（全管线共享源头）。
- **`master`**：最高像素母版（如 `2048×2048 PNG` / `2400×2400 JPG`），用于高精度商品合成与细节裁剪。
- **`gen_edit`**：生图编辑标准输入规格（`1024×1024` / `1200×1200`）。
- **`rag_embed`**：RAG 多模态向量编码与 VLM 核验标准输入（`512×512`）。
- **`web_thumb`**：工作台列表轻量化预览（`256×256 WEBP`）。

---

## 5. 非破坏性局部裁剪挂载 (Non-Destructive Crop-to-Doc Mounting)

同一张资产图（例如整件球衣实拍、包含复合边框的徽标、或高分辨率场景图）往往只有**局部区域**对应某个特定 `/wiki` 或 `/templates` 文档：

- 系统不在磁盘拷贝新文件，而是在 `AssetMount` 挂载关系上附加归一化坐标 `cropRegion: { x, y, w, h }`（范围 `0..1`，独立于像素缩放，矢量与位图通用）以及 `cropLabel`（如 `中央紫金盾冠核心区`）和源规格 `renditionId`。
- 同一张图片的不同局部区域，可以分别挂载到多份不同的 RAG 文档中，实现 **1 份物理 Inode → N 份精确局部图文锚定**；同时支持前端 Canvas 一键导出真实裁剪 PNG。
