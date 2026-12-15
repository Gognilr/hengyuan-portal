/** P06: accept only the original plan JSON. An object has already lost duplicate keys. */
export const SITE_PLAN_MAX_BYTES = 512 * 1024

export class PlanFormatError extends Error {
  constructor(readonly path: string, message: string) {
    super(message)
  }
}

export function pointer(path: string, field: string) {
  return path + '/' + field.replaceAll('~', '~0').replaceAll('/', '~1')
}

function decode(raw: string | Uint8Array): string {
  if (typeof raw === 'string') {
    if (raw.length > SITE_PLAN_MAX_BYTES || new TextEncoder().encode(raw).length > SITE_PLAN_MAX_BYTES) {
      throw new PlanFormatError('', '建站方案不能超过 512 KiB')
    }
    if (/[\uD800-\uDFFF]/u.test(raw)) throw new PlanFormatError('', '文本不是有效的 Unicode')
    return raw
  }
  if (!(raw instanceof Uint8Array)) throw new PlanFormatError('', '请提供原始 JSON 文本或 UTF-8 字节')
  if (raw.byteLength > SITE_PLAN_MAX_BYTES) throw new PlanFormatError('', '建站方案不能超过 512 KiB')
  try {
    // Keep a leading BOM visible to JSON.parse, just as for a string input.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(raw)
  } catch {
    throw new PlanFormatError('', '建站方案必须使用 UTF-8 编码')
  }
}

/**
 * JSON.parse handles syntax. Walk delimiters and quoted tokens of that valid
 * input so last-value-wins cannot hide duplicate keys. Decode escapes before
 * comparing. Limit nesting to the deepest v1 container: pages[i].blocks[j].items[k].
 */
function checkNames(json: string, maxDepth: number) {
  type Frame = { path: string; keys: Set<string> | null; field: string; index: number }
  const stack: Frame[] = []
  const tokens = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}\[\],]/g
  for (const match of json.matchAll(tokens)) {
    const token = match[0]
    const parent = stack.at(-1)
    if (token === '{' || token === '[') {
      const path = parent ? pointer(parent.path, parent.keys ? parent.field : String(parent.index)) : ''
      if (stack.length >= maxDepth) throw new PlanFormatError(path, '方案嵌套超过格式允许的层级')
      stack.push({ path, keys: token === '{' ? new Set<string>() : null, field: '', index: 0 })
    } else if (token === '}' || token === ']') {
      stack.pop()
    } else if (token === ',' && parent && !parent.keys) {
      parent.index++
    } else if (token.startsWith('"') && parent?.keys) {
      // Only object member names are followed by a colon.
      let next = match.index! + token.length
      while (/\s/.test(json[next] ?? '')) next++
      if (json[next] !== ':') continue
      const name: string = JSON.parse(token)
      if (parent.keys.has(name)) throw new PlanFormatError(pointer(parent.path, name), 'JSON 属性重名')
      parent.keys.add(name)
      parent.field = name
    }
  }
}

export function readPlanJson(raw: string | Uint8Array): unknown {
  return readStrictJson(raw, 7)
}

// Commands wrap the plan in an envelope and may contain Lexical paragraphs.
// Retain the global byte limit and duplicate-key check before any extraction.
export function readBuilderEnvelope(raw: Uint8Array): unknown {
  return readStrictJson(raw, 18)
}

function readStrictJson(raw: string | Uint8Array, maxDepth: number): unknown {
  const json = decode(raw)
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw new PlanFormatError('', '建站方案不是有效的 JSON')
  }
  checkNames(json, maxDepth)
  return value
}
