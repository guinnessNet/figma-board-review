// Read-only assistance for pre-brief triage and report integration.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const axes = ['clauses', 'visual', 'flows', 'terms'];
const severities = ['높음', '중간', '낮음'];
const unresolved = /승인 전 제안|업무 미결|업무 확인 필요/u;
const normalized = value => String(value ?? '').normalize('NFC').replace(/\s+/gu, '');
const prefix = value => Array.from(normalized(value)).slice(0, 20).join('');
const text = value => typeof value === 'string' && !!value.trim();
const key = row => [row.location, row.type, prefix(row.sentence)].join('|');

export function passagesFromDump(dump) {
  let location, nodeId;
  const results = [];
  for (const sentence of String(dump ?? '').split(/\r?\n/u)) {
    const header = sentence.match(/^\[([^\]]+)\](?:\s+(\*|\d+(?:[-.]\d+)*))?\s*$/u);
    if (header) {
      nodeId = header[1].match(/\bid=([^\s\]]+)/u)?.[1];
      location = header[2] ? header[1] + '⟨' + header[2] + '⟩' : header[1];
    } else if (location && text(sentence)) {
      results.push({location, nodeId, sentence});
    }
  }
  return results;
}

export function preflight({ passages = [], dump = '', history = [], independent = false }) {
  const source = [...passagesFromDump(dump), ...passages].flatMap(p =>
    String(p.sentence ?? '').split(/\r?\n/u).filter(text).map(sentence => ({...p, sentence})));
  const rejected = new Map();
  for (const h of independent ? [] : history) {
    if (h.verdict === '기각' && (text(h.fingerprint) || [h.location, h.type, h.sentence].every(text))) {
      const id = h.fingerprint || key(h);
      rejected.set(id, [...(rejected.get(id) || []), h]);
    }
  }
  return {
    unresolvedCandidates: source.filter(p => unresolved.test(p.sentence))
      .map(({location, nodeId, sentence}) => ({location, nodeId, sentence})),
    rejectedCandidates: source.flatMap(p => {
      const candidates = p.type ? [p.type] : 'ABCDEFGHIJK'.split('');
      return candidates.flatMap(type => {
        const id = key({ ...p, type });
        return (rejected.get(id) || []).map(h => ({
          fingerprint: id, location: p.location, nodeId: p.nodeId, sentence: p.sentence,
          sameNode: p.nodeId && h.nodeId ? p.nodeId === h.nodeId : null, history: h,
        }));
      });
    }),
  };
}

export function checkReport(report) {
  const errors = [];
  const rows = Array.isArray(report.rows) ? report.rows : [];
  if (!Array.isArray(report.rows)) errors.push('rows 배열 필요');
  if (!Number.isInteger(report.reportedCount) || report.reportedCount !== rows.length) {
    errors.push(`보고 건수 불일치: ${report.reportedCount} / 실제 ${rows.length}`);
  }
  rows.forEach((row, i) => {
    if (row.no !== i + 1) errors.push(`행 번호: ${i + 1} 기대, ${row.no} 받음`);
    for (const field of ['location', 'impact', 'closeCondition']) {
      if (!text(row[field])) errors.push(`행 ${i + 1}: ${field} 누락`);
    }
    if ((report.severityRequired || row.severity !== undefined) && !severities.includes(row.severity)) {
      errors.push(`행 ${i + 1}: 심각도는 높음·중간·낮음 중 하나: ${row.severity}`);
    }
  });
  for (const axis of [...axes, ...(report.developmentReview ? ['ambiguousTerms'] : [])]) {
    const item = report.coverage?.[axis];
    if (!item || !['checked', 'partial', 'not-run'].includes(item.status)) {
      errors.push(`커버리지 상태 누락: ${axis}`);
      continue;
    }
    if (!text(item.evidence)) errors.push(`커버리지 근거/제한 누락: ${axis}`);
    if (item.status !== 'not-run' && (!Number.isInteger(item.checked) || item.checked < 0)) {
      errors.push(`커버리지 실측 수 누락: ${axis}`);
    }
    if (['clauses', 'visual'].includes(axis) && item.status === 'checked'
      && (!Number.isInteger(item.total) || item.total <= 0 || item.checked !== item.total)) {
      errors.push(`전수 검수 표기와 수치 불일치: ${axis}`);
    }
  }
  if (report.complete && (!axes.every(axis => report.coverage?.[axis]?.status === 'checked')
    || (report.developmentReview && report.coverage?.ambiguousTerms?.status !== 'checked'))) {
    errors.push('필수 축 미완료를 완료로 표기할 수 없음');
  }
  return { ok: errors.length === 0, countedRows: rows.length, errors };
}

// 스킬 폴더가 심볼릭 링크로 연결되면 argv[1]과 import.meta.url의 경로가 달라진다.
// 실제 경로로 비교해야 명령행 실행이 조용히 건너뛰어지지 않는다.
const isMain = (() => { try { return !!process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isMain) {
  try {
    const [, , mode, file] = process.argv;
    if (!file || !['preflight', 'report'].includes(mode)) throw Error('node review_gate.mjs preflight|report input.json');
    const input = JSON.parse(fs.readFileSync(file, 'utf8'));
    const result = mode === 'preflight' ? preflight(input) : checkReport(input);
    console.log(JSON.stringify(result, null, 2));
    if (result.ok === false) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
