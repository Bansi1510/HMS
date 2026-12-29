'use strict';
// Super Admin "enter organization" (support) sessions: a normal tenant session row marked with the platform admin who opened it.
module.exports = {
  async up(qi) {
    await qi.sequelize.query('ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS impersonated_by uuid REFERENCES platform_admins(id)');
    await qi.sequelize.query('CREATE INDEX IF NOT EXISTS user_sessions_imp_idx ON user_sessions (impersonated_by) WHERE impersonated_by IS NOT NULL');
    await qi.sequelize.query(`DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='hms_platform') THEN
      GRANT INSERT ON user_sessions TO hms_platform; END IF; END $$`);
  },
  async down(qi) {
    await qi.sequelize.query('DROP INDEX IF EXISTS user_sessions_imp_idx');
    await qi.sequelize.query('ALTER TABLE user_sessions DROP COLUMN IF EXISTS impersonated_by');
  },
};
