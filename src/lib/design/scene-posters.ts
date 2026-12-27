import type { ImageView, Locale } from './public-model'

export type SceneKind = 'globe' | 'material' | 'molecule'
type Device = 'desk' | 'phone'
type Poster = {
  scene: SceneKind
  screens: readonly string[]
  asset: string
  size: readonly [number,number]
  alt: Record<Locale,string>
}

// R14 image-sources.json. Keys are the artwork registers, never CMS ids or
// tenant slugs. The two extra molecule views are stills, not video sources.
export const scenePosters = [
  { scene:'globe', screens:['GD01','GD02'], asset:'G-M37', size:[2600,2600],
    alt:{ zh:'临邑与波德申两地位置示意', en:'Illustration of Linyi and Port Dickson on the globe' } },
  { scene:'material', screens:['CD01','CD02','CD44'], asset:'C-M07', size:[1536,1024],
    alt:{ zh:'油系针状焦意象，AI 示意图', en:'Petroleum needle coke, AI-generated illustration' } },
  { scene:'material', screens:['CD45','CD46','CD47'], asset:'C-M10', size:[1920,900],
    alt:{ zh:'临邑生产基地装置', en:'Equipment at the Linyi production base' } },
  { scene:'molecule', screens:['RD01','RD02','RD03','RD73','RD84','RD87'], asset:'R-M20', size:[2400,1728],
    alt:{ zh:'顺酐分子结构示意', en:'Illustration of the maleic anhydride molecule' } },
  { scene:'molecule', screens:['RD85'], asset:'R-M22', size:[1550,1116],
    alt:{ zh:'顺酐分子结构示意，第二视角', en:'Maleic anhydride molecule, second view' } },
  { scene:'molecule', screens:['RD86'], asset:'R-M23', size:[1550,1116],
    alt:{ zh:'顺酐分子结构示意，第三视角', en:'Maleic anhydride molecule, third view' } },
] as const satisfies readonly Poster[]

export function rendition(poster: Poster, device: Device) {
  const width = device === 'phone' ? 780 : 1440
  const height = Math.round(width * poster.size[1] / poster.size[0])
  return { file:poster.asset + '-r14-' + device + '.webp', width, height }
}

export function scenePoster(scene: SceneKind, screen: string, lang: Locale, device: Device = 'desk'): ImageView | undefined {
  const poster = scenePosters.find((item: Poster) => item.scene === scene && item.screens.includes(screen))
  if (!poster || lang !== 'en' && lang !== 'zh') return
  const { file,width,height } = rendition(poster,device)
  return { src:'/qianyu/posters/' + file, width, height, alt:poster.alt[lang] }
}
