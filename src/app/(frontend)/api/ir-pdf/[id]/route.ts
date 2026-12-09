import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { buildSimpleTechnicalPdf } from '@/lib/pdf-generator'

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const payload = await getPayload({ config })
    const doc = (await payload.findByID({
      collection: 'ir-reports',
      id,
      locale: 'en',
      depth: 1,
      overrideAccess: true,
    })) as any

    if (!doc) {
      return new NextResponse('IR Report not found', { status: 404 })
    }

    if (doc.file && typeof doc.file === 'object' && doc.file.url) {
      return NextResponse.redirect(new URL(doc.file.url, req.url))
    }

    const siteName =
      typeof doc.site === 'object' && doc.site !== null
        ? doc.site.name || doc.site.shortName
        : 'Shandong Hengyuan Petrochemical Co., Ltd.'

    const pdfBuffer = buildSimpleTechnicalPdf({
      title: doc.title || 'Corporate Governance & IR Filing',
      subtitle: `Platform: ${doc.exchangeTag || 'Corporate Governance'}  |  Date: ${doc.publishedAt ? String(doc.publishedAt).slice(0, 10) : '2026'}`,
      company: siteName,
      code: doc.reportCode || `IR-${doc.id}`,
      sections: [
        {
          heading: '1. Filing Overview',
          lines: [
            `Report Code: ${doc.reportCode || ''}`,
            `Category: ${String(doc.category || '').toUpperCase()}`,
            `Exchange Reference: ${doc.exchangeTag || 'Shandong Hengyuan / HRC Malaysia (4324)'}`,
          ],
        },
        {
          heading: '2. Executive Summary',
          lines: [
            doc.summary ||
              'Official periodic report, corporate governance charter, or major exchange filing summary.',
          ],
        },
      ],
    })

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${doc.reportCode || `ir-${doc.id}`}.pdf"`,
      },
    })
  } catch (err) {
    console.error('[API /api/ir-pdf] Error:', err)
    return new NextResponse('Failed to load IR PDF', { status: 500 })
  }
}
