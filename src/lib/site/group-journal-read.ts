import { getPayload } from 'payload'
import config from '@payload-config'
import { publishedFootage } from '../builder/footage-public'
import type { Locale } from '../design/public-model'

// Only the anonymous route supplies a site and a page. The studio canvas and
// the signed snapshot use the same artwork without any live media requests.
export async function groupJournalFootage(siteId:number,pageId:number,lang:Locale) {
  return publishedFootage(await getPayload({config}),siteId,pageId,lang)
}
