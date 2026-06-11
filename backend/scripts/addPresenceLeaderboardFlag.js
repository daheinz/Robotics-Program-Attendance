const db = require('../config/database');

async function addPresenceLeaderboardFlag() {
  try {
    console.log('Adding presence leaderboard visibility column to system_settings...');

    await db.query(`
      ALTER TABLE system_settings
      ADD COLUMN IF NOT EXISTS show_leaderboard_on_presence_board BOOLEAN;
    `);

    await db.query(`
      UPDATE system_settings
      SET show_leaderboard_on_presence_board = COALESCE(show_leaderboard_on_presence_board, true);
    `);

    await db.query(`
      ALTER TABLE system_settings
      ALTER COLUMN show_leaderboard_on_presence_board SET DEFAULT true,
      ALTER COLUMN show_leaderboard_on_presence_board SET NOT NULL;
    `);

    console.log('✓ Presence leaderboard visibility column added/verified successfully');
    process.exit(0);
  } catch (error) {
    console.error('Error adding presence leaderboard visibility column:', error);
    process.exit(1);
  }
}

addPresenceLeaderboardFlag();
