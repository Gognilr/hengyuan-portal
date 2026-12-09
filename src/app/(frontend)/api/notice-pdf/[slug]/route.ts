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
      collection: 'posts',
      locale: 'en',
      where: { slug: { equals: slug } },
      limit: 1,
      depth: 1,
      overrideAccess: true,
    })

    const post = res.docs[0] as any
    if (!post) {
      return new NextResponse('Notice attachment not found', { status: 404 })
    }

    const siteName =
      typeof post.site === 'object' && post.site !== null
        ? post.site.name || post.site.shortName
        : 'Hengyuan Group'

    const pdfBuffer = buildSimpleTechnicalPdf({
      title: post.title || 'Official Procurement & Compliance Notice',
      subtitle: `Published: ${post.publishedAt ? String(post.publishedAt).slice(0, 10) : '2026'}  |  Deadline: ${post.deadline ? String(post.deadline).slice(0, 10) : 'N/A'}`,
      company: siteName,
      code: post.noticeCode || slug.toUpperCase(),
      sections: [
        {
          heading: '1. Executive Summary',
          lines: [post.summary || 'Official corporate announcement and disclosure document.'],
        },
        {
          heading: '2. Official Notice Details',
          lines: String(post.content || '')
            .split(/\n+/)
            .filter(Boolean)
            .slice(0, 16),
        },
        {
          heading: '3. Compliance & Verification',
          lines: [
            `Notice Reference Code: ${post.noticeCode || 'OFFICIAL'}`,
            'For bidding inquiries or compliance feedback, please submit through the official site inquiry channel.',
          ],
        },
      ],
    })

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${post.noticeCode || slug}.pdf"`,
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (err) {
    console.error('[API /api/notice-pdf] Error:', err)
    return new NextResponse('Failed to generate notice PDF', { status: 500 })
  }
}
