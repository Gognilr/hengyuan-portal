export type BrandKey = 'group' | 'carbon' | 'ruilai'

type Master = Readonly<{
  src: string
  width: number
  height: number
  source: string
  digest: string
  background: '#fff' | '#12161b'
  lockup: 'separate' | 'combined'
}>

type BrandAsset = Master & Readonly<{
  label: string
  version: 'R14'
  cover: string
  footer: Master
  wordmark?: string
}>

// R14 的三端共用原件，按各自页眉、页脚的设计宽度等比排版。替换母版时同步更换
// 版本化路径、来源和摘要。归档路径相对设计根，摘要取自 R14 清单及瑞来 D 的 image-sources.json。
const group: Master = {
  src: '/qianyu/brands/group-hysh-r14.png',
  width: 240, height: 66,
  source: 'Hengyuan-Review-R14/collection/groups-ab/site/assets/logo.png',
  digest: '315ea6210f75ac38de8e38684ea03c5781d413bcce96a67a7a1ba4bdc8b9ebcb',
  background: '#fff', lockup: 'separate',
}
const carbon: Master = {
  src: '/qianyu/brands/carbon-hengyuan-r14.png',
  width: 1727, height: 658,
  source: 'Hengyuan-Review-R14/collection/carbon/site/img/C-8.png',
  digest: 'c698bb23350fe4a810f8e83efbd5131cd62608c5fcc0893360d4ae92b96f58e9',
  background: '#fff', lockup: 'separate',
}
// stations.md 明确禁止把瑞来原稿的滤镜黑标登记成母版。白色组合标在两处均配原深底。
const ruilai: Master = {
  src: '/qianyu/brands/ruilai-white-r14.png',
  width: 267, height: 90,
  source: 'Ruilai-Home-Studio/plant/pics/S01-29.png',
  digest: '5f6132f62fa1f9826b6ad8fd992d93be244ebf04820bacbbe0246f43d9a6ad4d',
  background: '#12161b', lockup: 'combined',
}

export const brandAssets: Readonly<Record<BrandKey, BrandAsset>> = {
  group: {
    ...group, footer: group, label: '恒源股份', version: 'R14',
    cover: '/images/qianyu-r14-group-D-desk-top.jpg',
  },
  carbon: {
    ...carbon, footer: carbon, label: '恒源碳材', version: 'R14',
    cover: '/images/qianyu-r14-carbon-D-desk-top.jpg',
  },
  ruilai: {
    ...ruilai, footer: ruilai, label: '瑞来新材料', version: 'R14', wordmark: 'RUILAI',
    cover: '/images/qianyu-r14-ruilai-D-desk-top.jpg',
  },
}
