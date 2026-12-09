import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`claimed_by\` numeric;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`claimed_by_name\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`claimed_at\` text;`)
  await db.run(sql`ALTER TABLE \`inquiries\` ADD \`selection\` text;`)
  // Guard generic/stale ORM updates too. Existing processing rows are never backfilled.
  await db.run(sql`CREATE TRIGGER r1_keep_first_inquiry_claim
    BEFORE UPDATE OF status,claimed_by,claimed_by_name,claimed_at ON inquiries
    WHEN (OLD.status <> 'new' AND NEW.status = 'new')
    OR ((OLD.claimed_by IS NOT NULL OR OLD.claimed_at IS NOT NULL) AND
        (NEW.claimed_by IS NOT OLD.claimed_by OR NEW.claimed_at IS NOT OLD.claimed_at
         OR NEW.claimed_by_name IS NOT OLD.claimed_by_name))
    OR ((OLD.claimed_by IS NULL AND OLD.claimed_at IS NULL)
      AND ((OLD.status='new' AND NEW.status<>'new') OR
           NEW.claimed_by IS NOT NULL OR NEW.claimed_at IS NOT NULL OR NEW.claimed_by_name IS NOT NULL)
      AND NOT(OLD.status='new' AND NEW.status='processing' AND NEW.claimed_by IS NOT NULL
              AND NEW.claimed_at IS NOT NULL AND NEW.claimed_by_name IS NOT NULL))
    BEGIN SELECT RAISE(ABORT,'R1_IMMUTABLE_INQUIRY_CLAIM'); END;`)

}

export async function down(): Promise<void> {
  throw new Error('R1_RESTORE_VERIFIED_BACKUP_REQUIRED: never discard historical claims or selections.')
}
