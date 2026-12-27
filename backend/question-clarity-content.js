// Editorial corrections are kept as paired FR/EN records so dictionary
// rebuilds cannot silently restore the old association templates.
const manifest = require('./data/clarity-patches/manifest.json');
const patches = Object.fromEntries(Object.keys(manifest.topics).map(key => [key,
  require(`./data/clarity-patches/${key}.json`).edits]));

module.exports = { manifest, patches };
