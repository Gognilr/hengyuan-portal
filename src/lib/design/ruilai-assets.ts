import { scenePoster } from './scene-posters'

// R14/ruilai-d/image-sources.json in registration order. R-M01 and R-M20
// share the same original. Use the existing bounded renditions for all poses.
export function ruilaiAsset(id?:string) {
  if (id==='R-M10') return '/qianyu/brands/ruilai-white-r14.png'
  if (id==='R-M01' || id==='R-M20' || id==='R-M22' || id==='R-M23') {
    return scenePoster('molecule',id==='R-M22'?'RD85':id==='R-M23'?'RD86':'RD01','zh')?.src ?? undefined
  }
  if (!id || !/^R-M(?:0[2-9]|1[1-9]|21|24)$/.test(id)) return
  const ext = id==='R-M18'?'svg':/^R-M(?:08|11|1[3-6]|19|21|24)$/.test(id)?'png':'jpg'
  return '/qianyu/ruilai-d/'+id+'-r14.'+ext
}
