const { validateTranslationCorpus } = require('./quiz-translation-corpus.cjs');

function rebaseTranslationDraft(previous, next, checkpoint) {
  if (!previous?.sourceDigest || previous.sourceDigest !== checkpoint?.sourceDigest) throw Error('Source digest mismatch');
  if (previous.sourceLanguage !== next?.sourceLanguage || previous.targetLanguage !== next?.targetLanguage) throw Error('Language mismatch');
  validateTranslationCorpus(previous);
  validateTranslationCorpus(next);
  const oldStrings = new Set(previous.strings.map(row => row.source));
  const newStrings = new Set(next.strings.map(row => row.source));
  const seen = new Map(), rows = [];
  let removedRows = 0;
  for (const row of checkpoint.rows) {
    if (!oldStrings.has(row.source)) throw Error('Unknown source in previous checkpoint');
    if (typeof row.en !== 'string' || !row.en.trim()) throw Error('Empty translation');
    if (seen.has(row.source)) {
      if (seen.get(row.source) !== row.en) throw Error('Conflicting translation');
      continue;
    }
    seen.set(row.source, row.en);
    if (!newStrings.has(row.source)) { removedRows++; continue; }
    rows.push(structuredClone(row));
  }
  const priorQuestions = new Map(previous.topics.map(topic => [topic.key, new Set(topic.questions.map(row => row.fingerprint))]));
  const changedQuestions = next.topics.flatMap(topic => topic.questions.filter(row => !priorQuestions.get(topic.key)?.has(row.fingerprint))
    .map(row => ({ topic: topic.key, fingerprint: row.fingerprint, source: row.source.text })));
  const retained = new Set(rows.map(row => row.source));
  return { sourceDigest: next.sourceDigest, rows, report: {
    status: 'draft-requires-semantic-review', previousSourceDigest: previous.sourceDigest,
    sourceDigest: next.sourceDigest, retainedRows: rows.length, removedRows, changedQuestions,
    pendingStrings: next.strings.filter(row => !retained.has(row.source)).map(row => row.source),
  } };
}

module.exports = { rebaseTranslationDraft };

if (require.main === module) {
  const fs = require('node:fs'), path = require('node:path');
  const [beforePath, afterPath, inputPath, outputPath] = process.argv.slice(2);
  if (!beforePath || !afterPath || !inputPath || !outputPath || !/draft.*\.jsonl$/iu.test(outputPath)) {
    throw Error('Usage: rebase-quiz-translation-draft.cjs OLD_CORPUS NEW_CORPUS CHECKPOINT OUTPUT-draft.jsonl');
  }
  if ([beforePath, afterPath, inputPath].some(file => path.resolve(file) === path.resolve(outputPath))) throw Error('Preserve the input files');
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const meta = read(inputPath + '.meta.json');
  const raw = fs.readFileSync(inputPath);
  // Only fully written, newline-terminated checkpoint records are reusable.
  const rows = raw.subarray(0, raw.lastIndexOf(10) + 1).toString('utf8').split(/\r?\n/u).filter(Boolean).map(JSON.parse);
  const result = rebaseTranslationDraft(read(beforePath), read(afterPath), { sourceDigest: meta.sourceDigest, rows });
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, result.rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  fs.writeFileSync(outputPath + '.meta.json', JSON.stringify({ ...meta, sourceDigest: result.sourceDigest,
    inheritedFromSourceDigest: result.report.previousSourceDigest, status: result.report.status }, null, 2));
  fs.writeFileSync(outputPath + '.rebase-report.json', JSON.stringify(result.report, null, 2));
  console.log(JSON.stringify({ retained: result.rows.length, removed: result.report.removedRows,
    changedQuestions: result.report.changedQuestions.length, missingStrings: result.report.pendingStrings.length, sourceDigest: result.sourceDigest }));
}
