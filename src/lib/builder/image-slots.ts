/** The template owns the addresses. The same resolver is used by the canvas,
 * the page reader, the public projection and the release impact list. */
export const devices = ['common', 'desk', 'tablet', 'phone'] as const
export const scopes = ['shared', 'zh', 'en'] as const
export type ImageDevice = typeof devices[number]
export type ImageScope = typeof scopes[number]
export type ImageSlot = 'media' | 'locations.left.media' | 'locations.right.media'
export type ImageLocation = { key: 'left' | 'right'; title: { zh?: string; en?: string }; targetPageId?: number }
export type ImageAddress = { slot: ImageSlot; scope: ImageScope; device: ImageDevice }
export type ImagePlacement = ImageAddress & {
  media?: number
  x?: number
  y?: number
  alt?: string
  none?: true
  // Revision belongs to the stored address, including an empty one. The other
  // two fields exist only in the authenticated editor projection.
  revision?: number
  mediaVersion?: number
  unavailable?: true
}
type Block = Readonly<Record<string, unknown>>

export function slotsOf(block: Block): ImageSlot[] {
  if (block.blockType === 'intro' && block.variant === 'locations') return ['locations.left.media', 'locations.right.media']
  return block.blockType === 'intro' || block.blockType === 'mediaFigure' ? ['media'] : []
}

export function slotLabel(block: Block, slot: ImageSlot, locale: 'zh' | 'en') {
  if (slot === 'media') return block.blockType === 'intro' ? '引言配图' : '图片与题注'
  const key = slot === 'locations.left.media' ? 'left' : 'right'
  const location = Array.isArray(block.locations) && block.locations.find(item => item?.key === key)
  return String(location?.title?.[locale] || (key === 'left' ? '左侧图' : '右侧图'))
}

export const addressKey = (a: ImageAddress) => [a.slot, a.scope, a.device].join(':')
export const hasPlacement = (row: ImagePlacement) => row.media != null || row.unavailable === true ||
  row.none === true || row.x != null || row.y != null || row.alt != null

export function addresses(block: Block): ImageAddress[] {
  return slotsOf(block).flatMap(slot => scopes.flatMap(scope => devices.map(device => ({ slot, scope, device }))))
}

const axis = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined
const identifier = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0

// The reader projects just one language. Reject extensions or reordered
// positions that would be lost when the editor posts that projection back.
export function editableLocations(block: Block) {
  if (block.variant !== 'locations') return block.locations == null
  const rows = block.locations
  return block.blockType === 'intro' && Array.isArray(rows) && rows.length === 2 && rows.every((row,index) =>
    row && typeof row === 'object' && !Array.isArray(row) && row.key === (index ? 'right' : 'left') &&
    Object.keys(row).every(key => ['key','title','targetPageId'].includes(key)) &&
    row.title && typeof row.title === 'object' && !Array.isArray(row.title) &&
    Object.entries(row.title).every(([key,value]) => (key === 'zh' || key === 'en') && typeof value === 'string') &&
    (row.targetPageId == null || identifier(row.targetPageId)))
}

export function validPlacement(input: unknown, editor: boolean): input is ImagePlacement {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const row = input as ImagePlacement
  const keys = ['slot','scope','device','media','x','y','alt','none',...(editor ? ['mediaVersion','unavailable'] : ['revision'])]
  return Object.keys(row).every(k => keys.includes(k)) &&
    ['media','locations.left.media','locations.right.media'].includes(row.slot) &&
    scopes.includes(row.scope) && devices.includes(row.device) &&
    (row.media === undefined || identifier(row.media)) &&
    (row.revision === undefined || identifier(row.revision)) &&
    (row.mediaVersion === undefined || row.media !== undefined && identifier(row.mediaVersion)) &&
    (row.unavailable === undefined || row.unavailable === true && row.media === undefined) &&
    (row.none === undefined || row.none === true && !row.media && !row.unavailable) &&
    (row.x === undefined || axis(row.x) !== undefined) && (row.y === undefined || axis(row.y) !== undefined) &&
    (row.alt === undefined || row.scope !== 'shared' && typeof row.alt === 'string' &&
      row.alt.length <= 160 && !/[\uD800-\uDFFF]/u.test(row.alt))
}

export function validImageBlock(block: Block) {
  if (block.imageSlots == null) return true
  const slots = slotsOf(block)
  const rows = block.imageSlots
  if (!Array.isArray(rows) || rows.length > slots.length * 12) return false
  const seen = new Set<string>()
  for (const row of rows) {
    if ((!validPlacement(row, false) && !validPlacement(row, true)) ||
        !slots.includes(row.slot) || seen.has(addressKey(row))) return false
    seen.add(addressKey(row))
  }
  return true
}

/** A missing JSON column is a legacy row. Once written, the slot list is
 * authoritative, even when its only entries are deletion revisions. */
export function placementsOf(block: Block): ImagePlacement[] {
  if (!validImageBlock(block)) return []
  if (Array.isArray(block.imageSlots)) return block.imageSlots
  if (!slotsOf(block).includes('media')) return []
  const rows: ImagePlacement[] = []
  const add = (device: ImageDevice, media: unknown, x: unknown, y: unknown) => {
    const row: ImagePlacement = { slot: 'media', scope: 'shared', device }
    if (identifier(media)) row.media = media
    if (axis(x) !== undefined && (media != null || x !== .5 || device !== 'common')) row.x = axis(x)
    if (axis(y) !== undefined && (media != null || y !== .5 || device !== 'common')) row.y = axis(y)
    if (hasPlacement(row)) rows.push(row)
  }
  add('common', block.media, block.focalX, block.focalY)
  add('phone', block.mobileMedia, block.mobileFocalX, block.mobileFocalY)
  return rows
}

export function imageSources(block: Block, slot: ImageSlot, locale: 'zh' | 'en', device: ImageDevice) {
  const rows = placementsOf(block).filter(row => row.slot === slot && hasPlacement(row))
  const chain = ([locale, 'shared'] as const).flatMap(scope =>
    (device === 'common' ? [device] : [device, 'common']).flatMap(d =>
      rows.filter(row => row.scope === scope && row.device === d)))
  // Axis-only overrides must keep following the inherited file. Conversely an
  // inaccessible or explicitly suppressed file stops lookup at that address.
  return { file:chain.find(row => row.media != null || row.unavailable || row.none),
    x:chain.find(row => row.x != null), y:chain.find(row => row.y != null),
    alt:chain.find(row => row.alt !== undefined) }
}

export function resolveImage(block: Block, slot: ImageSlot, locale: 'zh' | 'en', device: ImageDevice) {
  const {file,alt,x,y} = imageSources(block,slot,locale,device)
  return {
    media: file?.media, unavailable: file?.unavailable, scope: file?.scope, device: file?.device,
    x: x?.x ?? .5, y: y?.y ?? .5,
    alt: alt?.alt ?? (slot === 'media' && typeof block.alt === 'string' ? block.alt : undefined),
  }
}

export function editPlacement(block: Block, address: ImageAddress, patch: Partial<ImagePlacement> | null) {
  const rows = placementsOf(block)
  const at = rows.findIndex(row => addressKey(row) === addressKey(address))
  const next = patch && { ...rows[at], ...patch, ...address }
  const result = rows.slice()
  if (next && hasPlacement(next)) {
    if (at >= 0) result[at] = next
    else result.push(next)
  } else if (at >= 0) result.splice(at, 1)
  return result
}
