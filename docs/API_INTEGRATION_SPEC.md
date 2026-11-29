# Lagrange 前端系统接口接入配置方案 (v2)

Lagrange 前端采用 **双模式适配层 (`src/services/pipelineAdapter.ts`)** 对接四类上游后端管线，支持在 `Mock 沙盒` 与 `Live REST` 模式之间无缝切换。详细图文挂载与本地对齐设计参见 [IMAGE_TEXT_ALIGNMENT_METHODOLOGY.md](IMAGE_TEXT_ALIGNMENT_METHODOLOGY.md)。

---

## 一、管线接入端点与信号灯语义

| 管线 ID | 管线名称 | 默认 Base URL | 健康探测路径 | 信号灯判定规则 |
|---|---|---|---|---|
| `asset` | 图片资产管理管线 | `http://127.0.0.1:8100/api/v1/assets` | `GET /health` | 2xx 且 <800ms 为 `connected`；>=800ms 或 5xx 为 `degraded`；超时/异常为 `disconnected` |
| `rag` | RAG 知识检索管线 | `http://127.0.0.1:8200/api/v1/rag` | `GET /health` | 同上 |
| `imggen` | 程序化生图管线 | `http://127.0.0.1:8300/api/v1/imggen` | `GET /health` | 同上 |
| `model` | 模型推理集群 | `http://127.0.0.1:8400/api/v1/models` | `GET /status` | 聚合在线度，且与 RAG 检索/核验模型绑定状态实时联动 |

---

## 二、核心业务接口契约汇总

### 1. 图片资产管理与文件系统挂载 (`/api/v1/assets`)
- `GET /health`：返回管线连通状态、物理 Inode 数量与挂载点数量。
- `GET /items`：拉取全库图片资产 Inode。
- `POST /items`：新素材入库注册（自动计算 SHA-256 指纹）。
- `PUT /:assetId/mounts`：**类文件系统图片挂载确认/变更**，写入 `namespace`（`wiki` / `template`）、`mount_type`（`canonical` / `symlink` / `case_attachment`）与 `confirm_state`。

### 2. RAG 双空间检索、对齐与审阅 (`/api/v1/rag`)
- `GET /health`：探测 `/wiki` 与 `/templates` 双空间及跨空间链接索引健康度。
- `GET /docs?namespace=&block_name=`：按空间与分块拉取完整正文、切片 `chunks` 与双向关联 ID。
- `POST /query`：**RAG 双空间混合检索与模型联调**，携带绑定的 `embedding_model_id`、`reranker_model_id`、`vlm_model_id` 返回命中切片、挂载参考图与 VLM 研判摘要。
- `POST /align/score`：**5 层本地优先图文对齐打分**，返回 L0 锚点 + L1 词法别名 + L2 本地 OCR/双塔特征分项分数。
- `POST /llm/verify`：**调用已部署本地 VLM 核验灰区挂载**，返回 `verdict`、`recommended_mount_type` 与结构化理由。
- `POST /docs/from-image`：在 `/wiki` 或 `/templates` 下根据图片直接新建 Doc 并建立初始挂载。

### 3. 生图管线 (`/api/v1/imggen`) & 模型集群 (`/api/v1/models`)
- `POST /audit/samples/:sampleId/verdict`：提交生图样本 BBox 与质量审计判责。
- `GET /status` / `POST /:modelId/ping`：实时监测部署大模型的显存、延迟与可用性，并门控 RAG 查询和 VLM 核验请求。
