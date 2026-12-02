// The shared contract: copy, prices, product ids and limits. One file, read by the web build, the server and the app.
import contract from '../shared/contract.json' with { type: 'json' };

export { contract };
