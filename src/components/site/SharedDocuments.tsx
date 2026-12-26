import React from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { sharedDocuments } from '@/lib/builder/sharing-public'
import { DownloadsClient } from '../DownloadsClient'

type Props = React.ComponentProps<typeof DownloadsClient> & { siteId:string | number }

export async function SharedDocuments({siteId,site,documents,lang,presentation}:Props) {
  const shared = presentation ? await sharedDocuments(await getPayload({config}),String(siteId),site.slug,lang) : []
  return <DownloadsClient site={site} presentation={presentation} documents={[...documents,...shared]} lang={lang} />
}
