# Reset student history

This optional, one-time operation starts all students (including inactive students) with fresh attendance and absence history. It preserves all student, mentor, and coach accounts and PINs, parent contacts, staff attendance and absences, core hours, settings, and the general audit log. Students can still be added or removed through the application afterward.

The reset permanently deletes student attendance sessions and their reflections, student absences, and their absence logs. It also deletes any other reflections owned by students. Historical student totals and reports will change, and an open student session will be deleted. General audit log entries remain, so this is not a complete erasure of every reference to historical activity. The script does not add a separate audit entry. The reset does not delete student accounts.

If an inconsistent record links a staff member's reflection to a student attendance session, that reflection is also deleted. After the backend restarts, the scheduled core-hours checker can create new absences; resetting near the end of a core-hours period can cause the just-cleared attendance to be treated as missing. Choose a quiet time outside core hours.

## Server procedure

1. Deploy the version containing the script to the server. Schedule downtime and stop the backend so nobody can check in or make changes during the backup and reset:

   ```bash
   sudo systemctl stop rob-attendance-backend
   cd /var/www/RoboticsAttendance/backend
   ```

2. **Back up the correct PostgreSQL database before proceeding.** Use the host, port, user, and database from the backend's effective `DB_HOST`, `DB_PORT`, `DB_USER`, and `DB_NAME` configuration; environment variables take precedence over the backend `.env` file. Replace the placeholders below (do not enter a password in the command):

   ```bash
   pg_dump -h <db-host> -p <db-port> -U <db-user> -d <db-name> -Fc -f "$HOME/robotics-attendance-before-reset.dump"
   pg_restore --list "$HOME/robotics-attendance-before-reset.dump" > /dev/null
   ```

   If prompted, enter the database password directly. Secure the backup because it contains personal information. A successful listing is only a basic check; ideally test restoring the backup to a separate database. Do not continue if backup or verification fails. The script does not create or verify a backup itself.

3. Preview the reset:

   ```bash
   node scripts/resetStudentHistory.js
   ```

   Check the displayed database, user, server, and record counts. The preview makes no changes. The script loads the backend `.env` regardless of the current directory; environment variables already set in the shell take precedence. If the server address is a local socket, the port is displayed as `local`. Stop if the target or counts are unexpected.

4. Only after verifying the backup and preview, run the reset:

   ```bash
   node scripts/resetStudentHistory.js --confirm
   ```

   This immediately commits the deletion without another prompt. It recounts the data in a transaction; if an operation fails, the transaction is rolled back. If another process prevents the required locks, the script fails rather than waiting indefinitely. Investigate any error before retrying.

5. Restart the backend, then sign in and verify student totals and staff accounts:

   ```bash
   sudo systemctl start rob-attendance-backend
   curl http://127.0.0.1:3000/health
   ```

   If you stop the procedure early or encounter an error, restart the backend when it is safe to resume service. Restoring deleted history requires restoring the backup; re-running the script cannot recover it.