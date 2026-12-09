import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { buildSimpleTechnicalPdf } from '@/lib/pdf-generator'

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params
    const payload = await getPayload({ config })
    const res = await payload.find({
      collection: 'products',
      locale: 'en',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 2,
      overrideAccess: true,
    })

    const product = res.docs[0] as any
    if (!product) {
      return new NextResponse('Product TDS not found', { status: 404 })
    }

    const siteName =
      typeof product.site === 'object' && product.site !== null
        ? product.site.name || product.site.shortName
        : 'Hengyuan Group'

    const gradeHeaders = (product.grades || []).map((g: any) => g.gradeCode).join('  |  ')
    const matrixLines = (product.specMatrix || []).map((row: any) => {
      const vals = (row.gradeValues || []).map((v: any) => v.value).join('  |  ')
      return `${row.indicator} (${row.unit || '-'}) [${row.method || '-'}]:   ${vals}`
    })

    const pdfBuffer = buildSimpleTechnicalPdf({
      title: product.tdsTitle || `${product.seriesCode} Technical Data Sheet (TDS)`,
      subtitle: `Series: ${product.seriesCode || slug}  |  Version: ${product.tdsVersion || 'Rev 2026.1'}`,
      company: siteName,
      code: product.standardCode || product.seriesCode || 'TDS-2026',
      sections: [
        {
          heading: '1. Product Overview',
          lines: [
            `Product Name: ${product.name || slug}`,
            `Positioning: ${product.subtitle || ''}`,
            `Standard: ${product.standardCode || 'Enterprise Standard'}`,
            `Grades Covered: ${gradeHeaders || 'Standard Grade'}`,
          ],
        },
        {
          heading: '2. Multi-Grade Typical Technical Specifications',
          lines:
            matrixLines.length > 0
              ? [`Indicator (Unit) [Method]   -->   ${gradeHeaders}`, ...matrixLines]
              : ['Contact Hengyuan technical desk for full specification matrix.'],
        },
        {
          heading: '3. Packaging, Handling & Quality Assurance',
          lines: [
            product.packaging || 'Standard moisture-proof industrial packaging with batch COA.',
            'Every commercial delivery is accompanied by an accredited Certificate of Analysis (COA).',
            'MSDS / Safety Data Sheet available upon request via official website inquiry portal.',
          ],
        },
      ],
    })

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${slug}-TDS.pdf"`,
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (err) {
    console.error('[API /api/tds] Error:', err)
    return new NextResponse('Failed to generate TDS PDF', { status: 500 })
  }
}
