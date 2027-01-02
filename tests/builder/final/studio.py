"""QY-52 · 仅在隔离候选的回环服务和空工作室运行。截图留给后续同稿复核。"""

import re
from datetime import datetime, timezone
from typing import NamedTuple
from urllib.parse import urlsplit

from playwright.sync_api import expect


class Design(NamedTuple):
    code: str
    pack: str
    name: str
    short: str
    theme: str
    lead: str
    title: str
    logo: str
    artwork: tuple[str, ...]
    cases: tuple[str, str]

    @property
    def slug(self):
        return "qy52-" + self.pack

    @property
    def scene(self):
        return self.code + "D01"


DESIGNS = (
    Design("G", "group", "山东恒源石油化工股份有限公司", "恒源股份", "enterprise-navy",
           "gd01-lead", "创新、开放、融合、共赢", "group-hysh", ("G-M37", "G-M10", "G-M28"),
           ("SITE-001", "SITE-002")),
    Design("C", "carbon", "恒源碳材料股份有限公司", "恒源碳材", "industrial-blue-dark",
           "cd01-lead", "油系针状焦", "carbon-hengyuan", ("C-M04",), ("SITE-025", "SITE-026")),
    Design("R", "ruilai", "瑞来新材料（山东）有限公司", "瑞来新材料", "modern-chemical",
           "rd-maleic", "顺酐", "ruilai-white", ("R-M20",), ("SITE-049", "SITE-050")),
)
STUDIO_CASES = (
    "ADM-001", "ADM-002", "ADM-003", "ADM-004", "ADM-013", "ADM-014",
    "ADM-015", "ADM-016", "ADM-029", "ADM-030", "ADM-033", "ADM-034",
    "QY-C-EDIT", "QY-C-RELEASE", "QY-R-EDIT", "QY-R-RELEASE",
    *(case for design in DESIGNS for case in design.cases),
)


def _require(ok, message):
    if not ok:
        raise AssertionError(message)


def _provision(session, design):
    # 仅创建空首页与股份双城入口必须的两个独立目标。正文、图位和版式由工作室写入。
    pages = [dict(key="home", slug="home", title="首页", role="home", leadMode="none", blocks=[])]
    if design.code == "G":
        for key, slug, title in (("linyi", "industries/carbon", "高端碳材料"),
                                 ("port-dickson", "international", "海外炼化")):
            pages.append(dict(key=key, slug=slug, title=title, role="standard", leadMode="none",
                              blocks=[dict(type="intro", key="lead", variant="text", title=title)]))
    plan = dict(schemaVersion="1.0", pages=pages,
                navigation=[dict(to=p["key"], label=p["title"]) for p in pages],
                site=dict(name=design.name, shortName=design.short, slug=design.slug,
                          primaryLocale="zh", locales=["zh"], starterKey="brand",
                          modules=[] if design.code == "G" else ["products"],
                          theme=design.theme, catalogMode="standard"))
    created = session.api("POST", "sites", dict(requestId=design.slug + "-create", plan=plan), status=201)
    site_id = created["siteId"]
    _require(created["state"] == "ready" and set(created["pageIds"]) == {p["key"] for p in pages}
             and len(set(created["pageIds"].values())) == len(pages), "创建回执与合成页面不一致")
    # 建站后创始人的授权版本改变，旧会话范围不能继续写入。
    current = session.refresh()
    site = next(row for row in current["sites"] if row["id"] == site_id)
    _require(site["slug"] == design.slug and site["state"] == "staging" and not site["published"]
             and site["permissions"]["first"] and site["revision"] == created["revision"], "首次发布权限或站点不符")
    grant = session.api("POST", f"sites/{site_id}/lifecycle",
                        dict(requestId=design.slug + "-original", action="brand",
                             baseRevision=site["revision"], brandPack=design.pack))
    _require(grant["siteId"] == site_id and grant["revision"] == site["revision"] + 1
             and grant["state"] == "staging", "品牌授权改变了错误的站点或状态")
    return site_id, created["pageIds"], grant["revision"]


def _width(page, width):
    page.set_viewport_size(dict(width=width, height=900 if width == 1440 else 844))


def _capture(session, page, case):
    page.evaluate("window.scrollTo({top: 0, left: 0, behavior: 'instant'})")
    session.capture(page, case)


def _button(root, label):
    return root.get_by_role("button", name=label, exact=True)


def _submit(session, page, button, method, path):
    url = session.base + "/api/builder/v1/" + path
    with page.expect_response(lambda r: r.url == url and r.request.method == method) as sent:
        button.click()
    response = sent.value
    # 只记业务动作及回执编号，禁写会话、预览地址、请求正文或原始响应。
    row = dict(method=method, path=path, status=response.status, source="studio", case=session.book["current"],
               at=datetime.now(timezone.utc).isoformat())
    session.book["actions"].append(row)
    _require(response.status == 200 and "no-store" in response.headers.get("cache-control", ""),
             f"{method} {path} 返回状态或缓存策略不符")
    result = response.json()
    _require(result["sessionScope"] == session.scope, "工作室操作的账号范围已变化")
    for field in ("revision", "eventId", "changeId"):
        if str(result.get(field)).isdecimal():
            row[field] = str(result[field])
    return response.request.post_data_json, result


def _overview(session, page, sites):
    _width(page, 1440)
    reply = page.goto(session.base + "/admin?overview=1")
    _require(reply and reply.status == 200, "工作室入口不可用")
    studio = page.locator("#website-studio")
    cards = studio.get_by_role("region", name="网站卡片")
    center = studio.get_by_role("region", name="多站中心")
    for index, root in enumerate((cards, center)):
        first = 1 + 2 * index
        if index:
            session.begin("ADM-003")
            _button(studio, "多站中心列表").click()
        for offset, width in enumerate((1440, 390)):
            case = f"ADM-{first + offset:03d}"
            if offset:
                session.begin(case)
            _width(page, width)
            expect(root).to_be_visible(timeout=30000)
            expect(root.locator("[data-workbench-site]")).to_have_count(len(sites))
            for site_id, _, _ in sites:
                expect(root.locator(f'[data-workbench-site="{site_id}"]')).to_have_count(1)
            _capture(session, page, case)
        _width(page, 1440)


def _brand(session, page, design, site_id, revision):
    # 列表与卡片共用按站点编号绑定的「更多操作」，不依赖刷新后的排序。
    page.locator(f'#website-studio [data-workbench-site="{site_id}"]').click()
    menu = page.get_by_role("dialog", name=design.name, exact=True)
    _button(menu, "品牌与页眉页脚").click()
    panel = page.get_by_role("region", name="品牌与页眉页脚", exact=True)
    _button(panel, "标志与名称").click()
    background = "深底" if design.code == "R" else "白底"
    for label in ("页眉标志", "页脚标志"):
        box = panel.get_by_role("combobox", name=label, exact=True)
        box.select_option(label=f"{design.short} · R14 · {background}")
    _button(panel, "保存外观草稿").click()
    dialog = page.get_by_role("dialog", name="核对草稿改动")
    sent, result = _submit(session, page, _button(dialog, "确认保存草稿"), "PATCH", f"sites/{site_id}/draft")
    identity = sent["changes"]["brandIdentity"]
    mark = identity["header"]
    _require(identity["footer"] == mark and mark.startswith(site_id + ":")
             and f":asset:{design.pack}:R14:" in mark and sent["baseRevision"] == revision
             and result["revision"] == revision + 1 and result["issues"] == [], "原件或外观草稿版本不符")
    expect(panel.get_by_text(f"已保存 v{revision + 1} 草稿，公开内容尚未改变。")).to_be_visible()
    if design.code == "G":
        _capture(session, page, "ADM-013")
        session.begin("ADM-014")
        # 保存回执将整个外观表单锁定。从编辑器重新打开同一版草稿，
        # 核对页眉、页脚沿用原标志后，再切换可以操作的手机预览。
        _button(panel, "返回编辑").click()
        editor = page.get_by_role("region", name="页面工作室", exact=True)
        editor.get_by_role("button", name=re.compile("^切换页面，")).click()
        _button(editor, "主题与品牌").click()
        _button(page.get_by_role("region", name="主题管理", exact=True), "品牌管理").click()
        _button(panel, "标志与名称").click()
        saved_mark = f"{site_id}:{result['revision']}:" + mark.split(":", 2)[2]
        for label in ("页眉标志", "页脚标志"):
            expect(panel.get_by_role("combobox", name=label, exact=True)).to_have_value(saved_mark)
        _width(page, 390)
        phone = _button(panel, "手机")
        phone.click()
        expect(phone).to_have_attribute("aria-pressed", "true")
        preview = panel.locator('[data-size="phone"]')
        expect(preview).to_be_visible()
        preview.scroll_into_view_if_needed()
        expect(preview).to_be_in_viewport()
        session.capture(page, "ADM-014")
        _width(page, 1440)
        session.begin("ADM-015")
    _button(panel, "返回编辑").click()
    return revision + 1


def _home(root, design):
    scene = root.locator(f'[data-{design.pack}-design="{design.scene}"]')
    lead = scene.locator(f'[data-block-key="{design.lead}"]')
    heading = lead.locator("h1")
    expect(heading).to_be_visible(timeout=20000)
    # 股份 D 首屏将顿号排成两组装饰分隔符，原稿字段仍必须保留顿号。
    _require(re.sub(r"\s+", "", heading.text_content()) == design.title.replace("、", ""),
             f"{design.scene} 主标题与定稿不一致")
    return lead


def _signed(root, selector, design, candidate):
    expect(root.locator(selector)).to_be_visible(timeout=25000)
    doc = root.frame_locator(selector)
    expect(doc.locator(f'[data-preview-candidate="{candidate}"]')).to_have_count(1)
    _home(doc, design)


def _edit(session, page, design, site_id, ids):
    editor = page.get_by_role("region", name="页面工作室", exact=True)
    toolbar = editor.locator("[data-page-toolbar]")
    expect(toolbar).to_contain_text(design.name + " / 首页")
    editor.locator("summary").filter(has_text="选用页面模板").click()
    editor.get_by_role("combobox", name="页面样稿").select_option(design.scene)
    editor.get_by_role("checkbox", name=re.compile("^用定稿替换本页草稿")).check()
    home = ids["home"]
    _button(editor, "应用到草稿").click()
    sent, saved = _submit(session, page, _button(toolbar, "保存草稿"), "PATCH", f"sites/{site_id}/draft")
    _require(sent["pageId"] == home and saved["revision"] == sent["baseRevision"] + 1
             and saved["issues"] == [], "首页保存未完成或页面编号不符")
    expect(toolbar.get_by_role("status")).to_contain_text(f'v{saved["revision"]} · 已保存')
    # 等待本次保存触发的工作室预览完成，再串行发起独立回读。
    frame = 'iframe[title="已保存的页面画布"][data-preview-candidate]'
    expect(editor.locator(frame)).to_be_visible(timeout=25000)
    candidate = editor.locator(frame).get_attribute("data-preview-candidate")
    _require(re.fullmatch("[a-f0-9]{64}", candidate), "缺少画布候选版本")
    _signed(editor, frame, design, candidate)
    draft = session.api("GET", f"sites/{site_id}/pages/{home}/zh")
    fields = draft["fields"]
    lead = fields["layout"][0]
    _require(draft["id"] == home and draft["siteId"] == site_id and draft["revision"] == saved["revision"]
             and draft[design.pack + "Design"] and fields["title"] == design.name and fields["leadMode"] == "auto"
             and lead["blockKey"] == design.lead and lead["title"] == design.title, "工作室草稿回读不一致")
    if design.code == "G":
        _require({r["key"]: r["targetPageId"] for r in lead["locations"]} ==
                 {"left": int(ids["linyi"]), "right": int(ids["port-dickson"])}, "股份双城去向不符")
    if design.code == "G":
        _capture(session, page, "ADM-015")
        session.begin("ADM-016")
        _width(page, 390)
        _signed(editor, frame + '[width="390"]', design, candidate)
        _capture(session, page, "ADM-016")
        _width(page, 1440)
        session.begin("ADM-029")
        expect(editor.locator(frame + '[width="1440"]')).to_be_visible()
        _button(toolbar, "预览").click()
        preview = page.get_by_role("dialog", name="设备预览")
        _signed(preview, 'iframe[width="1440"]', design, candidate)
        _capture(session, page, "ADM-029")
        session.begin("ADM-030")
        _button(preview.get_by_role("group", name="预览宽度"), "390").click()
        _width(page, 390)
        expect(preview.locator("iframe")).to_have_count(1)
        _signed(preview, 'iframe[width="390"]', design, candidate)
        _capture(session, page, "ADM-030")
        _width(page, 1440)
        _button(preview, "返回编辑").click()
        _signed(editor, frame, design, candidate)
    else:
        _capture(session, page, f"QY-{design.code}-EDIT")
    return candidate, saved["revision"]


def _publish(session, page, design, site_id, ids, site_revision, candidate, page_revision):
    case = "ADM-033" if design.code == "G" else f"QY-{design.code}-RELEASE"
    session.begin(case)
    path = "/sites/" + design.slug
    before = session.visitor.request.get(session.base + path, max_redirects=0)
    session.book["actions"].append(dict(method="GET", path=path, status=before.status,
                                        source="anonymous-before-release", case=case,
                                        at=datetime.now(timezone.utc).isoformat()))
    _require(before.status == 404, "未发布的站点必须对访客不可见")
    _button(page.locator("[data-page-toolbar]"), "发布中心").click()
    panel = page.get_by_role("region", name="发布中心", exact=True)
    sent, check = _submit(session, page, _button(panel, "发布前检查"), "POST", f"sites/{site_id}/check")
    versions = check["revisionSet"]
    targets = {"site/" + site_id, *("page/" + key for key in ids.values())}
    _require(sent["scope"] == "first" and sent["candidateId"] == candidate and sent["locales"] == ["zh"]
             and check["canPublish"] and check["issues"] == [] and check["release"]["canConfirm"]
             and check["release"]["visitorPath"] == path and versions["site/" + site_id] == site_revision
             and versions["page/" + ids["home"]] == page_revision
             and versions[f'candidate/{ids["home"]}:zh:{candidate}'] == 1, "发布检查与已保存的首页不一致")
    compare = panel.get_by_role("region", name="页面版本对照")
    expect(compare.locator("[data-candidate-id]")).to_have_attribute("data-candidate-id", candidate)
    _signed(compare, '[data-version="draft"] iframe[width="1440"]', design, candidate)
    if design.code == "G":
        _capture(session, page, case)
        case = "ADM-034"
        session.begin(case)
        _width(page, 390)
        _button(compare, "手机").click()
        _signed(compare, '[data-version="draft"] iframe[width="390"]', design, candidate)
    _button(panel, "确认核准并发布").click()
    dialog = page.get_by_role("dialog", name="确认首次发布？")
    body, receipt = _submit(session, page, _button(dialog, "确认发布"), "POST", f"sites/{site_id}/publish")
    objects = receipt["objects"]
    _require(body["revisionSet"] == versions and body["scope"] == "first" and body["targets"] == sent["targets"]
             and body["locales"] == ["zh"] and receipt["visitorPath"] == path
             and len(objects) == len(targets) and {o["kind"] + "/" + o["id"] for o in objects} == targets
             and all(o["state"] == "published" and o["revision"] == versions[o["kind"] + "/" + o["id"]] + 1
                     for o in objects), "发布回执的对象、版本或去向有误")
    expect(panel.get_by_text(f'发布完成 · 变更单 {receipt["changeId"]} · 事件 {receipt["eventId"]}')).to_be_visible()
    expect(panel.get_by_role("link", name=re.compile("^打开访客页面"))).to_have_attribute("href", path)
    _capture(session, page, case)
    session.book["cases"][case].update(siteId=site_id, pageId=ids["home"], pageRevision=page_revision,
                                      siteRevision=site_revision, changeId=receipt["changeId"], eventId=receipt["eventId"])
    return path


def _visitor(session, page, design, home, path):
    version = None
    for case, width in zip(design.cases, (1440, 390), strict=True):
        session.begin(case)
        _width(page, width)
        response = page.goto(session.base + path)
        _require(response and response.status == 200 and page.url == session.base + path, "匿名首页未直接打开")
        marker = page.locator(f'[data-public-page="{home}"][data-public-language="zh"]')
        expect(marker).to_have_attribute("data-public-version", version or re.compile("^[a-f0-9]{64}$"))
        version = marker.get_attribute("data-public-version")
        expect(page.locator("[data-preview-candidate]")).to_have_count(0)
        lead = _home(marker, design)
        logo = marker.locator('header img.hyp-logo')
        expect(logo).to_have_attribute("src", f"/qianyu/brands/{design.logo}-r14.png")
        _require(logo.evaluate("image => image.complete && image.naturalWidth > 0"), "品牌原件未加载")
        for asset in design.artwork:
            # 瑞来分子动效可同时显示同源海报，只核对工作室实际绑定的主图。
            slot = {"G-M37": ".orbit", "G-M10": '[data-image-slot="locations.left.media"]',
                    "G-M28": '[data-image-slot="locations.right.media"]'}.get(asset, '[data-image-slot="media"]')
            image = lead.locator(f'{slot} img[src*="/{asset}-r14"]')
            source = image.evaluate("image => image.complete && image.naturalWidth > 0 && image.currentSrc")
            _require(source and source.startswith(session.base + "/qianyu/") and f"/{asset}-r14" in source,
                     f"{design.scene} 首屏缺少 {asset} 原图或批准的派生图")
        if design.code == "G":
            for city, slug in (("高端碳材料", "industries/carbon"), ("海外炼化", "international")):
                link = lead.get_by_role("link", name=re.compile(city))
                expect(link).to_have_attribute("href", path + "/" + slug)
        _capture(session, page, case)
        session.book["cases"][case].update(pageId=home, publicVersion=version)


def run_studio(session):
    session.begin("ADM-001")
    _require(urlsplit(session.base).hostname in {"127.0.0.1", "::1", "localhost"}, "仅限本机回环")
    initial = session.refresh()
    _require(initial["sites"] == [] and initial["managedSites"] == [], "千屿夹具要求隔离空库")
    sites = [_provision(session, design) for design in DESIGNS]
    admin = session.admin.new_page()
    visitor = session.visitor.new_page()
    try:
        _overview(session, admin, sites)
        for design, (site_id, ids, revision) in zip(DESIGNS, sites, strict=True):
            session.begin("ADM-013" if design.code == "G" else f"QY-{design.code}-EDIT")
            if design.code != "G":
                _width(admin, 1440)
                _button(admin, "返回并刷新").click()
            site_revision = _brand(session, admin, design, site_id, revision)
            candidate, saved = _edit(session, admin, design, site_id, ids)
            path = _publish(session, admin, design, site_id, ids, site_revision, candidate, saved)
            _visitor(session, visitor, design, ids["home"], path)
    finally:
        visitor.close()
        admin.close()
