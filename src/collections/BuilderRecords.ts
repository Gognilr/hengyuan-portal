import type { CollectionConfig, Field } from 'payload'

// Schema registration only. The service operates on these rows in the same SQLite
// session as the corresponding Payload document; there is no public CRUD endpoint.
function record(slug: string, fields: Field[]): CollectionConfig {
  const deny = () => false
  return {
    slug, fields, timestamps: false, lockDocuments: false, graphQL: false,
    admin: { hidden: true }, endpoints: false,
    access: { admin: deny, create: deny, read: deny, update: deny, delete: deny },
  }
}
const text = (name: string, required = true): Field => ({ name, type: 'text', required })
const key = (name: string): Field => ({ name, type: 'text', required: true, unique: true })
const revision = (name: string): Field => ({ name, type: 'number', min: 1 })
export const BuilderRecords = [
  record('builder-requests', [
    key('actorRequest'), text('actorId'), text('requestId'), text('operation'), text('inputHash'),
    text('state'), text('siteId', false), text('step'), text('resultIds', false), text('changedAt'),
  ]),
  record('route-claims', [
    text('siteId'), text('path'), text('kind'), text('ownerKey'), key('normalizedKey'),
  ]),
  record('builder-revisions', [
    key('objectKey'), text('kind'), text('objectId'), { name: 'revision', type: 'number', required: true, min: 1 },
    text('stamp'),
  ]),
  record('account-policies', [key('userKey'), text('policy')]),
  // Company names are display values. Membership is neither a directory
  // grouping nor a grant, and stays out of site content versions.
  record('site-enterprises', [text('name')]),
  record('site-ownerships', [key('siteKey'), text('enterpriseKey', false), text('resumeState', false),
    text('brandPack', false)]),
  // Editorial guidance and unverified domain requests never enter public site versions.
  record('site-preferences', [key('siteKey'), text('terms'), text('requestedDomain', false)]),
  record('site-intents', [
    key('actorRequest'), text('grantsHash'), text('inputHash'), text('expiresAt'), text('proposal'),
  ]),
  record('image-checks', [
    key('digest'), text('actorId'), text('siteId'), { name:'checkedAt', type:'number', required:true, min:1 },
  ]),
  record('release-rules', [key('scopeKey'), text('content'), revision('version')]),
  {
    ...record('release-changes', [
      text('siteId'), text('basis'), text('state'), text('snapshot'), revision('version'), text('changedAt'),
    ]),
    indexes:[{fields:['siteId','basis']},{fields:['siteId','state']}],
  },
  record('release-checks', [
    key('digest'), text('binding'), text('siteId'), text('actorId'), revision('expiresAt'),
  ]),
  record('release-authors', [key('versionKey'), text('siteId'), text('objectId'), text('actorId'), text('stamp')]),
  {
    ...record('release-schedules', [
      text('siteId'), text('actorId'), text('scope'), text('objectId'), text('state'), text('runAt'),
      text('expiresAt',false), text('source'), text('seal'), text('eventId'), text('publicationEventId',false),
      text('message',false), text('changedAt'), {name:'version',type:'number',required:true,min:1},
    ]),
    indexes:[{fields:['siteId','scope','objectId']},{fields:['state','runAt']},{fields:['state','expiresAt']}],
  },
  record('news-records', [key('recordKey'), text('siteId'), text('content'),
    { name:'version',type:'number',required:true,min:1 }]),
  record('workbench-marks', [
    key('markKey'), { name: 'actorId', type: 'text', required: true, index: true }, text('siteId'), text('value'),
    text('changedAt'), text('requestId'), { name: 'version', type: 'number', required: true, min: 1 },
  ]),
  record('site-channels', [
    key('channelKey'), text('siteId'), text('kind'), text('ownerKey'), text('content'),
    { name: 'version', type: 'number', required: true, min: 1 },
  ]),
  record('site-footage', [
    key('footageKey'), text('siteId'), text('locale'), text('content'),
    { name:'version', type:'number', required:true, min:1 },
  ]),
  record('site-enterprise-records', [
    text('siteId'), text('locale'), text('kind'), text('content'),
    { name:'version', type:'number', required:true, min:1 },
  ]),
  record('site-sharing', [
    text('siteId'), text('targetId'), text('kind'), text('content'),
    { name:'version', type:'number', required:true, min:1 },
  ]),
  record('substances', [
    text('siteId'), text('ownerKey'), text('content'),
    { name:'version', type:'number', required:true, min:1 },
  ]),
  {
    ...record('site-supply-evidence', [
      text('siteId'), text('productId'), text('formKey'), text('content'),
      { name:'version', type:'number', required:true, min:1 },
    ]),
    indexes:[{ fields:['siteId','productId','formKey','version'] }],
  },
  record('intake-rules', [
    key('scopeKey'), text('content'), { name:'version',type:'number',required:true,min:1 },
  ]),
  {
    ...record('intake-cases', [
      { name:'siteId',type:'number',required:true }, text('kind'),
      { name:'recordId',type:'number',required:true }, revision('formId'), revision('recipientId'),
      text('requestKey',false), text('inputHash',false), text('snapshot'),
      text('expiresAt',false), text('clearedAt',false), text('notification'),
      { name:'attempts',type:'number',required:true }, text('notifiedAt',false),
      { name:'assignedTo',type:'number' }, revision('claimedBy'), text('claimedAt',false),
      text('state',false), text('notes',false), { name:'version',type:'number',required:true,min:1 },
    ]),
    indexes:[
      { fields:['kind','recordId'], unique:true },
      { fields:['siteId','requestKey'], unique:true },
      { fields:['siteId','clearedAt','expiresAt'] },
    ],
  },
  {
    ...record('intake-attempts', [
      { name:'caseId',type:'number',required:true }, { name:'attempt',type:'number',required:true },
      text('at'), text('outcome'), text('reason'),
    ]),
    indexes:[{ fields:['caseId','attempt'], unique:true }],
  },
  // Never populate these bytes through media, page versions or the desk's list projection.
  record('intake-files', [
    { name:'caseId', type:'number', required:true, min:1, unique:true },
    text('digest'), text('content'),
  ]),
  record('certificate-drafts', [
    { name:'siteId', type:'number', required:true, min:1 },
    { name:'certificateId', type:'number', required:true, min:1, unique:true }, text('content'),
  ]),
  record('builder-events', [
    text('actorId'), text('siteId'), text('action'), text('objectKind'), text('objectId'),
    revision('fromRev'), revision('toRev'), text('time'), text('details', false), text('outcome'), text('requestId'),
  ]),
]
