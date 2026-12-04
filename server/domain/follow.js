// Pure: following a hospital (audit F60, flag FOLLOW_HOSPITAL).

/**
 * The hospital ids in the public feed (/feed/v1/postings.json). The server cannot import the feed's JSON, so the
 * ids live here too. tests/server-alerts.test.mjs fails when this list and shared/generated/postings.json differ.
 */
export const HOSPITAL_IDS = [
  'southlake-health', 'scarborough-health-network', 'mackenzie-health', 'sunnybrook-health-sciences-centre',
  'north-york-general-hospital', 'womens-college-hospital', 'michael-garron-hospital', 'humber-river-health',
  'trillium-health-partners', 'london-health-sciences-centre', 'cheo', 'sickkids', 'uhn-toronto-general-toronto-western',
  'william-osler-health-system', 'hamilton-health-sciences', 'st-josephs-healthcare-hamilton',
];

/** A signup's `follow`: null when it names no hospital, the id when it is a known one, undefined when it is not valid. */
export function followedHospital(follow) {
  if (follow === undefined || follow === null || follow === '') return null;
  return HOSPITAL_IDS.includes(follow) ? follow : undefined;
}
