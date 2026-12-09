// Copied beside the pinned G0 src only for the synthetic push-era reconstruction.
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const {getPayload}=await import('payload')
const {default:config}=await import(pathToFileURL(path.resolve('src/payload.config.ts')).href)
const p=await getPayload({config})
try {
  const operation=process.argv[2]
  const sites=['backup-alpha','backup-beta']
  if(operation==='read') {
    const a=await p.find({collection:'sites',depth:0,where:{slug:{in:sites}},limit:2})
    const q=await p.find({collection:'inquiries',depth:0,limit:10})
    if(a.totalDocs!==2 || q.totalDocs!==2) throw Error('R1_PREVIOUS_VERSION_ROLLBACK_FAILED')
    console.log('R1_G0_ROLLBACK_OK');process.exitCode=0
  } else if(operation==='create'){
    for(const [i,slug] of sites.entries()) {
      const s=await p.create({collection:'sites',data:{slug,name:slug,shortName:slug,theme:'industrial-blue-dark',
        domain:slug+'.example.invalid',siteStatus:'active',_status:'published'}})
      const file=path.join(process.cwd(),slug+'.pdf')
      const media=await p.create({collection:'media',filePath:file,data:{alt:'synthetic archive '+i}})
      const item=await p.create({collection:'products',locale:'zh',data:{site:s.id,name:'旧资料 '+slug,slug:slug+'-p',
        seriesCode:'TEST',summary:'Synthetic only',_status:'published',tdsFile:media.id,tdsVersion:'LEGACY-DISPLAY-2',
        grades:[{gradeCode:'fixture-grade',gradeTag:'fixture'}]} as any})
      await p.create({collection:'documents',data:{site:s.id,docCode:'D-'+i,category:'tds',title:'Old PDF '+i,file:media.id,
        version:'R-LEGACY',fileSizeLabel:'original label'} as any})
      await p.create({collection:'prices',data:{site:s.id,product:item.id,gradeName:'fixture',price:20+i,currency:'CNY',
        unit:'tonnes',tradeTerm:'FOB',quotedAt:'2025-01-03',validUntil:'2030-01-01'} as any})
      await p.create({collection:'users',data:{email:slug+'@example.invalid',displayName:'Synthetic Editor '+i,
        role:'site_editor',sites:[s.id],password:'FixtureOnly-'+randomBytes(22).toString('hex')} as any})
      await p.create({collection:'inquiries',data:{site:s.id,receiptNo:'',category:'inquiry',status:'new',contactName:'Synthetic '+i,
        phone:'00000000000',message:'Offline test '+i} as any})
    }
    console.log('R1_G0_FIXTURE_CREATED')
  } else throw Error('unknown operation')
} finally { await p.destroy() }
