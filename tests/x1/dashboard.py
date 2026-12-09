"""Business-role, real Payload admin queue. Start with the unmodified 51-record X1 fixture."""
import json,sys,os,re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
base,fixture,out=sys.argv[1:4]
assert urlsplit(base).scheme=='http' and urlsplit(base).hostname in {'127.0.0.1','localhost'}
fixture=Path(fixture);assert re.fullmatch('hy-x1-[a-zA-Z0-9_-]+',fixture.name)
pw=json.loads((fixture/'session.json').read_text())['password']
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.getenv('X1_CHROMIUM') or None,args=['--no-sandbox','--no-zygote','--disable-gpu','--disable-dev-shm-usage'])
 c=b.new_context(viewport={'width':1440,'height':900})
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
 login=c.request.post(base+'/api/users/login',data={'email':'desk-x1@example.invalid','password':pw},timeout=180000)
 assert login.ok,login.status
 p=c.new_page();p.on('crash',lambda _:print('X1_BROWSER_CRASH: admin',flush=True));p.on('pageerror',lambda e:print('X1_PAGE_ERROR:',re.sub(r'[A-Za-z0-9_+=/-]{20,}','[ref]',str(e)[:270]),flush=True));p.set_default_navigation_timeout(180000);p.set_default_timeout(30000)
 assert p.goto(base+'/admin',wait_until='networkidle').status==200
 widget=p.locator('.hy-kpi-card').filter(has_text='未闭环线索总数')
 expect(widget.locator('.hy-kpi-value')).to_have_text('1',timeout=30000)
 expect(p.locator('.hy-table')).to_contain_text('最早一张待办')
 expect(p.locator('.hy-table')).not_to_contain_text('已办结合成记录')
 # Use the actual anchor; verify Payload's own paginated list, not a reconstruction.
 detail=widget.get_by_role('link');assert detail.get_attribute('href').startswith('/admin/collections/inquiries?')
 detail.click();p.wait_for_url('**/admin/collections/inquiries?*',timeout=60000,wait_until='networkidle')
 print('X1 real filtered admin route:',urlsplit(p.url).path,flush=True)
 print('X1 list=', p.evaluate("""()=>({tables:document.querySelectorAll('table').length, rows:document.querySelectorAll('tbody tr').length,heads:[...document.querySelectorAll('th')].map(t=>t.textContent.trim().slice(0,24)), hasOldest:document.body.textContent.includes('最早一张待办'), crashed:document.body.textContent.includes('Application error')})"""),flush=True)
 expect(p.get_by_text('最早一张待办',exact=True)).to_be_visible(timeout=45000)
 expect(p.get_by_text('已办结合成记录',exact=True)).to_have_count(0)
 print('PASS real Payload business dashboard: oldest of 51 = 1, row visible; same drilldown excludes newer resolved work.',flush=True)
 if os.getenv('X1_VERIFY_CLAIM')=='1':
  # Open independent sessions before either acts; both see the same original pending item.
  other=b.new_context()
  other.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
  assert other.request.post(base+'/api/users/login',data={'email':'peer-x1@example.invalid','password':pw},timeout=120000).ok
  peer=other.new_page();peer.set_default_navigation_timeout(180000)
  peer.goto(base+'/admin',wait_until='networkidle');peer_claim=peer.locator('.hy-table').get_by_role('button',name='认领',exact=True);expect(peer_claim).to_be_visible()
  p.goto(base+'/admin',wait_until='networkidle')
  with p.expect_response(lambda r:r.url.endswith('/claim') and r.request.method=='POST') as received: p.locator('.hy-table').get_by_role('button',name='认领',exact=True).click()
  response=received.value;result=response.json();assert response.status==200,(response.status,result.get('code')); assert result['ok'] and result['status']=='processing' and result['claimedAt']
  with peer.expect_response(lambda r:r.url.endswith('/claim') and r.request.method=='POST') as rejected: peer_claim.click()
  assert rejected.value.status==409
  record_id=urlsplit(response.url).path.rstrip('/').split('/')[-2]
  row=c.request.get(base+'/api/inquiries/'+record_id+'?depth=0').json()
  assert row['status']=='processing' and row['claimedAt']==result['claimedAt'] and row['claimedBy']==result['claimedBy']
  assert c.request.get(base+'/api/users/me').json()['user']['id']==result['claimedBy']
  other.close();print('PASS first actual operator owns persisted claim; stale second operator cannot replace them.',flush=True)
 # No raw receipt tokens in screenshots/logs.
 b.close()
