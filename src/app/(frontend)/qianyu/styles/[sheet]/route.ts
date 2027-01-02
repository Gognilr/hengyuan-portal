import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { portalSheets, type PortalSheet } from '@/lib/design/portal-styles'

// Emit one static response per bundle. Production and standalone servers serve
// the prerendered CSS without needing the source tree or an extra build step.
export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return Object.keys(portalSheets).map(name => ({ sheet: name + '.css' }))
}

export async function GET(_request: Request, { params }: { params: Promise<{ sheet: string }> }) {
  const { sheet } = await params
  const name = sheet.slice(0, -4)
  if (!sheet.endsWith('.css') || !Object.hasOwn(portalSheets, name)) return new Response(null, { status: 404 })
  const sources = await Promise.all(portalSheets[name as PortalSheet].map(file =>
    readFile(join(process.cwd(), 'src/components/site', file), 'utf8')))
  return new Response(sources.join('\n'), { headers: { 'Content-Type': 'text/css; charset=utf-8' } })
}
