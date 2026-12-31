import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { request } from 'node:https'

// Read-only smoke test. Trust the rehearsal root only for these connections.
// Windows DNS, hosts and the operating system trust store stay unchanged.
const ca = await readFile(process.argv[2])
const slugs = ['hyshjt', 'sdrlxc', 'hytcl']
function get(host,path) {
  return new Promise((resolve,reject)=>{
    const req=request({
      hostname:'127.0.0.1', port:443, servername:host, headers:{Host:host},
      path, agent:false, ca, rejectUnauthorized:true, signal:AbortSignal.timeout(20000),
    },response=>{
      const cert=response.socket.getPeerX509Certificate()
      let body=''
      response.setEncoding('utf8')
      response.on('data',part=>{body+=part})
      response.on('error',reject)
      response.on('end',()=>resolve({cert,code:response.statusCode,body,location:response.headers.location}))
    })
    req.on('error',reject)
    req.end()
  })
}
for(const [index,slug] of slugs.entries()){
  const host=slug+'.hy.test'
  const url='/sites/'+slug
  const {cert,code,body}=await get(host,url)
  assert.equal(code,200)
  assert.ok(cert.checkHost(host,{subject:'never'}))
  const title=body.match(/<title>([^<]+)<\/title>/)?.[1]
  assert.ok(title)
  assert.equal((await get(host,'/')).location,'https://'+host+url)
  assert.equal((await get(host,'/sites/'+slugs[(index+1)%slugs.length])).code,404)
  assert.equal((await get(host,'/admin')).code,404)
  assert.equal((await get(host,'/api/ingress')).code,404)
  console.log(host,title,code,'到期',cert.validToDate.toISOString(),'SHA256',cert.fingerprint256)
}
