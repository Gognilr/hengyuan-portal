import { isDeepStrictEqual } from 'node:util'
import { hasAsciiControl } from '../ascii-controls'
import { editableType } from '../design/registry'
import { record as group } from '../design/text'
import { fail, record, type Language, type Obj } from './command-utils'
import { editionOptions } from './edition-catalog'
import { slotsOf } from './image-slots'
import { summaryText } from './publication-fields'
import type { RedesignChoice, RedesignField } from './redesign-contract'

type Slot = {field:RedesignField; set:(value:string)=>void}
const records = (value:unknown):Obj[] => Array.isArray(value) ? value.map(record) : []
const stable = (value:unknown):value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value)
export function cleanInput(value:unknown,limit:number) {
  if (typeof value !== 'string' || !value.trim() || Array.from(value).length>limit ||
      hasAsciiControl(value) || /[\p{Cs}\p{Bidi_Control}]/u.test(value) || summaryText(value) !== value) fail('FORMAT')
  return value
}

export function newValue(field:RedesignField,input:unknown) {
  if (!field.choices) return cleanInput(input,field.limit ?? 120)
  return field.choices.find(option=>option.value===input)?.value ?? fail('FORMAT')
}

// Addresses are rebuilt from the live typed rows, never traversed from a
// client-supplied path. Moved sections keep their identity; replacements do not.
export function redesignSlots(doc:Obj,key:string,locales:Language[],localized?:Language) {
  const slots = new Map<string,Slot>()
  function add(field:RedesignField,set:Slot['set']) {
    if (slots.has(field.key)) fail('INVALID_PLAN','/scope','原版有重复字段，请先核对页面或导航。')
    slots.set(field.key,{field,set})
  }
  function texts(row:Obj,prefix:string,name:string,label:string,limit:number) {
    for (const lang of locales) {
      if (localized && localized!==lang) continue
      const value = localized ? row[name] : group(row[name])?.[lang]
      if (value!=null && (typeof value!=='string' || summaryText(value)!==value)) continue
      add({key:prefix+'/'+lang+'/'+name,label:(lang==='zh'?'中文':'英文')+' · '+label,
        value:typeof value==='string'?value:'',limit},next=>{
        row[name] = localized ? next : {...group(row[name]),[lang]:next}
      })
    }
  }
  function choice(row:Obj,prefix:string,name:string,label:string,options?:RedesignChoice[]) {
    const value = row[name]
    if (typeof value==='string' && options && options.length>1 && options.some(o=>o.value===value)) {
      add({key:prefix+'/'+name,label,value,choices:options},next=>{ row[name]=next })
    }
  }
  if (key.startsWith('site/')) {
    function menu(rows:Obj[],parent:string) {
      for (const [i,row] of rows.entries()) {
        if (!stable(row.id)) continue
        const path = key+'/navigation/'+row.id
        const position = parent+(i+1)
        texts(row,path,'label','菜单 '+position+' 名称',24)
        add({key:path+'/hidden',label:'菜单 '+position+' 显示',value:row.hidden?'hidden':'visible',
          choices:[{value:'visible',label:'显示'},{value:'hidden',label:'隐藏'}]},next=>{ row.hidden=next==='hidden' })
        if (!parent) menu(records(row.children),position+'.')
      }
    }
    menu(records(doc.navigation),'')
    return slots
  }
  texts(doc,key,'title','页面标题',120)
  const template = editionOptions.find(option=>option.kind==='template' && option.subject===doc.pageRole)
  choice(doc,key,'leadMode','首屏布局',template?.values)
  for (const [i,row] of records(doc.layout).entries()) {
    if (!editableType(row.blockType) || !stable(row.blockKey) || !stable(row.id)) continue
    const path = key+'/layout/'+row.id+'/'+row.blockKey+'/'+row.blockType
    const label = '第 '+(i+1)+' 区段'
    if (row.blockType!=='mediaFigure') texts(row,path,'title',label+'标题',
      row.blockType==='contentList'||row.blockType==='contactInfo'?80:120)
    const options = editionOptions.find(option=>option.kind==='component' && option.subject===row.blockType)
    const variants = options?.values.filter(option=>isDeepStrictEqual(slotsOf(row),slotsOf({...row,variant:option.value})))
    choice(row,path,'variant',label+'版式',variants)
  }
  return slots
}
