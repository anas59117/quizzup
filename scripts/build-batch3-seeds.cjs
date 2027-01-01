const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const packs = require('./batch3-question-seeds.cjs');
for (const [key, rows] of Object.entries(packs)) {
  assert.equal(rows.length, 20, `${key}: expected 20 questions`);
  const fr = [], en = [];
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const [frText, enText, frAnswers, enAnswers, answer, difficulty] = rows[i];
    const f = frAnswers.split('|'), e = enAnswers.split('|');
    assert.equal(f.length, 4); assert.equal(e.length, 4);
    assert.equal(new Set(f).size, 4); assert.equal(new Set(e).size, 4);
    assert.ok(!seen.has(frText)); seen.add(frText);
    assert.ok(answer >= 0 && answer < 4);
    const shift = i % 4;
    const rotate = (answers) => answers.map((_, slot) => answers[(slot - shift + 4) % 4]);
    fr.push({ text: frText, answers: rotate(f), correct: (answer + shift) % 4, difficulty });
    en.push({ text: enText, answers: rotate(e) });
  }
  fs.mkdirSync(path.join(__dirname, '../backend/data/new-topic-en'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, `../backend/data/${key}.json`), JSON.stringify(fr, null, 2) + '\n');
  fs.writeFileSync(path.join(__dirname, `../backend/data/new-topic-en/${key}.json`), JSON.stringify(en, null, 2) + '\n');
  console.log(`${key}: ${rows.length}`);
}
