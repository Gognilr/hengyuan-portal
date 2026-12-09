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
 b=w.chromium.launch(executable_path=os.getenv('X1_CHROMIUM') or None,args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
 c=b.new_context(viewport={'width':1440,'height':900})
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
 login=c.request.post(base+'/api/users/login',data={'email':'desk-x1@example.invalid','password':pw},timeout=180000)
 assert login.ok,login.status
 p=c.new_page();p.set_default_navigation_timeout(180000);p.set_default_timeout(30000)
 assert p.goto(base+'/admin',wait_until='domcontentloaded').status==200
 widget=p.locator('.hy-kpi-card').filter(has_text='未闭环线索总数')
 expect(widget.locator('.hy-kpi-value')).to_have_text('1',timeout=30000)
 expect(p.locator('.hy-table')).to_contain_text('最早一张待办')
 expect(p.locator('.hy-table')).not_to_contain_text('已办结合成记录')
 # Use the actual anchor; verify Payload's own paginated list, not a reconstruction.
 widget.get_by_role('link').click();expect(p.get_by_text('最早一张待办',exact=True)).to_be_visible(timeout=45000)
 expect(p.get_by_text('已办结合成记录',exact=True)).to_have_count(0)
 print('PASS real Payload business dashboard: oldest of 51 = 1, row visible; same drilldown excludes newer resolved work.',flush=True)
 # No raw receipt tokens in screenshots/logs.
 b.close()
