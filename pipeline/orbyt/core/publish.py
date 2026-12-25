"""Export the JSON Schemas, validate the published data and write the manifest (M5.5).

    uv run python -m orbyt.core.publish            # validate, then write manifest.json
    uv run python -m orbyt.core.publish --schemas  # also write schemas/*.json
    uv run python -m orbyt.core.publish --types    # schemas, then web/src/data/types.ts (npx)

Validation covers ``findings.json``, every ``finding/<id>.json`` and, where a module has one,
``validation.json`` (written here from docs/validation, see validation_export.py), and checks
that each finding has its detail file and that no detail file is orphaned. TypeScript types
for the web app are generated from ``schemas/contract.schema.json``, see docs/contract.md.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from orbyt.core import contracts as c
from orbyt.core import exports
from orbyt.core import verdict as vd

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_ROOT = REPO_ROOT / "web" / "public" / "data" / "v1"
SCHEMAS_DIR = REPO_ROOT / "schemas"
SCHEMA_ID = "https://orbytearth.com/schemas/v1/{name}.schema.json"
DATA_BASE = "/data/v1"

MODELS: dict[str, type[BaseModel]] = {
    "manifest": c.Manifest,
    "findings": c.FindingsPayload,
    "finding_detail": c.FindingDetail,
    "validation": c.ValidationPayload,
    "register_index": c.RegisterIndex,
    "register_shard": c.RegisterShard,
}


def tidy(node: Any, is_property: bool = False) -> Any:
    """Make the schema friendlier to code generators.

    Pydantic titles every property, which makes the TypeScript generator invent a type alias per
    field, so property titles are dropped (definitions keep theirs). Tuples are written with
    ``prefixItems``, which generators do not read, so they become an ``items`` list.
    """
    if isinstance(node, list):
        return [tidy(x) for x in node]
    if not isinstance(node, dict):
        return node
    out = {}
    for key, value in node.items():
        if key == "title" and is_property:
            continue
        if key == "properties":
            out[key] = {k: tidy(v, is_property=True) for k, v in value.items()}
        elif key == "prefixItems":
            out["items"] = tidy(value)
        else:
            out[key] = tidy(value)
    return out


def schema_of(model: type[BaseModel], name: str) -> dict[str, Any]:
    s = tidy(model.model_json_schema(mode="serialization", by_alias=True))
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "$id": SCHEMA_ID.format(name=name),
        **s,
    }


def export_schemas(out_dir: Path = SCHEMAS_DIR) -> list[Path]:
    """One schema per public document, plus ``contract`` with every definition for codegen."""
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for name, model in {**MODELS, "contract": c.Contract}.items():
        path = out_dir / f"{name}.schema.json"
        text = json.dumps(schema_of(model, name), indent=2, sort_keys=True) + "\n"
        path.write_text(text, encoding="utf-8", newline="\n")
        paths.append(path)
    return paths


def _read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def check_finding(f: c.Finding, detail: c.FindingDetail) -> None:
    """The estimate, ratio and verdict of a finding must come from one run. Raises if not."""
    obs, ratio = f.observed, f.ratio
    if f.verdict in vd.CALLS and (obs is None or ratio is None):
        raise ValueError(f"{f.id}: verdict {f.verdict} with no estimate or ratio")
    if detail.observed != obs:
        raise ValueError(f"{f.id}: the detail file holds another estimate than findings.json")
    if obs and not obs.lo <= obs.value <= obs.hi:
        raise ValueError(f"{f.id}: the estimate is outside its interval")
    if obs and ratio and f.claimed and f.claimed.value > 0:
        # Both numbers are rounded for publishing, the ratio to 2 digits.
        got = obs.value / f.claimed.value
        if abs(got - ratio.value) > 0.006 + 0.6 * (1 + got) / f.claimed.value:
            raise ValueError(f"{f.id}: ratio {ratio.value} but estimate / reported is {got:.3f}")


def validate_module(module_dir: Path) -> dict[str, int]:
    """Validate one module's findings and detail files. Raises on the first problem."""
    payload = c.FindingsPayload.model_validate(_read(module_dir / "findings.json"))
    if payload.count != len(payload.findings):
        raise ValueError(
            f"{module_dir.name}: count {payload.count} but {len(payload.findings)} findings"
        )
    ids = [f.id for f in payload.findings]
    if len(set(ids)) != len(ids):
        raise ValueError(f"{module_dir.name}: duplicate finding ids")
    subjects = [f.subject.id for f in payload.findings]
    if len(set(subjects)) != len(subjects):
        raise ValueError(f"{module_dir.name}: a subject has more than one finding")
    detail_dir = module_dir / "finding"
    on_disk = {p.stem for p in detail_dir.glob("*.json")}
    missing, orphan = set(ids) - on_disk, on_disk - set(ids)
    if missing or orphan:
        raise ValueError(
            f"{module_dir.name}: missing detail {sorted(missing)[:5]}, orphan {sorted(orphan)[:5]}"
        )
    for fid, finding in zip(ids, payload.findings, strict=True):
        detail = c.FindingDetail.model_validate(_read(detail_dir / f"{fid}.json"))
        if detail.id != fid:
            raise ValueError(f"{fid}: detail file says id {detail.id}")
        check_finding(finding, detail)
    validation = module_dir / "validation.json"
    if validation.exists():
        c.ValidationPayload.model_validate(_read(validation))
    return {"findings": len(ids), "details": len(ids)}


def validate_register(register_dir: Path, subject_ids: set[str]) -> dict[str, int]:
    """Validate the register lookup: every row has its detail, and the two agree."""
    index = c.RegisterIndex.model_validate(_read(register_dir / "index.json"))
    if tuple(index.columns) != c.REGISTER_COLUMNS:
        raise ValueError("register: the columns are not the contract's")
    details: dict[str, c.RegisterDetail] = {}
    for path in sorted((register_dir / "sites").glob("*.json")):
        shard = c.RegisterShard.model_validate(_read(path)).root
        if any(not sid.startswith(path.stem) for sid in shard):
            raise ValueError(f"register: {path.name} holds a site of another file")
        details.update(shard)
    rows = {row[0]: dict(zip(index.columns, row, strict=True)) for row in index.rows}
    if len(rows) != len(index.rows) or rows.keys() != details.keys():
        raise ValueError("register: the index and the detail files hold different sites")
    for sid, row in rows.items():
        for key in ("name", "city", "country", "sector", "lat", "lon", "ph_id"):
            if row[key] != getattr(details[sid], key):
                raise ValueError(f"register: {sid} {key} differs between index and detail")
        for gas in ("nox", "co2"):
            series = getattr(details[sid], gas)
            latest = series[-1] if series else (None, None)
            marked = getattr(details[sid].unusual, gas, None) or []
            if (gas in index.unusual.get(sid, [])) != (latest[0] in marked):
                raise ValueError(f"register: {sid} {gas} is marked unusual in one place only")
            if (row[f"year_{gas}"], row[f"{gas}_t"]) != tuple(latest):
                raise ValueError(f"register: {sid} {gas} differs between index and detail")
        if row["ph_id"] and row["ph_id"] not in subject_ids:
            raise ValueError(f"register: {sid} links to a finding that is not published")
    return {"sites": len(rows)}


TYPES_TS = REPO_ROOT / "web" / "src" / "data" / "types.ts"
BANNER = (
    "/* The data contract of /data/v1 (PLAN.md 2.5 and Appendix B).\n"
    " * GENERATED from schemas/contract.schema.json, which comes from\n"
    " * pipeline/orbyt/core/contracts.py. Do not edit by hand. Regenerate with\n"
    " *   uv run python -m orbyt.core.publish --schemas --types\n"
    " */"
)


def generate_types(schema: Path | None = None, out: Path = TYPES_TS) -> Path:
    """Write the web app's TypeScript types from the combined schema, with npx."""
    schema = schema or SCHEMAS_DIR / "contract.schema.json"
    npx = "npx.cmd" if os.name == "nt" else "npx"
    subprocess.run(
        [
            npx,
            "--yes",
            "json-schema-to-typescript@15",
            "-i",
            str(schema),
            "-o",
            str(out),
            "--no-additionalProperties",
            "--unreachableDefinitions",
            "--bannerComment",
            BANNER,
        ],
        cwd=REPO_ROOT,
        check=True,
    )
    return out


def git_commit(root: Path = REPO_ROOT) -> str:
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=root,
            capture_output=True,
            text=True,
            check=True,
        )
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "unknown"


def build_manifest(method_version: str, data_version: str, commit: str) -> c.Manifest:
    return c.Manifest(
        built_at=datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        data_version=data_version,
        commit=commit,
        modules=[
            c.ModuleEntry(
                id="pollution-hunter",
                title="Pollution Hunter",
                hue="amber",
                status="live",
                method_version=method_version,
                base=f"{DATA_BASE}/pollution-hunter",
            )
        ],
    )


def publish(data_root: Path = DATA_ROOT, schemas: bool = False, log=print) -> c.Manifest:
    """Validate every module under ``data_root`` and write ``manifest.json``."""
    from orbyt.modules.pollution_hunter import validation_export
    from orbyt.modules.pollution_hunter.config import load_config

    cfg = load_config()
    counts = {}
    if (data_root / "pollution-hunter").is_dir():
        log(f"{validation_export.write(data_root / 'pollution-hunter').name} written")
    for module_dir in sorted(p for p in data_root.iterdir() if (p / "findings.json").exists()):
        counts[module_dir.name] = validate_module(module_dir)
        log(f"{module_dir.name}: {counts[module_dir.name]} valid")
        exports.write_exports(module_dir)
        log(f"{module_dir.name}: findings.csv and findings.parquet written")
    register_dir = data_root / "register"
    if (register_dir / "index.json").exists():
        findings = _read(data_root / "pollution-hunter" / "findings.json")
        ids = {f["subject"]["id"] for f in findings["findings"]}
        log(f"register: {validate_register(register_dir, ids)} valid")
    # Lookups of other registers (register-uk). They hold no satellite findings to link to.
    for path in sorted(data_root.glob("register-*/index.json")):
        log(f"{path.parent.name}: {validate_register(path.parent, set())} valid")
    manifest = build_manifest(
        cfg["method_version"], datetime.now(UTC).strftime("%Y-%m"), git_commit()
    )
    (data_root / "manifest.json").write_text(
        json.dumps(manifest.model_dump(mode="json"), indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    if schemas:
        for p in export_schemas():
            log(f"schema {p.relative_to(REPO_ROOT)}")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate the published data, write the manifest")
    parser.add_argument("--schemas", action="store_true", help="also write schemas/*.json")
    parser.add_argument("--types", action="store_true", help="also generate web/src/data/types.ts")
    parser.add_argument("--data-root", type=Path, default=DATA_ROOT)
    args = parser.parse_args()
    publish(args.data_root, schemas=args.schemas or args.types)
    if args.types:
        print(f"types {generate_types().relative_to(REPO_ROOT)}")


if __name__ == "__main__":
    main()
