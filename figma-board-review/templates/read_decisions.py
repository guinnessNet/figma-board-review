#!/usr/bin/env python3
"""승인 페이지에서 고른 결과와 findings.json을 합쳐 반영 목록을 만든다.

승인(approve)은 제안 그대로, 부분 승인(partial)은 줄 메모가 있는 줄은 메모대로, 없는 줄은 제안대로
반영한다(전체 메모가 범위를 따로 정하면 그것을 따른다). 줄 메모는 lines.t<i>(text i번째)·lines.s<i>(screen i번째)의 {n}이다.
거절(reject)·보류(hold)·미정은 목록에 넣지 않는다. 출력 JSON은 {"approve": [...], "partial": [...]}다.

쓰는 법:
  python3 read_decisions.py findings.json decisions.json [-o apply.json] [--md apply.md]

decisions.json은 다음 중 어느 꼴이어도 된다.
  - 페이지의 「결정 내보내기」 파일: {"<id>": {"status", "note", "lines", "updatedAt"}, ...}
  - 저장소에서 내려받은 목록: [{"id": "<id>", "status", "note", "updatedAt"}, ...]
    또는 [{"id": "<id>", "data": {...}}, ...]
status는 approve / partial / reject / hold / 빈 값(미정)이다. 전체 메모도 줄 메모도 없는 partial은 경고한다.
"""
import argparse
import json
import sys


def load_decisions(path):
    with open(path, encoding="utf-8") as fh:
        raw = json.load(fh)
    if isinstance(raw, dict) and isinstance(raw.get("documents") or raw.get("docs"), list):
        raw = raw.get("documents") or raw.get("docs")
    dec = {}
    if isinstance(raw, dict):
        for k, v in raw.items():
            if isinstance(v, dict):
                dec[str(k)] = v
    elif isinstance(raw, list):
        for r in raw:
            if not isinstance(r, dict):
                continue
            rid = r.get("id") or r.get("doc_id") or r.get("docId")
            v = r.get("data") if isinstance(r.get("data"), dict) else r
            if rid:
                dec[str(rid)] = v
    return dec


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("findings")
    ap.add_argument("decisions")
    ap.add_argument("-o", "--out", default="apply.json")
    ap.add_argument("--md", help="사람이 읽는 반영 목록(Markdown)도 쓴다")
    a = ap.parse_args()

    with open(a.findings, encoding="utf-8") as fh:
        items = json.load(fh)
    dec = load_decisions(a.decisions)
    ids = {str(x["id"]) for x in items}
    unknown = sorted(set(dec) - ids)

    tally = {"approve": 0, "partial": 0, "reject": 0, "hold": 0, "none": 0}
    approved, partial, warns, noted = [], [], [], []
    applied_n = 0
    for x in items:
        d = dec.get(str(x["id"]), {})
        s = d.get("status") or ""
        tally[s if s in tally else "none"] += 1
        # 이미 반영해 「반영 완료」로 표시한 항목은 다시 내지 않는다. 사용자가 결정이나 메모를 바꾸면 표시가 풀려 다시 나온다
        if d.get("applied"):
            applied_n += 1
            continue
        # 거절·보류·미정이어도 메모가 있으면 따로 알린다. 질문이거나 다른 지시일 수 있다
        if s not in ("approve", "partial"):
            memo = (d.get("note") or "").strip() or any(str((v or {}).get("n", "") or "").strip() for v in (d.get("lines") or {}).values())
            if memo:
                noted.append(f"{x['id']} ({s or '미정'}): 메모가 있다. 질문이면 답하고, 다른 지시이면 그 지시대로 처리할지 확인한다")
            continue
        note = (d.get("note") or "").strip()
        lines = d.get("lines") or {}
        ln = lambda k: str((lines.get(k) or {}).get("n", "") or "").strip()
        # 줄 메모를 그 줄 옆에 붙인다. 메모가 있는 줄은 메모대로, 없는 줄은 제안대로 반영한다
        text = [{**t, "lineNote": ln(f"t{i}")} for i, t in enumerate(x.get("text") or [])]
        screen = [{"line": sc, "lineNote": ln(f"s{i}")} for i, sc in enumerate(x.get("screen") or [])]
        has_line = any(t["lineNote"] for t in text) or any(sc["lineNote"] for sc in screen)
        row = {**x, "text": text, "screen": screen, "status": s, "note": note,
               "updatedAt": d.get("updatedAt", "")}
        if s == "approve":
            # 승인: 제안 그대로. 줄 메모가 있는 줄은 메모대로 반영하되, 메모가 제안과 어긋나 보이면 반영 전에 확인한다
            row["confirmNote"] = bool(note or has_line)
            approved.append(row)
        else:
            # 부분 승인: 메모가 있는 줄은 메모대로, 없는 줄은 제안대로. 전체 메모가 범위를 따로 정하면 그것을 따른다
            if not note and not has_line:
                warns.append(f"{x['id']}: 부분 승인인데 전체 메모도 줄 메모도 없다. 반영하지 말고 사용자에게 범위를 묻는다")
            partial.append(row)

    out = {"approve": approved, "partial": partial}
    with open(a.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)

    def block(x, lines):
        lines.append(f"### {x['id']} ({x['frameName']})")
        if x["note"]:
            if x["status"] == "partial":
                lines.append(f"- 전체 메모(범위를 정하면 이것이 우선): {x['note']}")
            else:
                lines.append(f"- 전체 메모(제안 전체 반영, 메모가 제안과 어긋나 보이면 반영 전에 확인): {x['note']}")
        elif x["status"] == "partial" and not any(t["lineNote"] for t in x["text"]) and not any(sc["lineNote"] for sc in x["screen"]):
            lines.append("- 메모 없음: 반영하지 말고 범위를 묻는다")
        if x.get("decision"):
            lines.append(f"- 정할 것: {x['decision']}")
        for t in x["text"]:
            lines.append(f"- [{t['op']}] {t['row']}")
            if t["before"]:
                lines.append(f"  - 현재: {t['before']}")
            if t["after"]:
                lines.append(f"  - 제안 문장: {t['after']}")
            if t["lineNote"]:
                lines.append(f"  - **줄 메모(이 줄은 메모대로)**: {t['lineNote']}")
        for sc in x["screen"]:
            lines.append(f"- [화면] {sc['line']}")
            if sc["lineNote"]:
                lines.append(f"  - **줄 메모(이 줄은 메모대로)**: {sc['lineNote']}")
        lines.append("")

    if a.md:
        lines = ["# 반영 목록", "",
                 "거절·보류·미정은 반영하지 않는다. 줄 메모가 있는 줄은 메모대로 반영한다. 「추가」는 넣기 전에 그 행과 프레임에 같은 내용이 있는지 확인한다.", "",
                 f"## 승인: 제안 그대로 반영 ({len(approved)}건)", "",
                 "줄 메모가 있는 줄은 메모대로 반영한다. 메모가 제안과 어긋나 보이면 반영 전에 「이렇게 이해했다」를 확인한다.", ""]
        for x in approved:
            block(x, lines)
        lines += [f"## 부분 승인: 메모가 있는 줄은 메모대로, 없는 줄은 제안대로 ({len(partial)}건)", "",
                  "전체 메모가 범위를 따로 정하면(예: 어느 줄은 넣지 않는다) 그것을 따른다. 메모가 범위를 분명히 정하지 않으면 추측하지 말고 묻는다.", ""]
        for x in partial:
            block(x, lines)
        with open(a.md, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines))

    print(f"전체 {len(items)}건: 승인 {tally['approve']}, 부분 승인 {tally['partial']}, 거절 {tally['reject']}, "
          f"보류 {tally['hold']}, 미정 {tally['none']}. 반영 목록: 승인 {len(approved)}건"
          f"(메모 있음 {sum(1 for x in approved if x['confirmNote'])}), 부분 승인 {len(partial)}건 → {a.out}")
    if applied_n:
        print(f"이미 반영 완료로 표시되어 건너뛴 것 {applied_n}건")
    for m in noted:
        print("확인: " + m)
    for m in warns:
        print("경고: " + m, file=sys.stderr)
    if unknown:
        print("경고: findings.json에 없는 결정 id " + ", ".join(unknown), file=sys.stderr)


if __name__ == "__main__":
    main()
