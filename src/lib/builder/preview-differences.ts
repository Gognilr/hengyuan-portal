import type { PortalPageProps, PlacedImage } from '../design/public-model'
import { readingLines, records, words } from '../design/text'
import { motionOptions, resolveBlockMotion } from '../motion/options'

// Compare only the renderer's approved, localized fields. Never serialize a
// CMS relation, private media id, ticket URL or editor-only row into A17.
function values(view: PortalPageProps) {
  const result = new Map<string,{label:string;value:string}>()
  const {page,bindings} = view
  function field(key:string,label:string,value:unknown) {
    if (typeof value === 'number' || words(value)) result.set(key,{label,value:String(value)})
  }
  field('title','页面标题',page.title)
  field('eyebrow','栏目眉标',page.eyebrow)
  field('description','页面导语',page.description)
  field('leadMode','首屏布局',page.leadMode)
  for (const [index,block] of records(page.layout).entries()) {
    const key = words(block.blockKey)
    const binding = bindings?.[key]
    const section = '第 ' + (index + 1) + ' 区段 · '
    const add = (path:string,label:string,value:unknown) => field(key + '/' + path,section + label,value)
    add('order','顺序',index + 1)
    add('title','标题',block.title)
    add('body','正文',readingLines(block.body).map(line => line.text).join('\n'))
    add('variant','版式',block.variant)
    add('tone','色调',block.tone)
    add('density','间距',block.density)
    const { motion } = resolveBlockMotion(block.motion,block.blockType,block.variant,block.source)
    if (motion) {
      add('motion','动效',motionOptions[motion.key].label)
      add('motion/intensity','动效强度',motion.intensity)
      if (motionOptions[motion.key].loops) add('motion/periodMs','周期（毫秒）',motion.periodMs)
      add('motion/mobile','手机动效',({ inherit:'继承', reduce:'减弱', off:'静态画面' })[motion.mobile])
    }
    add('action','链接文字',binding?.action?.label)
    add('target','站内去向',binding?.action?.href)
    for (const [i,item] of (binding?.items ?? []).entries()) {
      add('item/' + i,'第 ' + (i + 1) + ' 项',item.title)
      add('item/' + i + '/target','第 ' + (i + 1) + ' 项去向',item.href)
    }
    function altText(slot:string,label:string,image?:PlacedImage) {
      if (!image) return
      add(slot + '/desk',label + '电脑替代文字',image.alt)
      add(slot + '/tablet',label + '平板替代文字',image.tablet?.alt)
      add(slot + '/phone',label + '手机替代文字',image.phone?.alt)
    }
    if (binding?.image && 'tablet' in binding.image) altText('media','',binding.image)
    for (const side of ['left','right'] as const) {
      const value = binding?.locations?.[side]
      const label = side === 'left' ? '左侧' : '右侧'
      add(side + '/label',label + '名称',value?.title)
      add(side + '/target',label + '去向',value?.action?.href)
      altText(side,label,value?.image)
    }
  }
  return result
}

export function previewDifferences(before:PortalPageProps | null,after:PortalPageProps) {
  const a = before ? values(before) : new Map<string,{label:string;value:string}>()
  const b = values(after)
  return [...new Set([...b.keys(),...a.keys()])].flatMap(key => {
    const old = a.get(key), next = b.get(key)
    return old?.value === next?.value ? [] : [{ label:next?.label ?? old!.label,
      before:old?.value ?? (before ? '未设置' : '尚未公开'), after:next?.value ?? '已移除' }]
  })
}
