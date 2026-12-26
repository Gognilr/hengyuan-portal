import { getPayload } from 'payload'
import config from '@payload-config'
import { publishedFootage } from '@/lib/builder/footage-public'
import { Footage } from './Footage'

export async function PageFootage({ siteId,pageId,locale }: {
  siteId:number; pageId:number; locale:'zh' | 'en'
}) {
  const entries = await publishedFootage(await getPayload({ config }),siteId,pageId,locale)
  return entries.length ? <Footage entries={entries} locale={locale} /> : null
}
