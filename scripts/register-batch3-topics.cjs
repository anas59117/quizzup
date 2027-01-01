const fs = require('node:fs');
const assert = require('node:assert/strict');
const topics = require('./batch3-topic-metadata.cjs');
const keys = new Set(topics.map(([key]) => key));
assert.equal(keys.size, 20);
for (const key of keys) {
  assert.ok(fs.existsSync(`backend/data/${key}.json`), `Missing French bank: ${key}`);
  assert.ok(fs.existsSync(`backend/data/new-topic-en/${key}.json`), `Missing English bank: ${key}`);
}
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = (file, value) => fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
let questions = fs.readFileSync('backend/questions.js', 'utf8');
if (!questions.includes('const thirdBatchTopics =')) {
  questions = questions.replace('Object.assign(CATEGORIES, secondBatchTopics);',
    `Object.assign(CATEGORIES, secondBatchTopics);\nconst thirdBatchTopics = Object.fromEntries(${JSON.stringify(topics.map(([key, label, , icon]) => [key, label, icon]))}\n  .map(([key, label, icon]) => [key, { label, icon, questions: require(\`./data/\${key}.json\`) }]));\nObject.assign(CATEGORIES, thirdBatchTopics);`);
  assert.ok(questions.includes('const thirdBatchTopics ='), 'Could not register third batch in backend/questions.js');
  fs.writeFileSync('backend/questions.js', questions);
}
const expansionFile = 'frontend/src/catalogueExpansion.json';
const expansion = json(expansionFile);
const labelsFile = 'backend/data/localization/en-topic-labels.json';
const labels = json(labelsFile);
const popularityFile = 'frontend/src/topicPopularity.json';
const popularity = json(popularityFile);
const nativeFile = 'ios/Sources/QuizzUp/Resources/topic-catalog.json';
const native = json(nativeFile);
for (const [key, label, en, icon, family, desc, enDesc, image] of topics) {
  if (!expansion.some(topic => topic.key === key)) expansion.push({ key, label, icon, grad: 'g10', desc, family });
  labels[key] = en;
  if (!popularity[family].includes(key)) popularity[family].push(key);
  native[key] = { label, englishLabel: en, icon, family,
    src: `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(image)}?width=960`,
    fit: 'cover', description: desc, focal: 'center 42%', detailTint: '#263f54',
    detailFit: 'cover', detailFocal: 'center 42%', detailDescription: desc,
    detailEnglishDescription: enDesc };
}
save(expansionFile, expansion); save(labelsFile, labels); save(popularityFile, popularity); save(nativeFile, native);
let covers = fs.readFileSync('frontend/src/topicCovers.js', 'utf8');
const coverRows = topics.filter(([key]) => !covers.includes(`  ${key}: cover(`))
  .map(([key, , , , , , , image]) => `  ${key}: cover(${JSON.stringify(image)}, 'center 42%'),`).join('\n');
if (coverRows) covers = covers.replace('export const TOPIC_COVERS = {', `export const TOPIC_COVERS = {\n${coverRows}`);
fs.writeFileSync('frontend/src/topicCovers.js', covers);
let details = fs.readFileSync('frontend/src/topicDetailPresentation.js', 'utf8');
const detailRows = topics.filter(([key]) => !details.includes(`  ${key}: { en:`))
  .map(([key, , , , , , enDesc]) => `  ${key}: { en: ${JSON.stringify(enDesc)} },`).join('\n');
if (detailRows) details = details.replace('const PREVIEW_SUB = {', `const PREVIEW_SUB = {\n${detailRows}`);
fs.writeFileSync('frontend/src/topicDetailPresentation.js', details);
console.log(`Registered ${topics.length} topics`);
