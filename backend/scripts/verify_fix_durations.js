const db = require('../config/database');

async function verifyAndFixDurations() {
  try {
    console.log('Scanning attendance_sessions for duration discrepancies...');

    const discrepancies = await db.query(`
      SELECT
        id,
        user_id,
        check_in_time,
        check_out_time,
        duration_minutes,
        GREATEST(0, ROUND(EXTRACT(EPOCH FROM (check_out_time - check_in_time)) / 60.0))::int AS computed_minutes
      FROM attendance_sessions
      WHERE check_out_time IS NOT NULL
        AND (
          duration_minutes IS NULL
          OR duration_minutes <> GREATEST(0, ROUND(EXTRACT(EPOCH FROM (check_out_time - check_in_time)) / 60.0))::int
        )
      ORDER BY check_in_time ASC
    `);

    if (discrepancies.rows.length === 0) {
      console.log('No discrepancies found.');
      process.exit(0);
    }

    console.log(`Found ${discrepancies.rows.length} discrepanc${discrepancies.rows.length === 1 ? 'y' : 'ies'}.`);
    console.table(discrepancies.rows.map((row) => ({
      id: row.id,
      check_in_time: row.check_in_time,
      check_out_time: row.check_out_time,
      duration_minutes: row.duration_minutes,
      computed_minutes: row.computed_minutes,
    })));

    const fixResult = await db.query(`
      UPDATE attendance_sessions
      SET duration_minutes = GREATEST(0, ROUND(EXTRACT(EPOCH FROM (check_out_time - check_in_time)) / 60.0))::int
      WHERE check_out_time IS NOT NULL
        AND (
          duration_minutes IS NULL
          OR duration_minutes <> GREATEST(0, ROUND(EXTRACT(EPOCH FROM (check_out_time - check_in_time)) / 60.0))::int
        )
      RETURNING id
    `);

    console.log(`Fixed ${fixResult.rows.length} record${fixResult.rows.length === 1 ? '' : 's'}.`);
    process.exit(0);
  } catch (error) {
    console.error('Error verifying/fixing durations:', error);
    process.exit(1);
  }
}

verifyAndFixDurations();
