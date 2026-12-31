import { randomBytes, X509Certificate, createPrivateKey } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import { isIP } from 'node:net'
import { domainToASCII } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { portalPublicOrigin } from '../server/publicOrigin'

export class IngressError extends Error {
  constructor(message:string, readonly status=400) { super(message) }
}
export function reject(message:string, status=400):never { throw new IngressError(message,status) }
export const privateCA=()=>!!process.env.PORTAL_INGRESS_ROOT
export const nonce=()=>randomBytes(16).toString('hex')
export function targets() {
  return (process.env.PORTAL_INGRESS_TARGETS||'').split(',').map(x=>x.trim()).filter(x=>isIP(x))
}

export function hostname(value:unknown) {
  if (typeof value!=='string' || !/^[\p{L}\p{N}\p{M}.-]+$/u.test(value.trim())) reject('请仅填写域名，不含协议、端口或路径。')
  const name=domainToASCII(value.trim().toLowerCase())
  if (name.length>253 || !name.includes('.') || !name.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) ||
      isIP(name) || /\.\d+$/.test(name) || new URL(portalPublicOrigin()).hostname===name) reject('请填写有效且独立的网站域名。')
  if (privateCA() ? !name.endsWith('.test') : /\.(?:test|invalid|localhost|local|internal|example)$/.test(name))
    reject(privateCA()?'隔离环境只允许 .test 测试域名。':'请使用可以公开解析的域名。')
  return name
}

// A random challenge is scoped to a single binding, not an account or display name.
export const challenge=(id:string,host:string)=>({txtName:'_qianyu.'+host,txtValue:'qy-site='+id})
export const resolverUnavailable='DNS 服务器暂时不可用，平台将重试。'
export async function dnsProof(row:{id:string;host:string}):Promise<string|undefined> {
  const dns=new Resolver({timeout:2500,tries:2})
  const addresses=targets()
  if (!addresses.length) return '尚未配置入口 IP。'
  if (process.env.PORTAL_INGRESS_RESOLVER) dns.setServers([process.env.PORTAL_INGRESS_RESOLVER])
  const {txtName,txtValue}=challenge(row.id,row.host)
  const empty=(e:NodeJS.ErrnoException)=>{if(e.code==='ENODATA')return [];throw e}
  try {
    const [txt,v4,v6]=await Promise.all([dns.resolveTxt(txtName),dns.resolve4(row.host).catch(empty),dns.resolve6(row.host).catch(empty)])
    if (!txt.some(parts=>parts.join('')===txtValue)) return 'TXT 内容不匹配，请核对记录和生效时间。'
    const ips=[...v4,...v6]
    if (!ips.length || !ips.every(ip=>addresses.includes(ip))) return '解析结果与入口 IP 不一致，请核对 A 和 AAAA 记录。'
  } catch (e) {
    if(!['ENODATA','ENOTFOUND'].includes((e as NodeJS.ErrnoException).code||''))return resolverUnavailable
    return 'DNS 核验未通过。请确认 TXT 和地址记录均已生效。'
  }
}

// Never put PEM or private keys on a command line, in audit logs or in JSON responses.
export async function certificatePair(host:string,certificate:unknown,privateKey:unknown) {
  if (typeof certificate!=='string'||typeof privateKey!=='string'||certificate.length>100000||privateKey.length>24000)
    reject('请选择 PEM 证书链和私钥。')
  const blocks=certificate.match(/-----BEGIN CERTIFICATE-----[a-zA-Z0-9+/=\s]+-----END CERTIFICATE-----/g)
  if (!blocks?.length || blocks.length>12 || blocks.join('').replace(/\s/g,'')!==certificate.replace(/\s/g,'') ||
     !/^\s*-----BEGIN (RSA |EC )?PRIVATE KEY-----[a-zA-Z0-9+/=\s]+-----END \1PRIVATE KEY-----\s*$/.test(privateKey))
    reject('证书链应只包含 PEM 证书，私钥应为未加密的 PEM 文件。')
  const dir=await mkdtemp(join(tmpdir(),'qy-verify-'))
  try {
    const leaf=new X509Certificate(blocks[0])
    const key=createPrivateKey(privateKey)
    if(leaf.ca || !leaf.checkPrivateKey(key)) reject('证书与私钥不匹配，或证书不是服务器证书。')
    const cert=join(dir,'leaf.crt')
    await writeFile(cert,blocks[0],{mode:0o600})
    const args=['verify','-purpose','sslserver','-auth_level','2',isIP(host)?'-verify_ip':'-verify_hostname',host]
    if (process.env.PORTAL_INGRESS_ROOT) args.push('-CAfile',process.env.PORTAL_INGRESS_ROOT)
    if (blocks.length>1) {
      const chain=join(dir,'chain.crt')
      await writeFile(chain,blocks.slice(1).join('\n'),{mode:0o600})
      args.push('-untrusted',chain)
    }
    await promisify(execFile)('openssl',[...args,cert],{timeout:6000,windowsHide:true})
    return {certificate:blocks.join('\n')+'\n',privateKey:key.export({format:'pem',type:'pkcs8'}).toString(),
      fingerprint:leaf.fingerprint256,expiresAt:new Date(leaf.validTo).toISOString()}
  } catch(e) {
    if (e instanceof IngressError) throw e
    reject('证书校验失败。请核对域名、有效期、用途、信任链、私钥及验证服务。')
  } finally { await rm(dir,{recursive:true,force:true}) }
}
