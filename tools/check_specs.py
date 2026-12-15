#!/usr/bin/env python3
"""Basic SDD structural/traceability check. Standard library only."""
import re
import sys
from pathlib import Path

FEATURE_NAME = re.compile(r"^([A-Za-z]{3})-(\d{3,}) - (.+)\.md$")
REQUIRED_FILES = ("design.md", "tasks.md", "test-plan.md", "progress.md")
COMMON_SECTIONS = (
    "Goal", "Context", "Scope", "Rules", "Functional requirements",
    "Nonfunctional requirements", "Interfaces", "Edge cases",
    "Acceptance criteria", "Assumptions", "Approval",
)
FEATURE_SECTIONS = (
    "General functional diagram", "Feature narrative", "Roles", "Workflows",
    "Defined rules",
)


def read_file(path, issues):
    try:
        return path.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as error:
        issues.append(f"{path}: cannot read: {error}")
        return None


def check_feature(spec, support, legacy, issues):
    for name in REQUIRED_FILES:
        if not (support / name).is_file():
            issues.append(f"{support}: missing {name}")
    if not spec.is_file():
        issues.append(f"{support}: missing spec.md" if legacy else f"{spec}: missing feature specification")
        return
    content = read_file(spec, issues)
    if content is None:
        return

    sections = COMMON_SECTIONS if legacy else COMMON_SECTIONS + FEATURE_SECTIONS
    for section in sections:
        if not re.search(r"^##\s+(?:\d+\.\s*)?" + re.escape(section) + r"\b", content, re.I | re.M):
            issues.append(f"{spec}: missing section {section}")

    fr = set(re.findall(r"^###\s+(FR-\d{3})\b", content, re.M))
    ac = set(re.findall(r"^###\s+(AC-\d{3})\b", content, re.M))
    if not fr:
        issues.append(f"{spec}: no functional requirement IDs")
    if not ac:
        issues.append(f"{spec}: no acceptance criterion IDs")
    acceptance = re.search(
        r"^##\s+(?:\d+\.\s*)?Acceptance criteria\b[^\n]*\n(.*?)(?=^##\s|\Z)",
        content, re.I | re.M | re.S,
    )
    acceptance_text = acceptance.group(1) if acceptance else ""
    for identifier in sorted(fr):
        if not re.search(r"\b" + re.escape(identifier) + r"\b", acceptance_text):
            issues.append(f"{spec}: {identifier} not traced in acceptance criteria")

    for name in ("tasks.md", "test-plan.md"):
        path = support / name
        if not path.is_file():
            continue
        body = read_file(path, issues)
        if body is None:
            continue
        for identifier in sorted(set(re.findall(r"\b(?:FR|AC)-\d{3}\b", body))):
            if identifier not in fr | ac:
                issues.append(f"{path}: unknown reference {identifier}")


def main():
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("specs")
    if not root.is_dir():
        print(f"ERROR: {root} is not a directory")
        return 2
    issues = []
    features = []
    if (root / "spec.md").is_file():
        features.append((root / "spec.md", root, True))
    else:
        try:
            entries = sorted(root.iterdir())
        except OSError as error:
            print(f"ERROR: cannot read {root}: {error}")
            return 2
        support_folders = set()
        feature_ids = {}
        for path in entries:
            if not path.is_file() or path.suffix.lower() != ".md" or path.name.lower() == "readme.md":
                continue
            match = FEATURE_NAME.fullmatch(path.name)
            if not match:
                issues.append(f"{path}: invalid feature filename")
                continue
            identifier = int(match.group(2))
            if identifier == 0:
                issues.append(f"{path}: feature ID must start at 001")
            if identifier in feature_ids:
                issues.append(f"{path}: duplicate feature ID {match.group(2)} (also {feature_ids[identifier]})")
            feature_ids[identifier] = path
            support = root / path.stem
            support_folders.add(support)
            features.append((path, support, False))
        for path in entries:
            if path.is_dir() and path not in support_folders:
                features.append((path / "spec.md", path, True))
    if not features:
        issues.append(f"{root}: no feature specifications found")
    for spec, support, legacy in features:
        check_feature(spec, support, legacy, issues)
    print(f"Checked {len(features)} feature(s).")
    for issue in issues:
        print("ISSUE:", issue)
    if not issues:
        print("PASS: basic structure and references are consistent.")
    return 1 if issues else 0


if __name__ == "__main__":
    sys.exit(main())
