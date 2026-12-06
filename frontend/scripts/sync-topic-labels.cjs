const fs = require('node:fs');
const path = require('node:path');

function formatTopicLabels(labels) {
  if (!labels || typeof labels !== 'object' || Array.isArray(labels) || !Object.keys(labels).length ||
      Object.entries(labels).some(([key, label]) => !key || typeof label !== 'string' || !label.trim())) {
    throw new Error('Reviewed English topic labels must be a nonempty string mapping');
  }
  return JSON.stringify(Object.fromEntries(Object.keys(labels).sort().map(key => [key, labels[key]])), null, 2) + '\n';
}

if (require.main === module) {
  const project = path.resolve(__dirname, '../..');
  const source = path.join(project, 'backend/data/localization/en-topic-labels.json');
  const destination = path.join(project, 'frontend/src/topicLabels.en.json');
  const content = formatTopicLabels(JSON.parse(fs.readFileSync(source, 'utf8')));
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(destination) || fs.readFileSync(destination, 'utf8').replace(/\r\n/g, '\n') !== content) {
      throw new Error('English web topic labels are stale; run node scripts/sync-topic-labels.cjs');
    }
  } else {
    fs.writeFileSync(destination, content);
  }
}

module.exports = { formatTopicLabels };
