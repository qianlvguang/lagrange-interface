#!/usr/bin/env python3
"""
Deterministic v2 refactor for RAG system doc_tree.jsonl.

Reads --source (or falls back to workspace
data/doc_tree/doc_tree_refactored.jsonl using legacy_folder) and isolates:
  - namespace = "wiki"       (/wiki/..., 5 knowledge domains)
  - namespace = "template"   (/templates/..., audit prompts & rule templates)
  - namespace = "quarantine" (/_quarantine, anomaly metadata)

Also performs deterministic local lexical normalization to discover
Wiki <-> Template cross-namespace symbolic links (`linked_wiki_ids` /
`linked_template_ids`).
"""

from __future__ import annotations

import json
import os
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


REPO_ROOT = Path(__file__).resolve().parent.parent

OUT_JSONL = REPO_ROOT / "data" / "doc_tree" / "doc_tree_refactored.jsonl"
OUT_HIERARCHY = REPO_ROOT / "data" / "doc_tree" / "doc_tree_hierarchy.json"
OUT_REPORT = REPO_ROOT / "docs" / "DOC_TREE_REFACTOR_REPORT.md"
OUT_TS = REPO_ROOT / "src" / "data" / "ragDocTree.ts"

# Wiki namespace mapping (5 domains)
WIKI_LEGACY_MAP: dict[str, str] = {
    # 01 · 品牌与商标图鉴 (brand_logos bucketed dynamically)
    "知识库/brand_sec": "01 · 品牌与商标图鉴/顶级奢侈与标杆品牌",
    "知识库/ent_奢侈品牌": "01 · 品牌与商标图鉴/顶级奢侈与标杆品牌",
    "知识库/ov": "01 · 品牌与商标图鉴/设计师与潮流时尚品牌",
    "知识库/ent_时尚品牌": "01 · 品牌与商标图鉴/时尚服饰与箱包品牌",
    "知识库/ent_服装品牌": "01 · 品牌与商标图鉴/时尚服饰与箱包品牌",
    "知识库/ent_服饰品牌": "01 · 品牌与商标图鉴/时尚服饰与箱包品牌",
    "知识库/ent_服饰箱包": "01 · 品牌与商标图鉴/时尚服饰与箱包品牌",
    "知识库/ent_运动品牌": "01 · 品牌与商标图鉴/运动与户外品牌",
    "知识库/ent_汽车": "01 · 品牌与商标图鉴/汽车与交通品牌",
    "知识库/ent_其他": "01 · 品牌与商标图鉴/消费与综合商业品牌",
    "知识库/ent_消费品牌": "01 · 品牌与商标图鉴/消费与综合商业品牌",
    "知识库/ent_餐饮品牌": "01 · 品牌与商标图鉴/消费与综合商业品牌",
    "知识库/brand": "01 · 品牌与商标图鉴/消费与综合商业品牌",
    "知识库/品牌标志图鉴 · S": "01 · 品牌与商标图鉴/消费与综合商业品牌",
    "知识库/ent_外观专利": "01 · 品牌与商标图鉴/消费与综合商业品牌",

    # 02 · 动漫、影视与娱乐 IP
    "知识库/宝可梦 · 第一世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第一世代 · 关都",
    "知识库/pokemon_第一世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第一世代 · 关都",
    "知识库/宝可梦 · 第二世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第二世代 · 城都",
    "知识库/pokemon_第二世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第二世代 · 城都",
    "知识库/宝可梦 · 第三世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第三世代 · 丰缘",
    "知识库/pokemon_第三世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第三世代 · 丰缘",
    "知识库/宝可梦 · 第四世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第四世代 · 神奥",
    "知识库/pokemon_第四世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第四世代 · 神奥",
    "知识库/宝可梦 · 第五世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第五世代 · 合众",
    "知识库/pokemon_第五世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第五世代 · 合众",
    "知识库/宝可梦 · 第六世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第六世代 · 卡洛斯",
    "知识库/宝可梦 · 第七世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第七世代 · 阿罗拉",
    "知识库/pokemon_第七世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第七世代 · 阿罗拉",
    "知识库/宝可梦 · 第八世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第八世代 · 伽勒尔",
    "知识库/pokemon_第八世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第八世代 · 伽勒尔",
    "知识库/宝可梦 · 第九世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第九世代 · 帕底亚",
    "知识库/pokemon_第九世代": "02 · 动漫、影视与娱乐 IP/宝可梦专题/第九世代 · 帕底亚",
    "知识库/pokemon_其他世代／形态": "02 · 动漫、影视与娱乐 IP/宝可梦专题/总览、人物与道具",
    "知识库/宝可梦 · 道具": "02 · 动漫、影视与娱乐 IP/宝可梦专题/总览、人物与道具",
    "知识库/宝可梦 · 人物": "02 · 动漫、影视与娱乐 IP/宝可梦专题/总览、人物与道具",
    "知识库/宝可梦 · 总 IP": "02 · 动漫、影视与娱乐 IP/宝可梦专题/总览、人物与道具",
    "知识库/宝可梦 · 组织": "02 · 动漫、影视与娱乐 IP/宝可梦专题/总览、人物与道具",

    "知识库/anime_char": "02 · 动漫、影视与娱乐 IP/动漫与漫画角色",
    "知识库/film_char": "02 · 动漫、影视与娱乐 IP/影视与动画角色",
    "知识库/影视角色": "02 · 动漫、影视与娱乐 IP/影视与动画角色",
    "知识库/其他动漫 ／ 游戏 IP": "02 · 动漫、影视与娱乐 IP/动漫与形象综合 IP",
    "知识库/ent_动漫IP": "02 · 动漫、影视与娱乐 IP/动漫与形象综合 IP",
    "知识库/ent_形象IP": "02 · 动漫、影视与娱乐 IP/动漫与形象综合 IP",
    "知识库/ent_玩具品牌／IP": "02 · 动漫、影视与娱乐 IP/动漫与形象综合 IP",
    "知识库/ent_游戏IP": "02 · 动漫、影视与娱乐 IP/游戏 IP",
    "知识库/ent_影视IP": "02 · 动漫、影视与娱乐 IP/影视作品与厂牌 IP",
    "知识库/ent_音乐人": "02 · 动漫、影视与娱乐 IP/音乐人、乐队与视觉艺术家",
    "知识库/ent_乐队": "02 · 动漫、影视与娱乐 IP/音乐人、乐队与视觉艺术家",
    "知识库/ent_乐队 ／ 音乐人": "02 · 动漫、影视与娱乐 IP/音乐人、乐队与视觉艺术家",
    "知识库/ent_音乐人 ／ 乐队": "02 · 动漫、影视与娱乐 IP/音乐人、乐队与视觉艺术家",
    "知识库/ent_视觉艺术家": "02 · 动漫、影视与娱乐 IP/音乐人、乐队与视觉艺术家",

    # 03 · 体育赛事、球队与机构
    "Sports/football_big5": "03 · 体育赛事、球队与机构/欧洲足球五大联赛",
    "Sports/us_pro_core": "03 · 体育赛事、球队与机构/北美职业体育 · 核心联盟 (NBA & NFL)",
    "Sports/us_pro_extended": "03 · 体育赛事、球队与机构/北美职业体育 · 扩展联盟 (MLB & NHL)",
    "Sports/ncaa": "03 · 体育赛事、球队与机构/NCAA 与高校联盟",
    "知识库/ent_院校": "03 · 体育赛事、球队与机构/NCAA 与高校联盟",
    "知识库/ent_球队": "03 · 体育赛事、球队与机构/综合球队与体育 IP",
    "知识库/ent_体育IP": "03 · 体育赛事、球队与机构/综合球队与体育 IP",
    "知识库/ent_体育娱乐IP": "03 · 体育赛事、球队与机构/综合球队与体育 IP",
    "知识库/ent_体育明星": "03 · 体育赛事、球队与机构/体育明星与公众人物",
    "知识库/ent_人物": "03 · 体育赛事、球队与机构/体育明星与公众人物",
    "知识库/ent_机构": "03 · 体育赛事、球队与机构/国际机构与赛事组织",
    "知识库/机构与赛事标志": "03 · 体育赛事、球队与机构/国际机构与赛事组织",

    # 04 · 国家旗帜与地理纹章
    "Logo库/flags": "04 · 国家旗帜与地理纹章/国家与地区旗帜",
    "Logo库/brand_logos+flags": "04 · 国家旗帜与地理纹章/国家与地区旗帜",
    "Logo库/geo+regional": "04 · 国家旗帜与地理纹章/地方行政区旗与地理标识",
    "Logo库/emblems+geo": "04 · 国家旗帜与地理纹章/国徽与官方纹章",
    "Logo库/geo": "04 · 国家旗帜与地理纹章/国徽与官方纹章",
    "知识库/国旗与国徽": "04 · 国家旗帜与地理纹章/旗帜纹章合规与速查指南",
    "知识库/国旗与国徽 · 徽章与标志": "04 · 国家旗帜与地理纹章/旗帜纹章合规与速查指南",

    # 05 · 视觉设计、纹样与工艺知识库
    "知识库/图案 · 纹样 · 材质 · 史前—古代": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/史前—古代",
    "知识库/图案 · 纹样 · 材质 · 古典—中世纪": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/古典—中世纪",
    "知识库/图案 · 纹样 · 材质 · 文艺复兴—18世纪": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/文艺复兴—18世纪",
    "知识库/图案 · 纹样 · 材质 · 19世纪": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/19世纪",
    "知识库/图案 · 纹样 · 材质 · 20世纪上半": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/20世纪上半",
    "知识库/图案 · 纹样 · 材质 · 地域性传统工艺": "05 · 视觉设计、纹样与工艺知识库/图案与纹样/地域性传统纹样",
    "知识库/图案 · 纹样 · 材质 · 品牌视觉元素": "05 · 视觉设计、纹样与工艺知识库/品牌视觉元素与标识体系",
    "知识库/图案 · 纹样 · 材质 · 标识体系": "05 · 视觉设计、纹样与工艺知识库/品牌视觉元素与标识体系",
    "知识库/图案 · 纹样 · 材质 · 品类形制": "05 · 视觉设计、纹样与工艺知识库/品类形制与商品结构",
    "知识库/奢侈品牌 ／ 时尚": "05 · 视觉设计、纹样与工艺知识库/时尚与品类设计手册",
    "知识库/腕表": "05 · 视觉设计、纹样与工艺知识库/时尚与品类设计手册",
    "知识库/图案 · 纹样 · 材质 · 材质": "05 · 视觉设计、纹样与工艺知识库/材质、宝石与织物工艺",
    "知识库/图案 · 纹样 · 材质 · 工艺": "05 · 视觉设计、纹样与工艺知识库/材质、宝石与织物工艺",
    "知识库/lace": "05 · 视觉设计、纹样与工艺知识库/材质、宝石与织物工艺",
    "知识库/figure": "05 · 视觉设计、纹样与工艺知识库/设计史与艺术大师",
    "知识库/图案 · 纹样 · 材质": "05 · 视觉设计、纹样与工艺知识库/综合手册、实操与题库",
    "知识库/电商图片": "05 · 视觉设计、纹样与工艺知识库/综合手册、实操与题库",
    "知识库/题库": "05 · 视觉设计、纹样与工艺知识库/综合手册、实操与题库",
}

# Isolated Template namespace mapping
TEMPLATE_LEGACY_MAP: dict[str, str] = {
    "模版库": "01 · 标准化审核模板库",
    "知识库/audit_通用规则": "02 · 通用审核与风控规则",
    "知识库/audit_品牌／商标": "03 · 行业专项审核/品牌、商标与美妆",
    "知识库/audit_口红／彩妆": "03 · 行业专项审核/品牌、商标与美妆",
    "知识库/audit_动漫／游戏": "03 · 行业专项审核/动漫、影视与游戏",
    "知识库/audit_影视／角色": "03 · 行业专项审核/动漫、影视与游戏",
    "知识库/audit_院校／机构": "03 · 行业专项审核/体育、院校与机构",
    "知识库/audit_体育明星": "03 · 行业专项审核/体育、院校与机构",
    "知识库/audit_运动／球衣": "03 · 行业专项审核/体育、院校与机构",
    "知识库/audit_车型": "03 · 行业专项审核/汽车与车型",
    "知识库/audit_音乐／乐队": "03 · 行业专项审核/音乐与乐队",
    "知识库/audit_其他": "03 · 行业专项审核/综合专项与模型规则",
}

QUARANTINE_FOLDERS = {
    "Logo库/brand_logos+emblems+flags+regional",
    "Logo库/emblems",
}

NAMESPACE_DESCRIPTIONS = {
    "01 · 品牌与商标图鉴": "Wiki 主空间：标准品牌 Logo（首字母分桶）、奢侈品牌、潮流设计师与各行业消费品牌图鉴。",
    "02 · 动漫、影视与娱乐 IP": "Wiki 主空间：宝可梦全世代图鉴、动漫/影视角色、游戏与音乐艺术家知识实体。",
    "03 · 体育赛事、球队与机构": "Wiki 主空间：五大联赛、北美职业联盟、NCAA 高校、体育明星与赛事组织。",
    "04 · 国家旗帜与地理纹章": "Wiki 主空间：各国国旗、地方行政区旗、官方纹章与合规识别指南。",
    "05 · 视觉设计、纹样与工艺知识库": "Wiki 主空间：分时期纹样、品牌视觉元素、品类形制、材质工艺与艺术大师手册。",
    "01 · 标准化审核模板库": "Template 空间：沉淀 260 份标准化审核 Prompt 模板，通过 symlink 挂载引用对应 Wiki 标准图。",
    "02 · 通用审核与风控规则": "Template 空间：跨行业通用反欺诈、黑词风险、品牌联名发现与合规总则。",
    "03 · 行业专项审核": "Template 空间：按消费行业拆分的专项 Prompt 规则与模型判例指令。",
    "99 · 待清理与异常元数据": "隔离区：扫描残留 MANIFEST 与占位符等脏元数据条目。",
}


def brand_logo_bucket(title: str, doc_id: str) -> str:
    raw = (title or doc_id or "").strip()
    if not raw:
        return "0–9 及其他"
    ch = raw[0].upper()
    if "A" <= ch <= "C":
        return "A–C"
    if "D" <= ch <= "G":
        return "D–G"
    if "H" <= ch <= "L":
        return "H–L"
    if "M" <= ch <= "P":
        return "M–P"
    if "Q" <= ch <= "S":
        return "Q–S"
    if "T" <= ch <= "Z":
        return "T–Z"
    return "0–9 及其他"


def classify_row(row: dict[str, Any]) -> tuple[str, str, bool]:
    legacy = row["legacy_folder"] if "legacy_folder" in row else row["folder"]
    if legacy in QUARANTINE_FOLDERS:
        return "quarantine", "99 · 待清理与异常元数据", True
    if legacy in TEMPLATE_LEGACY_MAP:
        return "template", TEMPLATE_LEGACY_MAP[legacy], False
    if legacy == "Logo库/brand_logos":
        bucket = brand_logo_bucket(row.get("title", ""), row.get("doc_id", ""))
        return "wiki", f"01 · 品牌与商标图鉴/品牌标准 Logo 索引/{bucket}", False
    if legacy in WIKI_LEGACY_MAP:
        return "wiki", WIKI_LEGACY_MAP[legacy], False
    raise KeyError(f"Unmapped legacy folder: {legacy!r}")


NOISE_PREFIX_RE = re.compile(
    r"^(?:ip组[-_]|ip[-_]|tpl[-_]|audit[-_])+",
    flags=re.IGNORECASE,
)
NOISE_SUFFIX_RE = re.compile(
    r"(?:selfmodel|[-_]?llm[-_]?black|[-_]?prompt|[-_]?db[-_]?\d+|[-_]?1103[-_]?v\d+|[-_]?v\d+|official)+$",
    flags=re.IGNORECASE,
)


def normalize_entity_key(text: str) -> set[str]:
    """Extract normalized alphanumeric & CJK entity keys from a title."""
    keys: set[str] = set()
    if not text:
        return keys
    # Split parenthesized variants like "灭霸（Thanos）"
    parts = [text] + re.findall(r"[（(]([^()（）]+)[）)]", text)
    for part in parts:
        for sub in re.split(r"[/／·,:：&]+", part):
            s = sub.strip()
            if not s:
                continue
            s = NOISE_PREFIX_RE.sub("", s)
            s = NOISE_SUFFIX_RE.sub("", s)
            s = re.sub(r"[\s\-_.''’]+", "", s).lower()
            if len(s) >= 3:
                keys.add(s)
    return keys


def build_tree_node(name: str, full_path: str, namespace: str) -> dict[str, Any]:
    return {
        "name": name,
        "path": full_path,
        "namespace": namespace,
        "count": 0,
        "matched": 0,
        "pending": 0,
        "unmatched": 0,
        "anomalyCount": 0,
        "crossLinkCount": 0,
        "origins": Counter(),
        "legacyFolders": Counter(),
        "samples": [],
        "children": {},
    }


def serialize_node(node: dict[str, Any], max_samples: int = 8) -> dict[str, Any]:
    children_list = [
        serialize_node(child, max_samples=max_samples)
        for child in sorted(node["children"].values(), key=lambda c: c["name"])
    ]
    out: dict[str, Any] = {
        "name": node["name"],
        "path": node["path"],
        "namespace": node["namespace"],
        "count": node["count"],
        "matched": node["matched"],
        "pending": node["pending"],
        "unmatched": node["unmatched"],
        "anomalyCount": node["anomalyCount"],
        "crossLinkCount": node["crossLinkCount"],
        "origins": dict(sorted(node["origins"].items())),
        "legacyFolders": [
            {"folder": k, "count": v}
            for k, v in node["legacyFolders"].most_common()
        ],
        "samples": node["samples"][:max_samples],
        "children": children_list,
    }
    if node["name"] in NAMESPACE_DESCRIPTIONS and node["path"].count("/") <= 1:
        out["description"] = NAMESPACE_DESCRIPTIONS[node["name"]]
    return out


def load_source_rows(path: Path = OUT_JSONL) -> tuple[list[dict[str, Any]], str]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            raw = json.loads(line)
            if "legacy_folder" in raw:
                raw["folder"] = raw["legacy_folder"]
            rows.append(raw)
    return rows, str(path)


def main() -> None:
    import argparse
    import hashlib
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=OUT_JSONL)
    parser.add_argument("--out-dir", type=Path, help="可选，输出到独立目录以预览四个文件")
    args = parser.parse_args()
    dest = args.out_dir
    out_rows, out_tree, out_report, out_ts = [
        dest / p.relative_to(REPO_ROOT) if dest else p
        for p in (OUT_JSONL, OUT_HIERARCHY, OUT_REPORT, OUT_TS)
    ]
    rows, used_source = load_source_rows(args.source)
    used_source = args.source.name + " sha256=" + hashlib.sha256(args.source.read_bytes()).hexdigest()

    title_to_ids: dict[str, list[str]] = defaultdict(list)
    for r in rows:
        title_to_ids[r["title"]].append(r["doc_id"])
    duplicate_groups = {t: ids for t, ids in title_to_ids.items() if len(ids) > 1}

    # First pass: classify namespace & build normalized entity index for Wiki docs
    classified: list[dict[str, Any]] = []
    wiki_key_index: dict[str, list[str]] = defaultdict(list)

    for r in rows:
        ns, rel_folder, is_anomaly = classify_row(r)
        prefix = "/wiki" if ns == "wiki" else "/templates" if ns == "template" else "/_quarantine"
        mount_path = f"{prefix}/{rel_folder}"
        item = {
            "doc_id": r["doc_id"],
            "title": r["title"],
            "origin": r["origin"],
            "domain": r["domain"],
            "status": r["status"],
            "namespace": ns,
            "folder": rel_folder,
            "mount_path": mount_path,
            "folder_path": rel_folder.split("/"),
            "legacy_folder": r["folder"],
            "is_anomaly": is_anomaly,
            "duplicate_peers": [pid for pid in title_to_ids[r["title"]] if pid != r["doc_id"]],
            "linked_wiki_ids": [],
            "linked_template_ids": [],
        }
        classified.append(item)
        if ns == "wiki":
            for key in normalize_entity_key(r["title"]):
                wiki_key_index[key].append(r["doc_id"])

    # Second pass: link Template <-> Wiki using normalized lexical keys
    wiki_to_tpls: dict[str, list[str]] = defaultdict(list)
    cross_link_pairs = 0
    for item in classified:
        if item["namespace"] != "template":
            continue
        matched_wikis: list[str] = []
        seen: set[str] = set()
        for key in normalize_entity_key(item["title"]):
            for wid in wiki_key_index.get(key, []):
                if wid not in seen:
                    seen.add(wid)
                    matched_wikis.append(wid)
                    if len(matched_wikis) >= 4:
                        break
            if len(matched_wikis) >= 4:
                break
        if matched_wikis:
            item["linked_wiki_ids"] = matched_wikis
            for wid in matched_wikis:
                wiki_to_tpls[wid].append(item["doc_id"])
            cross_link_pairs += len(matched_wikis)

    for item in classified:
        if item["namespace"] == "wiki":
            item["linked_template_ids"] = wiki_to_tpls.get(item["doc_id"], [])[:6]

    # Build separate trees per namespace
    trees: dict[str, dict[str, dict[str, Any]]] = {
        "wiki": {},
        "template": {},
        "quarantine": {},
    }
    legacy_folders_seen: Counter[str] = Counter()
    ns_counts: Counter[str] = Counter()
    ns_leaf_folders: dict[str, set[str]] = defaultdict(set)
    legacy_to_new: dict[str, Counter[str]] = defaultdict(Counter)

    for item in classified:
        ns = item["namespace"]
        legacy = item["legacy_folder"]
        legacy_folders_seen[legacy] += 1
        ns_counts[ns] += 1
        ns_leaf_folders[ns].add(item["mount_path"])
        legacy_to_new[legacy][item["mount_path"]] += 1

        cur_map = trees[ns]
        running = "/wiki" if ns == "wiki" else "/templates" if ns == "template" else "/_quarantine"
        parts = item["folder_path"]
        linked_ids = item["linked_wiki_ids"] if ns == "template" else item["linked_template_ids"]

        for depth_idx, part in enumerate(parts):
            running = f"{running}/{part}"
            if part not in cur_map:
                cur_map[part] = build_tree_node(part, running, ns)
            node = cur_map[part]
            node["count"] += 1
            st = item["status"]
            if st in ("matched", "pending", "unmatched"):
                node[st] += 1
            if item["is_anomaly"]:
                node["anomalyCount"] += 1
            if linked_ids:
                node["crossLinkCount"] += 1
            node["origins"][item["origin"]] += 1
            node["legacyFolders"][legacy] += 1

            if depth_idx == len(parts) - 1 and len(node["samples"]) < 8:
                node["samples"].append(
                    {
                        "docId": item["doc_id"],
                        "title": item["title"],
                        "origin": item["origin"],
                        "status": st,
                        "namespace": ns,
                        "legacyFolder": legacy,
                        "isAnomaly": item["is_anomaly"],
                        "linkedIds": linked_ids,
                    }
                )
            cur_map = node["children"]

    assert len(classified) == 7983, f"Expected 7983 rows, got {len(classified)}"
    assert len(legacy_folders_seen) == 103, f"Expected 103 legacy folders, got {len(legacy_folders_seen)}"

    wiki_tree = [serialize_node(c) for c in sorted(trees["wiki"].values(), key=lambda x: x["name"])]
    template_tree = [serialize_node(c) for c in sorted(trees["template"].values(), key=lambda x: x["name"])]
    quarantine_tree = [serialize_node(c) for c in sorted(trees["quarantine"].values(), key=lambda x: x["name"])]

    out_rows.parent.mkdir(parents=True, exist_ok=True)
    out_report.parent.mkdir(parents=True, exist_ok=True)
    out_ts.parent.mkdir(parents=True, exist_ok=True)

    with out_rows.open("w", encoding="utf-8") as f:
        for row in classified:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    total_status = Counter(r["status"] for r in classified)
    wiki_status = Counter(r["status"] for r in classified if r["namespace"] == "wiki")
    tpl_status = Counter(r["status"] for r in classified if r["namespace"] == "template")

    summary = {
        "totalDocs": len(classified),
        "legacyFolderCount": len(legacy_folders_seen),
        "wikiDocCount": ns_counts["wiki"],
        "wikiRootCount": len(wiki_tree),
        "wikiLeafCount": len(ns_leaf_folders["wiki"]),
        "wikiStatusCounts": {
            "matched": wiki_status["matched"],
            "pending": wiki_status["pending"],
            "unmatched": wiki_status["unmatched"],
        },
        "templateDocCount": ns_counts["template"],
        "templateRootCount": len(template_tree),
        "templateLeafCount": len(ns_leaf_folders["template"]),
        "templateStatusCounts": {
            "matched": tpl_status["matched"],
            "pending": tpl_status["pending"],
            "unmatched": tpl_status["unmatched"],
        },
        "quarantineDocCount": ns_counts["quarantine"],
        "crossLinkedTemplates": sum(
            1 for r in classified if r["namespace"] == "template" and r["linked_wiki_ids"]
        ),
        "crossLinkedWikis": sum(
            1 for r in classified if r["namespace"] == "wiki" and r["linked_template_ids"]
        ),
        "crossLinkPairs": cross_link_pairs,
        "duplicateTitleGroupCount": len(duplicate_groups),
        "statusCounts": {
            "matched": total_status["matched"],
            "pending": total_status["pending"],
            "unmatched": total_status["unmatched"],
        },
    }

    hierarchy_payload = {
        "sourceFile": used_source,
        "summary": summary,
        "wikiTree": wiki_tree,
        "templateTree": template_tree,
        "quarantineTree": quarantine_tree,
    }
    with out_tree.open("w", encoding="utf-8") as f:
        json.dump(hierarchy_payload, f, ensure_ascii=False, indent=2)

    ts_content = (
        "export interface RagTreeSample {\n"
        "  docId: string;\n"
        "  title: string;\n"
        "  origin: 'kb' | 'logo' | 'sport' | 'tpl';\n"
        "  status: 'matched' | 'pending' | 'unmatched';\n"
        "  namespace: 'wiki' | 'template' | 'quarantine';\n"
        "  legacyFolder: string;\n"
        "  isAnomaly: boolean;\n"
        "  linkedIds: string[];\n"
        "}\n\n"
        "export interface RagTreeLegacySource {\n"
        "  folder: string;\n"
        "  count: number;\n"
        "}\n\n"
        "export interface RagTreeNode {\n"
        "  name: string;\n"
        "  path: string;\n"
        "  namespace: 'wiki' | 'template' | 'quarantine';\n"
        "  description?: string;\n"
        "  count: number;\n"
        "  matched: number;\n"
        "  pending: number;\n"
        "  unmatched: number;\n"
        "  anomalyCount: number;\n"
        "  crossLinkCount: number;\n"
        "  origins: Record<string, number>;\n"
        "  legacyFolders: RagTreeLegacySource[];\n"
        "  samples: RagTreeSample[];\n"
        "  children: RagTreeNode[];\n"
        "}\n\n"
        "export interface RagTreeSummary {\n"
        "  totalDocs: number;\n"
        "  legacyFolderCount: number;\n"
        "  wikiDocCount: number;\n"
        "  wikiRootCount: number;\n"
        "  wikiLeafCount: number;\n"
        "  wikiStatusCounts: { matched: number; pending: number; unmatched: number };\n"
        "  templateDocCount: number;\n"
        "  templateRootCount: number;\n"
        "  templateLeafCount: number;\n"
        "  templateStatusCounts: { matched: number; pending: number; unmatched: number };\n"
        "  quarantineDocCount: number;\n"
        "  crossLinkedTemplates: number;\n"
        "  crossLinkedWikis: number;\n"
        "  crossLinkPairs: number;\n"
        "  duplicateTitleGroupCount: number;\n"
        "  statusCounts: { matched: number; pending: number; unmatched: number };\n"
        "}\n\n"
        f"export const RAG_TREE_SUMMARY: RagTreeSummary = {json.dumps(summary, ensure_ascii=False, indent=2)};\n\n"
        f"export const RAG_WIKI_TREE: RagTreeNode[] = {json.dumps(wiki_tree, ensure_ascii=False, indent=2)};\n\n"
        f"export const RAG_TEMPLATE_TREE: RagTreeNode[] = {json.dumps(template_tree, ensure_ascii=False, indent=2)};\n\n"
        f"export const RAG_QUARANTINE_TREE: RagTreeNode[] = {json.dumps(quarantine_tree, ensure_ascii=False, indent=2)};\n"
    )
    out_ts.write_text(ts_content, encoding="utf-8")

    # ASCII trees for report
    def render_ascii(title: str, nodes: list[dict[str, Any]]) -> str:
        lines = [title]

        def walk(items: list[dict[str, Any]], prefix: str = "") -> None:
            for idx, n in enumerate(items):
                is_last = idx == len(items) - 1
                branch = "└── " if is_last else "├── "
                next_prefix = prefix + ("    " if is_last else "│   ")
                pct = round((n["matched"] / max(1, n["count"])) * 100)
                lines.append(
                    f"{prefix}{branch}{n['name']} ({n['count']:,} | 已匹配 {pct}% | 跨链 {n['crossLinkCount']})"
                )
                if n["children"]:
                    walk(n["children"], next_prefix)

        walk(nodes)
        return os.linesep.join(lines)

    mapping_rows: list[str] = []
    for legacy, cnt in legacy_folders_seen.most_common():
        targets = ", ".join(
            f"`{nf}` ({c})" for nf, c in legacy_to_new[legacy].most_common()
        )
        mapping_rows.append(f"| `{legacy}` | {cnt} | {targets} |")

    report = f"""# RAG 系统 `doc_tree` 双空间隔离与挂载重构报告 (v2)

- **数据源**：`{used_source}`
- **总记录数**：`{summary['totalDocs']:,}`（`{summary['legacyFolderCount']}` 个原始目录）
- **物理隔离双命名空间**：
  - **Wiki 百科空间 (`/wiki`)**：`{summary['wikiDocCount']:,}` 条（`{summary['wikiRootCount']}` 大根域 / `{summary['wikiLeafCount']}` 叶子目录），已匹配 `{wiki_status['matched']:,}` · 待确认 `{wiki_status['pending']}` · 未配图 `{wiki_status['unmatched']:,}`
  - **审核模板空间 (`/templates`)**：`{summary['templateDocCount']}` 条（`{summary['templateRootCount']}` 大根域 / `{summary['templateLeafCount']}` 叶子目录），已匹配 `{tpl_status['matched']}` · 待确认 `{tpl_status['pending']}` · 未配图 `{tpl_status['unmatched']}`
  - **异常隔离区 (`/_quarantine`)**：`{summary['quarantineDocCount']}` 条（`logo_MANIFEST`、`logo_emblem`）
- **跨空间自动链接**：通过本地词法归一化发现 `{summary['crossLinkedTemplates']}` 份审核模板与 `{summary['crossLinkedWikis']}` 份 Wiki 实体存在关联（共 `{summary['crossLinkPairs']}` 对双向符号链接）。

---

## 一、Wiki 百科树 (`/wiki`)

```text
{render_ascii(f"/wiki ({summary['wikiDocCount']:,} Docs)", wiki_tree)}
```

---

## 二、审核模板树 (`/templates`)

```text
{render_ascii(f"/templates ({summary['templateDocCount']} Templates)", template_tree)}
```

---

## 三、全量目录映射对照表（103 个原始目录 → 双空间标准挂载路径）

| 原目录 (`legacy_folder`) | 文档数 | 重构挂载路径 (`mount_path`) |
|---|---:|---|
{chr(10).join(mapping_rows)}
"""
    out_report.write_text(report, encoding="utf-8")

    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
