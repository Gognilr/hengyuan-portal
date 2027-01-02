import { newsDate } from './news'

// R14 / ruilai-d / 93, corp.cjs. This is copy for the editor and the
// isolated design preview. A public timeline always comes from the post.
export const ruilaiDisclosureDraft = {
  slug:'anode-intermediate-eia',
  title:'锂电负极中间体材料项目环评公示',
  publishedAt:'2025-10-21',
  summary:'瑞来新材料（山东）有限公司发布 1 万吨/年锂电负极中间体材料项目环境影响报告书报批前公示。',
  content:[
    '项目公示进程',
    '2025.07.28　首次公告　公布项目概况和公众意见反馈方式。',
    '2025.09.28　征求意见　发布环境影响报告书征求意见稿相关信息。',
    '2025.10.21　报批前公示　公示拟报批的环境影响报告书和公众参与说明。',
    '查阅说明',
    '本页记录项目的环境影响评价公示历程。项目名称中的规模为申报信息。审批结果和建设进度应分别查阅主管部门及建设单位后续公告。',
    '历史公示摘要。报告书及公众参与说明附件待核验，暂不提供下载。',
  ].join('\n'),
}

type Article = {category?:unknown;slug?:unknown;title?:unknown;publishedAt?:unknown}
export function ruilaiDisclosureOrigin(row:Article) {
  return row.category==='disclosure' && row.slug===ruilaiDisclosureDraft.slug &&
    newsDate(row.publishedAt)===newsDate(ruilaiDisclosureDraft.publishedAt)
}

export type DisclosureStep = {date:string;stage:string;description:string}

// Accept the dated paragraphs in the original layout. Keep unstructured or
// amended text as prose rather than guessing stages from dates or deadlines.
export function disclosureCopy(content:string) {
  const lines = content.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
  const steps:DisclosureStep[] = []
  if (lines[0] && !/^\d{4}\.\d{2}\.\d{2}\s/.test(lines[0])) {
    for (const line of lines.slice(1)) {
      const match = line.match(/^(\d{4}\.\d{2}\.\d{2})\s+(\S+)\s+(.+)$/u)
      if (!match) break
      const day = match[1].replaceAll('.','-')
      const date = new Date(day+'T00:00:00Z')
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day) break
      steps.push({date:match[1],stage:match[2],description:match[3]})
    }
  }
  const paragraphs = steps.length ? lines.slice(1+steps.length) : lines
  return {steps,heading:steps.length ? lines[0] : undefined,paragraphs}
}
