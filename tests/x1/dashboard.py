"""Real Payload business queue with 51 inquiries and three hidden historical originals."""
import json,sys,os,re
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from playwright.sync_api import sync_playwright,expect,TimeoutError as PlaywrightTimeoutError
base,fixture,out=sys.argv[1:4]
assert urlsplit(base).scheme=='http' and urlsplit(base).hostname in {'127.0.0.1','localhost'}
fixture=Path(fixture);assert re.fullmatch('hy-x1-[a-zA-Z0-9_-]+',fixture.name)
secret=json.loads((fixture/'session.json').read_text())
pw=secret['password']
# These 51 pre-channel inquiries belong to the site's native pending-work list.
inbox=base+'/admin?inboxSite='+str(secret['siteId'])+'#inbox'
oldest=str(secret['oldestId'])
claim_url=base+'/api/inquiries/'+oldest+'/claim'
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('X1_CHROMIUM') or None,args=['--no-sandbox','--no-zygote','--disable-gpu','--disable-dev-shm-usage'])
 c=b.new_context(viewport={'width':1440,'height':900})
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
 login=c.request.post(base+'/api/users/login',data={'email':'desk-x1@example.invalid','password':pw},timeout=180000)
 assert login.ok,login.status
 p=c.new_page();p.on('crash',lambda _:print('X1_BROWSER_CRASH: admin',flush=True));p.on('pageerror',lambda e:print('X1_PAGE_ERROR:',re.sub(r'[A-Za-z0-9_+=/-]{20,}','[ref]',str(e)[:270]),flush=True));p.set_default_navigation_timeout(180000);p.set_default_timeout(30000)
 assert p.goto(inbox,wait_until='networkidle').status==200
 widget=p.locator('.hy-kpi-card').filter(has=p.locator('.hy-kpi-label',has_text=re.compile(r'^碳材验收站 未闭环线索$')))
 expect(widget).to_have_count(1)
 expect(widget.locator('.hy-kpi-value')).to_have_text('1',timeout=30000)
 expect(widget.locator('.hy-kpi-meta')).to_have_text(re.compile(r'^查看未闭环明细\s*商务询价 1$'))
 expect(p.locator('a[href*="studioAction=complaint"],a[href*="studioAction=report"]')).to_have_count(0)
 expect(p.locator('#inbox')).not_to_contain_text('旧件合成联系人')
 expect(p.locator('#inbox')).not_to_contain_text('未归类历史合成件')
 expect(p.locator('.hy-table')).to_contain_text('最早一张待办')
 expect(p.get_by_text('最早一张待办',exact=True)).to_be_visible(timeout=45000)
 expect(p.locator('.hy-table')).not_to_contain_text('已办结合成记录')
 expect(p.locator('#inbox .hy-table tbody tr')).to_have_count(1)
 expect(p.locator('#inbox .hy-table tbody tr a.hy-row-link')).to_have_attribute('href','/admin/collections/inquiries/'+oldest)
 assert len(set(secret['legacyIds']))==3 and secret['oldestId'] not in secret['legacyIds']
 # Use the actual anchor; verify Payload's own paginated list, not a reconstruction.
 detail=widget.get_by_role('link',name='查看未闭环明细',exact=True);href=detail.get_attribute('href')
 assert href.startswith('/admin/collections/inquiries?')
 assert parse_qs(urlsplit(href).query)=={'where[site][equals]':[str(secret['siteId'])],
   'where[status][in][0]':['new'],'where[status][in][1]':['processing']}
 detail.click();p.wait_for_url('**/admin/collections/inquiries?*',timeout=60000,wait_until='networkidle')
 print('X1 real filtered admin route:',urlsplit(p.url).path,flush=True)
 # The default list omits contactName. Match the actual record link and read
 # the name on its authorized detail, keeping private columns off the list.
 rows=p.locator('table tbody tr:has(a[href^="/admin/collections/inquiries/"])')
 expect(rows).to_have_count(1,timeout=45000)
 linked=rows.locator('a[href^="/admin/collections/inquiries/"]').first
 expect(linked).to_be_visible()
 linked_path=urlsplit(linked.get_attribute('href')).path
 assert linked_path=='/admin/collections/inquiries/'+oldest
 print('X1 list=', p.evaluate("""path=>({tables:document.querySelectorAll('table').length, rows:document.querySelectorAll('tbody tr').length,heads:[...document.querySelectorAll('th')].map(t=>t.textContent.trim().slice(0,24)), hasOldest:[...document.querySelectorAll('tbody a')].some(a=>a.pathname===path), crashed:document.body.textContent.includes('Application error')})""",linked_path),flush=True)
 expect(p.get_by_text('最早一张待办',exact=True)).to_have_count(0)
 expect(p.get_by_text('已办结合成记录',exact=True)).to_have_count(0)
 linked.click()
 p.wait_for_url(lambda url:urlsplit(url).path=='/admin/collections/inquiries/'+oldest,timeout=60000,wait_until='networkidle')
 name=p.locator('#field-contactName')
 expect(name).to_be_visible(timeout=45000);expect(name).to_have_value('最早一张待办')
 expect(name).not_to_have_value('已办结合成记录')
 print('PASS real Payload business dashboard: oldest of 51 = 1, row visible; same drilldown excludes newer resolved work.',flush=True)
 if os.getenv('X1_VERIFY_CLAIM')=='1':
  # Open independent sessions before either acts; both see the same original pending item.
  other=b.new_context()
  other.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
  assert other.request.post(base+'/api/users/login',data={'email':'peer-x1@example.invalid','password':pw},timeout=120000).ok
  peer=other.new_page();peer.set_default_navigation_timeout(180000)
  assert other.request.get(base+'/api/users/me').json()['user']['id']==secret['peerId']!=secret['deskId']
  # Clone the peer's unread conflict before router.refresh(), leaving the original fetch promise intact.
  peer.add_init_script("""(() => {
    const target = %s, original = window.fetch;
    if (window !== window.top || location.origin !== new URL(target).origin) return;
    window.fetch = function(input, init) {
      const pending = original.apply(this, arguments);
      if ((init?.method ?? input?.method) === 'POST' &&
          new URL(input instanceof Request ? input.url : input, location.href).href === target) {
        pending.then(async response => {
          if (response.url === target && response.status === 409)
            window.__x1ClaimConflict = {body: await response.clone().json()};
        }).catch(() => { window.__x1ClaimConflict = {error: true}; });
      }
      return pending;
    };
  })()""" % json.dumps(claim_url))
  assert peer.goto(inbox,wait_until='networkidle').status==200
  peer_row=peer.locator('#inbox .hy-table tbody tr').filter(has_text='最早一张待办')
  expect(peer_row.locator('a.hy-row-link')).to_have_attribute('href','/admin/collections/inquiries/'+oldest)
  peer_claim=peer_row.get_by_role('button',name='认领',exact=True);expect(peer_claim).to_be_visible()
  assert p.goto(inbox,wait_until='networkidle').status==200
  with p.expect_response(lambda r:r.url==claim_url and r.request.method=='POST') as received: p.locator('#inbox .hy-table').get_by_role('button',name='认领',exact=True).click()
  response=received.value;result=response.json();assert response.status==200,(response.status,result.get('code')); assert result['ok'] and result['status']=='processing' and result['claimedAt']
  assert result['claimedBy']==result['assignedTo']==secret['deskId'] and result['replayed'] is False
  with peer.expect_response(lambda r:r.url==claim_url and r.request.method=='POST') as rejected: peer_claim.click()
  assert rejected.value.status==409
  try:
   conflict=peer.wait_for_function('() => window.__x1ClaimConflict',timeout=10000).json_value()
  except PlaywrightTimeoutError as exc:
   raise AssertionError('X1 peer claim: timed out waiting for the 409 JSON body') from exc
  assert 'body' in conflict,'X1 peer claim: could not read the 409 JSON body'
  assert conflict['body']=={'ok':False,'code':'NOT_CLAIMABLE'}
  record_id=urlsplit(response.url).path.rstrip('/').split('/')[-2]
  row=c.request.get(base+'/api/inquiries/'+record_id+'?depth=0').json()
  assert str(row['id'])==record_id==oldest and row['assignedTo']==secret['deskId']
  assert row['status']=='processing' and row['claimedAt']==result['claimedAt'] and row['claimedBy']==result['claimedBy']
  assert c.request.get(base+'/api/users/me').json()['user']['id']==result['claimedBy']
  other.close();print('PASS first actual operator owns persisted claim; stale second operator cannot replace them.',flush=True)
 # No raw receipt tokens in screenshots/logs.
 b.close()
