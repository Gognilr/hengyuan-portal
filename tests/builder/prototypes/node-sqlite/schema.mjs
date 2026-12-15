import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import ts from 'typescript'
import { statement as execute } from './driver.mjs'

const migrationFiles = [
  '20261209_101516_g0_initial', '20261209_103110_s1_t1_isolation_and_provenance',
  '20261209_104812_x1_claim_and_selection', '20261215_092843_e2_scope_and_builder',
  '20261215_095102_e789_industry_read',
]
export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const identity = (x, text) => ts.isIdentifier(x) && x.text === text
function statement(line) {
  if (!ts.isExpressionStatement(line) || !ts.isAwaitExpression(line.expression))
    throw new Error('Unsupported migration statement')
  const call = line.expression.expression
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) ||
      !identity(call.expression.expression,'db') || !identity(call.expression.name,'run') ||
      call.arguments.length !== 1) throw new Error('Unsupported migration call')
  const [sql] = call.arguments
  if (ts.isTaggedTemplateExpression(sql) && identity(sql.tag,'sql') &&
      ts.isNoSubstitutionTemplateLiteral(sql.template)) return sql.template.text
  if (ts.isCallExpression(sql) && ts.isPropertyAccessExpression(sql.expression) &&
      identity(sql.expression.expression,'sql') && identity(sql.expression.name,'raw') &&
      sql.arguments.length === 1 && ts.isStringLiteral(sql.arguments[0])) return sql.arguments[0].text
  throw new Error('Unsupported or dynamic migration SQL')
}
export function applyFrozenSql(repo,file,from,to) {
  const db = new DatabaseSync(file, { timeout:0, enableForeignKeyConstraints:true, allowExtension:false })
  const receipts = []
  try {
    if (execute(db,'all','PRAGMA journal_mode')[0].journal_mode !== 'delete') throw new Error('DELETE required')
    for (const stem of migrationFiles.slice(from,to)) {
      const path = join(repo,'src','migrations',stem+'.ts')
      const bytes = readFileSync(path)
      const tree = ts.createSourceFile(path,bytes.toString('utf8'),ts.ScriptTarget.Latest,true)
      const source = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'up')
      if (tree.parseDiagnostics.length || !source?.body?.statements.length) throw new Error('Invalid migration')
      const statements = source.body.statements.map(statement)
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const sql of statements) db.exec(sql)
        db.exec('COMMIT')
      } finally { if (db.isTransaction) db.exec('ROLLBACK') }
      receipts.push({ name:stem, sourceSha256:sha(bytes), statements:statements.length })
    }
    if (execute(db,'all','PRAGMA foreign_key_check').length) throw new Error('Foreign key check failed')
    return receipts
  } finally { db.close() }
}
