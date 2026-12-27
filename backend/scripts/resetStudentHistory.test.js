const test = require('node:test');
const assert = require('node:assert/strict');
const { main, resetStudentHistory } = require('./resetStudentHistory');

function fakeClient(failOn) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      const text = sql.trim();
      queries.push(text);
      if (failOn && text.includes(failOn)) throw new Error('simulated database failure');
      if (text.includes('current_database()')) {
        return { rows: [{ database: 'test_db', db_user: 'tester', server_address: null, server_port: null }] };
      }
      if (text.includes('AS students')) {
        return { rows: [{ students: '2', attendance: '3', reflections: '1', absences: '2', absence_logs: '4' }] };
      }
      return { rows: [] };
    },
  };
}

test('preview reports counts and rolls back without deleting', async () => {
  const client = fakeClient();
  const output = [];
  await resetStudentHistory(client, false, (message) => output.push(message));
  assert.equal(client.queries[0], 'BEGIN');
  assert.ok(client.queries.some((sql) => sql.startsWith('LOCK TABLE')));
  assert.equal(client.queries.at(-1), 'ROLLBACK');
  assert.ok(!client.queries.some((sql) => sql.startsWith('DELETE')));
  assert.ok(output.some((line) => line.includes('test_db')));
  assert.ok(output.some((line) => line.includes('3 attendance sessions')));
});

test('confirmation deletes only student history in one transaction', async () => {
  const client = fakeClient();
  await resetStudentHistory(client, true, () => {});
  const deletions = client.queries.filter((sql) => sql.startsWith('DELETE'));
  assert.equal(deletions.length, 3);
  assert.match(deletions[0], /DELETE FROM reflections/);
  assert.match(deletions[1], /DELETE FROM attendance_sessions/);
  assert.match(deletions[2], /DELETE FROM absences/);
  for (const sql of deletions) assert.match(sql, /u\.role = 'student'/);
  assert.equal(client.queries.at(-1), 'COMMIT');
});

test('a failed delete rolls back rather than committing', async () => {
  const client = fakeClient('DELETE FROM attendance_sessions');
  await assert.rejects(resetStudentHistory(client, true, () => {}), /simulated database failure/);
  assert.equal(client.queries.at(-1), 'ROLLBACK');
  assert.ok(!client.queries.includes('COMMIT'));
});

test('unrecognized arguments fail before opening a database connection', async () => {
  await assert.rejects(main(['--force']), /Invalid arguments/);
  await assert.rejects(main(['--confirm', '--confirm']), /Invalid arguments/);
});