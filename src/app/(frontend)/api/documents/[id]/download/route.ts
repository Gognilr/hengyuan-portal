import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { buildSimpleTechnicalPdf } from '@/lib/pdf-generator'

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const payload = await getPayload({ config })
    const doc = (await payload.findByID({
      collection: 'documents',
      id,
      locale: 'en',
      depth: 1,
      overrideAccess: true,
    })) as any

    if (!doc) {
      return new NextResponse('Document not found', { status: 404 })
    }

    // 递增下载次数统计
    await payload.update({
      collection: 'documents',
      id: doc.id,
      data: {
        downloadCount: (Number(doc.downloadCount) || 0) + 1,
      },
      overrideAccess: true,
    })

    if (doc.file && typeof doc.file === 'object' && doc.file.url) {
      return NextResponse.redirect(new URL(doc.file.url, _req.url))
    }

    const siteName =
      typeof doc.site === 'object' && doc.site !== null
        ? doc.site.name || doc.site.shortName
        : 'Hengyuan Group'

    const pdfBuffer = buildSimpleTechnicalPdf({
      title: doc.title || doc.docCode || 'Official Enterprise Document',
      subtitle: `Category: ${String(doc.category || 'TDS').toUpperCase()}  |  Version: ${doc.version || 'Rev 2026.1'}`,
      company: siteName,
      code: doc.docCode || `DOC-${doc.id}`,
      sections: [
        {
          heading: '1. Document Control Metadata',
          lines: [
            `Document Title: ${doc.title || ''}`,
            `Document Code: ${doc.docCode || ''}`,
            `Version: ${doc.version || 'Rev 2026.1'}`,
            `Language Edition: ${doc.languageTag || 'zh-en'}`,
            `Published Date: ${doc.publishedAt ? String(doc.publishedAt).slice(0, 10) : '2026-12'}`,
          ],
        },
        {
          heading: '2. Executive Summary',
          lines: [
            doc.summary ||
              'Official technical datasheet, safety compliance manual, or corporate report issued via Hengyuan Multi-Site Portal.',
            'For stamped hard copies, COA batch reports, or customized engineering specifications, please contact our official sales desk.',
          ],
        },
      ],
    })

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${doc.docCode || `document-${doc.id}`}.pdf"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[API /api/documents/download] Error:', err)
    return new NextResponse('Document download failed', { status: 500 })
  }
}
