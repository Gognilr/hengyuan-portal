import { moduleEnabled } from '@/access/publicSite'
import { getPostBySlug, getSiteBySlug } from '@/lib/portal-data'
import { newsCategory } from '@/lib/site/news'
import { bulletinWindow } from '@/lib/site/bulletins'
import { readIndustryNotice } from '@/lib/site/industry-read'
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
  if (!site) return status(404)
  const news = moduleEnabled(site,'news')
  const disclosure = site.designVersion==='v1' && site.identity?.key==='ruilai' && moduleEnabled(site,'procurement')
  if (!news && !disclosure) return status(404)
  const post = await getPostBySlug(site.id,article,lang)
  if (!post || String(post.id) !== query.get('id') ||
      post.updatedAt !== query.get('version')) return status(404)
  if (news && newsCategory(post.category)) return status(204)
  if (!disclosure || post.category!=='disclosure' || !(Date.parse(post.publishedAt)<=Date.now())) return status(404)
  const notice = await readIndustryNotice(site,post,lang)
  return status(notice && !notice.archived && bulletinWindow(post,lang)?.archived===false ? 204 : 404)
}
