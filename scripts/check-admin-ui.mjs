import { readFileSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const palette = 'src/components/admin/builder/tokens.css'
const rules = [
  ['AC-G01', /#(?:006d62|08765d|086850|119478|eaf5f1|e6f4f0|edf8f4|26866d|23745f|166534|15803d|16a34a|22c55e|10b981|059669|0052d9|00745f|e3f4ed|0b745c)|emerald|mint/i, '旧品牌颜色'],
  ['AC-G02', /(?:linear|radial)-gradient/i, '渐变背景'],
  ['AC-G02', /#[a-f0-9]{3,8}\b/i, '色值须在 tokens.css 中定义'],
  ['AC-G03', /\bwindow\s*\.\s*(?:alert|confirm|prompt)\b/, '请用工作室 Dialog'],
  ['AC-G04', /千玙|恒源多站门户总控台|HY 总控台|磏含量|待锢取|预范|滨州|瑞来新材料科技有限公司/, '旧品牌、错字或虚构地名'],
]
const totals = new Map(rules.map(([id]) => [id, 0]))
function inspect(path) {
  const file = relative(root, path).split(sep).join('/')
  const lines = readFileSync(path, 'utf8').split(/\r?\n/)
  for (const [index, line] of lines.entries()) {
    for (const [id, pattern, reason] of rules) {
      if (file === palette && id === 'AC-G02' && pattern.source.startsWith('#')) continue
      if (!pattern.test(line)) continue
      totals.set(id, totals.get(id) + 1)
      console.error(file + ':' + (index + 1) + ' ' + id + ' ' + reason)
      process.exitCode = 1
    }
  }
}
for (const dir of ['src/components/admin', 'src/app/(payload)']) {
  const base = join(root, dir)
  for (const entry of readdirSync(base, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && /\.(?:[cm]?[jt]sx?|s?css|sass|less|svg)$/i.test(entry.name)) {
      inspect(join(entry.parentPath, entry.name))
    }
  }
}
inspect(join(root, 'src/payload.config.ts'))
for (const [id, n] of totals) console.log(id + ' 违规 ' + n + ' 处')
