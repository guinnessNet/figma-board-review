import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fields = ['t', 'c', 'dt', 'raw'];
function index(input, side, issues) {
  if (input?.version !== 1 || typeof input.page?.id !== 'string' ||
      typeof input.page?.name !== 'string' || !Array.isArray(input.screens))
    throw new Error(side + ' 서명 형식 오류: board_check.js에서 받은 version 1 JSON을 사용한다.');
  const results = new Map();
  for (const s of input.screens) {
    if (typeof s?.key !== 'string' || !s.key || !Number.isFinite(s.height) ||
        fields.some(f => !Array.isArray(s[f]) || s[f].some(v => typeof v !== 'string')) ||
        s.dt.length !== s.raw.length)
      throw new Error(side + ' 서명에 불완전한 화면 항목이 있다.');
    if (results.has(s.key)) {
      if (results.get(s.key) !== null) issues.push(side + ' ' + s.key + ' 화면 키 중복');
      results.set(s.key, null);
    } else results.set(s.key, s);
  }
  if (!results.size) issues.push(side + '에 비교할 화면이 없다. pages/scopeId를 확인한다.');
  return results;
}

export function compareSignatures(source, target) {
  const machine = { 대조: [], 공백차이: [] };
  const a = index(source, '원본', machine.대조);
  const b = index(target, '사본', machine.대조);
  for (const [key, x] of a) {
    if (!b.has(key)) { machine.대조.push(key + ' 사본 없음'); continue; }
    const y = b.get(key);
    if (!x || !y) continue;
    const diffs = fields.slice(0, 3).map(f => x[f].length !== y[f].length ? 'len' :
      x[f].reduce((count, v, i) => count + Number(v !== y[f][i]), 0));
    if (diffs.some(v => v !== 0))
      machine.대조.push(key + ' ' + diffs.join(',') + ' (목업 텍스트, 목업 자식, 주석)');
    else {
      const rawDiff = x.raw.reduce((count, v, i) => count + Number(v !== y.raw[i]), 0);
      if (rawDiff) machine.공백차이.push(key + ' ' + rawDiff + '곳 (꼬리 공백)');
    }
    if (x.height !== y.height) machine.대조.push(key + ' 높이 ' + x.height + '/' + y.height);
  }
  for (const key of b.keys()) if (!a.has(key)) machine.대조.push(key + ' 사본에만 있음');
  return {
    source: source.page, target: target.page, sourceScopeId: source.scopeId, targetScopeId: target.scopeId,
    기계결함: machine.대조.length + machine.공백차이.length, machine,
  };
}

// 스킬 폴더가 심볼릭 링크로 연결되면 argv[1]과 import.meta.url의 경로가 달라진다.
// 실제 경로로 비교해야 명령행 실행이 조용히 건너뛰어지지 않는다.
const isMain = (() => { try { return !!process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  try {
    if (process.argv.length !== 4) throw new Error('node compare_signatures.mjs source.json target.json');
    const [source, target] = process.argv.slice(2).map(p => JSON.parse(readFileSync(p, 'utf8')));
    const result = compareSignatures(source, target);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.기계결함 ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
