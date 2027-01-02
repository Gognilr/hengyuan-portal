"""Isolated Playwright runner. Pass loopback base URL, new X1 fixture dir and output dir.
Records synthetic screenshots only on request; never logs or displays the receipt credential.
Prereqs: Playwright Python, Chromium (X1_CHROMIUM optional), running Next with tests/x1/fixture.ts.
"""
import os,sys,json,hashlib,re,sqlite3,tempfile,uuid
from contextlib import closing
from pathlib import Path
from urllib.parse import urlencode,urlsplit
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
def inquiry(p,lang,kind):
 en=lang=='en'
 expect(p.locator('#inquiry')).to_have_count(1)
 form=p.locator('#inquiry form');expect(form).to_have_count(1)
 expect(form.get_by_role('textbox')).to_have_count(3)
 expect(form.get_by_text('Only the authorized pilot desk may use these details to reply.' if en else '仅限试点授权经办人使用所填信息答复咨询。',exact=True)).to_be_visible()
 expect(form.get_by_text('Retention period · 7 days' if en else '保留期限 · 7 天',exact=True)).to_be_visible()
 label=('I have read and agree to this notice' if en else '我已阅读并同意以上告知')+f'（X1-{lang}-{kind}）'
 consent=form.get_by_role('checkbox',name=label,exact=True)
 expect(consent).not_to_be_checked();assert consent.evaluate('el=>el.required')
 submit=form.get_by_role('button',name='Submit and get receipt' if en else '提交并获取回执编号',exact=True)
 expect(submit).to_be_disabled()
 return form,consent,submit

def stored_selection(rid,receipt):
 # The desk projects labels, not raw application IDs. Compare only this authorized
 # synthetic case's stored selection, without exposing it via the native inbox.
 root=fixture.resolve(strict=True)
 db=root/'hengyuan-demo.sqlite'
 if (os.environ.get('PORTAL_PROFILE')!='demo' or root.parent!=Path(tempfile.gettempdir()).resolve()
     or root.name!=fixture.name or root!=Path(os.environ['PORTAL_DEMO_DIR']).resolve(strict=True)
     or db.resolve(strict=True)!=db or db.stat().st_nlink!=1
     or os.environ['DATABASE_URI']!='file:'+str(db)):
  raise RuntimeError('Expected the private X1 demo database')
 with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
  rows=conn.execute("""SELECT i.selection FROM inquiries i JOIN intake_cases c
   ON c.site_id=i.site_id AND c.kind='inquiry' AND c.record_id=i.id
   WHERE i.site_id=? AND i.id=? AND i.category='inquiry' AND i.receipt_no=?
   AND c.recipient_id=? AND c.cleared_at IS NULL AND julianday(c.expires_at)>julianday('now')""",
   (secret['siteId'],rid,receipt.split('.')[0],secret['deskId'])).fetchall()
 assert len(rows)==1
 return json.loads(rows[0][0])

def verify_selection(browser,visitor,receipt,sel,use,meta):
 back=browser.new_context()
 desk=boot(back)
 assert back.request.post(base+'/api/users/login',data={'email':'desk-x1@example.invalid','password':secret['password']},timeout=180000).ok
 me=back.request.get(base+'/api/users/me');assert me.ok and me.json()['user']['id']==secret['deskId']
 site=str(secret['siteId'])
 path=base+'/api/builder/v1/sites/'+site+'/intake-desk/inquiry/'
 assert desk.goto(base+'/admin',wait_until='networkidle').status==200
 queue=desk.get_by_role('region',name='商务咨询',exact=True)
 search=queue.get_by_role('searchbox',name='按完整回执编号查询',exact=True)
 expect(search).to_be_visible()
 search.focus();desk.keyboard.insert_text(receipt)
 with desk.expect_response(lambda r:r.url==path+'list' and r.request.method=='POST' and r.request.post_data_json['receipt']==receipt) as lookup:
  queue.get_by_role('button',name='查回执',exact=True).click()
 assert lookup.value.status==200
 listing=lookup.value.json()
 assert listing['kind']=='intake-list' and listing['siteId']==site and listing['queue']=='inquiry'
 assert listing['actorId']==str(secret['deskId']) and len(listing['rows'])==1 and not listing['more']
 # The same bound session can open the business case below. It must not
 # see historical complaints by ID or obtain either protected list or count.
 binding={'x-builder-session':listing['sessionScope']}
 assert len(set(secret['legacyIds']))==3
 for legacy_id in secret['legacyIds']:
  hidden=back.request.get(path+str(legacy_id),headers=binding)
  assert hidden.status==404 and hidden.json()=={'code':'NOT_FOUND'}
 for kind in ('complaint','report'):
  denied=back.request.post(base+'/api/builder/v1/sites/'+site+'/protected/'+kind+'/list',
   headers={**binding,'origin':base,'x-portal-action':'builder'},data={'filter':'all','page':1,'receipt':''})
  assert denied.status==403 and denied.json()=={'code':'DENIED'}
 row=listing['rows'][0];rid=row['id']
 assert type(rid) is int and rid>0 and row['state']=='new'
 assert row['notification']=='sent' and row['reminder'] is True
 raw=receipt.split('.')[0]
 assert row['receipt']==raw[:11]+'…'+raw[-6:] and 'Fixture contact' not in json.dumps(row)
 expect(queue.get_by_text('Fixture contact',exact=True)).to_have_count(0)
 button=queue.get_by_role('button',name='查看详情',exact=True);expect(button).to_have_count(1)
 url=path+str(rid)
 assert visitor.request.get(url).status==401
 assert back.request.get(url).status==403  # Missing the workbench session binding.
 assert back.request.get(base+'/api/inquiries/'+str(rid)+'?depth=0').status in (403,404)
 with desk.expect_response(lambda r:r.url==url and r.request.method=='GET') as opened:
  button.click()
 rec=opened.value;assert rec.ok,(rec.status,'authorized detail unavailable')
 detail=rec.json()
 assert detail['kind']=='intake-detail' and detail['siteId']==site and detail['queue']=='inquiry'
 assert detail['actorId']==listing['actorId'] and detail['id']==rid and detail['receipt']==receipt
 assert detail['query'] is True and detail['claim'] is True
 fields={f['label']:f['value'] for f in detail['fields']}
 assert len(fields)==len(detail['fields'])
 assert fields=={'联系人':'Fixture contact','电话':'00000000000','需求说明':'Synthetic verification only',
   '提交位置':meta['placement'],'渠道版本':meta['version'],'告知版次':'X1-en-product','提交用途':'Respond to synthetic material inquiries',
   '意向产品':'Needle coke (fixture) · C-A · C-C','选材快照':'Needle coke (fixture)','所选牌号':'C-A / C-C',
   '应用':use,'产品版本':secret['productUpdatedAt'],'提交语言':'en'}
 detail_panel=queue.get_by_role('region',name='来件详情',exact=True)
 expect(detail_panel.get_by_text('Fixture contact',exact=True)).to_be_visible()
 expect(detail_panel.get_by_text('C-A / C-C',exact=True)).to_be_visible()
 saved=stored_selection(rid,receipt)
 assert str(saved['productId'])==sel['productId'] and saved['gradeCodes']==sel['gradeCodes'] and saved['applicationId']==sel['applicationId'] and saved['applicationLabel']==use and saved['locale']=='en'
 assert saved['productName']==fields['选材快照'] and saved['productUpdatedAt']==fields['产品版本']
 assert back.request.get(base+'/api/users/me').ok;back.close();record('authorized business desk received exact canonical product, grade order and application')

def material_controls(container,en):
 form=container.get_by_role('search',name='Filter Materials' if en else '筛选材料',exact=True)
 expect(form).to_have_count(1)
 expect(form).to_be_visible()
 expect(form).to_have_attribute('method','get')
 expect(form).to_have_attribute('action','/sites/hytcl/products')
 application=form.get_by_role('combobox',name='Application' if en else '应用用途',exact=True)
 kw=form.get_by_role('searchbox',name='Material name or Grade' if en else '材料名称或牌号',exact=True)
 submit=form.get_by_role('button',name='Search' if en else '查询',exact=True)
 for field,name in [(application,'use'),(kw,'q')]:
  expect(field).to_be_visible()
  expect(field).to_have_attribute('name',name)
 expect(submit).to_be_visible()
 expect(submit).to_have_attribute('type','submit')
 return application,kw,submit

def material_filters(p,en):
 panel=p.locator('main .hyp-product-controls details')
 expect(panel).to_have_count(1)
 if not panel.evaluate('el=>el.open'):
  toggle=panel.locator('summary')
  expect(toggle).to_have_text('Filter results' if en else '筛选结果')
  toggle.click()
 application,kw,_=material_controls(panel,en)
 return application,kw

def expect_materials(p,en,application,kw,selected_use,term,count):
 results=p.locator('main .hyp-results')
 expect(results.get_by_role('status')).to_have_text(('Materials found: ' if en else '符合条件的材料：')+str(count))
 # Both synthetic products fit on the first page. No page parameter or pager is needed.
 expect(results.get_by_role('navigation',name='Pagination' if en else '分页',exact=True)).to_have_count(0)
 links=results.locator('.hyp-catalogue h2 a')
 expect(links).to_have_count(count)
 expect(application).to_have_value(selected_use)
 expect(kw).to_have_value(term)
 return links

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
 expect(original.locator('small')).to_have_text('Original order, column mapping pending review' if en else '原列序，编码对应关系待核实')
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
  catalogue='/sites/hytcl/products'
  product=catalogue+'/pilot-coke'
  graphite=catalogue+'/pilot-graphite'
  locale={'lang':'en'} if en else {}
  title='Find a material' if en else '按用途选材'
  use='Graphite electrodes' if en else '石墨电极'
  storage='Energy storage' if en else '储能'
  selected_use=secret['applicationId']
  storage_id=secret['storageApplicationId']
  assert selected_use and storage_id and selected_use!=storage_id and selected_use!=use and storage_id!=storage
  facet={**locale,'use':selected_use}
  hero=p.locator('main > header')
  expect(hero.get_by_role('heading',level=1,name=title,exact=True)).to_be_visible()
  home_use,home_kw,primary=material_controls(hero,en)
  expect(home_kw).to_have_value('')
  expect(home_use).to_have_value('')
  rail=hero.get_by_role('navigation',name='Application' if en else '应用用途',exact=True)
  for label,key in [(use,selected_use),(storage,storage_id)]:
   shortcut=rail.get_by_role('link',name=label,exact=True)
   expect(shortcut).to_be_visible()
   expect(shortcut).to_have_attribute('href',catalogue+'?'+urlencode({**locale,'use':key})+'#material-finder')
  expect(p.locator('#inquiry form')).to_have_count(0)
  expect(p.get_by_role('heading',name='Old homepage inquiry promotion' if en else '旧版首页询价推广')).to_have_count(0)
  expect(p.get_by_role('link',name='Original product directory' if en else '原产品目录',exact=True)).to_have_attribute('href','/sites/hytcl/products'+q)
  contact=p.locator('main #inquiry').get_by_role('link',name='View contact details' if en else '查看联系方式')
  expect(contact).to_have_attribute('href','/sites/hytcl/contact'+q)
  if zoom==100:
   contact.click();expect(p.get_by_role('heading',level=1)).to_have_text('Contact (synthetic)' if en else '联系我们（合成）')
   inquiry(p,lang,'page')
   p.goto(base+'/sites/hytcl'+q+'#inquiry',wait_until='domcontentloaded')
   expect(contact).to_be_visible()
  record(f'{lang}/{width}/{zoom}: homepage contact replaces promotion; primary product and legacy contact remain')
  no_wide(p);snap(p,f'{lang}-{width}-{zoom}-home')
  search=p.get_by_role('banner').get_by_role('button',name='Search' if en else '全站搜索',exact=True)
  expect(search).to_have_count(1)
  expect(search).to_have_attribute('aria-haspopup','dialog')
  expect(search).to_be_enabled(timeout=45000);search.focus();expect(search).to_be_focused();p.keyboard.press('Enter')
  dialog=p.get_by_role('dialog',name='Site search' if en else '站内搜索',exact=True)
  expect(dialog).to_be_visible()
  expect(dialog.get_by_role('textbox',name='Search terms' if en else '搜索关键词',exact=True)).to_be_focused()
  p.keyboard.press('Escape');expect(p.get_by_role('dialog')).to_have_count(0);expect(search).to_be_focused()
  # Native GET preserves the empty keyword before the selected application.
  home_kw.focus();expect(home_kw).to_be_focused();p.keyboard.press('Tab');expect(home_use).to_be_focused()
  home_selected=home_use.select_option(label=storage)
  assert home_selected==[storage_id]
  expect(home_use).to_have_value(storage_id)
  p.keyboard.press('Tab');expect(primary).to_be_focused();p.keyboard.press('Enter')
  expect(p).to_have_url(base+catalogue+'?'+urlencode({**locale,'q':'','use':storage_id}))
  expect(p.get_by_role('heading',level=1)).to_have_text(title)
  expect(p.locator('main #material-finder h1')).to_have_text(title)
  application,kw=material_filters(p,en)
  storage_link=expect_materials(p,en,application,kw,storage_id,'',1)
  expect(storage_link).to_have_text('Graphite (fixture)' if en else '石墨样品（合成）')
  expect(storage_link).to_have_attribute('href',graphite+'?'+urlencode({**locale,'use':storage_id,'app':storage_id}))
  # Changing the facet in the directory drops the empty keyword and the old application.
  expect(search).to_be_enabled()
  selected=application.select_option(label=use)
  assert selected_use and selected_use!=use and selected==[selected_use]
  expect(application).to_have_value(selected_use)
  # A grade-only search can also return one product. Require the server to
  # carry the selected facet and product application into the actual link.
  expect(p).to_have_url(base+catalogue+'?'+urlencode(facet))
  link=expect_materials(p,en,application,kw,selected_use,'',1)
  expect(link).to_have_text('Needle coke (fixture)' if en else '针状焦（合成）')
  expect(link).to_have_attribute('href',product+'?'+urlencode({**facet,'app':selected_use}))
  kw.fill('not-a-grade')
  expect(p).to_have_url(base+catalogue+'?'+urlencode({**facet,'q':'not-a-grade'}))
  expect_materials(p,en,application,kw,selected_use,'not-a-grade',0)
  expect(p.locator('main .hyp-results .hyp-state').get_by_role('link',name='Clear all' if en else '清除全部条件',exact=True)).to_have_attribute('href',catalogue+q)
  kw.fill('C-B')
  expect(p).to_have_url(base+catalogue+'?'+urlencode({**facet,'q':'C-B'}))
  link=expect_materials(p,en,application,kw,selected_use,'C-B',1)
  product_query={**facet,'app':selected_use,'q':'C-B'}
  detail=product+'?'+urlencode(product_query)
  expect(link).to_have_attribute('href',detail)
  no_wide(p);snap(p,f'{lang}-{width}-{zoom}-finder')
  link.click();expect(p).to_have_url(base+detail)
  expect(p.locator('main h1')).to_have_text('Needle coke (fixture)' if en else '针状焦（合成）')
  use_context=p.locator('main article').get_by_text(('Application' if en else '应用用途')+' · '+use,exact=True)
  expect(use_context).to_be_visible()
  back=p.get_by_role('link',name='Back to results' if en else '返回当前筛选结果',exact=True)
  expect(back).to_be_visible()
  context={**locale,'q':'C-B','use':selected_use,'app':selected_use}
  anchor='#product-'+secret['productId']
  expect(back).to_have_attribute('href',catalogue+'?'+urlencode({**context,'grade':['C-A','C-B']},doseq=True)+anchor)
  section=p.locator('#material-grades')
  expect(section.get_by_role('heading',level=2,name='Compare · Grade' if en else '牌号对照',exact=True)).to_be_visible()
  chooser=section.get_by_role('form',name='Select · Grade' if en else '选择牌号',exact=True)
  expect(chooser).to_have_attribute('method','get')
  expect(chooser).to_have_attribute('action',product+'#material-grades')
  first=chooser.get_by_role('combobox',name='Grade' if en else '第一牌号',exact=True)
  second=chooser.get_by_role('combobox',name='Compare with (optional)' if en else '对照牌号（可不选）',exact=True)
  expect(first).to_have_value('C-A');expect(second).to_have_value('C-B')
  expect_grades(section,en,'C-B','0')
  second.select_option('C-C');second.focus();p.keyboard.press('Tab')
  submit=chooser.get_by_role('button',name='Show values' if en else '查看参数',exact=True)
  expect(submit).to_be_focused();p.keyboard.press('Enter')
  chosen=urlencode({**context,'grade':['C-A','C-C']},doseq=True)
  expect(p).to_have_url(base+product+'?'+chosen+'#material-grades')
  expect(use_context).to_be_visible()
  alternate={'q':'C-B','use':selected_use,'app':selected_use,'grade':['C-A','C-C']}
  if not en: alternate['lang']='en'
  switch=p.get_by_role('banner').get_by_role('link',name='中文' if en else 'EN',exact=True)
  expect(switch).to_have_attribute('href',product+'?'+urlencode(alternate,doseq=True))
  target=catalogue+'?'+chosen+anchor
  expect(back).to_have_attribute('href',target)
  expect(first).to_have_value('C-A');expect(second).to_have_value('C-C')
  expect_grades(section,en,'C-C','≤ 8')
  td=p.locator('main a[href*="/api/tds/"]')
  expect(td).to_have_count(1)
  expect(td).to_be_visible()
  expect(td.locator('span')).to_have_text('Download original PDF' if en else '下载核准 PDF 原件')
  expect(td.locator('small')).to_have_text('SYN-R1 · 2025-01-01')
  expect(td).to_have_attribute('href','/api/tds/pilot-coke?'+urlencode({'site':'hytcl',**locale}))
  blob=ctx.request.get(base+td.get_attribute('href'));assert blob.ok and hashlib.sha256(blob.body()).hexdigest()==secret['hash']
  form,consent,submit=inquiry(p,lang,'product')
  enquire=p.get_by_role('link',name='Enquire about this selection' if en else '带当前选择询价',exact=True)
  expect(enquire).to_have_attribute('href','#inquiry')
  enquire.focus();expect(enquire).to_be_focused();p.keyboard.press('Enter')
  expect(p).to_have_url(base+product+'?'+chosen+'#inquiry')
  expect(form.get_by_text('Current selection · Needle coke (fixture) · C-A · C-C' if en else '当前选材 · 针状焦（合成） · C-A · C-C',exact=True)).to_be_visible()
  expect(form.locator('#hy-intake-productInterest')).to_have_count(0)
  no_wide(p);snap(p,f'{lang}-{width}-{zoom}-detail')
  if en and width==1440:
   endpoint=base+'/api/inquiries'
   posts=[]
   p.on('request',lambda r:posts.append(r) if r.url==endpoint and r.method=='POST' else None)
   consent.focus();p.keyboard.press('Space');expect(consent).to_be_checked();expect(submit).to_be_enabled()
   invalid=form.locator('input:invalid, textarea:invalid')
   submit.click();assert invalid.count()==3
   consent.focus();p.keyboard.press('Space');expect(consent).not_to_be_checked()
   for label,value in [('Contact name *','Fixture contact'),('Phone / mobile *','00000000000'),('Technical requirements or inquiry details *','Synthetic verification only')]:
    field=form.get_by_label(label,exact=True)
    assert field.evaluate('el=>el.required && el.validity.valueMissing')
    field.fill(value)
   expect(submit).to_be_disabled();assert invalid.count()==1 and not posts
   consent.focus();p.keyboard.press('Space');expect(consent).to_be_checked();expect(submit).to_be_enabled()
   assert invalid.count()==0
   with p.expect_response(lambda r:r.url==endpoint and r.request.method=='POST') as tx: submit.click()
   assert tx.value.ok and tx.value.status==201 and len(posts)==1,(tx.value.status,tx.value.url)
   posted=tx.value.request.post_data_json
   assert posted['siteSlug']=='hytcl' and str(posted['siteId'])==str(secret['siteId']) and posted['category']=='inquiry'
   assert posted['sourcePage']=='/sites/hytcl/products/pilot-coke' and 'productInterest' not in posted
   sel=posted['selection'];assert sel['gradeCodes']==['C-A','C-C'] and sel['applicationId'] and sel['locale']=='en'
   assert sel['productId']==secret['productId'] and sel['applicationId']==selected_use==secret['applicationId']
   meta=posted['intake']
   assert meta['placement']=='product:'+sel['productId'] and meta['locale']=='en' and meta['consent'] is True
   assert re.fullmatch('[0-9a-f]{64}',meta['version'])
   result=tx.value.json()
   assert result['ok'] is True and result['category']=='inquiry' and result['query'] is True and result['notification']=='sent'
   receipt=result['receiptNo'];assert re.fullmatch(r'XJ-\d{8}-[A-F0-9]{32}\.[A-F0-9]{32}',receipt)
   status=p.locator('#inquiry [role=status]');expect(status).to_be_visible()
   expect(status.get_by_role('heading',name='Submission received',exact=True)).to_be_visible()
   assert status.locator('.font-mono').inner_text()==receipt
   expect(status.get_by_role('link',name='Check progress')).to_have_attribute('href','/sites/hytcl/support?lang=en#track')
   snap(p,'receipt-redacted',[p.locator('#inquiry .font-mono')])
   # A fresh valid request key isolates server-side rejection of missing consent from replay checks.
   key=tx.value.request.headers['idempotency-key']
   denied=ctx.request.post(endpoint,data={**posted,'intake':{**meta,'consent':False}},
     headers={'Idempotency-Key':key[:9]+str(uuid.uuid4())})
   assert denied.status==400 and denied.json()=={'error':'请核对本次填写的内容与告知。'}
   record('required fields and consent enforced; one real visitor submission returned a trackable receipt')
   if os.getenv('X1_VERIFY_SELECTION')=='1':
    verify_selection(b,ctx,receipt,sel,use,meta)
  back.click();expect(p).to_have_url(base+target)
  application,kw=material_filters(p,en)
  link=expect_materials(p,en,application,kw,selected_use,'C-B',1)
  expect(link).to_have_attribute('href',product+'?'+urlencode({**product_query,'grade':['C-A','C-C']},doseq=True))
  expect(p.locator(anchor+' h2 a')).to_have_text('Needle coke (fixture)' if en else '针状焦（合成）')
  clear=p.locator('main .hyp-product-controls').get_by_role('link',name='Clear filters' if en else '清除筛选',exact=True)
  expect(clear).to_have_attribute('href',catalogue+q)
  clear.focus();expect(clear).to_be_focused();p.keyboard.press('Enter')
  expect(p).to_have_url(base+catalogue+q)
  application,kw=material_filters(p,en)
  expect_materials(p,en,application,kw,'','',2)
  missing=p.locator('main .hyp-catalogue').get_by_role('link',name='Graphite (fixture)' if en else '石墨样品（合成）',exact=True)
  expect(missing).to_have_attribute('href',graphite+q)
  missing.click();expect(p).to_have_url(base+graphite+q)
  expect(p.get_by_text('Approved original unavailable' if en else '暂无核准原件',exact=True)).to_be_visible();expect(p.locator('main a[href*="/api/tds/"]')).to_have_count(0)
  record(f'{lang}/{width}/{zoom}: SSR language, search/Esc, catalogue, exact grades, original, inquiry context, filter return, missing original');ctx.close();b.close()
(out/('x1-browser-'+os.getenv('X1_CASE','all').replace('/','-')+'.json')).write_text(json.dumps(proof,ensure_ascii=False,indent=2))
