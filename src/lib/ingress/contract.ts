export type GatewayStatus = {
  id: string
  generation: string
  ready: boolean
  live: boolean
  error?: string
  fingerprint?: string
  expiresAt?: string
  issuer?: string
  renewals?: number
  renewedAt?: string
  nextRenewal?: string
}

export type BindingView = {
  inspection?: {issuer:string;expiresAt:string;fingerprint:string;at:string}
  id: string
  host: string
  txtName: string
  txtValue: string
  verifiedAt?: string
  dnsError?: string
  mode?: 'managed' | 'upload'
  renew: boolean
  deployed: boolean
  route: 'pending' | 'primary' | 'alias'
  status?: GatewayStatus
  uploaded?: {fingerprint: string; expiresAt: string}
}

export type IngressView = {
  services?: {node:string;platform:string;payload:string;next:string;storage:string;availableBytes:number|null;mailConfigured:boolean}
  actorId: string
  sessionScope: string
  role: string
  siteId?: number
  version: string
  enabled: boolean
  gatewayOnline: boolean
  privateCA: boolean
  targets: string[]
  permissions: {
    superAdmin: boolean
    read: boolean
    configure: boolean
    domain: boolean
    certificate: boolean
    deploy: boolean
    switchTraffic: boolean
  }
  shared: {origin: string; issuer?: string; expiresAt?: string; fingerprint?: string; error?: string; canReplace: boolean; defaultFingerprint?:string}
  bindings: BindingView[]
  events: {at: string; actor: string; action: string; host: string; siteId?: number}[]
  tasks: {siteId: number; host: string; renew: boolean; status?: GatewayStatus}[]
}
