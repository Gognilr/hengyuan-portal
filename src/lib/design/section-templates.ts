import type {GroupTemplate,GroupSection} from './group-template'
import type {EditorialMode} from './showcase'

// Structural templates only. No tenant data or implicit record IDs.
const plans:[string,string,Array<[EditorialMode,string,number?]>,string?][]=[
  ['matrix','用途对比表',[['matrix','检测指标对比']]],
  ['profile','企业介绍',[['overview','企业介绍'],['prose','主要业务'],['timeline','发展历程',3],['related','相关栏目',2]]],
  ['culture','企业文化',[['values','企业文化',3],['related','相关栏目',2]]],
  ['factory','实景和装置',[['album','生产基地',3],['capacities','主要装置'],['related','相关栏目',2]]],
  ['process','流程图解',[['sequence','生产工艺',3],['prose','技术说明']]],
  ['research','研发专题',[['chapter','技术研发'],['disclosure','研发内容',3],['prose','研发合作']]],
  ['environment','绿色发展',[['impactStory','绿色发展'],['measurements','指标'],['prose','项目介绍'],['storyLinks','相关报道',2]],'news'],
  ['services','业务导航',[['routes','业务合作',3],['departments','业务联系']]],
  ['notice','公示公告',[['banner','公示公告'],['notices','企业公告']],'procurement'],
  ['supply','采购公告',[['banner','采购公告'],['tenders','采购招投标']],'procurement'],
  ['employment','人才招聘',[['banner','人才招聘'],['hiring','招聘信息'],['chapter','人才培养']],'careers'],
  ['contacts','联系方式',[['location','联系我们'],['departments','业务联系']]],
  ['message','交流合作',[['message','交流合作']]],
  ['text','题图与正文',[['banner','栏目名称'],['prose','详细内容']]],
]
export function sectionTemplates(title:string,modules:readonly string[],role:string):GroupTemplate[] {
  return plans.flatMap(([name,label,rows,needs])=>{
    if(needs&&!modules.includes(needs)||name==='message'&&role!=='contact')return []
    const sections:GroupSection[]=[]
    for(const [kind,heading,count=0] of rows){
      const key='section-'+kind.toLowerCase()
      sections.push({key,title:sections.length?heading:title||heading,showcase:{kind}})
      for(let n=1;n<=count;n++)sections.push({key:key+'-'+n,title:heading+' '+n,showcase:{kind:'item',parent:key}})
    }
    return [{slug:'',scene:'section-'+name,title:label,lang:'zh' as const,sections}]
  })
}
