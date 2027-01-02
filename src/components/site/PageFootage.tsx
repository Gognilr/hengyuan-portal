import { getPayload } from 'payload'
import config from '@payload-config'
import { publishedFootage } from '@/lib/builder/footage-public'
import { Footage } from './Footage'
import type { DisplayRow } from '../../lib/design/showcase'

export async function PageFootage({ siteId,pageId,locale,block }: {
  block?:DisplayRow
  siteId:number; pageId:number; locale:'zh' | 'en'
}) {
  const entries = await publishedFootage(await getPayload({ config }),siteId,pageId,locale)
  const Heading = block?.lead ? 'h1' : 'h2'
  if (!entries.length && !block?.lead) return null
  const media = <Footage entries={entries} locale={locale} />
  if (!block) return media
  return <section data-block-key={block.key} data-view="footageArchive">
    <div className="hyb-wrap hyp-title-row"><div>
      <Heading>{block.title}</Heading>
      {block.body && <p>{block.body}</p>}
    </div></div>
    {media}
  </section>
}
