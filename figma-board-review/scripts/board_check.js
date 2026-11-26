// 0단계 기계 검증 — use_figma 에 이 파일 내용을 그대로 붙여 실행한다.
// 사람이 읽기 전에 기계로 잡히는 것을 전부 걷어내고, 통독용 텍스트 덤프를 함께 만든다.
//
// 반환: { dump, machine, candidates }
//   dump       — 통독용 전문. 이것을 파일로 저장해서 읽는다(Figma를 다시 호출하지 않는다)
//   machine    — 판정이 끝난 결함. 사람이 다시 볼 필요가 없다
//   candidates — 후보일 뿐. 사람이 조항·이력과 대조해야 판정된다
//
// 주의 1: 첫 실행은 인스턴스 하위 텍스트가 덜 잡혀 거짓 불일치가 무더기로 난다.
//         아래 예열 루프가 그것을 막는다. 그래도 대량 불일치가 나오면 한 번 더 돌린다.
// 주의 2: 프레임 높이 넘침이 나오면 통독을 시작하지 않는다. 잘린 텍스트를 읽게 된다.
//
// ─────────────────────────────────────────────────────────────────
// 프로젝트마다 다른 것은 전부 CONFIG 에 있다. 아래 본문은 고치지 않는다.
// 화면 번호·조항 번호·페이지 이름은 프로젝트마다 다르므로 반드시 확인하고 고쳐 쓴다.
// ─────────────────────────────────────────────────────────────────

const CONFIG = {
  // 검사할 페이지 1개. null이면 현재 페이지를 본다. 여러 페이지는 별도 호출한다.
  // 이름 대신 id 를 써도 된다(예: ['0:1','72:2']).
  pages: null,
  // 페이지 안의 전달 보드에 화면이 중첩된 경우 그 보드 ID. null이면 페이지 자식.
  scopeId: null,

  // 원본 ↔ 전달 사본 대조. 사본을 따로 두지 않는 프로젝트는 null 로 둔다.
  // 같은 페이지 안: { source: '03_Screens', target: '03_Screens', boardId: '2066:2258' }
  //   boardId 를 주면 target 페이지가 아니라 그 프레임의 자식에서 사본을 찾는다.
  compare: null,

  // 페이지 간 대조: 각 호출에서 한 페이지의 서명만 수집한다. part 0은 조각 목록,
  // part 1..N은 순서대로 이어 붙일 JSON 텍스트. 구 방식 compare와 함께 쓰지 않는다.
  signature: null,

  // 화면형 보드의 자식 프레임 이름. 이 이름이 없으면 표형으로 보고 화면 검사를 건너뛴다.
  mockupName: '목업',
  descName: 'Description',
  badgeName: 'Annotation/Badge',
  dashPrefix: '강조-',          // 배지가 가리키는 점선 테두리 레이어 이름 접두
  badgeReach: 60,              // 배지 중심이 대상 왼쪽 위 모서리에서 이 거리 안이면 왼쪽 위로 본다
  badgeProp: '번호#11:0',      // 배지 인스턴스의 번호 속성 키
  rowProp: '번호#11:1',        // 주석 행 인스턴스의 번호 속성 키

  // 화면 번호 형식. 주석이 가리키는 화면이 실재하는지 대조하는 데 쓴다.
  // 프로젝트 A `1.6` → /\b1\.\d+\b/ · 프로젝트 B `A1.2`·`C6.1` → /\b[A-G]\d+\.\d+\b/
  screenRef: /\b(?:\d+\.\d+|[A-Z]\d+\.\d+)\b/g,

  // 본문에 나오면 안 되는 내부 관리 코드. 프로젝트의 조항 번호 형식을 넣는다.
  // 프로젝트 A `R57` · 프로젝트 B `2-3`·`정책 5-8` · 공통 `D-001`·`AD-001`·`P-01`·`§4`
  internalCode: /(^|[^A-Za-z0-9])(R\d+(-[a-z])?|D-\d{3}|AD-\d{3}|P-\d{2}|§\s?\d|정책\s?\d+-\d+)/,

  // 화면 번호 순서 검사. `섹션.화면` 번호와 반응형 짝 꼬리표(`1.1-mobile`)를 읽는다.
  // 번호가 이 형식이 아닌 프레임(셸·공통 등)은 건너뛴다. 형식이 다른 프로젝트는 고쳐 쓰고, 끄려면 null.
  screenNumber: /^(\d+)\.(\d+)(-mobile)?$/,
  rowTolerance: 40,            // 프레임 위쪽 y가 이 값 이내면 같은 행으로 읽는다

  // 목록 프레임 이름 형식(⑤ 화면 목록 ↔ ⑥ 실물 대조용). 없으면 null.
  listRowName: /^행 (.+)-0$/,

  // Description 주어: 화면이 하는 일에 주어를 줄마다 붙이지 않는다. 한 프레임에서 이 주어로 시작하는 줄이
  // maxPerFrame 을 넘으면 후보로 낸다. 끄려면 null.
  systemSubject: { word: '시스템은', maxPerFrame: 2 },
  // 여러 역할을 묶어 부르는 말. 프레임의 첫 자리에서 full(declare 포함)로 한 번 풀어 쓰고 그 아래는 alias 만 쓴다.
  // 권한이 갈리는 문장만 역할 이름을 쓴다. 역할이 하나뿐인 프로젝트는 null.
  groupAlias: { full: '약국장과 근태 담당자', alias: '관리자', declare: '이하 관리자' },
  // 예시 조직은 보드 전체에서 하나만 쓴다. orgPattern 에 걸리는 다른 이름은 후보, realNames(실제 고객 이름)는 결함이다.
  // realNames 는 프로젝트에서 채운다. 끄려면 null.
  exampleOrg: { allow: ['새봄약국'], orgPattern: /[가-힣A-Za-z]{1,10}약국(?![장님])/g, realNames: [] },
  // 개발·시험용 예시 글자와 작업 메모. 목업·Description 글자에서 찾으면 결함이다. allow는 정상 문구로 쓰이는 표현(문장 전체 일치가 아니라 포함)이다. 끄려면 null.
  devText: {
    pattern: /개발 ?시드|\bseed\b|@demo\.|\bdemo\b|데모 조직|더미|\bdummy\b|lorem|\badmin\b|newbie|employer\d*|employee\d+|\buser\d+\b|localhost|example\.com|배포 확인 테스트|개발 예시|캡처 사본|\b\d{2,4}:\d{2,5}\b(?=\))|\(\d{2,4}:\d{2,5}\)/i,
    allow: ['테스트 알림'],
  },

  sepRatio: 0.85,              // 행 구분선 판정 — 프레임 폭의 이 비율보다 넓은 1px 사각형
  minDupLen: 25,               // 완전 중복으로 셀 최소 글자 수(공백 제외)
  dumpChunk: 3500,             // 한글 UTF-8 + JSON 메타데이터를 고려한 보수적 문자 수
};

// dump 는 20KB 응답 한도에 걸리므로 조각으로 나눠 돌려준다.
// PART=0 이면 검사 결과 + 조각 수만, PART=1..N 이면 그 조각의 본문만 받는다.
const PART = 0;

// ─────────────────────────────────────────────────────────────────
// 아래는 고치지 않는다
// ─────────────────────────────────────────────────────────────────

const machine = { 번호순서: [], 대조: [], 공백차이: [], 넘침: [], 행겹침: [], 목록: [], 배지: [], 겹침: [], 참조: [], 내부코드: [], 골격: [], E행: [], 배지위치: [], 배지겹침: [], 묶음이름: [], 실제고객이름: [], 반응형짝위치: [], 개발예시글자: [] };
const candidates = { 번호공백: [], 반응형짝: [], 완전중복: [], 배지순서: [], 시안이력: [], 개발침범: [], 목업라벨: [], 역할문구: [], 예외단방향: [], 배지오른쪽: [], 배지가림: [], 시스템주어: [], 예시조직: [] };
const dump = [];

const RE_시안이력 = /(적지 않고|없앴|걷어냈|더는 두지 않|대신했|이전에는|기존에는|바꿨다|빼기로|폐기했)/;
const RE_개발침범 = /(소스코드|하드코딩|엔드포인트|API|트랜잭션|스키마|마이그레이션|컴포넌트 설계|테이블 설계)/;
const RE_골격 = /^(•|ㄴ|\*|└)/;

const norm = s => s.replace(/[ \t\n\r]+$/, "");
const key = n => n.trim().split(/\s+/)[0];
function visible(n) {
  for (let p = n; p && p.type !== "PAGE" && p.type !== "DOCUMENT"; p = p.parent)
    if (p.visible === false) return false;
  return true;
}
const childrenOf = n => Array.from(n.children || []).filter(visible);
function descendants(n, predicate) {
  const result = [];
  function visit(parent) {
    for (const child of childrenOf(parent)) {
      if (predicate(child)) result.push(child);
      visit(child);
    }
  }
  if (visible(n)) visit(n);
  return result;
}
const texts = n => descendants(n, k => k.type === "TEXT");
const childNamed = (n, name) => childrenOf(n).find(k => k.name === name);
const axis = (n, i) => n.absoluteTransform?.[i]?.[2] ?? (i ? n.y : n.x) ?? 0;
const byPosition = (a, b) => axis(a, 1) - axis(b, 1) || axis(a, 0) - axis(b, 0);
const isScreen = n => n.type === "FRAME" && !!childNamed(n, CONFIG.mockupName);

function onPage(n, pageId) {
  for (let p = n; p; p = p.parent) if (p.type === "PAGE") return p.id === pageId;
  return false;
}

function splitParts(s) {
  const parts = [];
  for (let offset = 0; offset < s.length;) {
    let end = Math.min(offset + CONFIG.dumpChunk, s.length);
    if (end < s.length && s.charCodeAt(end - 1) >= 0xD800 && s.charCodeAt(end - 1) <= 0xDBFF)
      end = end - 1 === offset ? end + 1 : end - 1;
    parts.push(s.slice(offset, end));
    offset = end;
  }
  return parts;
}

function sig(f) {
  const m = childNamed(f, CONFIG.mockupName);
  const d = childNamed(f, CONFIG.descName);
  const raw = d ? texts(d).map(n => n.characters) : [];
  return {
    key: key(f.name), nodeId: f.id, height: Math.round(f.height),
    t: texts(m).map(n => norm(n.characters)),
    raw,
    c: childrenOf(m).map(c => [c.name, Math.round(c.x), Math.round(c.y)].join("|")),
    dt: raw.map(norm),
  };
}

function signaturePayload(page) {
  const frames = childrenOf(page).filter(isScreen);
  for (const f of frames) sig(f); // 인스턴스 텍스트 예열
  const full = JSON.stringify({
    version: 1, page: { id: page.id, name: page.name }, scopeId: CONFIG.scopeId,
    screens: frames.map(sig),
  });
  const parts = splitParts(full);
  const part = CONFIG.signature.part ?? 0;
  if (!Number.isInteger(part) || part < 0 || part > parts.length) throw new Error("signature.part 범위 초과");
  const manifest = { signatureVersion: 1, signatureParts: parts.length, signatureChars: full.length,
    pageId: page.id, pageName: page.name, scopeId: CONFIG.scopeId, screenCount: frames.length };
  return part === 0 ? manifest : { ...manifest, part, signaturePart: parts[part - 1] };
}

async function getPages() {
  const requested = CONFIG.pages || [figma.currentPage.id];
  if (requested.length !== 1) throw new Error('페이지별 호출을 나누고 pages에 정확히 1개를 지정한다');
  const p = figma.root.children.find(x => x.name === requested[0] || x.id === requested[0]);
  if (!p) throw new Error(`페이지 없음: ${requested[0]}`);
  await figma.setCurrentPageAsync(p);
  // 숨은 인스턴스 자식은 제외하되 화면에 보이는 인스턴스는 내려간다.
  if ("skipInvisibleInstanceChildren" in figma) figma.skipInvisibleInstanceChildren = true;
  if (!CONFIG.scopeId) return [p];
  const root = await figma.getNodeByIdAsync(CONFIG.scopeId);
  if (!root || !('children' in root)) throw new Error('scopeId가 컨테이너가 아니다');
  if (!onPage(root, p.id)) throw new Error('scopeId가 지정 페이지 밖에 있다');
  return [{ id: p.id, name: p.name, children: visible(root) ? root.children : [] }];
}

const pages = await getPages();
if (CONFIG.signature) {
  if (CONFIG.compare) throw new Error("signature와 compare는 별도 호출로 실행한다");
  return signaturePayload(pages[0]);
}

// ── 화면 번호 집합 — 참조 실재 대조에 쓴다 ───────────────────────
const screenIds = new Set();
for (const p of pages) for (const f of childrenOf(p)) {
  if (f.type !== 'FRAME') continue;
  const k = key(f.name);
  if (CONFIG.screenRef.test(k)) screenIds.add(k);
  CONFIG.screenRef.lastIndex = 0;
  // 표형 보드는 화면 번호가 프레임 이름이 아니라 표의 칸에 있다
  if (!isScreen(f)) for (const t of texts(f)) {
    const m = t.characters.match(/^([A-Z]\d+\.\d+|\d+\.\d+)\s/);
    if (m) screenIds.add(m[1]);
  }
}

// ── 본문 한 줄 검사 (두 모드 공통) ───────────────────────────────
const seen = new Map();
function scanLine(where, line, 골격검사) {
  if (골격검사 && !RE_골격.test(line)) machine.골격.push(`${where}: ${line.slice(0, 30)}`);
  if (CONFIG.internalCode.test(line)) machine.내부코드.push(`${where}: ${line.slice(0, 50)}`);
  if (RE_시안이력.test(line)) candidates.시안이력.push(`${where}: ${line.slice(0, 70)}`);
  if (RE_개발침범.test(line)) candidates.개발침범.push(`${where}: ${line.slice(0, 70)}`);
  if (screenIds.size) {
    CONFIG.screenRef.lastIndex = 0;
    for (const ref of line.match(CONFIG.screenRef) || [])
      if (!screenIds.has(ref)) machine.참조.push(`${where} → ${ref} (없는 화면)`);
  }
  const nz = line.replace(/\s+/g, "");
  if (nz.length >= CONFIG.minDupLen) {
    if (seen.has(nz)) candidates.완전중복.push(`${where} ↔ ${seen.get(nz)}: ${line.slice(0, 45)}`);
    else seen.set(nz, where);
  }
}

// ── 넘침·행겹침·겹침 (두 모드 공통) ──────────────────────────────
// 표로 된 보드는 행 높이가 그려진 시점에 고정된다. 칸의 글자가 한 줄 늘어나면
// 아래 행을 덮는데 프레임 높이는 그대로여서 넘침 검사에 걸리지 않는다.
// 실제로 요구사항 표의 한 칸이 아래 행을 8px 침범한 채 남아 있었고, 행 단위로
// 보기 전까지 세 번의 검수를 통과했다. 프레임 넘침과 행 침범은 따로 본다.
for (const p of pages) {
  const frames = childrenOf(p).filter(n => n.type === 'FRAME');
  for (const f of frames) texts(f);          // 예열
  for (const f of frames) {
    let bottom = 0;
    for (const c of childrenOf(f)) bottom = Math.max(bottom, c.y + c.height);
    for (const t of texts(f)) {
      const relativeY = t.absoluteTransform[1][2] - f.absoluteTransform[1][2];
      bottom = Math.max(bottom, relativeY + t.height);
    }
    if (Math.round(bottom) > Math.round(f.height))
      machine.넘침.push(`${p.name}/${f.name} +${Math.round(bottom - f.height)}px`);

    // 행 구분선 = 프레임 폭을 가로지르는 1px 사각형. 그 선을 넘는 텍스트를 찾는다.
    const seps = childrenOf(f)
      .filter(n => n.type === 'RECTANGLE' && Math.round(n.height) === 1 && n.width > f.width * CONFIG.sepRatio)
      .map(n => Math.round(n.y)).sort((a, b) => a - b);
    if (seps.length >= 3) for (const t of texts(f)) {
      const relativeY = t.absoluteTransform[1][2] - f.absoluteTransform[1][2];
      if (relativeY < seps[0]) continue;                               // 머리말은 행 밖이다
      const next = seps.find(y => y > relativeY + 2);
      if (next !== undefined && relativeY + t.height > next + 1)
        machine.행겹침.push(`${p.name}/${f.name} y${Math.round(relativeY)} +${Math.round(relativeY + t.height - next)}px: ${t.characters.slice(0, 25)}`);
    }
  }
  for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
    const u = frames[i], v = frames[j];
    if (u.x < v.x + v.width && v.x < u.x + u.width && u.y < v.y + v.height && v.y < u.y + u.height)
      machine.겹침.push(`${p.name}: ${key(u.name)} ↔ ${key(v.name)}`);
  }
}

// ── 표형 보드 — 프레임의 텍스트를 위에서 아래로 읽는다 ───────────
const screenFrames = [];
let tableCount = 0;
for (const p of pages) for (const f of childrenOf(p).filter(n => n.type === 'FRAME')) {
  if (isScreen(f)) { screenFrames.push({ page: p, f }); continue; }
  tableCount++;
  const ts = texts(f)
    .map(t => ({ y: Math.round(axis(t, 1) - axis(f, 1)), x: Math.round(axis(t, 0) - axis(f, 0)), s: t.characters }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  dump.push(`[${p.name} / ${f.name}]\n` + ts.map(t => `(${t.y},${t.x}) ${t.s}`).join("\n"));
  for (const t of ts) for (const raw of t.s.split("\n")) {
    const line = raw.trim(); if (!line) continue;
    scanLine(`${p.name}/${f.name} y${t.y}`, line, false);
  }
}

// ── 화면 번호 순서 — 보드에 놓인 순서와 번호 순서를 대조한다 ─────
// 위 행부터, 같은 행은 왼쪽부터 읽는다. 사용자가 번호로 화면을 찾지 못하면
// 개별 지적을 판단할 수 없으므로 이 결과는 다른 지적보다 먼저 보고한다.
// 같은 번호의 상태 화면은 이웃해 있으면 정상이다. `-mobile` 짝은 따로 순서를 본다.
if (CONFIG.screenNumber && screenFrames.length) {
  const rowsOf = [];
  for (const f of screenFrames.map(s => s.f).sort(byPosition)) {
    const row = rowsOf.at(-1);
    if (row && axis(f, 1) - axis(row[0], 1) <= CONFIG.rowTolerance) row.push(f);
    else rowsOf.push([f]);
  }
  const numbered = rowsOf.flatMap(row => row.sort((a, b) => axis(a, 0) - axis(b, 0))).map(f => {
    const k = key(f.name), m = k.match(CONFIG.screenNumber);
    return m && { k, major: +m[1], minor: +m[2], mobile: !!m[3], base: m[1] + "." + m[2] };
  }).filter(Boolean);
  for (const mobile of [false, true]) {
    let prev = null;
    const closed = new Set();
    for (const s of numbered.filter(n => n.mobile === mobile)) {
      if (prev && s.k === prev.k) continue;
      if (closed.has(s.k)) machine.번호순서.push(`${s.k} 같은 번호의 화면이 떨어져 배치됨(${prev.k} 다음)`);
      else if (prev && (s.major < prev.major || (s.major === prev.major && s.minor < prev.minor)))
        machine.번호순서.push(`${prev.k} 다음에 ${s.k} (배치 순서와 번호 순서가 반대)`);
      else if (!mobile && !(prev ? (s.major === prev.major ? s.minor === prev.minor + 1
          : s.major === prev.major + 1 && s.minor === 1) : s.minor === 1))
        candidates.번호공백.push(`${prev ? prev.k : "(범위 시작)"} → ${s.k}`);
      if (prev) closed.add(prev.k);
      prev = s;
    }
  }
  const bases = new Set(numbered.filter(n => !n.mobile).map(n => n.k));
  for (const n of numbered) if (n.mobile && !bases.has(n.base))
    candidates.반응형짝.push(`${n.k} 짝이 되는 ${n.base} 화면이 검사 범위에 없음`);
  // `-mobile`은 짝이 되는 PC 프레임의 바로 아래, 같은 x 시작점에 둔다(주석규칙 §1·§6).
  // 같은 번호의 상태 프레임이 여럿이면 첫 프레임(이름이 번호로만 시작하는 기준 화면)을 짝으로 본다.
  const allFrames = screenFrames.map(s => s.f);
  const baseFrame = k => allFrames.find(f => key(f.name) === k);
  for (const n of numbered) {
    if (!n.mobile || !bases.has(n.base)) continue;
    const mf = baseFrame(n.k), bf = baseFrame(n.base);
    const mx = axis(mf, 0), bx = axis(bf, 0), my = axis(mf, 1), by = axis(bf, 1);
    if (Math.abs(mx - bx) > 1) { machine.반응형짝위치.push(`${n.k} x ${Math.round(mx)} ≠ ${n.base} x ${Math.round(bx)}(짝 바로 아래 같은 x가 아님)`); continue; }
    if (my < by + bf.height) { machine.반응형짝위치.push(`${n.k} 가 ${n.base} 아래에 있지 않음`); continue; }
    const between = allFrames.filter(f => f !== mf && f !== bf && axis(f, 0) < mx + mf.width - 1 && mx < axis(f, 0) + f.width - 1
      && axis(f, 1) >= by + bf.height && axis(f, 1) < my);
    if (between.length) machine.반응형짝위치.push(`${n.k} 와 ${n.base} 사이에 ${between.map(f => key(f.name)).join("·")}가 있음`);
  }
}

// 행 인스턴스는 속성과 셀로 식별한다. 컨테이너 인스턴스/그룹도 순회하되,
// 이미 추출한 행 안의 장식 인스턴스를 다시 행으로 세지 않는다.
function extractRows(desc) {
  const result = [];
  function visit(n) {
    if (!visible(n)) return;
    if (n.type === "INSTANCE") {
      const prop = n.componentProperties?.[CONFIG.rowProp];
      const visibleTexts = texts(n);
      const ts = visibleTexts.filter(t => t.characters.trim());
      const token = t => /^(?:\*|\d+(?:[-.]\d+)*|[A-Z]\d+)$/i.test(t.characters.trim());
      const noText = ts.find(t => /^(?:번호|number|no\.?)(?:$|[ /#])/i.test(t.name) && (prop || token(t)));
      const propMatch = prop && ts.find(t => t.characters.trim() === String(prop.value).trim());
      const fallback = ts.filter(token);
      const marker = noText || propMatch || (fallback.length === 1 ? fallback[0] : null);
      const content = ts.filter(t => t !== marker);
      const eligible = prop ? content.length >= 1 && content.length <= 2 :
        marker && ts.length >= 2 && ts.length <= 3 &&
        !descendants(n, k => k.type === "INSTANCE" && k.componentProperties?.[CONFIG.rowProp]).length;
      if (eligible) {
        const no = String(prop?.value ?? marker?.characters ?? "").trim();
        const ordered = content.slice().sort((a, b) =>
          axis(a, 0) - axis(b, 0) || axis(a, 1) - axis(b, 1));
        const bodyCandidates = ordered.filter(t => /^(?:설명|본문|내용|description|body)(?:$|[ /#])/i.test(t.name));
        const body = bodyCandidates.length === 1 ? bodyCandidates[0] : ordered.at(-1);
        if (no && body) {
          result.push({ n, no, body: body.characters, middle: ordered.find(t => t !== body)?.characters || "" });
          return;
        }
      }
    }
    for (const child of childrenOf(n)) visit(child);
  }
  for (const child of childrenOf(desc)) visit(child);
  return result.sort((a, b) => byPosition(a.n, b.n));
}

// 아래 검사는 결과가 아니라 대조 후보만 만든다. 정책상 허용되는 예외,
// 잘린 목업 라벨, 관리자를 포함하는 직원 표현, 역참조 불필요 사례는 사람이 판정한다.
const compact = s => s.replace(/\s+/g, "").toLowerCase();
const refsByScreen = new Map();
const exceptionRefs = [];
const exceptionWord = /(?:예외|우회|별도\s*(?:흐름|처리)|실패\s*시)/;

function scanMockupCandidates(k, location, line, mockupText) {
  for (const m of line.matchAll(/["“‘「『'\x60]([^"”’」』'\x60\n]{2,35})["”’」』'\x60]\s*(?:칸|열|컬럼|버튼|탭|필드|레이블|라벨|항목|메뉴|배지)(?=$|\s|[은는이가을를에의로도에서.,:])/g)) {
    const label = m[1].trim();
    if (label.length > 1 && mockupText.every(t => !t.includes(compact(label))))
      candidates.목업라벨.push(`${location}: "${label}" 목업 텍스트 없음`);
  }
  if (mockupText.some(t => /관리자(?:만|전용)|관리자에게만/.test(t)) && /(?:^|[\s•└ㄴ*])직원(?:은|이|만)(?=\s|[.,:])/.test(line))
    candidates.역할문구.push(`${location}: 관리자 전용 목업 ↔ ${line.slice(0, 70)}`);

  CONFIG.screenRef.lastIndex = 0;
  const refs = (line.match(CONFIG.screenRef) || []).filter(r => r !== k && screenIds.has(r));
  if (!refsByScreen.has(k)) refsByScreen.set(k, new Set());
  for (const ref of refs) refsByScreen.get(k).add(ref);
  if (refs.length === 1 && exceptionWord.test(line))
    exceptionRefs.push({ k, to: refs[0], location });
}

// ── 화면형 보드 — 목업 ↔ 주석 ↔ 사본을 대조한다 ─────────────────
if (screenFrames.length) {
  // 사본 찾기 — compare 를 준 프로젝트만
  const B = new Map();
  let compareHost = null;
  if (CONFIG.compare) {
    const { boardId, target, source } = CONFIG.compare;
    const page = pages[0];
    if (source && source !== page.id && source !== page.name)
      throw new Error('compare.source와 검사 페이지가 다르다');
    const targetPage = target && figma.root.children.find(x => x.name === target || x.id === target);
    if (targetPage && targetPage.id !== page.id)
      throw new Error('페이지 밖 사본은 signature로 별도 수집한 뒤 로컬에서 대조한다');
    if (boardId) {
      const board = descendants(figma.currentPage, n => n.id === boardId)[0];
      if (!board) throw new Error('현재 페이지에 보이는 사본 보드 ID가 없다. 페이지 밖 사본은 signature로 별도 수집한다');
      compareHost = "children" in board ? board : null;
    } else compareHost = targetPage || (!target ? figma.currentPage : null);
    if (!compareHost) machine.대조.push(`전달 사본을 찾지 못했다: ${target || boardId}`);
    else for (const c of childrenOf(compareHost).filter(isScreen)) {
      const k = key(c.name);
      if (B.has(k)) {
        if (B.get(k) !== null) machine.대조.push(`${k} 전달 사본 키 중복`);
        B.set(k, null);
      } else B.set(k, c);
    }
  }

  for (const { page, f: a } of screenFrames) {
    const k = key(a.name);
    const m = childNamed(a, CONFIG.mockupName);
    const d = childNamed(a, CONFIG.descName);
    const b = B.get(k);

    dump.push(`[${k} 목업 id=${m.id}]\n` + texts(m)
      .map(t => `${t.id} ${t.characters}`).join('\n'));

    if (CONFIG.compare) {
      if (!B.has(k)) machine.대조.push(`${k} 사본 없음`);
      else if (b) {
        sig(a); sig(b);                                   // 예열
        const x = sig(a), y = sig(b);
        const df = ["t", "c", "dt"].map(fl =>
          x[fl].length !== y[fl].length ? "len" : x[fl].filter((v, i) => v !== y[fl][i]).length).join(",");
        if (df !== "0,0,0") machine.대조.push(`${k} ${df}`);
        const inv = x.raw.filter((v, i) => v !== y.raw[i]).length;
        if (inv && df === "0,0,0") machine.공백차이.push(`${k} ${inv}곳 (꼬리 공백)`);
        if (Math.round(a.height) !== Math.round(b.height)) machine.대조.push(`${k} 높이 ${a.height}/${b.height}`);
      }
    }

    // 배지 위치 — 배지와 바로 앞(없으면 바로 뒤) 형제 점선(강조-…)을 짝으로 보고 좌표로 판정한다.
    // 기계로 잡는 것: 왼쪽 위에 있지 않음(결함), 배지끼리 겹침(결함), 오른쪽 배치(후보: 색을 먼저 바꿨는지 사람이 확인),
    // 글자 노드를 가림(후보). 이미지 캡처 안의 글자를 가리는지는 좌표가 없어 렌더로 본다.
    {
      const kids = childrenOf(m);
      const placed = [];
      kids.forEach((b, i) => {
        if (b.name !== CONFIG.badgeName) return;
        const prev = kids[i - 1], next = kids[i + 1];
        const d = prev && prev.name.startsWith(CONFIG.dashPrefix) ? prev : (next && next.name.startsWith(CONFIG.dashPrefix) ? next : null);
        const no = String(b.componentProperties?.[CONFIG.badgeProp]?.value ?? "?").trim();
        const r = { x: b.x, y: b.y, w: b.width, h: b.height };
        for (const q of placed) if (r.x < q.x + q.w - 1 && q.x < r.x + r.w - 1 && r.y < q.y + q.h - 1 && q.y < r.y + r.h - 1)
          machine.배지겹침.push(`${k} 배지 ${q.no}·${no}`);
        placed.push({ ...r, no });
        if (!d) { machine.배지위치.push(`${k} 배지 ${no}: 짝이 되는 점선 없음`); return; }
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        const right = b.x >= d.x + d.width - 4 && b.x <= d.x + d.width + CONFIG.badgeReach && cy >= d.y - CONFIG.badgeReach && cy <= d.y + d.height + 16;
        const topLeft = cx <= d.x + 8 && cy <= d.y + 16 && cx >= d.x - CONFIG.badgeReach && cy >= d.y - CONFIG.badgeReach;
        if (right) candidates.배지오른쪽.push(`${k} 배지 ${no}: 대상 오른쪽(색을 먼저 바꿨는지 확인)`);
        else if (!topLeft) machine.배지위치.push(`${k} 배지 ${no}: 대상(${d.name}) 왼쪽 위가 아님`);
        for (const t of kids.filter(t => t.type === "TEXT" && t !== b)) {
          const ox = Math.max(0, Math.min(r.x + r.w, t.x + t.width) - Math.max(r.x, t.x));
          const oy = Math.max(0, Math.min(r.y + r.h, t.y + t.height) - Math.max(r.y, t.y));
          if (ox * oy > 0.15 * r.w * r.h) candidates.배지가림.push(`${k} 배지 ${no} ↔ "${t.characters.slice(0, 15)}"`);
        }
      });
    }
    // 배지 수 ↔ 주석 행 (개수는 결함, 순서는 후보)
    // 같은 줄에 나란한 배지는 y가 몇 px 어긋나므로 20px 이내는 같은 줄로 보고 x로 정렬한다.
    const badges = descendants(m, n => n.name === CONFIG.badgeName)
      .filter(n => n.componentProperties && n.componentProperties[CONFIG.badgeProp])
      .map(n => ({ no: String(n.componentProperties[CONFIG.badgeProp].value).trim(), y: axis(n, 1), x: axis(n, 0) }))
      .sort((p, q) => p.y - q.y || p.x - q.x);
    const badgeRows = [];
    for (const badge of badges) {
      const row = badgeRows.at(-1);
      if (row && badge.y - row[0].y <= 20) row.push(badge);
      else badgeRows.push([badge]);
    }
    const badgeNos = badgeRows.flatMap(row => row.sort((a, b) => a.x - b.x).map(b => b.no));
    const rows = d ? extractRows(d) : [];
    const mockupText = texts(m).map(t => compact(t.characters));
    if (!refsByScreen.has(k)) refsByScreen.set(k, new Set());
    // E-1 같은 별도 기호 행은 쓰지 않는다. 화면 전체 조건은 * 행, 요소 조건은 그 요소의 번호 행으로 옮긴다
    const RE_E행 = /^E-?\d+$/i;
    for (const r of rows) if (RE_E행.test(r.no))
      machine.E행.push(`${k} ${r.no}: 화면 전체 조건이면 * 행, 요소 조건이면 해당 번호 행으로 옮긴다`);
    const rowNos = rows.map(r => r.no).filter(v => v !== "*" && !RE_E행.test(v));
    if (badges.length && badges.length !== rowNos.length) machine.배지.push(`${k} 배지 ${badges.length} / 행 ${rowNos.length}`);
    else if (badges.length && badgeNos.join() !== rowNos.join())
      candidates.배지순서.push(`${k} 화면에서 읽히는 순서 [${badgeNos}]`);

    // 주어·묶음 이름·예시 조직 검사
    if (CONFIG.systemSubject) {
      const w = CONFIG.systemSubject.word;
      const n = rows.reduce((s, r) => s + r.body.split("\n").filter(l => l.replace(/^[\s•*ㄴ└]+/, "").startsWith(w)).length, 0);
      if (n > CONFIG.systemSubject.maxPerFrame) candidates.시스템주어.push(`${k} 「${w}」 ${n}줄: 화면이 하는 일에는 주어를 줄마다 붙이지 않는다`);
    }
    if (CONFIG.groupAlias) {
      const { full, alias, declare } = CONFIG.groupAlias;
      const aliasRe = new RegExp(`(^|[\\s•*(])${alias}(는|가|에게|의|와|도|만)(?=\\s)`);
      const fullRe = new RegExp(`${full}(는|가|에게)(?=\\s)`);
      let declared = 0;
      for (const r of rows) for (const raw of r.body.split("\n")) {
        const line = raw.trim(); if (!line) continue;
        if (line.includes(declare)) { if (++declared > 1) machine.묶음이름.push(`${k} ${r.no}: 「${declare}」를 두 번 풀어 씀`); continue; }
        if (!declared && aliasRe.test(line)) machine.묶음이름.push(`${k} ${r.no}: 풀어 쓰기 전에 「${alias}」를 씀`);
        if (declared && fullRe.test(line)) machine.묶음이름.push(`${k} ${r.no}: 풀어 쓴 뒤에도 「${full}」를 반복함`);
      }
    }
    if (CONFIG.devText) {
      const { pattern, allow } = CONFIG.devText;
      const scan = (where, s) => { let x = s; for (const a of allow || []) x = x.split(a).join(""); const m = x.match(pattern); if (m) machine.개발예시글자.push(`${where}: 「${m[0]}」 ${s.replace(/\s+/g, " ").slice(0, 40)}`); };
      for (const t of texts(m)) scan(`${k} 목업`, t.characters);
      for (const r of rows) scan(`${k} ${r.no}`, r.body);
    }
    if (CONFIG.exampleOrg) {
      const { allow, orgPattern, realNames } = CONFIG.exampleOrg; const found = new Set();
      for (const t of texts(m)) {
        for (const nm of realNames || []) if (t.characters.includes(nm)) machine.실제고객이름.push(`${k}: ${nm}`);
        orgPattern.lastIndex = 0;
        for (const mm of t.characters.match(orgPattern) || []) if (!allow.includes(mm)) found.add(mm);
      }
      for (const nm of found) candidates.예시조직.push(`${k}: 「${nm}」 예시 조직이 보드에서 하나가 아님`);
    }

    for (const { no, body, middle } of rows) {
      dump.push(`[${k}] ${no}
${middle ? middle + "\n" : ""}${body}`);
      const 정형구 = no === "*";        // 총평은 정형구라 반복이 정상이다
      for (const raw of middle.split("\n")) {
        const line = raw.trim(); if (line) scanMockupCandidates(k, `${k} ${no}`, line, mockupText);
      }
      for (const raw of body.split("\n")) {
        const line = raw.trim(); if (!line) continue;
        if (정형구) { if (!RE_골격.test(line)) machine.골격.push(`${k} ${no}: ${line.slice(0, 30)}`); continue; }
        scanLine(`${k} ${no}`, line, true);
        scanMockupCandidates(k, `${k} ${no}`, line, mockupText);
      }
    }
  }

  for (const { k, to, location } of exceptionRefs)
    if (refsByScreen.has(to) && !refsByScreen.get(to).has(k))
      candidates.예외단방향.push(`${location}: ${k} → ${to} 예외 연결의 역방향 확인`);

  // ⑤ 화면 목록 ↔ ⑥ 실물 화면 대조
  // 목록은 개발 범위로 읽힌다. 목록에만 있으면 없는 화면을 만들고, 실물에만 있으면 통째로 빠진다.
  // 레이어 순서는 화면에 보이는 순서가 아니다. y 좌표로 정렬해야 오탐이 없다.
  if (CONFIG.listRowName && CONFIG.compare && CONFIG.compare.boardId) {
    const host = compareHost;
    const rowsY = [];
    for (const c of host ? childrenOf(host) : []) {
      const mm = c.name.match(CONFIG.listRowName);
      if (mm) rowsY.push({ codes: mm[1].split("~").map(v => v.trim()), y: c.y });
    }
    rowsY.sort((a, b) => a.y - b.y);
    const listed = rowsY.flatMap(r => r.codes);
    const numbers = screenFrames.map(s => key(s.f.name));
    if (listed.length) {
      for (const code of listed) if (!numbers.includes(code)) machine.목록.push(`${code} 목록에만 있음(실물 없음)`);
      for (const code of numbers) if (!listed.includes(code)) machine.목록.push(`${code} 실물에만 있음(목록 누락)`);
      const asNum = v => parseFloat(String(v).replace(/^[A-Z]?\d*\./, ""));
      for (let i = 1; i < listed.length; i++)
        if (asNum(listed[i]) < asNum(listed[i - 1])) {
          machine.목록.push(`행 순서 어긋남(화면 기준): ${listed[i - 1]} → ${listed[i]}`); break;
        }
    }
  }
}

// dump 조각 나누기
const fullDump = dump.join('\n\n');
const parts = splitParts(fullDump);
if (PART > 0) {
  if (PART > parts.length) throw new Error('PART 범위 초과');
  return { dumpParts: parts.length, dumpChars: fullDump.length, part: PART, dumpPart: parts[PART - 1] };
}

const total = Object.values(machine).reduce((s, v) => s + v.length, 0);
return {
  모드: screenFrames.length ? (tableCount > 0 ? "혼합" : "화면형") : "표형",
  페이지수: pages.length,
  화면수: screenFrames.length,
  화면번호수집: screenIds.size,
  프레임수: pages.reduce((s, p) => s + childrenOf(p).filter(n => n.type === 'FRAME').length, 0),
  기계결함: total,
  machine,
  candidates,
  통독차단: machine.넘침.length > 0 || machine.행겹침.length > 0,
  _주의: "번호순서 결함이 있으면 개별 지적보다 먼저 구조 문제로 보고한다. " +
        "대조 불일치가 소수(1~2건)면 예열 부족일 수 있다. 한 번 더 돌려 남는지 확인한다. " +
        "candidates 는 후보일 뿐이며, 개발침범은 확정 정책에 조항이 있으면 지적하지 않는다. " +
        "CONFIG 의 screenRef·internalCode 를 이 프로젝트의 번호 형식으로 맞추지 않으면 참조·내부코드 검사가 통째로 헛돈다.",
  dumpParts: parts.length,
  dumpPart: PART > 0 ? parts[PART - 1] : "(PART 를 1.." + parts.length + " 로 바꿔 다시 실행하면 그 조각을 받는다)",
};
