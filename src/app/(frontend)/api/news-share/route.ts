import { moduleEnabled } from '@/access/publicSite'
import { getPostBySlug, getSiteBySlug } from '@/lib/portal-data'
import { newsCategory } from '@/lib/site/news'
import { readableSegment, validSlug } from '@/lib/site/routes'

export const dynamic = 'force-dynamic'

/** A tab can remain open after withdrawal or a slug change. Recheck the
 * exact public edition at copy time without returning any article text. */
export async function HEAD(req:Request) {
  const query = new URL(req.url).searchParams
  const slug = query.get('site'), article = query.get('article'), lang = query.get('lang')
  const status = (code:number) => new Response(null,{status:code,headers:{'Cache-Control':'private, no-store'}})
  if (!validSlug(slug) || !readableSegment(article) || (lang !== 'zh' && lang !== 'en')) return status(404)
  const site = await getSiteBySlug(slug,lang)
  if (!site || !moduleEnabled(site,'news')) return status(404)
  const post = await getPostBySlug(site.id,article,lang)
  if (!post || !newsCategory(post.category) || String(post.id) !== query.get('id') ||
      post.updatedAt !== query.get('version')) return status(404)
  return status(204)
}
