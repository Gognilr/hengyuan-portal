#!/usr/bin/env python3
"""将本地原始记录列表标准化为符合 docs/08-import.md 契约的导入包。

职责：
- 校验资源相对路径位于输入目录内并补齐 SHA-256 摘要；
- 当记录缺失 source_id 时，基于规范化 old_url 生成稳定键（严禁使用行号）；
- 输出 manifest.json + records.jsonl + assets/ 供 `wp group import` 消费。

用法：
    python3 migration/build_package.py <input_dir> <output_dir> --source <alias> [--timezone Asia/Shanghai] [--lang zh]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path
from urllib.parse import urlparse


def stable_source_id(record: dict) -> str:
    raw_id = str(record.get("source_id") or "").strip()
    if raw_id:
        return raw_id
    old_url = str(record.get("old_url") or "").strip()
    if not old_url:
        raise ValueError("记录同时缺少 source_id 与 old_url，无法生成稳定键")
    parsed = urlparse(old_url)
    norm = f"{parsed.path.rstrip('/') or '/'}"
    if parsed.query:
        norm += f"?{parsed.query}"
    digest = hashlib.sha256(norm.encode("utf-8")).hexdigest()[:16]
    return f"url-{digest}"


def safe_asset_path(base_dir: Path, rel_path: str) -> Path:
    if not rel_path or rel_path.startswith(("/", "\\")) or ".." in Path(rel_path).parts:
        raise ValueError(f"非法资源相对路径：{rel_path}")
    resolved = (base_dir / rel_path).resolve()
    base_resolved = base_dir.resolve()
    if base_resolved not in resolved.parents:
        raise ValueError(f"资源路径越界：{rel_path}")
    return resolved


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def build_package(input_dir: Path, output_dir: Path, source: str, timezone: str, default_lang: str) -> dict:
    src_records = input_dir / "records.jsonl"
    if not src_records.is_file():
        raise FileNotFoundError(f"找不到输入记录文件：{src_records}")

    output_dir.mkdir(parents=True, exist_ok=True)
    out_records_path = output_dir / "records.jsonl"
    copied_assets: dict[str, str] = {}
    out_lines: list[str] = []

    with src_records.open("r", encoding="utf-8") as fh:
        for idx, line in enumerate(fh, 1):
            stripped = line.strip()
            if not stripped:
                continue
            rec = json.loads(stripped)
            if not isinstance(rec, dict):
                raise ValueError(f"第 {idx} 行不是 JSON 对象")
            rec["source_id"] = stable_source_id(rec)
            rec.setdefault("lang", default_lang)
            for asset in rec.get("assets") or []:
                rel = str(asset.get("path") or "").strip()
                if not rel:
                    continue
                src_asset = safe_asset_path(input_dir, rel)
                if src_asset.is_file():
                    dst_asset = output_dir / rel
                    dst_asset.parent.mkdir(parents=True, exist_ok=True)
                    if src_asset.resolve() != dst_asset.resolve():
                        shutil.copy2(src_asset, dst_asset)
                    digest = sha256_file(dst_asset)
                    asset.setdefault("sha256", digest)
                    copied_assets[rel] = digest
            out_lines.append(json.dumps(rec, ensure_ascii=False))

    out_records_path.write_text("\n".join(out_lines) + "\n", encoding="utf-8")

    manifest = {
        "source": source,
        "schema_version": "1.0",
        "default_lang": default_lang,
        "timezone": timezone,
        "files": {
            "records": "records.jsonl",
            "assets": copied_assets,
        },
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="构建 docs/08 标准导入包")
    parser.add_argument("input_dir", type=Path)
    parser.add_argument("output_dir", type=Path)
    parser.add_argument("--source", required=True)
    parser.add_argument("--timezone", default="Asia/Shanghai")
    parser.add_argument("--lang", default="zh")
    args = parser.parse_args()

    manifest = build_package(args.input_dir, args.output_dir, args.source, args.timezone, args.lang)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
