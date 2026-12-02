// Practice questions. The only place locked question text leaves the server, and only for a pass holder.
import { publicView } from '../../assets/rules.js';
import { contract } from '../contract.js';
import { HttpError, json } from '../http.js';
import { limit, resolveAccess } from '../steps.js';

// What anyone may see of a set. A set that breaks the free-sample rule is left out, never sent whole.
function sample(set) {
  try {
    return [publicView(set, contract.questions)];
  } catch {
    return [];
  }
}

/**
 * GET /api/questions[?set=id]. A session and an Apple transaction are both optional.
 * A holder gets `{ access: 'full', sets }`. Everyone else gets `{ access: 'sample', sets }` with public views.
 * Any failure on the way is a 503. The sample view is the default, so a mistake cannot send the full sets.
 */
export async function getQuestions(request, config, ports) {
  try {
    const access = await resolveAccess(request, config, ports);
    // A copied Apple transaction is only useful to about one reader.
    if (access.deviceOnly) await limit(config, ports, 'questions-apple', access.externalId, 60, 3600);

    const setId = new URL(request.url).searchParams.get('set');
    const rows = setId === null
      ? await ports.store.all('SELECT full_json FROM question_sets ORDER BY position, id')
      : await ports.store.all('SELECT full_json FROM question_sets WHERE id = ?1', setId);
    const sets = rows.map((row) => JSON.parse(row.full_json));
    if (access.holder === true) return json(200, { access: 'full', sets });
    return json(200, { access: 'sample', sets: sets.flatMap(sample) });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'unavailable');
  }
}
