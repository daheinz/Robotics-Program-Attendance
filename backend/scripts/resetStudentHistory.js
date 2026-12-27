const path = require('path');

const USAGE = `Usage: node scripts/resetStudentHistory.js [--confirm]

Without --confirm, show what would be deleted and make no changes.
With --confirm, permanently delete student attendance, reflections,
absences, and associated absence logs. All accounts, PINs, contacts,
staff history, settings, and general audit logs are retained.
Back up the database and stop the backend before running this script.`;

async function resetStudentHistory(client, confirm, log = console.log) {
  let inTransaction = false;
  try {
    await client.query('BEGIN');
    inTransaction = true;
    await client.query("SET LOCAL lock_timeout = '5s'");
    // Keep the preview and deletion consistent, and prevent new history from
    // appearing halfway through the reset. Stop the backend before running.
    await client.query(`
      LOCK TABLE users, attendance_sessions, reflections, absences, absence_logs
      IN SHARE ROW EXCLUSIVE MODE
    `);

    const identity = await client.query(`
      SELECT current_database() AS database, current_user AS db_user,
             inet_server_addr()::text AS server_address, inet_server_port() AS server_port
    `);
    const db = identity.rows[0];
    log(`Database: ${db.database} | User: ${db.db_user} | Server: ${db.server_address || 'local socket'}:${db.server_port || 'local'}`);

    const result = await client.query(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'student') AS students,
        (SELECT COUNT(*) FROM attendance_sessions a
           JOIN users u ON u.id = a.user_id WHERE u.role = 'student') AS attendance,
        (SELECT COUNT(*) FROM reflections r
           WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id AND u.role = 'student')
              OR EXISTS (SELECT 1 FROM attendance_sessions a JOIN users u ON u.id = a.user_id
                         WHERE a.id = r.attendance_id AND u.role = 'student')) AS reflections,
        (SELECT COUNT(*) FROM absences a
           JOIN users u ON u.id = a.student_id WHERE u.role = 'student') AS absences,
        (SELECT COUNT(*) FROM absence_logs l
           JOIN absences a ON a.id = l.absence_id
           JOIN users u ON u.id = a.student_id WHERE u.role = 'student') AS absence_logs
    `);
    const counts = result.rows[0];
    log(`Student accounts retained (active and inactive): ${counts.students}`);
    log(`Records to delete: ${counts.attendance} attendance sessions, ${counts.reflections} reflections, ${counts.absences} absences, ${counts.absence_logs} absence logs`);

    if (!confirm) {
      await client.query('ROLLBACK');
      inTransaction = false;
      log('Preview only: no data was changed. Run again with --confirm to delete these records.');
      return;
    }

    await client.query(`
      DELETE FROM reflections r
      WHERE EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id AND u.role = 'student')
         OR EXISTS (SELECT 1 FROM attendance_sessions a JOIN users u ON u.id = a.user_id
                    WHERE a.id = r.attendance_id AND u.role = 'student')
    `);
    await client.query(`
      DELETE FROM attendance_sessions a
      USING users u WHERE a.user_id = u.id AND u.role = 'student'
    `);
    // absence_logs are removed by the absence_id ON DELETE CASCADE constraint.
    await client.query(`
      DELETE FROM absences a
      USING users u WHERE a.student_id = u.id AND u.role = 'student'
    `);
    await client.query('COMMIT');
    inTransaction = false;
    log('Student history reset committed. Accounts and PINs were not changed.');
  } catch (error) {
    if (inTransaction) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        error.message += ` (rollback also failed: ${rollbackError.message})`;
      }
    }
    throw error;
  }
}

async function main(args) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    console.log(USAGE);
    return;
  }
  if (args.length > 1 || (args.length === 1 && args[0] !== '--confirm')) {
    throw new Error(`Invalid arguments.\n${USAGE}`);
  }

  // Resolve the backend .env explicitly even when called from another directory.
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const { pool } = require('../config/database');
  let client;
  try {
    client = await pool.connect();
    await resetStudentHistory(client, args[0] === '--confirm');
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Student history reset failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { main, resetStudentHistory };