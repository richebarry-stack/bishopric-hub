// Missionary Pipeline statuses that mean the member is out serving right now.
export const SERVING_MISSIONARY_STATUSES = ['Entered the MTC', 'Entered the Mission Field', 'On Leave'] as const;

/** Ward member ids the Missionary Pipeline shows as serving. */
export const SERVING_MISSIONARIES_SQL =
  `SELECT ward_member_id FROM missionary_pipeline WHERE ward_member_id IS NOT NULL AND status IN (${SERVING_MISSIONARY_STATUSES.map(s => `'${s}'`).join(', ')})`;
