import fs from 'node:fs';
import assert from 'node:assert/strict';

// Figma 좌석 한도와 무관하게 수집기의 핵심 동작을 검증한다.
const source = fs.readFileSync(new URL('../scripts/board_check.js', import.meta.url), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
function node(id, name, type, children = [], characters = '') {
  const n = { id, name, type, children, characters, x: 0, y: 0, width: 100, height: 100,
    absoluteTransform: [[1, 0, 0], [0, 1, 0]] };
  for (const c of children) c.parent = n;
  n.findAll = fn => children.flatMap(c => [...(fn(c) ? [c] : []), ...c.findAll(fn)]);
  return n;
}
const label = node('label', '표시문구', 'TEXT', [], '목업 전용 문구 ' + '한글검증'.repeat(2500));
label.height = 10;
const mock = node('mock', '목업', 'FRAME', [label]);
const no = node('no', '번호', 'TEXT', [], '1');
const body = node('body', '설명', 'TEXT', [], '• 현재 정책을 표시한다');
const row = node('row', '주석', 'INSTANCE', [no, body]);
row.componentProperties = {};
const desc = node('desc', 'Description', 'FRAME', [row]);
const screen = node('screen', '1.1 화면', 'FRAME', [mock, desc]);
const board = node('board', '전달 보드', 'FRAME', [screen]);
const page = node('page', '04_전달', 'PAGE', [board]);
let switches = 0;
const figma = { root: { children: [page] }, currentPage: page,
  setCurrentPageAsync: async () => { switches++; },
  getNodeByIdAsync: async id => ({ board, page })[id] || null };
const configured = source.replace('pages: null,', "pages: ['04_전달'],")
  .replace('scopeId: null,', "scopeId: 'board',");
const run = code => new AsyncFunction('figma', code)(figma);
const result = await run(configured);
assert.equal(result.화면수, 1);
assert.equal(switches, 1);
assert.equal(result.통독차단, false);
const parts = [];
for (let i = 1; i <= result.dumpParts; i++) {
  const r = await run(configured.replace('const PART = 0;', `const PART = ${i};`));
  assert.ok(r.dumpPart.length <= 3500);
  assert.ok(Buffer.byteLength(JSON.stringify(r), 'utf8') < 20480);
  parts.push(r.dumpPart);
}
assert.ok(parts.join('').includes(label.characters));
assert.ok(parts.join('').includes(body.characters));
label.absoluteTransform[1][2] = 120;
const overflow = await run(configured);
assert.ok(overflow.machine.넘침.some(s => s.includes('+30px')));
label.absoluteTransform[1][2] = 0;
assert.equal((await run(source)).화면수, 0);
await assert.rejects(() => run(configured.replace("pages: ['04_전달'],",
  "pages: ['04_전달', '03_Screens'],")), /정확히 1개/);
console.log('PASS: 중첩 화면·목업 원문·조각 재결합·바이트 한도·좌표 넘침·단일 페이지');

// 화면에 공개되지 않은 텍스트는 그 자체의 visible 값이 참이어도 무시한다.
const positioned = (n, x, y, h = 10) => {
  n.x = x; n.y = y; n.height = h; n.absoluteTransform = [[1, 0, x], [0, 1, y]];
  return n;
};
const hidden = n => Object.assign(n, { visible: false });
const mark = (n, prop, value) => Object.assign(n, { componentProperties: { [prop]: { value } } });
const text = (id, name, value, x, y) => positioned(node(id, name, 'TEXT', [], value), x, y);
const hiddenDesc = hidden(positioned(node('hidden-desc', '내부 시안', 'GROUP', [
  text('hidden-text', '내부 정책', 'D-002 99.9 내부 레이어', 0, 900),
]), 0, 900, 500));
const button = node('btn', '버튼 인스턴스', 'INSTANCE', [
  text('inst-text', '레이블', '관리자만 · 승인 요청', 110, 15),
]);
const badge1 = mark(positioned(node('badge1', 'Annotation/Badge', 'INSTANCE'), 120, 20), '번호#11:0', '1');
const invisibleBadge = hidden(node('hidden-badge-wrap', '숨은 배지', 'GROUP', [
  mark(node('badge2', 'Annotation/Badge', 'INSTANCE'), '번호#11:0', '2'),
]));
const m1 = node('m1', '목업', 'FRAME', [hiddenDesc, button, badge1, invisibleBadge]);
const threeCell = mark(positioned(node('three', '3셀 주석', 'INSTANCE', [
  // Deliberately out of child-array order and nested in cells.
  node('body-cell', '내용 칸', 'FRAME', [text('body3', '본문', '• 직원은 “협력사 건수” 칸을 확인한다.\n• 승인 요청 “승인 요청” 버튼과 1.6 예외 흐름을 확인한다.\n• D-001 내부 코드도 점검한다.', 400, 25)]),
  text('no3', '번호', '1', 100, 25),
  text('middle3', '대상', '현황 표', 250, 25),
  hidden(node('hidden-cell', '숨은 옵션', 'GROUP', [text('bad', '장식', 'D-003', 500, 950)])),
]), 90, 25), '번호#11:1', 1);
const wrapper = node('wrap', '주석 목록 인스턴스', 'INSTANCE', [threeCell]);
// Simulate findAll missing visible instance descendants while explicit children remain available.
wrapper.findAll = () => [];
threeCell.findAll = () => [];
const d1 = node('d1', 'Description', 'FRAME', [wrapper]);
const f1 = positioned(node('f1', '1.2 송신', 'FRAME', [m1, d1]), 0, 0, 100);
const two = node('two', '2셀 주석', 'INSTANCE', [
  text('no2', '번호', '2', 10, 40),
  text('body2', '본문', '• 정상 문구', 50, 40),
]);
const f2 = positioned(node('f2', '1.6 수신', 'FRAME', [node('m2', '목업', 'FRAME'), node('d2', 'Description', 'FRAME', [two])]), 0, 150, 100);
const invFrame = hidden(positioned(node('if', '99.9 숨은 화면', 'FRAME', [node('inv-m', '목업', 'FRAME')]), 0, 0, 300));
const sourceBoard = node('source-board', '원본 보드', 'FRAME', [f1, f2, invFrame]);
const p1 = node('p1', '03_Screens', 'PAGE', [sourceBoard]);
const targetFrame = positioned(node('target-frame', '1.2 전달', 'FRAME', [
  node('copy-mock', '목업', 'FRAME', [text('copy-label', '레이블', '다른 문구', 0, 20)]),
  node('copy-desc', 'Description', 'FRAME'),
]), 0, 0, 102);
const copyBoard = node('copy-board', '전달 보드', 'FRAME', [targetFrame]);
const p2 = node('p2', '04_전달', 'PAGE', [copyBoard]);
const sameBoard = node('same-board', '같은 페이지 사본', 'FRAME', [
  node('same-frame', '1.2 동일 페이지 전달', 'FRAME', [node('same-mock', '목업', 'FRAME'), node('same-desc', 'Description', 'FRAME')]),
]);
p1.children.push(sameBoard); sameBoard.parent = p1;
const inspected = [];
const changes = [];
const testFigma = {
  root: { children: [p1, p2] }, currentPage: p1, skipInvisibleInstanceChildren: false,
  async setCurrentPageAsync(p) { this.currentPage = p; changes.push(p.id); },
  async getNodeByIdAsync(id) {
    inspected.push(id);
    return { 'source-board': sourceBoard, 'copy-board': copyBoard, 'same-board': sameBoard }[id];
  },
};
const config = (page, scope, signature = 'null', compare = 'null') => source
  .replace('pages: null,', `pages: ['${page}'],`)
  .replace('scopeId: null,', `scopeId: '${scope}',`)
  .replace('signature: null,', `signature: ${signature},`)
  .replace('compare: null,', `compare: ${compare},`);
const exec = code => new AsyncFunction('figma', code)(testFigma);
const singlePage = config('p1', 'source-board');
const visibility = await exec(singlePage);
assert.equal(visibility.화면수, 2);
assert.equal(visibility.모드, '화면형');
assert.equal(visibility.통독차단, false);
assert.deepEqual(visibility.machine.겹침, []);
assert.deepEqual(visibility.machine.배지, []);
assert.deepEqual(visibility.machine.참조, []);
assert.deepEqual(visibility.machine.골격, []);
assert.deepEqual(visibility.machine.내부코드, ['1.2 1: • D-001 내부 코드도 점검한다.']);
assert.deepEqual(visibility.candidates.목업라벨, ['1.2 1: "협력사 건수" 목업 텍스트 없음']);
assert.equal(visibility.candidates.역할문구.length, 1);
assert.equal(visibility.candidates.예외단방향.length, 1);
const visibleDump = (await exec(singlePage.replace('const PART = 0;', 'const PART = 1;'))).dumpPart;
assert.match(visibleDump, /관리자만 · 승인 요청/);
assert.match(visibleDump, /\[1\.2\] 1\n현황 표\n• 직원은/);
assert.match(visibleDump, /\[1\.6\] 2\n• 정상 문구/);
assert.doesNotMatch(visibleDump, /D-002|D-003|99\.9/);

const requestSignature = async (page, scope) => {
  changes.length = 0; inspected.length = 0;
  const manifest = await exec(config(page, scope, '{ part: 0 }'));
  let raw = '';
  for (let i = 1; i <= manifest.signatureParts; i++) {
    const r = await exec(config(page, scope, `{ part: ${i} }`));
    assert.equal(r.pageId, page);
    assert.equal(r.scopeId, scope);
    assert.ok(Buffer.byteLength(JSON.stringify(r), 'utf8') < 20480);
    raw += r.signaturePart;
  }
  assert.equal(raw.length, manifest.signatureChars);
  assert.ok(changes.every(id => id === page));
  assert.ok(inspected.every(id => id === scope));
  return JSON.parse(raw);
};
const aSign = await requestSignature('p1', 'source-board');
const bSign = await requestSignature('p2', 'copy-board');
assert.deepEqual(aSign.screens.map(s => s.key), ['1.2', '1.6']);
assert.deepEqual(bSign.screens.map(s => s.key), ['1.2']);
assert.ok(aSign.screens[0].t.includes('관리자만 · 승인 요청'));
assert.ok(!aSign.screens[0].t.some(s => s.includes('D-002')));
const { compareSignatures } = await import('../scripts/compare_signatures.mjs');
const compared = compareSignatures(aSign, bSign);
assert.ok(compared.machine.대조.some(s => s.startsWith('1.2 1,')));
assert.ok(compared.machine.대조.includes('1.2 높이 100/102'));
assert.ok(compared.machine.대조.includes('1.6 사본 없음'));
const extra = structuredClone(aSign);
extra.screens[0].raw[0] += '  ';
extra.screens.push({ ...extra.screens[1], key: '1.9' });
assert.deepEqual(compareSignatures(aSign, extra).machine, {
  대조: ['1.9 사본에만 있음'], 공백차이: ['1.2 1곳 (꼬리 공백)'],
});
inspected.length = 0;
await assert.rejects(() => exec(config('p1', 'source-board', 'null', "{ target: 'p2', boardId: 'copy-board' }")), /페이지 밖 사본은 signature/);
assert.deepEqual(inspected, ['source-board']);
const same = await exec(config('p1', 'source-board', 'null', "{ source: 'p1', target: '03_Screens', boardId: 'same-board' }"));
assert.ok(same.machine.대조.some(s => s.startsWith('1.2 len,')));
assert.ok(same.machine.대조.includes('1.6 사본 없음'));
const reverseText = two.children.find(n => n.name === '본문');
reverseText.characters = '• 1.2에서 안내한 흐름으로 돌아간다.';
assert.equal((await exec(singlePage)).candidates.예외단방향.length, 0);
console.log('PASS: 숨은 조상 무시·보이는 인스턴스·2/3셀 행·페이지별 서명·로컬 대조·같은 페이지 호환·B 후보 3종');
inspected.length = 0;
await assert.rejects(() => exec(config('p1', 'source-board', 'null', "{ boardId: 'copy-board' }")), /현재 페이지/);
assert.deepEqual(inspected, ['source-board']);
await assert.rejects(() => exec(config('p1', 'copy-board')), /scopeId가 지정 페이지 밖/);
assert.throws(() => compareSignatures({}, bSign), /서명 형식 오류/);
const repeat = structuredClone(aSign);
repeat.screens.push(repeat.screens[0]);
assert.ok(compareSignatures(repeat, bSign).machine.대조.includes('원본 1.2 화면 키 중복'));
label.characters += '😀';
const largeSig = configured.replace('signature: null,', 'signature: { part: 0 },');
const largeManifest = await run(largeSig);
assert.ok(largeManifest.signatureParts > 1);
const largeParts = [];
for (let i = 1; i <= largeManifest.signatureParts; i++) {
  const piece = await run(largeSig.replace('part: 0', `part: ${i}`));
  assert.ok(Buffer.byteLength(JSON.stringify(piece), 'utf8') < 20480);
  largeParts.push(piece.signaturePart);
}
assert.equal(JSON.parse(largeParts.join('')).screens[0].t[0], label.characters);
console.log('PASS: 다른 페이지 ID 직접 읽기 차단·중복 키·서명 조각 재결합 및 바이트 한도');

// 화면 번호는 보드에 놓인 순서(위 행부터, 같은 행은 왼쪽부터)와 같아야 한다.
const numberedScreen = (name, x, y) => positioned(node('n-' + name, name, 'FRAME', [
  node('n-m-' + name, '목업', 'FRAME'), node('n-d-' + name, 'Description', 'FRAME'),
]), x, y, 100);
const orderBoard = node('order-board', '번호 보드', 'FRAME', [
  numberedScreen('1.1 로그인', 0, 0), numberedScreen('1.1-mobile 로그인', 3000, 5),
  numberedScreen('1.2 조직 선택', 6000, 0), numberedScreen('1.2 조직 선택 · 빈 상태', 9000, 0),
  numberedScreen('2.1 출퇴근', 0, 2000), numberedScreen('2.3 신청', 3000, 2000),
  numberedScreen('2.2 근무표', 0, 4000), numberedScreen('1.1 로그인 · 오류', 3000, 4000),
  numberedScreen('3.1-mobile 설정', 6000, 4000),
]);
const orderPage = node('order-page', '04_전달', 'PAGE', [orderBoard]);
const orderFigma = { root: { children: [orderPage] }, currentPage: orderPage,
  setCurrentPageAsync: async () => {}, getNodeByIdAsync: async id => (id === 'order-board' ? orderBoard : null) };
const orderResult = await new AsyncFunction('figma', source.replace('pages: null,', "pages: ['04_전달'],")
  .replace('scopeId: null,', "scopeId: 'order-board',"))(orderFigma);
assert.deepEqual(orderResult.machine.번호순서, [
  '2.3 다음에 2.2 (배치 순서와 번호 순서가 반대)',
  '1.1 같은 번호의 화면이 떨어져 배치됨(2.2 다음)',
]);
assert.deepEqual(orderResult.candidates.번호공백, ['2.1 → 2.3']);
assert.deepEqual(orderResult.candidates.반응형짝, ['3.1-mobile 짝이 되는 3.1 화면이 검사 범위에 없음']);
assert.deepEqual(orderResult.machine.반응형짝위치, ['1.1-mobile x 3000 ≠ 1.1 x 0(짝 바로 아래 같은 x가 아님)']);
// 짝 바로 아래 같은 x면 통과하고, 사이에 다른 화면이 끼면 결함이다.
{
  const ok = node('pair-board', '짝 보드', 'FRAME', [
    numberedScreen('1.1 로그인', 0, 0), numberedScreen('1.2 셸', 3000, 0),
    numberedScreen('1.1-mobile 로그인', 0, 2000), numberedScreen('1.2-mobile 셸', 3000, 4000),
    numberedScreen('2.1 사업장', 3000, 2000),
  ]);
  const pg = node('pair-page', '04_전달', 'PAGE', [ok]);
  const fg = { root: { children: [pg] }, currentPage: pg, setCurrentPageAsync: async () => {},
    getNodeByIdAsync: async id => (id === 'pair-board' ? ok : null) };
  const r = await new AsyncFunction('figma', source.replace('pages: null,', "pages: ['04_전달'],")
    .replace('scopeId: null,', "scopeId: 'pair-board',"))(fg);
  assert.deepEqual(r.machine.반응형짝위치, ['1.2-mobile 와 1.2 사이에 2.1가 있음']);
}
assert.equal(orderResult.화면번호수집, 7);
console.log('PASS: 번호와 배치 순서 대조·떨어진 같은 번호·번호 공백·반응형 짝·짝 위치');

// E-1 같은 별도 기호 행은 기계 결함이다. 배지 수 대조에서는 빼서 같은 원인을 두 번 세지 않는다.
{
  const badge = node('b1', 'Annotation/Badge', 'INSTANCE');
  badge.componentProperties = { '번호#11:0': { value: '1' } };
  const eMock = node('emock', '목업', 'FRAME', [badge]);
  const mkRow = (id, value, text) => {
    const n = node(id + 'n', '번호', 'TEXT', [], value);
    const t = node(id + 't', '설명', 'TEXT', [], text);
    const r = node(id, '주석', 'INSTANCE', [n, t]);
    r.componentProperties = { '번호#11:1': { value } };
    return r;
  };
  const eDesc = node('edesc', 'Description', 'FRAME', [mkRow('r1', '1', '• 수량을 입력받는다'), mkRow('re', 'E-1', '• 한도를 넘으면 담기를 비활성화한다')]);
  const eScreen = node('escreen', '1.1 화면', 'FRAME', [eMock, eDesc]);
  const eBoard = node('eboard', '전달 보드', 'FRAME', [eScreen]);
  const ePage = node('epage', '04_전달', 'PAGE', [eBoard]);
  const eFigma = { root: { children: [ePage] }, currentPage: ePage, setCurrentPageAsync: async () => {},
    getNodeByIdAsync: async id => ({ eboard: eBoard, epage: ePage })[id] || null };
  const eCode = source.replace('pages: null,', "pages: ['04_전달'],").replace('scopeId: null,', "scopeId: 'eboard',");
  const r = await new AsyncFunction('figma', eCode)(eFigma);
  assert.equal(r.machine.E행.length, 1);
  assert.ok(r.machine.E행[0].startsWith('1.1 E-1'));
  assert.equal(r.machine.배지.length, 0);
  console.log('PASS: E-n 행 결함 보고·배지 수 대조에서 제외');
}

// 배지 위치: 점선 짝의 왼쪽 위(결함 아님) · 엉뚱한 자리(결함) · 오른쪽(후보) · 배지끼리 겹침(결함) · 글자 가림(후보)
{
  const at = (n, x, y, w, h) => Object.assign(n, { x, y, width: w, height: h });
  const badge = (id, no, x, y) => { const b = at(node(id, 'Annotation/Badge', 'INSTANCE'), x, y, 32, 32); b.componentProperties = { '번호#11:0': { value: no } }; return b; };
  const dash = (id, x, y, w, h) => at(node(id, '강조-' + id, 'RECTANGLE'), x, y, w, h);
  const label = at(node('lbl', '값', 'TEXT', [], '09:00'), 200, 300, 40, 20);
  const kids = [
    dash('d1', 100, 100, 200, 40), badge('b1', '1', 74, 74),     // 왼쪽 위
    dash('d2', 100, 300, 200, 40), badge('b2', '2', 180, 296),   // 대상 가운데 위: 결함 + 글자 가림 후보
    dash('d3', 100, 500, 200, 40), badge('b3', '3', 304, 500),   // 오른쪽: 후보
    dash('d4', 100, 520, 200, 40), badge('b4', '4', 310, 510),   // b3와 겹침: 결함(오른쪽 후보이기도 함)
    label,
  ];
  const bm = node('bmock', '목업', 'FRAME', kids);
  const bd = node('bdesc', 'Description', 'FRAME', []);
  const bs = node('bscreen', '2.1 화면', 'FRAME', [bm, bd]);
  const bb = node('bboard', '전달 보드', 'FRAME', [bs]);
  const bp = node('bpage', '04_전달', 'PAGE', [bb]);
  const bf = { root: { children: [bp] }, currentPage: bp, setCurrentPageAsync: async () => {},
    getNodeByIdAsync: async id => ({ bboard: bb, bpage: bp })[id] || null };
  const code = source.replace('pages: null,', "pages: ['04_전달'],").replace('scopeId: null,', "scopeId: 'bboard',");
  const r = await new AsyncFunction('figma', code)(bf);
  assert.deepEqual(r.machine.배지위치, ['2.1 배지 2: 대상(강조-d2) 왼쪽 위가 아님']);
  assert.deepEqual(r.machine.배지겹침, ['2.1 배지 3·4']);
  assert.equal(r.candidates.배지오른쪽.length, 2);
  assert.ok(r.candidates.배지가림.some(s => s.startsWith('2.1 배지 2')));
  console.log('PASS: 배지 위치·겹침 결함, 오른쪽·글자 가림 후보');
}

// 주어 반복·묶음 이름 풀어 쓰기·예시 조직 하나: 묶음 이름 위반과 실제 고객 이름은 결함, 나머지는 후보다.
{
  const mkRow = (id, value, text) => {
    const n = node(id + 'n', '번호', 'TEXT', [], value);
    const t = node(id + 't', '설명', 'TEXT', [], text);
    const r = node(id, '주석', 'INSTANCE', [n, t]);
    r.componentProperties = { '번호#11:1': { value } };
    return r;
  };
  const badge = node('gb1', 'Annotation/Badge', 'INSTANCE');
  badge.componentProperties = { '번호#11:0': { value: '1' } };
  const orgText = node('gorg', '약국 이름', 'TEXT', [], '데모약국');
  const realText = node('greal', '사업장', 'TEXT', [], '실제고객약국 본점');
  const gMock = node('gmock', '목업', 'FRAME', [badge, orgText, realText]);
  const gDesc = node('gdesc', 'Description', 'FRAME', [
    mkRow('g0', '*', '* 관리자는 목록을 확인한다'),
    mkRow('g1', '1', '• 시스템은 목록을 표시한다\n• 시스템은 정렬한다\n• 시스템은 새로 고친다\n• 약국장과 근태 담당자(이하 관리자, 상단 권한 요약표 참조)는 검색한다\n• 약국장과 근태 담당자는 행을 누른다'),
  ]);
  const gScreen = node('gscreen', '1.1 화면', 'FRAME', [gMock, gDesc]);
  const gBoard = node('gboard', '전달 보드', 'FRAME', [gScreen]);
  const gPage = node('gpage', '04_전달', 'PAGE', [gBoard]);
  const gFigma = { root: { children: [gPage] }, currentPage: gPage, setCurrentPageAsync: async () => {},
    getNodeByIdAsync: async id => ({ gboard: gBoard, gpage: gPage })[id] || null };
  const gCode = source.replace('pages: null,', "pages: ['04_전달'],").replace('scopeId: null,', "scopeId: 'gboard',")
    .replace("realNames: [] }", "realNames: ['실제고객약국'] }");
  const r = await new AsyncFunction('figma', gCode)(gFigma);
  assert.equal(r.candidates.시스템주어.length, 1);
  assert.deepEqual(r.machine.묶음이름, ['1.1 *: 풀어 쓰기 전에 「관리자」를 씀', '1.1 1: 풀어 쓴 뒤에도 「약국장과 근태 담당자」를 반복함']);
  assert.deepEqual(r.machine.실제고객이름, ['1.1: 실제고객약국']);
  assert.ok(r.candidates.예시조직.some(s => s.includes('데모약국')));
  console.log('PASS: 주어 반복 후보·묶음 이름 풀어 쓰기 결함·예시 조직 후보·실제 고객 이름 결함');
}

// 개발·시험용 예시 글자와 작업 메모는 결함이다. 정상 문구(테스트 알림)는 허용한다.
{
  const t1 = text('dv1', '메일', 'kim.sujin@demo.local', 0, 0);
  const t2 = text('dv2', '사유', '사유 · 개발 시드', 0, 20);
  const t3 = text('dv3', '캡션', '00_Reference 358:3 캡처 사본(2026-10-19)', 0, 40);
  const t4 = text('dv4', '정상', '기기를 해제하거나 테스트 알림을 보낸다', 0, 60);
  const dm = node('dv-m', '목업', 'FRAME', [t1, t2, t3, t4]);
  const dd = node('dv-d', 'Description', 'FRAME', []);
  const ds = node('dv-s', '1.1 화면', 'FRAME', [dm, dd]);
  const db = node('dv-b', '보드', 'FRAME', [ds]);
  const dp = node('dv-p', '04_전달', 'PAGE', [db]);
  const fg = { root: { children: [dp] }, currentPage: dp, setCurrentPageAsync: async () => {}, getNodeByIdAsync: async id => (id === 'dv-b' ? db : null) };
  const r = await new AsyncFunction('figma', source.replace('pages: null,', "pages: ['04_전달'],").replace('scopeId: null,', "scopeId: 'dv-b',"))(fg);
  assert.equal(r.machine.개발예시글자.length, 3);
  assert.ok(r.machine.개발예시글자.every(s => !s.includes('테스트 알림')));
  console.log('PASS: 개발·시험용 예시 글자·작업 메모 결함, 정상 문구 허용');
}

