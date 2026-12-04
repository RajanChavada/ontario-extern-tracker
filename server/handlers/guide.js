// The interview guide. Like the locked questions, it only leaves the server for a pass holder.
import guide from '../../shared/generated/guide.js';
import { HttpError, json } from '../http.js';
import { limit, resolveAccess } from '../steps.js';

/**
 * GET /api/guide. A holder gets `{ access: 'full', guide }`. Everyone else gets `{ access: 'none' }`.
 * Any failure on the way is a 503, so a mistake cannot send the guide.
 */
export async function getGuide(request, config, ports) {
  try {
    const access = await resolveAccess(request, config, ports);
    if (access.deviceOnly) await limit(config, ports, 'guide-apple', access.externalId, 60, 3600);
    if (access.holder === true) return json(200, { access: 'full', guide });
    return json(200, { access: 'none' });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(503, 'unavailable');
  }
}
