"""Isolated Playwright runner. Pass loopback base URL, new X1 fixture dir and output dir.
Records synthetic screenshots only on request; never logs or displays the receipt credential.
Prereqs: Playwright Python, Chromium (X1_CHROMIUM optional), running Next with tests/x1/fixture.ts.
"""
import os,sys,json,hashlib,re
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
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
def expect_grades(section,en,other_code,other_value):
 table=section.locator('table[data-comparison="2"]')
 expect(table).to_be_visible()
 expect(table.locator('thead th[scope="col"]')).to_have_text(
   ['Indicator','Unit','C-A',other_code,'Method'] if en else ['指标','单位','C-A',other_code,'方法'])
 rows=table.locator('tbody tr[data-row-id]')
 expect(rows).to_have_count(4)
 expect(rows.locator('th[scope="row"]')).to_contain_text(
   ['Test particle size','Undisclosed parameter','Particle size by grade','Undisclosed grade parameter'] if en
   else ['测试粒径','未披露指标','分牌号粒径','未披露牌号指标'])
 missing='Not provided' if en else '未提供'
 # Historical columns span the selection and keep their own labels, even after switching grades.
 original=rows.nth(0).locator('td[colspan="2"]')
 expect(original).to_be_visible()
 expect(original.locator('small')).to_have_text('Original order, grade mapping pending review' if en else '原列序，牌号对应关系待核实')
 expect(original.locator('div')).to_have_text([
   ('Column '+str(i) if en else f'原第 {i} 列')+' · '+value for i,value in enumerate(['≥ 5','0','≤ 8'],1)])
 empty=rows.nth(1).locator('td[colspan="2"]')
 expect(empty.locator('small')).to_have_text('Original values pending review' if en else '原值待核实')
 expect(empty.locator('div')).to_have_text(missing)
 # Only the two selected, coded cells can satisfy these assertions. The unit folds on mobile.
 cells='td:not(.hyp-unit):not(.hyp-method):visible'
 expect(rows.nth(2)).to_contain_text('μm',use_inner_text=True)
 expect(rows.nth(2).locator(cells)).to_have_text(['≥ 5',other_value])
 expect(rows.nth(3).locator(cells)).to_have_text([missing,missing])
with sync_playwright() as pw:
 for lang,width,zoom in [('en',1440,100),('zh',390,100),('en',390,200),('zh',390,200)]:
  if os.getenv('X1_CASE') and os.getenv('X1_CASE')!=f'{lang}/{width}/{zoom}':continue
  b=pw.chromium.launch(executable_path=os.getenv('X1_CHROMIUM') or None,args=['--no-sandbox','--no-zygote','--renderer-process-limit=2','--disable-dev-shm-usage','--disable-gpu'])
  en=lang=='en';ctx=b.new_context(viewport={'width':width,'height':900},reduced_motion='reduce',locale='en' if en else 'zh-CN')
  p=boot(ctx); q='?lang=en' if en else ''
  if zoom!=100: ctx.add_init_script("document.addEventListener('DOMContentLoaded',()=>document.documentElement.style.fontSize='200%')")
  # Anonymous directory is not an administrative landing page. The original
  # authorized /admin order/claim scenarios are still covered by dashboard.py
  # and the separate authenticated browser context below.
  overview=p.goto(base+'/'+q,wait_until='networkidle');assert overview.status==200
  expect(p.get_by_role('heading',level=1)).to_have_text('Site directory' if en else '网站目录')
  assert not p.locator('a[href]').evaluate_all(r"""links => links.some(link =>
    new URL(link.href).pathname.toLowerCase().match(/^\/admin(?:\/|$)/))""")
  language=p.locator('header').get_by_role('link',name='中文' if en else 'English',exact=True)
  expect(language).to_have_attribute('href','/' if en else '/?lang=en')
  site=p.locator('main ol li h2').get_by_role('link',name='Carbon materials · synthetic pilot' if en
      else '恒源碳材 · 合成验收',exact=True)
  expect(site).to_have_attribute('href','/sites/hytcl'+q)
  expect(p.locator('main ol li h2 a')).to_have_count(1)
  if width==390:
   no_wide(p);assert p.evaluate('document.documentElement.scrollWidth <= 390')
   for control in [language,site]:
    expect(control).to_be_visible();control.focus();expect(control).to_be_focused()
    geom=control.evaluate("""a=>{const r=a.getBoundingClientRect(),t=document.createRange();t.selectNodeContents(a);const fragments=[...t.getClientRects()].filter(z=>z.width>0);return {left:r.left,right:r.right,height:r.height,fit:fragments.every(z=>z.left>=-1&&z.right<=innerWidth+1),target:a.href}}""")
    assert geom['left']>=-1 and geom['right']<=width+1 and geom['height']>=44 and geom['fit'] and geom['target'].startswith(base+'/'),geom
   language.focus();p.keyboard.press('Enter')
   p.wait_for_url(base+('/' if en else '/?lang=en'))
   expect(p.get_by_role('heading',level=1)).to_have_text('网站目录' if en else 'Site directory')
   p.goto(base+'/'+q,wait_until='networkidle');site.focus();p.keyboard.press('Enter')
   p.wait_for_url(base+'/sites/hytcl'+q)
   record(f'{lang}/{width}/{zoom}: public directory fits, no admin links; language and site keyboard links activate')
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
  primary.focus();p.keyboard.press('Enter');expect(p.get_by_role('heading',level=1)).to_have_text('Find a material' if en else '按用途选材')
  use='Graphite electrodes' if en else '石墨电极'
  p.get_by_label('Application' if en else '应用用途',exact=True).select_option(label=use)
  selected_use=p.get_by_label('Application' if en else '应用用途',exact=True).input_value();assert selected_use and selected_use!=use
  kw=p.get_by_label('Material or grade code' if en else '材料名称或牌号');kw.fill('not-a-grade');expect(p.get_by_role('status').first).to_contain_text('0')
  kw.fill('C-B');expect(p.get_by_role('status').first).to_contain_text('1');no_wide(p);snap(p,f'{lang}-{width}-{zoom}-finder')
  p.locator('main li h2 a').first.click()
  section=p.locator('#material-grades')
  chooser=section.get_by_role('form',name='Grade selection' if en else '牌号选择',exact=True)
  first=chooser.get_by_label('First grade' if en else '第一牌号');second=chooser.get_by_label('Compare with (optional)' if en else '对照牌号（可不选）')
  expect(first).to_have_value('C-A');expect(second).to_have_value('C-B')
  expect_grades(section,en,'C-B','0')
  second.select_option('C-C');second.focus();p.keyboard.press('Tab')
  submit=chooser.get_by_role('button',name='Show values' if en else '查看参数',exact=True)
  expect(submit).to_be_focused();p.keyboard.press('Enter')
  p.wait_for_url(lambda url:parse_qs(urlsplit(url).query).get('grade')==['C-A','C-C'])
  expect(first).to_have_value('C-A');expect(second).to_have_value('C-C')
  expect_grades(section,en,'C-C','≤ 8')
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
