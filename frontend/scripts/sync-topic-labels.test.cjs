const test = require('node:test');
const assert = require('node:assert/strict');
const { formatTopicLabels } = require('./sync-topic-labels.cjs');

test('label generation is deterministic across source key order', () => {
  const expected = '{\n  "gaming": "Video Games",\n  "geography": "Geography"\n}\n';
  assert.equal(formatTopicLabels({ gaming: 'Video Games', geography: 'Geography' }), expected);
  assert.equal(formatTopicLabels({ geography: 'Geography', gaming: 'Video Games' }), expected);
});

test('invalid or blank reviewed labels cannot be generated into the web catalog', () => {
  for (const labels of [null, [], {}, { geography: '' }, { geography: '  ' }, { geography: 1 }]) {
    assert.throws(() => formatTopicLabels(labels), /nonempty string mapping/);
  }
});
