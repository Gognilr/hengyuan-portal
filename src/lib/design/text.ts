/** Read, never rewrite, stored Lexical/plain text. No pasted HTML, upload, link, style or embed passthrough. */
export function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined
}

export function words(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

export function records(value: unknown) {
  return Array.isArray(value) ? value.map(record).filter((v): v is NonNullable<typeof v> => v != null) : []
}

export type TextLine = { kind: 'p' | 'h3' | 'blockquote' | 'li'; text: string }
export function readingLines(value: unknown): TextLine[] {
  if (typeof value === 'string') return value.split(/\r?\n(?:[ \t]*\r?\n)*/).map(t => t.trim())
    .filter(Boolean).map(text => ({ kind: 'p', text }))
  const root = record(record(value)?.root)
  if (root?.type !== 'root') return []
  const lines: TextLine[] = []
  let left = 12000
  function inline(n: Readonly<Record<string, unknown>>, depth: number): string {
    if (depth > 16 || --left < 0) return ''
    if (n.type === 'text') return typeof n.text === 'string' ? n.text : ''
    if (n.type === 'linebreak') return '\n'
    if (n.type === 'tab') return '\t'
    if (n.type !== 'link' && n.type !== 'autolink' && n.type !== 'paragraph' && n.type !== 'heading' &&
        n.type !== 'quote' && n.type !== 'listitem') return ''
    return records(n.children).map(child => inline(child, depth + 1)).join('')
  }
  function add(n: Readonly<Record<string, unknown>>, depth: number) {
    if (depth > 16 || --left < 0) return
    if (n.type === 'list') {
      for (const row of records(n.children)) add(row, depth + 1)
      return
    }
    const text = inline(n, depth).trim()
    if (text) lines.push({
      kind: n.type === 'heading' ? 'h3' : n.type === 'quote' ? 'blockquote' : n.type === 'listitem' ? 'li' : 'p',
      text,
    })
    if (n.type === 'listitem') for (const child of records(n.children)) {
      if (child.type === 'list') add(child, depth + 1)
    }
  }
  for (const child of records(root.children)) add(child, 0)
  return lines
}
