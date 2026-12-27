import { join } from 'node:path'
import sharp from 'sharp'
import { rendition, scenePosters } from '../../../../../lib/design/scene-posters'

// Compile a finite set of static files. There is no runtime image URL,
// user-supplied file path, media-library lookup or remote optimizer.
export const dynamic = 'force-static'
export const dynamicParams = false

const art = 'src/lib/design/scene-art/'
const originals: Record<typeof scenePosters[number]['asset'],string> = {
  // Group-Complete-Studio/globe/globe.png. Natural Earth / GeoNames CC BY.
  // The attribution stays with the existing master in /qianyu/brands/credits.txt.
  'G-M37':'public/qianyu/brands/group-globe-r14.png',
  // Hengyuan-Review-R6/carbon-home and collection/carbon/site/img.
  'C-M07':art + 'needle-concept.png',
  'C-M10':art + 'C-14.jpg',
  // Ruilai-Complete-Studio. Preserve the original perspectives and alpha.
  'R-M20':art + 'maleic-d.png',
  'R-M22':art + 'ring2.png',
  'R-M23':art + 'ring3.png',
}
const files = scenePosters.flatMap(poster => (['desk','phone'] as const).map(device => ({
  ...rendition(poster,device), original:originals[poster.asset], budget:(device === 'phone' ? 250 : 450) * 1024,
})))

export function generateStaticParams() {
  return files.map(({ file }) => ({ file }))
}

export async function GET(_request: Request, { params }: { params: Promise<{ file:string }> }) {
  const { file } = await params
  const target = files.find(item => item.file === file)
  if (!target) return new Response(null,{ status:404 })
  const image = sharp(join(process.cwd(),target.original)).resize({ width:target.width, withoutEnlargement:true })
  let quality = 90
  let bytes = await image.webp({ quality }).toBuffer()
  while (bytes.byteLength > target.budget && quality > 60) {
    quality -= 5
    bytes = await image.webp({ quality }).toBuffer()
  }
  return new Response(new Uint8Array(bytes), { headers:{
    'Content-Type':'image/webp', 'Cache-Control':'public, max-age=31536000, immutable',
  } })
}
