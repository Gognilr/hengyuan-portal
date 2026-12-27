"""RC-22 · 在隔离站点逐项打开 visual.csv 里的 TH、IND 访客画面。"""
import base64
import json
from pathlib import Path
import subprocess
from urllib.parse import parse_qs, urlsplit


STARTERS = ("blank", "brand", "catalog", "services")
PAPER = {"enterprise-navy": "#F7F5EF", "industrial-blue-dark": "#111B24",
         "modern-chemical": "#F6FAF9", "editorial-gallery": "#F8F6F0"}
INDUSTRIES = {
    "X-A": ("architecture", "services", "editorial-gallery", "让光走进日常", "/work", "项目档案"),
    "X-B": ("precision", "catalog", "industrial-blue-dark", "按用途查找设备", "/products/cy-01", "设备 CY-01"),
    "X-C": ("consumer", "brand", "modern-chemical", "弧岸家居", "/collections/shore", "沿岸系列"),
}
HEIGHT = {1440: 900, 768: 1024, 390: 844}


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def matrix_rows(session, prefix, expected):
    rows = session.rows(prefix)
    require(len(rows) == len(expected), f"{prefix} 画面分母发生变化")
    for i, (row, dimensions) in enumerate(zip(rows, expected), 1):
        case_id = f"{prefix}-{i:03d}"
        actual = (row["站点或主题"], row["页面或结构"], row["语言"], int(row["宽度"]))
        require(row["画面编号"] == case_id and actual == dimensions, f"{case_id} 画面索引错位")
    return rows


def create_site(session, plan):
    site = plan["site"]
    receipt = session.api("POST", "sites", {"requestId": "create-" + site["slug"], "plan": plan}, status=201)
    ids = receipt["pageIds"]
    require(receipt["state"] == "ready" and set(ids) == {p["key"] for p in plan["pages"]}
            and len(set(ids.values())) == len(ids), "建站未返回完整、独立的页面")
    # 注册首位站点管理员会改变会话范围，旧绑定不能用于编辑或首发。
    listing = session.refresh()
    owned = [s for s in listing["managedSites"] if s["id"] == receipt["siteId"]]
    require(len(owned) == 1 and owned[0]["enterpriseId"] == receipt["enterpriseId"], "企业归属不符")
    created, = [s for s in listing["sites"] if s["id"] == receipt["siteId"]]
    require(not created["published"] and created["slug"] == site["slug"] and created["theme"] == site["theme"]
            and created["locales"] == site["locales"] and set(created["modules"]) == set(site["modules"])
            and all(created["permissions"][k] for k in ("edit", "configure", "first")), "站点草稿或首发权限不符")
    return receipt


def edit_page(session, receipt, key, lang, changes):
    page_id = receipt["pageIds"][key]
    path = f"sites/{receipt['siteId']}/pages/{page_id}/{lang}"
    before = session.api("GET", path)
    require(before["siteId"] == receipt["siteId"] and before["locale"] == lang
            and before["id"] == page_id and before["editableLayout"], "编辑入口不符")
    fields = changes(before["fields"])
    command = {"requestId": f"matrix-edit-{page_id}-{lang}", "locale": lang,
               "baseRevision": before["revision"], "changes": fields}
    if "layout" in fields:
        command["imageBasis"] = before["imageBasis"]
    saved = session.api("PATCH", f"pages/{page_id}/draft", command)
    after = session.api("GET", path)
    require(before["revision"] + 1 == saved["revision"] == after["revision"]
            and after["fields"]["title"] == fields.get("title", before["fields"]["title"]),
            "页面版本或重新读取的题目与保存结果不符")
    if "layout" in fields:
        require(after["imageBasis"] == saved["imageBasis"] and
                [b["blockKey"] for b in after["fields"]["layout"]] == [b["blockKey"] for b in fields["layout"]],
                "页面区块或图片版本不符")
    return after


def edit_site(session, site_id, revision, changes, lang="zh"):
    saved = session.api("PATCH", f"sites/{site_id}/draft", {
        "requestId": f"matrix-site-{site_id}-{revision}", "baseRevision": revision,
        "locale": lang, "changes": changes,
    })
    require(saved["revision"] == revision + 1, "站点编辑未推进版本")
    return saved["revision"]


def translate(session, receipt, starter):
    site_id = receipt["siteId"]
    title = "LongHeading" * 10

    def english(fields):
        result = {"title": title}
        if fields["layout"]:
            result["layout"] = [{**b, "title": {"lead": title, "work": "List"}[b["blockKey"]]}
                                for b in fields["layout"]]
        return result

    edit_page(session, receipt, "home", "en", english)
    if starter != "blank":
        edit_page(session, receipt, "info", "en", lambda _: {"title": "Info"})
    text = session.api("GET", f"sites/{site_id}/pages/en")["siteTranslation"]
    labels = {int(value): {"home": "Home", "info": "Info"}[key] for key, value in receipt["pageIds"].items()}
    expected_order = [int(receipt["pageIds"][k]) for k in ("home", "info") if k in receipt["pageIds"]]
    require([item["pageId"] for item in text["navigation"]] == expected_order, "双语菜单目标不符")
    navigation = [{"id": n["id"], "label": labels[n["pageId"]], "children": []} for n in text["navigation"]]
    return edit_site(session, site_id, text["revision"], {
        "name": "Layout fixture " + starter, "shortName": "Layout " + starter, "navigation": navigation,
    }, "en")


def publish(session, receipt, site, scope, revision):
    site_id = receipt["siteId"]
    targets = [{"kind": "site", "id": site_id}]
    if scope == "first":
        targets.extend({"kind": "page", "id": value} for value in receipt["pageIds"].values())
    command = {"scope": scope, "targets": targets, "locales": site["locales"]}
    checked = session.api("POST", f"sites/{site_id}/check", command)
    require(checked["canPublish"] is True and checked["release"]["canConfirm"] is True
            and checked["affectedLocales"] == site["locales"], "候选未满足当前范围的发布条件")
    versions = checked["revisionSet"]
    require(versions["site/" + site_id] == revision, "候选站点版本已变化")
    saved = session.api("POST", f"sites/{site_id}/publish", {
        **command, "requestId": f"matrix-release-{site_id}-{revision}", "revisionSet": versions,
    })
    require(saved["eventId"] and saved["visitorPath"] == "/sites/" + site["slug"], "未取得预期访客路径")
    expected = {(t["kind"], t["id"], "published", versions[t["kind"] + "/" + t["id"]] + 1) for t in targets}
    actual = [(o["kind"], o["id"], o["state"], o["revision"]) for o in saved["objects"]]
    require(len(actual) == len(expected) and set(actual) == expected, "发布回执与核对对象、版本不一致")
    return revision + 1


def seed_products(session, site_id, products):
    require([p["slug"] for p in products] == [f"cy-{n:02d}" for n in range(1, 14)], "设备夹具不完整")
    ids = set()
    for product in products:
        response = session.admin.request.post(session.base + "/api/products?depth=0",
            headers={"origin": session.base}, data={**product, "site": int(site_id)}, max_redirects=0)
        require(response.status == 201, f"设备建档失败 HTTP {response.status}")
        doc = response.json()["doc"]
        require(doc["id"] > 0 and doc["id"] not in ids and doc["site"] == int(site_id)
                and doc["_status"] == "published" and doc["slug"] == product["slug"]
                and doc["name"] == product["name"], "设备归属、版本或名称不符")
        ids.add(doc["id"])


def add_figure(session, receipt, fixtures):
    site_id = receipt["siteId"]
    figure = fixtures["figure"]
    response = session.admin.request.post(session.base + f"/api/builder/v1/sites/{site_id}/images",
        headers={"origin": session.base, "x-portal-action": "builder", "x-builder-session": session.scope},
        max_redirects=0, multipart={
            "file": {"name": "shore.png", "mimeType": "image/png",
                     "buffer": base64.b64decode(fixtures["png"], validate=True)},
            "requestId": "matrix-shore-image", "locale": "zh", "alt": figure["alt"], "expiresAt": "",
            "source": "本次隔离测试离线生成", "license": "仅用于本次隔离站点验收",
        })
    require(response.status == 201, f"系列图片上传失败 HTTP {response.status}")
    media = response.json()
    require(media["siteId"] == site_id and media["mediaId"] > 0 and media["revision"] == 1, "素材回执不符")
    slots = [{**slot, "media": media["mediaId"], "mediaVersion": media["revision"]}
             for slot in figure["imageSlots"]]
    block = {**figure, "imageSlots": slots}
    page = edit_page(session, receipt, "shore", "zh", lambda old: {"layout": [block, *old["layout"]]})
    require([row["id"] for row in page["images"]] == [media["mediaId"]], "系列页未绑定本站合成图")


def open_home(page, session, site, row):
    width = int(row["宽度"])
    page.set_viewport_size({"width": width, "height": HEIGHT[width]})
    root = "/sites/" + site["slug"]
    url = session.base + root + ("?lang=en" if row["语言"] == "en" else "")
    response = page.goto(url, wait_until="load")
    require(response is not None and response.status == 200 and page.url == url, "匿名首页未成功打开")
    return root


def visitor_frame(page, theme, lang, brand, title, home):
    # 设备对照区的 IndustrySlot 也使用同名样式，只有站点框架直接承载主内容。
    frame = page.locator(".hyb-frame.hyp-portal:has(> main#hyb-main)")
    require(frame.count() == 1 and frame.is_visible() and frame.get_attribute("data-theme") == theme
            and frame.get_attribute("lang") == ("zh-CN" if lang == "zh" else "en"), "访客主题或语言不符")
    paper = frame.evaluate("el => getComputedStyle(el).getPropertyValue('--hy-paper').trim()")
    require(paper.upper() == PAPER[theme], "主题底色未应用")
    logo = frame.locator(".hyb-head a.hyb-brand")
    require(logo.is_visible() and logo.inner_text().strip() == brand and logo.get_attribute("href") == home,
            "站点简称或首页入口不符")
    h1 = frame.locator("h1")
    require(h1.count() == 1 and h1.is_visible() and h1.inner_text().strip() == title, "访客页主标题不符")
    require(frame.locator('a[href^="/admin"], a[href*="preview="], canvas').count() == 0, "含后台、预览或画布入口")
    require(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "画面存在整页横向溢出")
    return frame


def theme_view(page, session, site, row):
    starter = site["starterKey"]
    root = open_home(page, session, site, row)
    en = row["语言"] == "en"
    suffix = "?lang=en" if en else ""
    brand = ("Layout " if en else "排版 ") + starter
    frame = visitor_frame(page, row["站点或主题"], row["语言"], brand,
                          ("LongHeading" if en else "排版长标题") * 10, root + suffix)
    accent = frame.evaluate("el => getComputedStyle(el).getPropertyValue('--hy-accent').trim()")
    require(accent.upper() == "#A12BC4" and not frame.locator("img").count(), "品牌色或无图排版不符")
    switch = frame.locator(".hyb-language")
    require(switch.is_visible() and switch.get_attribute("href") == root + ("" if en else "?lang=en"),
            "同一首页的语言切换入口不符")
    menu = frame.locator(".hyb-head nav > .hyb-menu a")
    labels = ["Home" if en else "首页"]
    if starter != "blank":
        labels.append("Info" if en else "简介")
    require(menu.all_text_contents() == labels and menu.first.get_attribute("href") == root + suffix,
            "本语言菜单名称或首页路径不符")
    blocks = frame.locator("#hyb-main [data-block-key]").evaluate_all("els => els.map(e => e.dataset.blockKey)")
    expected = [] if starter == "blank" else ["lead", "work"] if starter == "services" else ["lead"]
    require(blocks == expected, "主题切换后区块顺序或起步结构不符")
    search = frame.locator('form[role="search"]')
    require(search.count() == int(starter == "catalog"), "选材入口与起步结构不符")
    if starter == "catalog":
        require(search.is_visible() and search.get_attribute("action") == root + "/products"
                and search.locator('input[name="q"]').is_enabled()
                and search.locator('input[name="lang"][value="en"]').count() == int(en), "选材查询目标不符")
    if starter != "blank":
        info = root + "/info" + suffix
        require(frame.locator(f'.hyb-head nav a[href="{info}"]').count() > 0
                and frame.locator(f'[data-block-key="lead"] a[href="{info}"]').is_visible(), "正文或导航目标丢失")
    if starter == "services":
        entry = frame.locator(f'[data-block-key="work"] .hyp-index a[href="{info}"]')
        require(frame.locator('[data-block-key="work"] h2').inner_text() == ("List" if en else "目录")
                and entry.is_visible() and ("Info" if en else "简介") in entry.inner_text(), "目录未读到同语言的页面")


def equipment_detail(page, root):
    form = page.locator('form[role="search"][aria-label="筛选目录"]')
    selected = form.locator('select[name="use"]').select_option(label="输送")
    form.locator('button[type="submit"]').click()
    page.wait_for_load_state("load")
    path = root + "/products"
    listing = urlsplit(page.url)
    require(listing.path == path and selected and parse_qs(listing.query).get("use") == selected, "输送筛选未生效")
    results = page.locator(".hyp-catalogue h2 a")
    require(set(results.all_inner_texts()) == {f"设备 CY-{n:02d}" for n in range(1, 8)}
            and results.count() == 7, "用途筛选结果与合成设备不符")
    results.filter(has_text="设备 CY-01").click()
    compare = page.locator("#material-grades form.hyr-grade-form")
    for i, code in enumerate(("A", "B")):
        compare.locator('select[name="grade"]').nth(i).select_option(value=code)
    compare.locator('button[type="submit"]').click()
    page.wait_for_load_state("load")
    query = parse_qs(urlsplit(page.url).query)
    require(query.get("grade") == ["A", "B"] and query.get("use") == selected, "牌号或用途未带入对照")
    table = page.locator('#material-grades table[data-comparison="2"]')
    require(table.is_visible() and table.locator("thead th").all_text_contents()[2:4] == ["A", "B"],
            "牌号对照列丢失或顺序错误")
    values = table.locator("tbody tr").evaluate_all(
        "rows => rows.map(r => [...r.querySelectorAll('td')].map(c => c.textContent.trim()))")
    require(values == [["U", "0", "未提供", "M"], ["U", "≤2", "1–3", "M"]], "指标零值、缺值、单位或方法错位")
    back = page.get_by_role("link", name="返回当前筛选结果", exact=True).get_attribute("href")
    require(back and urlsplit(back).path == path and parse_qs(urlsplit(back).query).get("use") == selected,
            "返回原筛选结果的入口不符")
    table.scroll_into_view_if_needed()


def industry_view(page, session, site, row):
    code, role = row["站点或主题"], row["页面或结构"]
    _, _, theme, home_title, detail, detail_title = INDUSTRIES[code]
    root = open_home(page, session, site, row)
    path, title = root, home_title
    if role == "联系":
        path, title = root + "/contact", "联系说明"
        nav = page.locator(".hyb-head nav")
        drawer = nav.locator("details[data-drawer] > summary:visible")
        if drawer.count():
            drawer.click()
        nav.locator(f'a[href="{path}"]:visible').click()
    elif role == "任务详情":
        path, title = root + detail, detail_title
        if code == "X-B":
            equipment_detail(page, root)
        else:
            if code == "X-C":
                page.locator(f'[data-block-key="series"] a[href="{root}/collections"]').click()
                require(page.url == session.base + root + "/collections", "沿岸系列未经过系列目录")
            page.locator(f'#hyb-main .hyp-index a[href="{path}"]').click()
    if role != "首页":
        page.wait_for_load_state("load")
    require(page.url.split("?", 1)[0] == session.base + path, "任务未到达本站指定页面")
    frame = visitor_frame(page, theme, "zh", site["shortName"], title, root)
    content = frame.locator("#hyb-main")
    links = frame.locator('a[href^="/sites/"]').evaluate_all("els => els.map(e => e.pathname)")
    require(all(link == root or link.startswith(root + "/") for link in links), "行业样例之间出现串站入口")
    if role == "联系":
        require(site["slug"] + "@example.invalid" in content.inner_text(), "联系内容未使用本站合成地址")
    elif code == "X-A":
        require("南庭阅览室" in content.inner_text() and not frame.locator("img,form").count(), "无图项目入口或内容不符")
    elif code == "X-B" and role == "首页":
        finder = content.locator('form[role="search"]')
        require(finder.is_visible() and finder.get_attribute("action") == root + "/products" and
                set(finder.locator('select[name="use"] option').all_text_contents()) == {"全部", "输送", "定位"}
                and content.locator('[data-block-key="catalog"] .hyp-index li').count() == 4,
                "设备筛选或产品目录入口不符")
    elif code == "X-C" and role == "首页":
        require(content.locator(f'a[href="{root}/collections"]').is_visible() and "沿岸系列" in content.inner_text(),
                "未显示沿岸系列入口")
    elif code == "X-C":
        order = content.locator("[data-block-key]").evaluate_all("els => els.map(e => e.dataset.blockKey)")
        require(order == ["space", "material", "care", "contact"], "沿岸系列正文阅读顺序不符")
        image = content.get_by_alt_text("沿岸系列空间示意图", exact=True)
        image.scroll_into_view_if_needed()
        image.evaluate("el => el.decode()")
        position = "70% 50%" if int(row["宽度"]) == 390 else "50% 50%"
        require(image.is_visible() and image.evaluate("el => getComputedStyle(el).objectPosition") == position
                and content.locator(f'a[href="{root}/contact"]').is_visible(), "系列图取景或联系入口不符")


def run_matrix(session):
    themes = matrix_rows(session, "TH", [
        (theme, starter, lang, width) for starter in STARTERS for theme in PAPER
        for lang in ("zh", "en") for width in (1440, 390)
    ])
    industries = matrix_rows(session, "IND", [
        (code, role, "zh", width) for code in INDUSTRIES for role in ("首页", "任务详情", "联系")
        for width in (1440, 768, 390)
    ])
    output = subprocess.run(["node", "--import", "tsx", "tests/builder/final/matrix-plans.ts"],
                            cwd=Path(__file__).resolve().parents[3], capture_output=True, check=True, timeout=60)
    fixtures = json.loads(output.stdout)
    require([p["site"]["starterKey"] for p in fixtures["starters"]] == list(STARTERS), "起步结构不完整")
    # 入口已在登录时确认空库，所有套件共享同一候选，矩阵单独使用全新的临时目录。
    page = session.visitor.new_page()
    try:
        # 每种结构只建站一次。后续三个主题只发布外观，沿用同一中英文页面、地址与目标。
        for i, row in enumerate(themes):
            session.begin(row["画面编号"])
            if i % 16 == 0:
                plan = fixtures["starters"][i // 16]
                site = plan["site"]
                receipt = create_site(session, plan)
                revision = translate(session, receipt, site["starterKey"])
            if i % 4 == 0:
                theme = row["站点或主题"]
                revision = edit_site(session, receipt["siteId"], revision, {
                    "theme": theme, "themeVersion": 1, "colorMode": "custom", "brandAccent": "#A12BC4",
                    "brandPrimary": "#A7DBED" if theme == "industrial-blue-dark" else "#0052D9",
                })
                revision = publish(session, receipt, site, "first" if i % 16 == 0 else "appearance", revision)
            theme_view(page, session, site, row)
            session.capture(page, row["画面编号"])

        for i, row in enumerate(industries):
            session.begin(row["画面编号"])
            code = row["站点或主题"]
            if i % 9 == 0:
                key, starter, theme, *_ = INDUSTRIES[code]
                plan = fixtures["industries"][key]
                site = plan["site"]
                modules = {"products", "downloads", "selfService"} if code == "X-B" else set()
                require(site["starterKey"] == starter and site["theme"] == theme and set(site["modules"]) == modules
                        and site["catalogMode"] == ("compare" if code == "X-B" else "standard"),
                        f"{code} 与 D1-D 原主题或模块不符")
                # 先留联系页工作标题，再用正式草稿命令写回原方案文字，匿名页须能回读。
                staged = [{**p, "title": "待编辑联系页"} if p["key"] == "contact" else p for p in plan["pages"]]
                receipt = create_site(session, {**plan, "pages": staged})
                contact, = [p for p in plan["pages"] if p["key"] == "contact"]
                edit_page(session, receipt, "contact", "zh", lambda _: {"title": contact["title"]})
                if code == "X-C":
                    add_figure(session, receipt, fixtures)
                publish(session, receipt, site, "first", receipt["revision"])
                if code == "X-B":
                    seed_products(session, receipt["siteId"], fixtures["products"])
            industry_view(page, session, site, row)
            session.capture(page, row["画面编号"])
    finally:
        page.close()
