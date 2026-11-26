#!/usr/bin/env python3
"""사실 확인을 마친 짧은 형식 항목 파일들을 합쳐 승인 페이지용 findings.json을 만든다.

쓰는 법:
  python3 build_findings.py <입력 파일 또는 폴더 또는 glob>... [-o findings.json]

입력 파일은 항목 배열(JSON)이다. 항목 형식은 references/승인페이지.md §3:
  {id, boardNo, frameName, group?, severity?, text:[{row, op, before, after}], screen:[...], decision}
폴더를 주면 그 안의 *-compact.json을 읽는다. 경고는 표준 오류로 내고, 경고가 있어도 파일은 만든다.
"""
import argparse
import glob
import json
import os
import re
import sys

OPS = {"수정", "추가", "삭제"}
# after가 보드 문장이 아니라 지시문으로 보이는 끝맺음
DIRECTIVE = re.compile(r"(로|으로|를|을)\s*(바꾼다|고친다|변경한다|수정한다)\s*\.?$|(를|을)\s*(적는다|쓴다|추가한다|넣는다|보탠다|단다)\s*\.?$")


def collect(paths):
    files = []
    for p in paths:
        if os.path.isdir(p):
            files += sorted(glob.glob(os.path.join(p, "*-compact.json")))
        elif any(ch in p for ch in "*?["):
            files += sorted(glob.glob(p))
        else:
            files.append(p)
    return files


def sort_key(x):
    m = re.match(r"(\d+)(?:\.(\d+))?(-mobile)?", str(x.get("boardNo", "")))
    if not m:
        return (10**6, 0, 0, str(x.get("id", "")))
    return (int(m.group(1)), int(m.group(2) or 0), 1 if m.group(3) else 0, str(x.get("id", "")))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("-o", "--out", default="findings.json")
    a = ap.parse_args()

    files = collect(a.inputs)
    if not files:
        sys.exit("입력 파일이 없다: " + " ".join(a.inputs))

    out, warns, seen = [], [], set()
    for f in files:
        with open(f, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            data = data.get("items", [])
        for x in data:
            iid = str(x.get("id", "")).strip()
            w = lambda msg: warns.append(f"{os.path.basename(f)} {iid or '(id 없음)'}: {msg}")
            for k in ("id", "boardNo", "frameName"):
                if not str(x.get(k, "")).strip():
                    w(f"{k} 필드가 비었다")
            if iid in seen:
                w("id가 중복된다")
            seen.add(iid)
            text = []
            for i, t in enumerate(x.get("text") or [], 1):
                t = {k: str(t.get(k, "") or "") for k in ("row", "op", "before", "after")}
                if not t["row"]:
                    w(f"text {i}: row가 비었다")
                if t["op"] not in OPS:
                    w(f"text {i}: op가 수정/추가/삭제가 아니다 ({t['op'] or '빈 값'})")
                if t["op"] in ("수정", "삭제") and not t["before"]:
                    w(f"text {i}: {t['op']}인데 before(보드 원문)가 비었다")
                if t["op"] in ("수정", "추가") and not t["after"]:
                    w(f"text {i}: {t['op']}인데 after가 비었다")
                if t["after"] and DIRECTIVE.search(t["after"].strip()):
                    w(f"text {i}: after가 지시문으로 보인다 → 「{t['after'][-30:]}」. 보드에 들어갈 문장 자체를 쓴다")
                text.append(t)
            screen = [str(s).strip() for s in (x.get("screen") or []) if str(s).strip()]
            if not text and not screen:
                w("text와 screen이 모두 비었다. 승인할 것이 없는 항목이다")
            item = {"id": iid, "boardNo": str(x.get("boardNo", "")), "frameName": x.get("frameName", ""),
                    "text": text, "screen": screen, "decision": str(x.get("decision", "") or "").strip()}
            for k in ("group", "severity"):
                if x.get(k):
                    item[k] = x[k]
            out.append(item)

    out.sort(key=sort_key)
    with open(a.out, "w", encoding="utf-8") as fh:
        fh.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False) for x in out) + "\n]\n")
    for m in warns:
        print("경고: " + m, file=sys.stderr)
    print(f"{a.out}: 항목 {len(out)}건, 문구 변경 {sum(len(x['text']) for x in out)}건, "
          f"화면 변경 {sum(len(x['screen']) for x in out)}줄, 결정 필요 {sum(1 for x in out if x['decision'])}건, "
          f"경고 {len(warns)}건 (입력 파일 {len(files)}개)")


if __name__ == "__main__":
    main()
