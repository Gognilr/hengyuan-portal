import type { GroupSection, GroupTemplate } from './group-template'
import type { Locale } from './public-model'

// R14 group-d, Group-Complete-Studio/media.cjs and access.cjs. These are the
// design stills and captions, never an issue ID, publication date or video URL.
function archive(lang:Locale):GroupTemplate {
  const en = lang === 'en'
  const title = en ? 'Journal and film archive' : '期刊与影像'
  const description = en ? 'Explore Hengyuan’s history in print and on film.' :
    '翻阅企业期刊，跟随《恒源24小时》的镜头走进一线岗位。'
  const stills = [
    ['G-M14','00:06','储罐俯瞰','Aerial view of the tanks'],
    ['G-M13','00:14','生产区管廊','Pipe racks'],
    ['G-M17','00:25','清晨的计量作业','Morning measurements'],
    ['G-M16','00:50','动力污水车间','Water treatment workshop'],
    ['G-M12','01:03','运行保障车间钳工段','Maintenance workshop'],
    ['G-M11','01:07','管线旁的安装人员','Installation crew'],
  ]
  const sections:GroupSection[] = [
    {key:'gd13-lead',title,body:description,asset:'G-M13',alt:en ? 'Pipe racks in the production area, from the film 24 Hours at Hengyuan.' :
      '《恒源24小时·驰而不息》中的生产区管廊，2020 年官网影像档案'},
    {key:'gd13-print',title:en ? 'Hengyuan Journal' : '恒源期刊',
      body:en ? 'The Hengyuan journal chronicles the company’s development.' : '《恒源期刊》记录企业发展的不同阶段。'},
    {key:'gd13-film',title:en ? '24 Hours at Hengyuan' : '恒源24小时 · 驰而不息',asset:'G-M14',
      alt:en ? 'Aerial view of the tanks' : '储罐俯瞰',
      body:en ? 'The 2020 short film 24 Hours at Hengyuan follows a day at the plant, from early morning measurements to installation work alongside the pipelines. It runs for two minutes and seven seconds.' :
        '《恒源24小时·驰而不息》全片约 2 分 7 秒。镜头从储罐和管廊转向清晨的计量作业，再到运行保障车间和管线旁的安装人员，记录恒源员工一天中的工作片段。'},
    {key:'gd13-archive',title:en ? 'Film archive' : '影像中心',
      body:en ? 'Explore Hengyuan’s history in print and on film.' : '沿着镜头走过管廊、车间与罐区，回看恒源人的一天。'},
    {key:'gd13-world',title:en ? 'Hengyuan and the World' : '恒源与世界同行',
      body:en ? 'English film　 /　 Approx. 7 min 40 sec' : '英文宣传片　 / 　约 7 分 40 秒'},
    ...stills.map(([asset,body,zh,english],i) => ({key:'gd13-still-'+i,title:en ? english : zh,body,asset,alt:en ? english : zh})),
  ]
  return {scene:en ? 'GD89' : 'GD13',lang,title,description,slug:'journal',eyebrow:'HENGYUAN ARCHIVES',sections}
}

function gallery(lang:Locale):GroupTemplate {
  const en = lang === 'en'
  const title = en ? 'Photo gallery' : '实景相册'
  const port = en ? 'Port Dickson, Malaysia' : '马来西亚 · 波德申'
  const linyi = en ? 'Linyi, Shandong, China' : '中国 · 山东临邑'
  const refinery = {body:port,to:'international/refinery',label:en ? 'Port Dickson Refinery' : '走进波德申炼厂'}
  return {scene:'GD59',lang,slug:'gallery',title,eyebrow:'FIELD NOTES',sections:[
    {key:'gd59-lead',title},
    {key:'gd59-1',title:en ? 'Overseas refining' : '海外炼化',asset:'G-M25',alt:en ? 'Port Dickson Refinery' : '波德申炼厂全景',...refinery},
    {key:'gd59-2',title:en ? 'Advanced carbon materials' : '高端碳材料',body:linyi,asset:'G-M10',alt:en ? 'Linyi Industrial Park' : '山东临邑产业园航拍',
      to:'industries/linyi',label:en ? 'Linyi Industrial Park' : '探访临邑产业园'},
    {key:'gd59-3',title:en ? 'Materials research' : '材料研究',body:linyi,asset:'G-M02',alt:en ? 'Examining samples' : '科研人员观察样品',
      to:'innovation',label:en ? 'Research institute' : '走进研究院'},
    {key:'gd59-4',title:en ? 'At the jetty' : '栈桥作业现场',asset:'G-M26',alt:en ? 'Jetty operations at Port Dickson' : '波德申炼厂栈桥作业现场',...refinery},
  ]}
}

export const journalTemplates = [archive('zh'),archive('en'),gallery('zh'),gallery('en')]
