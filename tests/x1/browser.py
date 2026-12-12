"""Isolated Playwright runner. Pass loopback base URL, new X1 fixture dir and output dir.
Records synthetic screenshots only on request; never logs or displays the receipt credential.
Prereqs: Playwright Python, Chromium (X1_CHROMIUM optional), running Next with tests/x1/fixture.ts.
"""
import os,sys,json,hashlib,re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
expect.set_options(timeout=45000)
base,fixture,out=sys.argv[1:4];parts=urlsplit(base)
assert parts.scheme=='http' and parts.hostname in {'127.0.0.1','localhost'} and not parts.username and not parts.password
fixture=Path(fixture); assert re.fullmatch('hy-x1-[a-zA-Z0-9_-]+',fixture.name)
secret=json.loads((fixture/'session.json').read_text());out=Path(out);out.mkdir(exist_ok=True)
proof={}
def record(k,v=True): proof[k]=v; print('PASS',k,flush=True)
def boot(c):
 c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort())
 p=c.new_page();p.on('pageerror',lambda e:print('BROWSER_ERROR',str(e)[:200],flush=True));p.on('response',lambda r:print('BROWSER_ASSET',r.status,urlsplit(r.url).path,flush=True) if r.status>=400 and r.request.resource_type=='script' else None);p.set_default_timeout(30000);p.set_default_navigation_timeout(180000);return p
def snap(p,name,mask=None):
 if os.getenv('X1_SCREENSHOTS')=='1': p.screenshot(path=str(out/(name+'.png')),full_page=True,animations='disabled',mask=mask or [],timeout=40000)
def no_wide(p):
 assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),p.evaluate("""() => ({width:innerWidth,scroll:document.documentElement.scrollWidth,elements:[...document.body.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('nextjs-portal')).slice(0,16).map(e=>[e.tagName,e.className?.baseVal||String(e.className).slice(0,52),Math.round(e.getBoundingClientRect().right)])})""")
with sync_playwright() as pw:
 for lang,width,zoom in [('en',1440,100),('zh',390,100),('en',390,200),('zh',390,200)]:
  if os.getenv('X1_CASE') and os.getenv('X1_CASE')!=f'{lang}/{width}/{zoom}':continue
  b=pw.chromium.launch(executable_path=os.getenv('X1_CHROMIUM') or None,args=['--no-sandbox','--no-zygote','--renderer-process-limit=2','--disable-dev-shm-usage','--disable-gpu'])
  en=lang=='en';ctx=b.new_context(viewport={'width':width,'height':900},reduced_motion='reduce',locale='en' if en else 'zh-CN')
  p=boot(ctx); q='?lang=en' if en else ''
  if zoom!=100: ctx.add_init_script("document.addEventListener('DOMContentLoaded',()=>document.documentElement.style.fontSize='200%')")
  # The public platform overview is a different renderer than the carbon pilot home.
  # Check the button *text* and keyboard target as well as root geometry: a clipped
  # fixed header may not contribute to document.scrollWidth.
  overview=p.goto(base+'/'+q,wait_until='networkidle');assert overview.status==200
  if width==390:
   no_wide(p);assert p.evaluate('document.documentElement.scrollWidth <= 390')
   links=[p.locator('header a').nth(1),p.locator('header a').nth(2),
          p.get_by_role('link',name='Visit Official Site' if en else '进入独立官网',exact=True).first,
          p.get_by_role('link',name='Configure' if en else '后台配置',exact=True).first]
   for control in links:
    expect(control).to_be_visible(); control.focus();expect(control).to_be_focused()
    geom=control.evaluate("""a=>{const r=a.getBoundingClientRect(),t=document.createRange();t.selectNodeContents(a);const fragments=[...t.getClientRects()].filter(z=>z.width>0);return {left:r.left,right:r.right,height:r.height,fit:fragments.every(z=>z.left>=-1&&z.right<=innerWidth+1),target:a.href}}""")
    assert geom['left']>=-1 and geom['right']<=width+1 and geom['height']>=44 and geom['fit'] and geom['target'].startswith(base+'/'),geom
   # Keyboard activates the genuine switch and corresponding official site.
   links[0].focus();p.keyboard.press('Enter');expect(p.locator('header')).to_contain_text('Unified CMS Admin' if not en else '进入统一总控后台')
   p.goto(base+'/'+q,wait_until='networkidle');links[2].focus();p.keyboard.press('Enter');p.wait_for_url('**/sites/**')
   record(f'{lang}/{width}/{zoom}: platform overview fits, full CTA labels focus and activate')
  resp=p.goto(base+'/sites/hytcl'+q,wait_until='domcontentloaded');assert resp.status==200
  expect(p.locator('html')).to_have_attribute('lang','en' if en else 'zh-CN')
  primary=p.get_by_role('link',name='Find by application' if en else '按用途选材');expect(primary).to_be_visible()
  expect(p.locator('#inquiry form')).to_have_count(0)
  expect(p.get_by_role('heading',name='Old homepage inquiry promotion' if en else '旧版首页询价推广')).to_have_count(0)
  expect(p.get_by_role('link',name='Original product directory' if en else '原产品目录',exact=True)).to_have_attribute('href','/sites/hytcl/products'+q)
  contact=p.locator('main #inquiry').get_by_role('link',name='View contact details' if en else '查看联系方式')
  expect(contact).to_have_attribute('href','/sites/hytcl/contact'+q)
  if zoom==100:
   contact.click();expect(p.get_by_role('heading',level=1)).to_have_text('Contact (synthetic)' if en else '联系我们（合成）')
   expect(p.locator('#inquiry form')).to_have_count(1)
   p.goto(base+'/sites/hytcl'+q+'#inquiry',wait_until='domcontentloaded')
   expect(contact).to_be_visible()
  record(f'{lang}/{width}/{zoom}: homepage contact replaces promotion; primary product and legacy contact remain')
  no_wide(p);snap(p,f'{lang}-{width}-{zoom}-home')
  search=p.get_by_role('button',name='Search' if en else '全站搜索',exact=True)
  expect(search).to_be_enabled(timeout=45000);search.focus();p.keyboard.press('Enter');expect(p.get_by_role('dialog')).to_be_visible();p.keyboard.press('Escape');expect(p.get_by_role('dialog')).to_have_count(0);expect(search).to_be_focused()
  # A parent link remains navigable; the separate disclosure opens with the keyboard.
  toggle=p.locator('header button[aria-controls="hy-sub-0"]' if width==1440 else 'header button[aria-controls="hy-mobile-nav"]')
  expect(toggle).to_be_visible();toggle.focus();p.keyboard.press('Enter')
  expect(toggle).to_have_attribute('aria-expanded','true')
  selector='#hy-sub-0' if width==1440 else '#hy-mobile-nav'
  child=p.locator(selector+' a[href*="pilot-coke"]').first
  expect(child).to_be_visible();expect(child).to_have_attribute('href','/sites/hytcl/products/pilot-coke'+q)
  p.keyboard.press('Tab')
  if width==390:p.keyboard.press('Tab')
  expect(child).to_be_focused();p.keyboard.press('Escape')
  expect(toggle).to_be_focused();expect(toggle).to_have_attribute('aria-expanded','false')
  assert p.locator('header div[aria-hidden=true]').first.evaluate('el => el.scrollHeight <= el.clientHeight + 1')
  record(f'{lang}/{width}/{zoom}: keyboard disclosure, child links, Escape focus return and brand fit')
  primary.focus();p.keyboard.press('Enter');expect(p.get_by_role('heading',level=1)).to_have_text('Find a material' if en else '按用途选材')
  use='Graphite electrodes' if en else '石墨电极'
  p.get_by_label('Application' if en else '应用用途',exact=True).select_option(label=use)
  selected_use=p.get_by_label('Application' if en else '应用用途',exact=True).input_value();assert selected_use and selected_use!=use
  kw=p.get_by_label('Material or grade code' if en else '材料名称或牌号');kw.fill('not-a-grade');expect(p.get_by_role('status').first).to_contain_text('0')
  kw.fill('C-B');expect(p.get_by_role('status').first).to_contain_text('1');no_wide(p);snap(p,f'{lang}-{width}-{zoom}-finder')
  p.locator('main li h2 a').first.click()
  first=p.get_by_label('First grade' if en else '第一牌号');second=p.get_by_label('Compare with (optional)' if en else '对照牌号（可不选）')
  expect(first).to_have_value('C-A');expect(second).to_have_value('C-B')
  table=p.get_by_role('table').first;expect(table).to_contain_text('μm');expect(table).to_contain_text('≥ 5');expect(table).to_contain_text('0');expect(table).to_contain_text('—')
  second.select_option('C-C');expect(table).to_contain_text('≤ 8')
  td=p.get_by_role('link',name=re.compile('Download original PDF|下载核准 PDF 原件'))
  expect(td).to_contain_text('SYN-R1');blob=ctx.request.get(base+td.get_attribute('href'));assert blob.ok and hashlib.sha256(blob.body()).hexdigest()==secret['hash']
  expect(p.get_by_label('Product & Grade of Interest' if en else '意向产品与牌号')).to_have_value(re.compile('C-A.*C-C'));no_wide(p);snap(p,f'{lang}-{width}-{zoom}-detail')
  if en and width==1440:
   form=p.locator('#inquiry form');form.get_by_role('button',name=re.compile('Submit')).click();assert form.locator(':invalid').count()>0
   p.get_by_label('Full Name *').fill('Fixture contact');p.get_by_label(re.compile('Phone')).fill('00000000000');p.get_by_label('Technical Requirements / Inquiry Details *').fill('Synthetic verification only')
   with p.expect_response(lambda r:r.url.endswith('/api/inquiries') and r.request.method=='POST') as tx: form.get_by_role('button',name=re.compile('Submit')).click()
   assert tx.value.ok,(tx.value.status,tx.value.url)
   sel=tx.value.request.post_data_json['selection'];assert sel['gradeCodes']==['C-A','C-C'] and sel['applicationId'] and sel['locale']=='en'
   if os.getenv('X1_VERIFY_SELECTION')=='1':
    back=b.new_context();back.route('**/*',lambda r:r.continue_() if r.request.url.startswith((base+'/','data:','blob:')) else r.abort());assert back.request.post(base+'/api/users/login',data={'email':'desk-x1@example.invalid','password':secret['password']},timeout=180000).ok
    # The path /api/inquiries is deliberately POST-only for public intake, not an admin list API.
    # Follow the authorized work queue to a specific record rather than querying that path as a list.
    desk=back.new_page();desk.goto(base+'/admin',wait_until='networkidle',timeout=180000)
    row=desk.locator('.hy-table tbody tr').filter(has_text='Fixture contact');expect(row).to_have_count(1)
    authorized_detail=row.locator('a').first.get_attribute('href');rid=authorized_detail.split('/')[-1];assert rid.isdigit()
    rec=back.request.get(base+'/api/inquiries/'+rid+'?depth=0');assert rec.ok,(rec.status,'authorized detail unavailable')
    saved=rec.json()['selection'];assert str(saved['productId'])==sel['productId'] and saved['gradeCodes']==sel['gradeCodes'] and saved['applicationId']==sel['applicationId'] and saved['applicationLabel']==use and saved['locale']=='en'
    assert back.request.get(base+'/api/users/me').ok;back.close();record('authorized business desk received exact canonical product, grade order and application')
   expect(p.locator('#inquiry [role=status]')).to_be_visible(); snap(p,'receipt-redacted',[p.locator('#inquiry .font-mono')])
  p.get_by_role('link',name=re.compile('Back to filtered materials|返回当前选材结果')).click()
  expect(p.get_by_label('Application' if en else '应用用途',exact=True)).to_have_value(selected_use);expect(kw).to_have_value('C-B')
  p.goto(base+'/sites/hytcl/products/pilot-graphite'+q,wait_until='domcontentloaded')
  expect(p.get_by_text('Approved original unavailable' if en else '暂无核准原件',exact=True)).to_be_visible();expect(p.locator('main a[href*="/api/tds/"]')).to_have_count(0)
  record(f'{lang}/{width}/{zoom}: SSR language, search/Esc, catalogue, exact grades, original, inquiry context, filter return, missing original');ctx.close();b.close()
(out/('x1-browser-'+os.getenv('X1_CASE','all').replace('/','-')+'.json')).write_text(json.dumps(proof,ensure_ascii=False,indent=2))
