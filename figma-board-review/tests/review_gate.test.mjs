import test from 'node:test';
import assert from 'node:assert/strict';
import {preflight, checkReport} from '../scripts/review_gate.mjs';

test('표시된 기존 미결을 분리하고 기각 지문은 후보로만 제시한다', () => {
  const sentence = '• 기존 미결 사례 (업무 확인 필요)';
  const passages = [{location:'1.4⟨2⟩', nodeId:'1:5', sentence}];
  const history = [{location:'1.4⟨2⟩', type:'A', sentence, nodeId:'1:6', verdict:'기각'}];
  const r = preflight({passages, history});
  assert.equal(r.unresolvedCandidates.length, 1);
  assert.equal(r.rejectedCandidates[0].sameNode, false);
  assert.equal(preflight({passages, history, independent:true}).rejectedCandidates.length, 0);
});
test('누락 행·집계 불일치·빈 커버리지와 전수 과장을 차단한다', () => {
  const good = {status:'checked', checked:1, total:1, evidence:'기준본 캡처 1장'};
  const report = {developmentReview:true, complete:true, reportedCount:1,
    rows:[{no:1,location:'1.1',impact:'저장 못함',closeCondition:'재시도 정의'}],
    coverage:{clauses:good,visual:good,flows:good,terms:good,ambiguousTerms:good}};
  assert.equal(checkReport(report).ok, true);
  const bad = {...report, reportedCount:2, rows:[{...report.rows[0], no:2, impact:''}],
    coverage:{...report.coverage, visual:{status:'not-run',evidence:'이미지 없음'}, ambiguousTerms:null}};
  assert.equal(checkReport(bad).errors.length, 5);
});
test('보드 덤프의 행 번호와 개행별 지문을 읽는다', () => {
  const sentence = '• 두 번째 본문은 업무 미결';
  const history = [{location:'1.2⟨3⟩', type:'F', sentence, verdict:'기각'}];
  const r = preflight({dump:'[1.2] 3\n제목\n• 첫 번째 본문\n'+sentence, history});
  assert.equal(r.unresolvedCandidates[0].location, '1.2⟨3⟩');
  assert.equal(r.rejectedCandidates.length, 1);
});
test('심볼릭 링크 경로로 명령행 실행해도 결과를 출력한다', async () => {
  const {execFileSync} = await import('node:child_process');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-gate-'));
  const skillDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  fs.symlinkSync(skillDir, path.join(dir, 'linked'));
  const input = path.join(dir, 'report.json');
  fs.writeFileSync(input, JSON.stringify({reportedCount: 0, rows: [], coverage: {}}));
  const run = script => {
    try { return execFileSync('node', [path.join(dir, 'linked', 'scripts', script), ...(script === 'review_gate.mjs' ? ['report', input] : [input, input])], {encoding: 'utf8', stdio: 'pipe'}); }
    catch (e) { return String(e.stdout) + String(e.stderr); }
  };
  assert.match(run('review_gate.mjs'), /"ok": false/);
  assert.notEqual(run('compare_signatures.mjs').trim(), '');
  fs.rmSync(dir, {recursive: true, force: true});
});
test('심각도는 높음·중간·낮음 세 단계만 받는다', () => {
  const good = {status:'checked', checked:1, total:1, evidence:'기준본 캡처 1장'};
  const base = {reportedCount:1, coverage:{clauses:good,visual:good,flows:good,terms:good}};
  const row = {no:1,location:'1.1',impact:'저장 못함',closeCondition:'재시도 정의'};
  assert.equal(checkReport({...base, rows:[{...row, severity:'중간'}]}).ok, true);
  assert.deepEqual(checkReport({...base, rows:[{...row, severity:'치명'}]}).errors,
    ['행 1: 심각도는 높음·중간·낮음 중 하나: 치명']);
  assert.deepEqual(checkReport({...base, severityRequired:true, rows:[row]}).errors,
    ['행 1: 심각도는 높음·중간·낮음 중 하나: undefined']);
});
