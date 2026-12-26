'use strict';
const {sourceMap,templates}=window.studioStructures;
const $=s=>document.querySelector(s), app=$('#app'), box=$('#box');
const clone=x=>JSON.parse(JSON.stringify(x));
const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const btn=(a,t,c='',more='')=>'<button type="button" class="'+c+'" data-action="'+safe(a)+'" '+more+'>'+t+'</button>';
const opts=(o,sel)=>Object.entries(o).map(([v,t])=>'<option value="'+safe(v)+'" '+(v===sel?'selected':'')+'>'+safe(t)+'</option>').join('');
const label=(t,v)=>'<label>'+t+v+'</label>';
const field=(id,t,v='',more='')=>label(t,'<input id="'+id+'" value="'+safe(v)+'" '+more+'>');
const select=(id,t,o,v)=>label(t,'<select id="'+id+'">'+opts(o,v)+'</select>');
const themes={navy:'深海蓝',graphite:'石墨青',paper:'胡桃灰',indigo:'靛青'};
const layouts={group:'集团 / 叙事',finder:'目录 / 双入口',split:'产品 / 分栏'};
const roles={admin:'站点管理员',editor:'内容编辑',reader:'只读演示'};
const names={home:'首页',page:'图文页',hub:'栏目目录',industry:'产业板块',catalog:'产品目录',product:'产品详情',news:'文章列表',article:'文章正文',job:'招聘',research:'研发专题',contact:'联系部门',tour:'厂区导览'};
const schema={
 home:['页面标题','导语','首页横幅'],lang:['页面标题','缺译说明'],page:['标题','正文摘要','专题图'],industry:['标题','产业说明','产业实景'],members:['标题','目录导语'],news:['栏目标题','列表导语'],article:['新闻标题','文章正文','新闻封面'],issue:['期刊名称','期刊摘要','封面'],hub:['标题','栏目说明'],channel:['入口名称','业务说明'],job:['栏目标题','岗位说明'],contact:['部门名称','地址与联系方式'],catalog:['目录标题','选型说明'],category:['分类名称','分类说明'],product:['产品名称','产品摘要','产品实拍'],docs:['资料标题','版本说明'],notice:['公告标题','公告正文'],prices:['标题','价格口径说明'],tour:['导览名称','文字路线','导览静帧'],research:['标题','技术说明','研究场景']
};
const make=doc=>({doc:clone(doc),published:null,undo:[],redo:[],rev:0,snaps:[],dirty:false,conflict:false});
const work=[];
let si=-1,pid='',role='admin',size='auto',show='edit',language='zh',panel='property',mode='name',seq=0,stack=[],fileTarget=null,flashTimer,expired=false;
const state=()=>work[si], doc=()=>show==='public'?state().published:state().doc;
const home=()=>doc().nodes[0], node=id=>doc().nodes.find(n=>n.id===id), page=()=>node(pid)||home();
function say(t){const e=$('#notice');e.textContent=t;e.classList.add('on');clearTimeout(flashTimer);flashTimer=setTimeout(()=>e.classList.remove('on'),3200)}
function popup(title,html){box.innerHTML='<div class="dialogtop"><h2 id="boxtitle">'+safe(title)+'</h2>'+btn('close','关闭','quiet')+'</div>'+html;if(!box.open)box.showModal()}
function closeBox(){if(box.open)box.close()}
function writable(){return show==='edit' && role!=='reader'}
function mutate(fn,stay=false){
 if(!writable())return say('当前为只读视图');
 let s=state();s.undo.push(clone(s.doc)); if(s.undo.length>50)s.undo.shift();s.redo=[];fn(s.doc);s.dirty=true;s.rev++;
 if(!stay)draw()
}
function save(){if(!writable())return;if(state().conflict)return conflict();let s=state();s.snaps.unshift({doc:clone(s.doc),rev:s.rev});s.dirty=false;draw();say('已保留本标签页内的草稿快照。刷新后清空。')}
function changes(delta){
 let s=state(),a=delta<0?s.undo:s.redo,b=delta<0?s.redo:s.undo;
 if(!a.length||!writable())return;b.push(clone(s.doc));s.doc=a.pop();s.rev++;s.dirty=true;draw()
}
function switchSite(i){if(!work[i])return;clearTimeout(flashTimer);$('#notice').classList.remove('on');dashboard=false;si=i;pid=work[i].doc.nodes[0].id;stack=[];mode='name';language='zh';show='edit';panel='property';expired=false;draw(true)}
function go(id,back=false){
 if(!node(id))return;
 if(!allowed(node(id))&&show!=='edit')return say('本站已关闭此模块。');
 if(node(id).type==='lang'){language=language==='zh'?'en':'zh';if(pid===id)pid=home().id;draw();return}
 if(!back&&pid!==id)stack.push(pid);
 pid=id;mode='name';panel='property';draw(true)
}
function move(i,by){if(i+by<0||i+by>=doc().sections.length)return;mutate(d=>{const part=d.sections.splice(i,1)[0];d.sections.splice(i+by,0,part)})}
function flags(o){return o?'checked':''}
function line(text){return '<p class="hint">'+text+'</p>'}
function screenName(n){return safe(language==='en'&&n.en?n.en:n.title)}
function tiles(ids){
 return ids.map(id=>node(id)).filter(n=>allowed(n)).map(n=>btn('go:'+n.id,'<span>'+screenName(n)+'</span><span aria-hidden="true">›</span>','destination')).join('')
}
function imageSlot(n){
 const img=n.compact&&(size==='phone'||window.innerWidth<540)?n.compact:n.photo;
 if(!schema[n.type][2])return '';
 if(img)return '<figure class="photo"><img src="'+safe(img)+'" alt="'+safe(n.alt||'本机预览')+'" style="object-position:'+Number(n.x??50)+'% '+Number(n.y??50)+'%"></figure>';
 return show==='edit'?btn('image:photo','<b>＋</b><span>'+safe(schema[n.type][2])+' · 可选</span><small>未选择照片，预览时收起</small>','slot',role==='admin'?'':'disabled'):''
}
function content(n){
 const d=doc(),ed=show==='edit',atHome=n.type==='home',links=n.items||[],isFinder=(atHome&&d.layout==='finder')||n.type==='catalog';
 const products=d.nodes.filter(x=>x.type==='product'&&allowed(x));
 const sources=d.nodes.filter(x=>x.type==='category'&&allowed(x));
 const hits=products.filter(x=>x.use?.trim());
 const choose=sources.length?sources:products;
 let html='<div class="webnav"><div class="webname">'+btn('go:'+home().id,(d.logo?'<img class="brand" src="'+safe(d.logo)+'" alt="">':'')+safe(d.name))+'</div><nav>'+d.sections.filter(g=>!g.hidden&&!g.hideNav&&g.items.length&&g.items.some(id=>allowed(node(id)))).map(g=>btn('go:'+g.items.find(id=>allowed(node(id))),safe(g.title))).join('')+'</nav></div>';
 if(show==='public'&&state().paused)return '<section class="empty">该站点已暂停公开访问。</section>';
 if(!allowed(n)&&!ed)return html+'<section class="empty">当前模块已关闭。</section>';
 if(expired&&show==='preview')return html+'<section class="empty">演示预览已过期。'+btn('renew','重新预览','primary')+'</section>';
 if(!atHome)html+='<nav class="crumb">'+btn('go:'+home().id,'首页')+'<span>/</span>'+screenName(n)+(stack.length?btn('back','返回上一层'):'')+'</nav>';
 if(language==='en'&&!n.en)html+='<div class="missing">英文内容尚未填写，当前显示中文。'+btn('zh','回到中文')+'</div>';
 const desc=language==='en'&&n.en?n.bodyEN:n.body;
 const heroTitle=atHome?(language==='en'&&n.en?safe(n.en):safe(n.headline||d.name)):screenName(n);
 const photo=imageSlot(n);
 html+='<section class="webLead '+(atHome?d.layout:'inner')+(photo?' visual':'')+'"><div><h1>'+heroTitle+'</h1>'+(desc?'<p>'+safe(desc)+'</p>':ed?'<p class="pending">'+(atHome?'在右侧填写本站导语，留空则隐藏。':safe(schema[n.type][1])+'尚未填写')+'</p>':'')+'</div>'+photo+'</section>';
 if(isFinder&&!(d.off||[]).includes('products')){
  html+='<section class="finder"><div class="seg">'+btn('mode:name','按品名查找',mode==='name'?'active':'')+btn('mode:use','按用途查找',mode==='use'?'active':'')+'</div>';
  if(mode==='name')html+='<div class="routes">'+tiles(choose.map(r=>r.id))+'</div>';
  else html+=hits.length?'<div class="routes">'+hits.map(n=>btn('go:'+n.id,safe(n.use)+'　›　'+screenName(n),'destination')).join('')+'</div>':line('尚未关联用途。请在产品档案中维护应用关系。');
  if(!products.length&&!sources.length)html+=line('此站尚无产品。');html+='</section>';
 }
 if(atHome){
   html+='<div class="webSections">'+d.sections.filter(g=>!g.hidden&&!g.hideHome).map(g=>{
    const rows=tiles(g.items);
    if(!rows)return '';
    return '<section class="webGroup"><h3>'+safe(g.title)+'</h3><div class="routes">'+(rows||line('尚无公开内容'))+'</div></section>'
   }).join('')+'</div>';
   if(!d.sections.length&&ed)html+='<div class="empty">只有首页。'+btn('addPage','添加第一个栏目','outline')+'</div>'
 }else{
  if(n.type==='product'){
   let rows=(n.spec||'').split('\n').filter(r=>r.trim()).map(r=>r.split('|'));
   html+='<section class="productInfo">'+(n.use?'<p>用途　'+safe(n.use)+'</p>':'')+(rows.length?'<table><thead><tr><th>指标 / 单位 / 方法</th><th>规格 A</th><th>规格 B</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+safe(r[0])+'</th><td>'+safe(r[1]?.trim()||'未提供')+'</td><td>'+safe(r[2]?.trim()||'未提供')+'</td></tr>').join('')+'</tbody></table>':line('暂无已填写的规格。'))+'</section>'
  }
  if(links.length&&(!isFinder||links.some(id=>!['category','product'].includes(node(id)?.type))))html+='<div class="routes">'+tiles(links.filter(id=>!isFinder||!['category','product'].includes(node(id)?.type)))+'</div>';
  if(n.type==='tour')html+=line('仅展示文字路线和已选静帧，不加载第三方全景。');
  if(['prices','docs','channel','notice','job','members'].includes(n.type)&&!desc)html+=line('尚无可公开的记录或有效去向。');
 }
 return html+'<footer class="webfooter"><b>'+safe(d.name)+'</b>'+btn('go:'+home().id,'返回首页')+'</footer>'
}
function outline(){
 const d=doc(),rows=d.nodes.map(n=>'<li data-search="'+safe(n.title+n.id)+'">'+btn('go:'+n.id,'<span>'+safe(n.title)+(allowed(n)?'':'（已关）')+'</span><small>'+n.id+'</small>',n.id===pid?'picked':'')+'</li>').join('');
 return '<aside class="tree"><div class="bartitle"><strong>页面与入口</strong>'+btn('addPage','＋','icon','aria-label="添加页面"')+'</div><div class="search"><input id="search" placeholder="查找栏目或编号" aria-label="查找栏目或编号"></div><ul>'+rows+'</ul><div class="footnote">'+d.nodes.length+' 项含目录、正文、筛选和锚点</div></aside>'
}
function inspector(n){
 const d=doc(),f=sourceMap[n.type],img=schema[n.type][2],pic=n.photo||n.compact;
 let h='<aside class="inspect"><div class="tabs">'+['property','order','source'].map((v,i)=>btn('panel:'+v,['编辑内容','首页编排','数据来源'][i],v===panel?'here':'')).join('')+'</div><div class="innerForm">';
 if(panel==='source')h+='<h3>'+safe(n.title)+'</h3><p>'+safe(f[0])+'</p><dl><dt>从哪里维护</dt><dd>'+safe(f[2])+' · '+f[3]+'</dd><dt>对应字段或设计提案</dt><dd><code>'+safe(f[1])+'</code></dd><dt>无图或缺资料</dt><dd>'+safe(f[4])+'</dd><dt>地址规则</dt><dd><code>'+safe(n.path)+'</code></dd></dl>'+line('地址为设计中的站内路径。分类和标签沿用所属页，不重复存内容。');
 else if(panel==='order')h+='<h3>首页与主导航</h3>'+line('栏目可单独显示在首页或导航里。隐藏入口保留页面和路径。')+d.sections.map((g,i)=>'<div class="sort"><input aria-label="栏目名称 '+(i+1)+'" data-section="'+i+'" value="'+safe(g.title)+'"><div>'+btn('up:'+i,'上移','',i?'':'disabled')+btn('down:'+i,'下移','',i===d.sections.length-1?'disabled':'')+btn('hide:'+i,g.hidden?'恢复':'隐藏')+btn('copy:'+i,'复制')+'</div><div class="scopeRow">'+btn('web:'+i,g.hideHome?'加入首页':'移出首页')+btn('nav:'+i,g.hideNav?'加入导航':'移出导航')+btn('drop:'+i,'移除入口')+'</div></div>').join('')+btn('addPage','＋ 添加页面','outline');
 else{
  h+='<h3>'+f[0]+' <small>'+n.id+'</small></h3>'+line(safe(f[2]))+field('title',n.type==='home'?'首屏标题':schema[n.type][0],n.type==='home'?n.headline:n.title,'maxlength="120" placeholder="'+(n.type==='home'?'默认使用站名':'必填')+'"')+
  label(schema[n.type][1],'<textarea id="body" rows="3" placeholder="留空时不显示">'+safe(n.body)+'</textarea>');
  if(language==='en')h+=field('en','英文标题',n.en)+label('英文内容','<textarea id="bodyEN">'+safe(n.bodyEN)+'</textarea>');
  if(n.type==='product')h+=field('use','关联用途',n.use)+label('参数对照，每行一个指标','<textarea id="spec" rows="3" placeholder="指标及单位和方法 | A 值 | B 值">'+safe(n.spec)+'</textarea>')+line('竖线隔开两列值，0 与空项分开显示。这里只演示表格。');
  if(img){
   h+='<div class="sectiontitle">'+img+'</div>'+line('使用本机 PNG、JPG 或 WebP，只在当前标签页试排。')+
    '<div class="actions">'+btn('image:photo',n.photo?'换主图':'选主图','outline')+btn('image:compact',n.compact?'换竖图':'选手机图','outline')+'</div>';
   if(pic)h+=field('alt','图片说明',n.alt)+label('水平焦点','<input id="x" type="range" min="0" max="100" value="'+(n.x??50)+'">')+label('垂直焦点','<input id="y" type="range" min="0" max="100" value="'+(n.y??50)+'">')+'<div class="actions">'+btn('remove:photo','移除主图')+btn('remove:compact','移除竖图')+'</div>';
   if(role!=='admin')h+=line('管理员上传媒体。当前身份仅可使用已有授权素材或只读查看。');
  }
  h+='<div class="noteBox">'+safe(f[4])+'</div>'+btn('panel:source','查看字段与维护位置 ›','textlink');
 }
 return h+'</div></aside>'
}
function draw(top=false){
 const y=$('.canvas')?.scrollTop||0,sy=$('.tree ul')?.scrollTop||0,iy=$('.innerForm')?.scrollTop||0;
 const n=page(),d=doc(),s=state(),ed=show==='edit';
 const nav=btn('center','‹ 站点中心','quiet')+'<div class="brandbar"><span class="sigil" aria-hidden="true"></span><b>建站工作室</b><span class="badge">离线原型</span></div>';
 app.innerHTML='<header class="top">'+nav+'<select id="sites" aria-label="选择站点">'+opts(Object.fromEntries(work.map((s,i)=>[i,s.doc.name])),String(si))+'</select>'+
 (ed?btn('new','＋ 新建','quiet')+btn('config','站点设置','quiet')+btn('modules','业务模块','quiet')+btn('more','工具','quiet'):'<strong class="viewname">'+(show==='public'?'模拟公开版':'草稿预览')+'</strong>')+
 '<div class="push"></div>'+(ed?btn('history','版本','quiet')+btn('save','保存草稿','outline')+btn('preview','预览','outline')+btn('publish','模拟发布','primary'):btn('edit','返回编辑','primary'))+'</header>'+
 '<div class="tools"><div class="path">'+safe(d.goal)+'<span> / </span>'+safe(n.title)+'</div><div class="seg devices">'+[['auto','桌面'],['tablet','平板'],['phone','手机']].map(([id,t])=>btn('size:'+id,t,size===id?'active':'')).join('')+'</div><div class="right">'+(d.off?.includes('bilingual')?'':btn('language',language==='zh'?'中文 / EN':'EN / 中文','quiet'))+(ed?btn('undo','撤销','quiet',s.undo.length?'':'disabled')+btn('redo','重做','quiet',s.redo.length?'':'disabled'):'')+'</div></div>'+
 '<div class="layout '+(ed?'':'solo')+'">'+(ed?outline():'')+'<main class="canvas">'+(ed?'<div class="stageTools"><span>'+n.id+' · '+safe(sourceMap[n.type][0])+'</span><span id="dirty">'+(s.dirty?'本机改动未存快照':'当前标签页有效')+'</span></div>':'')+
 '<div class="web '+d.theme+' '+size+' '+(d.fx||'')+'" id="web" style="'+(d.color?'--accent:'+d.color:'')+'">'+content(n)+'</div></main>'+(ed?inspector(n):'')+'</div>'+
 '<footer class="status"><span>本机演示 · 不联网，不写业务库，刷新清空</span>'+ (ed?'<select id="role" aria-label="演示身份">'+opts(roles,role)+'</select>':'')+'<span>视图 '+(size==='auto'?'自适应':size==='tablet'?'768':'390')+'</span></footer>';
 if(ed){
  if(role!=='admin')app.querySelectorAll('[data-action^="image:"],[data-action^="remove:"],[data-action="publish"],[data-action="config"],[data-action="modules"],[data-action="new"]').forEach(b=>b.disabled=true);
  if(role!=='admin')app.querySelectorAll('.sort input,.sort button,[data-action="addPage"]').forEach(el=>el.disabled=true);
  if(role==='reader')app.querySelectorAll('.innerForm input,.innerForm textarea,.sort button,[data-action="save"],[data-action="addPage"],[data-action="undo"],[data-action="redo"]').forEach(b=>b.disabled=true);
  $('.tree ul').scrollTop=sy;$('.innerForm').scrollTop=top?0:iy;
 }
 $('.canvas').scrollTop=top?0:y;
}

function createDialog(chosen='blank'){
 let starters={blank:'空白 · 仅首页',services:'项目型 · 首页 / 项目 / 联系',catalog:'目录型 · 产品 / 资料 / 服务',brand:'品牌型 · 系列 / 专题 / 联系',copy:'复制本站结构（清空资料）',brief:'一句话建站 · 本地规则示例',ref:'参考已有结构 · 本地演示'};
 if(!work.length||si<0)delete starters.copy;
 popup('创建网站',select('starter','起步方式',starters,chosen)+field('newName','网站名称','','maxlength="80"')+field('newSlug','路径标识','','placeholder="英文小写、数字与短横线" maxlength="48"')+
 '<div id="assistNew" hidden>'+label('说明','<textarea id="brief" placeholder="描述希望展示的业务"></textarea>')+label('参考结构已获授权','<input id="grant" type="checkbox">')+btn('suggest','显示结构建议','outline')+'<p id="idea"></p></div>'+line('无需图片、域名或模型服务。创建的草稿仅保留在本标签页。')+'<div class="error" id="problem" role="alert"></div>'+btn('create','创建并编辑','primary'))
}
function starter(){
 const v=$('#starter').value,brief=$('#brief').value;
 if(v==='ref'&&!$('#grant').checked)return null;
 return ['ref','brief'].includes(v)?(/产品|设备|分类/.test(brief)?'catalog':/品牌|系列/.test(brief)?'brand':'services'):v
}
function create(){
 const name=$('#newName').value.trim(),slug=$('#newSlug').value.trim(),kind=starter(),bad=$('#problem');
 if(!kind)return bad.textContent='需要先说明参考结构的使用权。也可改用空白起步。';
 if(!name||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||['admin','sites','home','api'].includes(slug))return bad.textContent='请填名称和有效的站点路径。';
 if(work.some(s=>s.doc.slug===slug))return bad.textContent='这个路径已使用，请换一个。';
 const base=kind==='copy'?doc():starterSite(kind),k='N'+(++seq)+'-';
 let draft={name,slug,key:k,goal:'自建站点',theme:base.theme,layout:kind==='blank'?'group':base.layout,nodes:[],sections:[]};
 const rows=kind==='blank'?base.nodes.slice(0,1):base.nodes,ids=new Map(rows.map((n,i)=>[n.id,k+(i+1)]));
 const idsOf=xs=>(xs||[]).map(v=>ids.get(v)).filter(Boolean);
 draft.nodes=rows.map((n,i)=>({id:ids.get(n.id),title:i?(kind==='copy'?sourceMap[n.type][0]+' '+i:n.title):'首页',module:n.module,type:n.type,path:kind==='copy'&&i?'/page-'+i:n.path,items:idsOf(n.items)}));
 if(kind!=='blank')draft.sections=base.sections.map((s,i)=>({id:k+'m'+i,title:kind==='copy'?'栏目 '+(i+1):s.title,items:idsOf(s.items)}));
 draft.off=kind==='copy'?clone(base.off||[]):Object.keys(moduleGroups).filter(k=>!draft.nodes.some(x=>moduleGroups[k][1].includes(x.type)));
 work.push(make(draft));closeBox();switchSite(work.length-1);say('网站已创建为本地草稿')
}
function config(){
 let d=doc();
 popup('站点与外观',field('station','本站名称',d.name,'maxlength="80"')+select('theme','外观',themes,d.theme)+select('layout','首页结构',layouts,d.layout)+field('color','品牌主色（可选）',d.color,'placeholder="#17594D" maxlength="7"')+select('motion','切入效果（轻量示意）',{off:'静态',reveal:'内容展开',strata:'分层进入',ribbon:'曲线过渡'},d.fx||'off')+line('外观只改变编排和配色。站点名称、栏目和图片各自保存。减少动态时保持静止。')+'<div class="actions">'+btn('image:logo',d.logo?'换标志':'选本站标志','outline')+(d.logo?btn('remove:logo','移除标志','outline'):'')+btn('applyConfig','应用到草稿','primary')+'</div>');
}
function addPage(){
 popup('新增栏目与页面',field('addTitle','栏目名称')+field('addPath','页面路径，不含站点前缀','','placeholder="例如 works"')+select('addType','内容类型',Object.fromEntries(Object.entries(names).filter(([v])=>v!=='home')),'page')+select('parent','放置位置',{'root':'首页与主导航',...Object.fromEntries(doc().nodes.slice(1).map(n=>[n.id,n.title+' 的下级']))},'root')+line('可独立创建栏目或挂到已有页面下。相关业务模块需单独开启。')+'<div class="error" id="problem" role="alert"></div>'+btn('append','添加到本站','primary'))
}
function publish(){
 if(role!=='admin')return say('当前身份不能模拟站点发布');
 let d=doc(),issues=[];
 for(const n of d.nodes){
  if((n.photo||n.compact)&&!n.alt?.trim())issues.push([n.id,'缺少图片说明']);
  if(!n.title.trim())issues.push([n.id,'缺少标题']);
  if(language==='en'&&n.type!=='lang'&&!n.en?.trim())issues.push([n.id,'缺英文标题']);
 }
 if(state().conflict)return conflict();
 if(issues.length)return popup('请先处理以下内容',line('点击问题回到对应页面。你的修改仍在草稿中。')+issues.map(([id,w])=>btn('issue:'+id,safe(id+' '+node(id).title+' · '+w),'destination')).join(''));
 const s=state();
 popup('模拟发布',line('仅在这个浏览器标签页中生成独立快照。外网不会出现任何变化。')+
 '<h3>'+safe(d.name)+'</h3>'+line('当前版本 '+s.rev+' · '+safe(page().title)+' · '+d.nodes.length+' 个结构项')+
 select('scope','变更范围',s.published?{page:'当前一页（保留其他草稿）',appearance:'仅外观（主题、布局和动效）'}:{first:'首次发布本站结构'},s.published?'page':'first')+
 '<div class="error" role="alert" id="problem"></div><div class="actions">'+btn('interrupt','模拟中断','outline')+btn('commit:'+s.rev,'生成模拟快照','primary')+'</div>')
}
function commit(version){
 const s=state(),scope=$('#scope').value,d=s.doc;
 if(+version!==s.rev||role!=='admin')return say('版本或权限已变化，重新检查。');
 if(scope==='first')s.published=clone(d);
 else if(scope==='appearance')for(const k of ['theme','layout','fx','color'])s.published[k]=d[k];
 else{
  const at=s.published.nodes.findIndex(n=>n.id===page().id);
  if(at<0)return $('#problem').textContent='此页尚无公开版本。新增栏目合并发布需另行处理。';
  s.published.nodes[at]=clone(page());
 }
 s.snaps.unshift({rev:s.rev,doc:clone(s.published),scope});if(scope==='first')s.dirty=false;
 closeBox();show='public';draw(true);say('已切换到模拟公开版。没有发布到真实网站。')
}
function historyView(){
 const s=state();
 popup('本页会话中的版本',(s.published?btn('public','查看模拟公开版','outline'):'')+line('恢复只生成新的草稿，不覆盖已发布的快照。原型不保存到硬盘。')+
 (s.snaps.length?s.snaps.map((snap,i)=>'<div class="version"><b>版本 '+snap.rev+' · '+({first:'首次发布',appearance:'仅外观',page:'单页'}[snap.scope]||'草稿')+'</b><div>'+btn('restore:'+i,'恢复此页','quiet')+(role==='admin'?btn('appearance:'+i,'仅恢复外观','quiet'):'')+'</div></div>').join(''):line('尚未保存过快照。')))
}
function conflict(){
 state().conflict=true;
 popup('版本冲突演示',line('模拟另一位编辑先保存同一页。选择要保留的标题后才能继续保存。')+field('mine','你的标题',page().headline||page().title)+field('remote','模拟另一版本的标题',page().title+'（另一版本）')+'<div class="actions">'+btn('merge:mine','保留我的修改','primary')+btn('merge:remote','使用另一版本','outline')+'</div>')
}
function tools(){
 popup('工作室工具',line('故障操作只影响当前演示，不连接后台。')+'<div class="toolgrid">'+btn('library','本站素材与引用','outline')+btn('offline','离线助手与局部改版','outline')+btn('conflict','模拟版本冲突','outline')+btn('expire','模拟预览过期','outline')+btn('settings','模型配置边界','outline')+btn('tree','查看栏目与数据源','outline')+'</div>')
}
function askImage(kind){
 if(!writable()||role!=='admin')return;
 fileTarget={si,id:page().id,kind};$('#picker').value='';$('#picker').click();
}
$('#picker').addEventListener('change',async e=>{
 const file=e.target.files[0],b=fileTarget;if(!file||!b)return;
 if(!['image/png','image/webp','image/jpeg'].includes(file.type)||file.size>25*1024*1024)return say('请使用小于 25 MB 的 PNG、JPG 或 WebP 图片。');
 const url=URL.createObjectURL(file),img=new Image();img.src=url;
 try{await img.decode()}catch{URL.revokeObjectURL(url);return say('图片无法读取。原图保留。')}
 if(role!=='admin'||!writable()||b.si!==si||b.id!==page().id){URL.revokeObjectURL(url);return}
 closeBox();mutate(d=>{if(b.kind==='logo')d.logo=url;else page()[b.kind]=url});say('本机试排。可在编辑内容中调整焦点，刷新后清空。')
});
document.addEventListener('input',e=>{
 const el=e.target,k=el.id;
 if(k==='findSite')return listSites();
 if(k==='search'){document.querySelectorAll('[data-search]').forEach(r=>r.hidden=!r.dataset.search.toLowerCase().includes(el.value.toLowerCase()));return}
 if(!writable()||!el.closest('.innerForm'))return;
 if(el.dataset.section!=null){mutate(d=>d.sections[+el.dataset.section].title=el.value,true)}
 else if(['title','body','x','y','alt','en','bodyEN','spec','use'].includes(k)){
  let prop=k==='title'&&page().type==='home'?'headline':k;
  mutate(()=>page()[prop]=el.value,true)
 }else return;
 $('#web').innerHTML=content(page());$('#dirty').textContent='有未保存的本地修改';
 const current=$('.tree .picked span');if(current)current.textContent=page().title;
 document.querySelector('[data-action="undo"]').disabled=false;
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='stateFilter')return listSites();
 if(t.id==='sites')switchSite(+t.value);
 if(t.id==='role'){role=t.value;draw()}
 if(t.id==='starter')$('#assistNew').hidden=!['brief','ref'].includes(t.value);
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-action]');if(!b)return;
 const [a,id]=b.dataset.action.split(':'),i=Number(id),s=state(),d=s?doc():null;
 if(a==='center'){lastFilter='all';return siteCenter()}
 if(a==='start')return createDialog(id);
 if(a==='openSite')return switchSite(i);
 if(a==='examples')return examples();
 if(a==='loadExample')return loadExample(i);
 if(a==='cloneSite'){si=i;return createDialog('copy')}
 if(a==='pause'){work[i].paused=!work[i].paused;return listSites()}
 if(a==='modules'&&role==='admin')return moduleBox();
 if(a==='applyModules'&&role==='admin'){
  const off=[...box.querySelectorAll('[data-mod]')].filter(n=>!n.checked).map(n=>n.dataset.mod);
  closeBox();mutate(d=>d.off=off);
  if(off.includes('bilingual'))language='zh';draw();return
 }
 if(!dashboard&&role!=='admin'&&['modules','applyModules','applyConfig','publish','addPage','append','nav','web','drop','copy','up','down','hide','adopt','appearance','commit'].includes(a))return say('此操作限管理身份。');
 if(!writable()&&['create','append','commit','restore','appearance','merge','save','applyConfig','adopt','conflict','addPage'].includes(a))return say('仅在有编辑权限的草稿中可操作');
 switch(a){
 case 'go':go(id);break;
 case 'back':go(stack.pop()||home().id,true);break;
 case 'close':closeBox();break;
 case 'size':size=id;draw();break;
 case 'mode':mode=id;draw();break;
 case 'language':language=language==='zh'?'en':'zh';draw();break;
 case 'zh':language='zh';draw();break;
 case 'new':createDialog();break;
 case 'suggest':$('#idea').textContent=starter()?('本地建议 · '+({catalog:'设备目录、技术资料与服务',services:'项目、详情与联系',brand:'系列、材质与联系'}[starter()])):'请先确认使用权。';break;
 case 'create':create();break;
 case 'role':break;
 case 'config':config();break;
 case 'applyConfig':{
   const name=$('#station').value.trim();if(!name){$('#station').focus();return}
   const color=$('#color').value.trim();
   if(color){const el=$('#color');const rgb=/^#[0-9a-f]{6}$/i.test(color)?color.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4):null;
   const fail=!rgb?'请填写六位十六进制品牌色。':rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.16?'颜色太浅，和白色文字的对比不足，请选深一点的颜色。':'';
   el.setCustomValidity(fail);el.oninput=()=>el.setCustomValidity('');if(fail){el.reportValidity();return}}
   const data={name,color,layout:$('#layout').value,theme:$('#theme').value,fx:$('#motion').value};closeBox();mutate(doc=>Object.assign(doc,data));break}
 case 'panel':panel=id;draw();$('.innerForm').scrollTop=0;break;
 case 'up':move(i,-1);break;
 case 'down':move(i,1);break;
 case 'hide':mutate(d=>d.sections[i].hidden=!d.sections[i].hidden);break;
 case 'web':mutate(d=>d.sections[i].hideHome=!d.sections[i].hideHome);break;
 case 'nav':mutate(d=>d.sections[i].hideNav=!d.sections[i].hideNav);break;
 case 'drop':mutate(d=>d.sections.splice(i,1));say('已移除入口，原页面保留。可撤销。');break;
 case 'copy':mutate(d=>{let g=clone(d.sections[i]);g.id='part-'+(++seq);g.title+='（副本）';d.sections.splice(i+1,0,g)});break;
 case 'addPage':addPage();break;
 case 'append':{
   const t=$('#addTitle').value.trim(),u=$('#addPath').value.trim(),type=$('#addType').value;
   if(!t||!/^([a-z0-9]+(-[a-z0-9]+)*)(\/[a-z0-9]+(-[a-z0-9]+)*){0,3}$/.test(u)||u.split('/').some(p=>p.length>48)||/^(home|admin|api|sites|products|news|downloads|careers|ir|support|suppliers|certificates)(\/|$)/.test(u)||d.nodes.some(n=>n.path.split(/[?#]/)[0]==='/'+u))return $('#problem').textContent='请输入标题与未占用的英文路径，避免保留地址。';
   const id='P'+(++seq),parent=$('#parent').value;closeBox();mutate(doc=>{doc.nodes.push({id,title:t,path:'/'+u,type,items:[]});if(parent==='root')doc.sections.push({id:'m'+seq,title:t,items:[id]});else node(parent).items.push(id)});go(id);if(!allowed(node(id)))say('已建草稿。请在业务模块中开启对应入口。');break}
 case 'remove':if(role==='admin'){closeBox();mutate(d=>{if(id==='logo')delete d.logo;else delete page()[id]})}break;
 case 'image':askImage(id);break;
 case 'undo':changes(-1);break;
 case 'redo':changes(1);break;
 case 'preview':show='preview';expired=false;draw(true);break;
 case 'edit':show='edit';draw();break;
 case 'save':save();break;
 case 'history':historyView();break;
 case 'public':closeBox();show='public';draw(true);break;
 case 'publish':publish();break;
 case 'interrupt':closeBox();say('模拟中断。公开内容未更改，可重新发布。');break;
 case 'issue':closeBox();go(id);break;
 case 'commit':commit(id);break;
 case 'restore':case 'appearance':{
   const prior=s.snaps[i].doc;const v=prior.nodes.find(n=>n.id===page().id);closeBox();
   if(a==='restore'&&!v)return say('此版本还没有该页面。');
   mutate(d=>{if(a==='restore')d.nodes[d.nodes.findIndex(n=>n.id===page().id)]=clone(v);else for(const k of ['layout','theme','fx','color'])d[k]=prior[k]});say('已恢复到新草稿。模拟公开版不变。');break}
 case 'more':tools();break;
 case 'library':popup('本站素材与引用',line('这里只列当前结构使用的本机图片，选择图片不更改源文件。')+(d.logo?'<p>站点标志 · 页头</p>':'')+(d.nodes.filter(n=>n.photo||n.compact).map(n=>btn('issue:'+n.id,safe(n.title)+' · '+(n.photo?'主图 ':'')+(n.compact?'手机图':''),'destination')).join('')||line('暂无页面图片。')));break;
 case 'tree':popup('栏目与数据源',d.nodes.map(n=>btn('issue:'+n.id,safe(n.title)+'　'+safe(sourceMap[n.type][2]),'destination')).join(''));break;
 case 'offline':popup('局部改版演示',line('本地规则只调整首页布局。站名、产品、联系方式与图片保持不变。无模型请求。')+select('variant','候选布局',layouts,d.layout==='split'?'group':'split')+btn('adopt','应用到草稿','primary')+btn('close','舍弃','quiet'));break;
 case 'adopt':{const layout=$('#variant').value;closeBox();mutate(d=>d.layout=layout);go(home().id);break}
 case 'settings':popup('模型配置边界',line('服务商与密钥由正式系统的超管设置。当前原型只使用本地规则，外部调用与重试均为 0。没有密钥输入框。'));break;
 case 'conflict':conflict();break;
 case 'merge':{const value=$('#'+id).value;closeBox();s.conflict=false;mutate(()=>page()[page().type==='home'?'headline':'title']=value);say('已合并为本地草稿，请保存快照。');break}
 case 'expire':closeBox();expired=true;show='preview';draw();break;
 case 'renew':expired=false;draw();break;
 }
});
document.addEventListener('keydown',e=>{if(!dashboard&&e.key==='Escape'&&!box.open&&show!=='edit'){show='edit';draw()}});

let dashboard=true,lastFilter='all';
function starterSite(k){
 const t=templates.find(x=>x.key===k)||templates[0];
 const nodes=[{id:'p0',title:'首页',path:'/',type:'home',items:[]}],sections=[];
 t.entries.forEach(([title,path,type,parent],i)=>{
  const id='p'+(i+1);
  nodes.push({id,title,type,path:'/'+path,items:[]});
  if(parent!=null)nodes[parent+1].items.push(id);
  else sections.push({id:'s'+i,title,items:[id]});
 });
 return {nodes,sections,layout:t.layout,theme:'navy'}
}
function siteCenter(){
 dashboard=true;show='edit';role='admin';closeBox();
 app.innerHTML='<div class="platform"><header class="platformHead"><div class="brandbar"><span class="sigil"></span><b>网站管理平台</b></div><span class="badge">本机原型</span><span class="push"></span>'+btn('examples','浏览结构示例','quiet')+btn('new','＋ 新建网站','primary')+'</header>'+
 '<main class="portfolio"><div class="sectionTop"><div><h1>站点中心</h1><p>独立设置每个网站的品牌、栏目、素材和发布版本。</p></div><span class="count">当前共　<b>'+work.length+'</b> 个网站</span></div>'+
 (work.length?'<div class="filter"><input id="findSite" aria-label="搜索站点" placeholder="查找站名或路径"><select id="stateFilter" aria-label="筛选状态">'+opts({all:'全部状态',draft:'草稿站',live:'已模拟发布',paused:'已暂停'},lastFilter)+'</select></div><div class="sitesTable" id="sitesTable"></div>':
 '<section class="zero"><div class="zeroCopy"><h2>建立第一个网站</h2><p>只需名称和访问路径。可以先搭栏目，照片、产品和公司资料以后再补。</p>'+btn('new','从空白开始　＋','primary')+'</div><div class="mapExample" aria-label="通用站点结构图"><b>首页</b><div><span>栏目</span><span>内容页</span><span>业务模块</span></div></div></section>')+
 '<div class="starterHeading"><h2>选用起步结构</h2><span>起步后可以增设栏目、改布局或换主题</span></div><div class="starterRow">'+templates.slice(1).map(t=>btn('start:'+t.key,'<span class="mini '+t.layout+'"><i></i><i></i><i></i></span><b>'+t.title+'　↗</b><span>'+t.hint+'</span>','starter')).join('')+'</div>'+
 '<div class="platformNote"><b>离线设计演示</b><span>变更和试放照片仅在当前标签页有效。无账号连接、无文件上传、无实际发布。刷新后从空白开始。</span></div></main></div>';
 if(work.length)listSites();
}
function listSites(){
 const q=$('#findSite').value.trim().toLowerCase(),f=$('#stateFilter').value;lastFilter=f;
 $('#sitesTable').innerHTML=work.map((s,i)=>{
 const d=s.doc,t=s.paused?'paused':s.published?'live':'draft';
 if((f!=='all'&&t!==f)||!(d.name+' '+d.slug).toLowerCase().includes(q))return '';
 return '<div class="siteRow"><div><b>'+safe(d.name)+'</b><small>/sites/'+safe(d.slug)+'</small></div><span>'+d.nodes.length+' 个结构项</span><span>'+({paused:'暂停访问',draft:'草稿站',live:'已模拟发布'}[t])+(s.dirty?' · 已修改':'')+'</span><div class="actions">'+btn('openSite:'+i,'进入工作室','outline')+btn('cloneSite:'+i,'复制结构','quiet')+btn('pause:'+i,s.paused?'恢复访问':'暂停访问','quiet')+'</div></div>'
 }).join('')||'<p class="empty">没有匹配的网站。可修改筛选条件。</p>';
}
function examples(){
 if(!window.optionalExamples){
  const file=document.createElement('script');file.src='examples.js';
  file.onload=examples;file.onerror=()=>say('未附示例包，空白建站与起步结构仍可使用。');document.head.append(file);return
 }
 popup('可选的结构案例',line('每次只载入选中的结构。没有预置照片、业务记录、价格或联系方式。')+
 window.optionalExamples.map((s,i)=>btn('loadExample:'+i,safe(s.name)+'　<span>'+s.nodes.length+' 个结构项　＋</span>','destination')).join(''))
}
function loadExample(i){
 const src=window.optionalExamples?.[i];if(!src)return;
 const cur=work.findIndex(w=>w.sample===src.key);
 if(cur>=0){closeBox();return switchSite(cur)}
 const next=make(src);next.sample=src.key;
 if(work.some(w=>w.doc.slug===next.doc.slug)){let j=1;while(work.some(w=>w.doc.slug===src.slug+'-'+j))j++;next.doc.slug=src.slug+'-'+j}
 work.push(next);closeBox();switchSite(work.length-1);
}
function moduleBox(){
 const d=doc();
 popup('业务模块',line('独立开关只作用于本站。关闭后隐藏相关栏目和直接入口，保留编辑资料。')+
 Object.entries(moduleGroups).map(([k,v])=>'<label class="check"><input type="checkbox" data-mod="'+k+'" '+flags(!d.off?.includes(k))+'>'+v[0]+'</label>').join('')+btn('applyModules','应用到本站','primary'))
}
const moduleGroups={products:['产品与分类',['catalog','product','category']],prices:['产品价格',['prices']],news:['新闻与文章',['news','article']],procurement:['招采公告',['notice']],downloads:['资料下载',['docs']],careers:['岗位招聘',['job']],bilingual:['中英文切换',['lang']]};
function allowed(n,d=doc()){return Boolean(n)&&!(n.disabled||(d.off||[]).some(k=>moduleGroups[k]?.[1].includes(n.type)||n.module===k))}

siteCenter();
