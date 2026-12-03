// The shared contract: copy, prices, product ids and limits. One file, read by the web build, the server and the app.
// A generated JS copy of shared/contract.json: Cloudflare's Pages Functions bundler cannot parse `import ... with { type: 'json' }`.
// tests/contract.test.mjs fails if the copy is out of date.
import contract from '../shared/generated/contract.js';

export { contract };
