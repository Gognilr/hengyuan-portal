import type { TechnicalDraft, TechnicalText } from './technical-contract'
import { parseTechnicalValue } from './technical-values'

// R14 CD13/14/15/16/70, QY04-D3-r03. The document date, standard edition,
// commercial grades and batch results are not present in this source.
const source = '恒源碳材 · R14 CD13、16、70 · https://www.hytcl.cn/jiance/'
const rows = [
  ['density','真密度','True density','g/cm³','GB/T 24203','≥ 2.13','≥ 2.14'],
  ['sulphur','硫含量','Sulphur','wt%','GB/T 24526','≤ 0.35','≤ 0.35'],
  ['nitrogen','氮含量','Nitrogen','wt%','GB/T 19227','≤ 0.40','≤ 0.15'],
  ['volatile','挥发分','Volatile matter','wt%','YB/T 5189','≤ 0.30','≤ 0.30'],
  ['ash','灰分','Ash','wt%','GB/T 1429','≤ 0.04','≤ 0.04'],
  ['water','干燥基水分','Moisture on a dry basis','wt%','GB/T 2001','≤ 0.10','≤ 0.10'],
  ['expansion','热膨胀系数','Coefficient of thermal expansion','10⁻⁶/℃','GB/T 3074.4','≤ 0.86','≤ 0.86','室温至 600 ℃','Room temperature to 600 ℃'],
  ['tappedDensity','振实密度','Tapped density','g/cm³','GB/T 21354','≤ 0.95','≤ 0.95','1–2 mm','1–2 mm'],
  ['strength','颗粒强度系数','Particle strength coefficient','%','T/ZGTS 002','≥ 30','≥ 32','113 kN · 10 min','113 kN · 10 min'],
  ['resistivity','粉末电阻率','Powder resistivity','μΩ·m','GB/T 24521','500–600','500–600'],
]
// R14 collection/carbon/docs/图片索引.csv. Only match the exact archive
// original in the site's own image library. No inference from filenames.
export const carbonSamplePhotos = new Map([
  ['15','9e9e0b08169da77fbaf0b07a851c0a28f046e4fa9f787a6f562b9b221e323b11'],
  ['13','12d9e82afaace2dae6cd13db67f73acc4547402ed66f2104c8a2f14290ee6f80'],
  ['11','06cf5ea27c5967793d824d47cdb3fe56e080fe4186b16731dff77178da3a4a26'],
  // Original /SALE/PRODUCT/zzj2/ list pairs 12.html and 20250425023154244.jpg.
  ['12','a75817a10e609c81b434e208ece0b2db4faa6ee86784661705a0a2991dac5178'],
  ['10','2322c5907d9a0b733bf8ef915bac77095df957f5da3baba9229bf635667e7da6'],
])
export function carbonReference(applications:{id:string;label:TechnicalText}[],english:boolean,
  photos?:Map<string,{id:number;revision:number}>):TechnicalDraft|undefined {
  const text = (zh='',en='') => ({zh,en:english ? en : ''})
  const match = (name:string) => {
    const found = applications.filter(row=>row.label.zh===name)
    return found.length===1 ? found[0].id : undefined
  }
  const electrode = match('电极用'), nipple = match('接头用')
  if (!electrode || !nipple || electrode===nipple) return
  const columns = [electrode,nipple].map(target=>({id:target,kind:'application' as const,target}))
  const methods = rows.map(([id,,,,code,,,zh,en])=>({
    id:'r14-'+id,code,version:'',scope:text(),condition:text(zh,en),specimen:text(),source,conflict:false,
  }))
  // Original catalogue labels, not a grade, test specimen size or batch.
  const samples = [
    ['15','接头焦','Nipple coke','','',''],
    ['13','煅前电极焦','Green electrode coke','煅前','Before calcination',''],
    ['12','煅后电极焦','Calcined electrode coke','煅后','After calcination','1-11.2'],
    ['11','煅后电极焦','Calcined electrode coke','煅后','After calcination','0-1'],
    ['10','煅后电极焦','Calcined electrode coke','煅后','After calcination','＞11.2'],
  ].map(([key,zh,en,processing,processEn,particleSize])=>{
    const photo = photos?.get(key)
    return {id:'r14-zzj2-'+key,name:text(zh,en),processing:text(processing,processEn),particleSize,batch:'',
      source:'R14 · 原目录「针状焦（熟焦）」 · https://www.hytcl.cn/2025/zzj2_0425/'+key+'.html',
      sheetId:'r14-needle-coke',columnId:key==='15' ? nipple : electrode,
      image:photo?.id ?? null,imageRevision:photo?.revision ?? null}
  })
  return {methods,samples,references:[],sheets:[{
    id:'r14-needle-coke',title:text('针状焦指标对比','Needle coke comparison'),
    version:'R14',source,active:false,columns,
    rows:rows.map(([id,zh,en,unit,,body,joint])=>({
      id,name:text(zh,en),summary:['density','nitrogen','strength'].includes(id),
      cells:columns.map(({id:columnId})=>({
        ...parseTechnicalValue(columnId===electrode ? body : joint,unit)!,
        columnId,unit,methodId:'r14-'+id,missingReason:'',pending:id==='tappedDensity',
      })),
    })),
  }]}
}
