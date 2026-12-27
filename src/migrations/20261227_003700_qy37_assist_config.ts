import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db }: MigrateUpArgs) {
  // Platform scope only. The latest row is the editor revision. The latest
  // active row remains authoritative while a later draft is being prepared.
  await db.run(sql`CREATE TABLE assist_config_versions (
    revision integer PRIMARY KEY CHECK(revision > 0),
    state text NOT NULL CHECK(state IN ('draft','active')),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object')
  )`)
  await db.run(sql`CREATE INDEX assist_config_history ON assist_config_versions(state,revision)`)
  const initial = JSON.stringify({
    enabled: false, provider: 'local-rules', model: 'portal-fixed-v1',
    capabilities: ['text', 'layout-description'], credentialRef: null,
    timeoutMs: 5000, maxCalls: 0, maxRetries: 0, budget: 0, perRequest: 0,
  })
  await db.run(sql`INSERT INTO assist_config_versions (revision,state,content) VALUES (1,'active',${initial})`)

  // Only the changed field names and a digest of the validated local policy
  // are retained alongside event metadata. No request body or adapter input.
  await db.run(sql`CREATE TABLE assist_config_events (
    id integer PRIMARY KEY, revision integer NOT NULL REFERENCES assist_config_versions(revision),
    actor_id integer NOT NULL CHECK(actor_id > 0), created_at text NOT NULL,
    action text NOT NULL CHECK(action IN ('save','restore','activate','disable','simulate')),
    result text NOT NULL CHECK(result IN ('ok','timeout','limit','disabled','invalid')),
    fields text NOT NULL CHECK(json_valid(fields) AND json_type(fields)='array'),
    digest text NOT NULL CHECK(length(digest)=64)
  )`)
  await db.run(sql`CREATE INDEX assist_config_simulations ON assist_config_events(revision,id)
    WHERE action='simulate'`)
  await db.run(sql`CREATE INDEX assist_page_history ON builder_events(site_id,object_id,to_rev,id)
    WHERE object_kind='page' AND outcome='success'`)
}

export async function down() {
  throw new Error('QY37_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve offline configuration history and audit')
}
