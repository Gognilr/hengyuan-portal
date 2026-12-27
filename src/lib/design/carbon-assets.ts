// R14/carbon-d/image-sources.json, in register order. C-M02/03/07 and
// the shared brand and group files are byte-identical archived originals.
const shared: Record<string,string> = {
  'C-M02':'C-M05', 'C-M03':'C-M06', 'C-M07':'C-M04',
  'C-M08':'G-M01', 'C-M09':'G-M02', 'C-M10':'G-M03', 'C-M11':'G-M04',
  'C-M16':'G-M07', 'C-M17':'G-M08', 'C-M21':'G-M10',
}
export function carbonAsset(id?:string) {
  if (id === 'C-M12') return '/qianyu/brands/carbon-hengyuan-r14.png'
  if (id === 'C-M14') return '/qianyu/brands/carbon-csample-10-r14.jpg'
  if (!id || !/^C-M(?:0[1-9]|[1-3][0-9]|40)$/.test(id)) return
  const key = shared[id] ?? id
  if (key.startsWith('G-')) return '/qianyu/group-d/' + key + '-r14.jpg'
  return '/qianyu/carbon-d/' + key + '-r14.' + (/^C-M(?:0[456]|18|3[3-9]|40)$/.test(key) ? 'png' : 'jpg')
}
