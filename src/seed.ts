import fs from 'node:fs'
import path from 'node:path'

// 轻量读取根目录 .env，避免额外依赖 dotenv
const envFile = path.resolve(process.cwd(), '.env')
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim()
      const v = trimmed.slice(eqIdx + 1).trim()
      if (!process.env[k]) process.env[k] = v
    }
  }
}

import { getPayload } from 'payload'
import config from './payload.config'
import { hytclSeed } from './seed-data/hytcl'
import { hyshjtSeed } from './seed-data/hyshjt'
import { sdrlxcSeed } from './seed-data/sdrlxc'
import { extensionsSeed } from './seed-data/extensions'

/**
 * 递归将 zh 创建后生成的数组项 id 与区块结构安全合并到 en 数据中：
 * - 对于 Payload blocks（含 blockType），以 zh 的完整区块序列为准，按 blockType 精准匹配对应的 en 翻译，
 *   绝不因 en 省略某个区块导致区块丢失或错位覆盖 zh 数据！
 * - 对于普通嵌套数组（如 slides / locations / items），按索引保留源数组长度与精确 id。
 */
function mergeRowIds(source: any, target: any): any {
  if (Array.isArray(source) && Array.isArray(target)) {
    const isBlockArray = source.some(
      (item) => item && typeof item === 'object' && typeof item.blockType === 'string',
    )
    if (isBlockArray) {
      const usedTargetIdx = new Set<number>()
      return source.map((srcBlock) => {
        const matchIdx = target.findIndex(
          (t, i) =>
            !usedTargetIdx.has(i) &&
            t &&
            typeof t === 'object' &&
            t.blockType === srcBlock.blockType,
        )
        if (matchIdx === -1) {
          return srcBlock
        }
        usedTargetIdx.add(matchIdx)
        const tgtBlock = target[matchIdx]
        const merged: Record<string, any> = { ...srcBlock, ...tgtBlock }
        if (srcBlock.id !== undefined) merged.id = srcBlock.id
        for (const key of Object.keys(merged)) {
          if (srcBlock[key] !== undefined && tgtBlock[key] !== undefined) {
            merged[key] = mergeRowIds(srcBlock[key], tgtBlock[key])
          }
        }
        return merged
      })
    }

    return source.map((srcItem, idx) => {
      const tgtItem = target[idx]
      if (tgtItem === undefined) return srcItem
      if (tgtItem && typeof tgtItem === 'object' && srcItem && typeof srcItem === 'object') {
        const merged: Record<string, any> = { ...srcItem, ...tgtItem }
        if (srcItem.id !== undefined) merged.id = srcItem.id
        for (const key of Object.keys(merged)) {
          if (srcItem[key] !== undefined && tgtItem[key] !== undefined) {
            merged[key] = mergeRowIds(srcItem[key], tgtItem[key])
          }
        }
        return merged
      }
      return tgtItem
    })
  }
  if (
    target &&
    typeof target === 'object' &&
    source &&
    typeof source === 'object' &&
    !Array.isArray(target)
  ) {
    const merged: Record<string, any> = { ...source, ...target }
    for (const key of Object.keys(merged)) {
      if (source[key] !== undefined && target[key] !== undefined) {
        merged[key] = mergeRowIds(source[key], target[key])
      }
    }
    return merged
  }
  return target
}

async function seed() {
  // 若本地 SQLite 仍存在旧结构数据库，支持通过 --reset 或自动清空集合确保幂等
  const dbPath = path.resolve(process.cwd(), 'data', 'hengyuan-platform.db')
  if (process.argv.includes('--reset') && fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath)
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(dbPath + suffix)) fs.unlinkSync(dbPath + suffix)
    }
    console.log('已重置旧 SQLite 数据库文件。')
  }

  const payload = await getPayload({ config })

  // 1. 清空旧业务数据，保证幂等重复执行
  const collectionsToClear = [
    'form-submissions',
    'custom-forms',
    'ir-reports',
    'faqs',
    'suppliers',
    'certificates',
    'documents',
    'inquiries',
    'redirects',
    'jobs',
    'posts',
    'prices',
    'products',
    'product-categories',
    'pages',
    'sites',
  ] as const

  for (const col of collectionsToClear) {
    const existing = await payload.find({
      collection: col,
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })
    for (const doc of existing.docs) {
      await payload.delete({
        collection: col,
        id: doc.id,
        overrideAccess: true,
      })
    }
  }

  // 2. 预置高清工业视觉资产至媒体库（若尚未上传）
  const mediaPresets = [
    { file: 'hero-carbon-night.jpg', altZh: '恒源碳材针状焦夜景装置航拍', altEn: 'Hengyuan Carbon Needle Coke Complex at Night', category: 'photo' as const },
    { file: 'hero-carbon-material.jpg', altZh: '高纯油系针状焦纤维晶相微观摄影', altEn: 'High-Purity Petroleum Needle Coke Microstructure', category: 'photo' as const },
    { file: 'hero-graphite-electrode.jpg', altZh: '超高功率石墨电极精密制造车间', altEn: 'UHP Graphite Electrode Manufacturing Hall', category: 'photo' as const },
    { file: 'hero-battery-line.jpg', altZh: '动力电池自动化超级工厂产线', altEn: 'EV Battery Gigafactory Production Line', category: 'photo' as const },
    { file: 'hero-group-hq.jpg', altZh: '恒源集团现代总部建筑群', altEn: 'Hengyuan Group Modern Headquarters Campus', category: 'photo' as const },
    { file: 'hero-group-energy.jpg', altZh: '恒源一体化现代炼化工业基地', altEn: 'Hengyuan Integrated Refining Complex', category: 'photo' as const },
    { file: 'hero-chemical-plant.jpg', altZh: '瑞来新材全不锈钢洁净精细化工装置', altEn: 'Ruilai Stainless-Steel Fine Chemical Plant', category: 'photo' as const },
    { file: 'hero-rd-lab.jpg', altZh: '高端新材料精密分析与研发实验室', altEn: 'Advanced Materials Analytical & R&D Laboratory', category: 'photo' as const },
  ]

  const existingMedia = await payload.find({
    collection: 'media',
    limit: 100,
    overrideAccess: true,
  })
  if (existingMedia.totalDocs === 0) {
    for (const item of mediaPresets) {
      const fullPath = path.resolve(process.cwd(), 'public', 'images', item.file)
      if (!fs.existsSync(fullPath)) continue
      try {
        const created = await payload.create({
          collection: 'media',
          locale: 'zh',
          data: {
            alt: item.altZh,
            category: item.category,
          },
          filePath: fullPath,
          overrideAccess: true,
        })
        await payload.update({
          collection: 'media',
          id: created.id,
          locale: 'en',
          data: { alt: item.altEn },
          overrideAccess: true,
        })
      } catch (err) {
        console.warn(`跳过媒体预置 ${item.file}:`, (err as Error).message)
      }
    }
    console.log('已将 8 张高清写实工业摄影资产写入媒体库。')
  }

  // 3. 批量写入 3 家示范公司完整双语数据
  const allSeeds = [hytclSeed, hyshjtSeed, sdrlxcSeed]
  const siteIdMap: Record<string, number> = {}

  for (const seedPkg of allSeeds) {
    const s = seedPkg.site
    // 创建公司站点（中文）
    const createdSite = await payload.create({
      collection: 'sites',
      locale: 'zh',
      data: {
        slug: s.slug,
        domain: s.domain,
        theme: s.theme,
        brandPrimary: s.brandPrimary,
        brandAccent: s.brandAccent,
        logoMonogram: s.logoMonogram,
        coverImageUrl: s.coverImageUrl,
        siteStatus: s.siteStatus,
        enabledModules: s.enabledModules,
        ...s.zh,
        _status: 'published',
      },
      overrideAccess: true,
    })

    // 写入公司站点（英文）
    await payload.update({
      collection: 'sites',
      id: createdSite.id,
      locale: 'en',
      data: mergeRowIds(createdSite, {
        ...s.en,
        _status: 'published',
      }),
      overrideAccess: true,
    })

    siteIdMap[s.slug] = createdSite.id

    // 创建首页与自定义子页
    const allPages = [seedPkg.homePage, ...seedPkg.subPages]
    for (const pageDef of allPages) {
      const createdPage = await payload.create({
        collection: 'pages',
        locale: 'zh',
        data: {
          site: createdSite.id,
          slug: pageDef.slug,
          isHome: pageDef.isHome,
          ...pageDef.zh,
          _status: 'published',
        } as any,
        overrideAccess: true,
      })

      await payload.update({
        collection: 'pages',
        id: createdPage.id,
        locale: 'en',
        data: mergeRowIds(createdPage, {
          ...pageDef.en,
          _status: 'published',
        }),
        overrideAccess: true,
      })
    }

    // 创建产品分类
    const categoryIdMap: Record<string, number> = {}
    for (const cat of seedPkg.categories) {
      const createdCat = await payload.create({
        collection: 'product-categories',
        locale: 'zh',
        data: {
          site: createdSite.id,
          slug: cat.slug,
          code: cat.code,
          sortOrder: cat.sortOrder,
          imageUrl: cat.imageUrl,
          ...cat.zh,
        },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'product-categories',
        id: createdCat.id,
        locale: 'en',
        data: cat.en,
        overrideAccess: true,
      })
      categoryIdMap[cat.slug] = createdCat.id
    }

    // 创建产品与多牌号矩阵
    const productIdMap: Record<string, number> = {}
    for (const prod of seedPkg.products) {
      const createdProd = await payload.create({
        collection: 'products',
        locale: 'zh',
        data: {
          site: createdSite.id,
          category: categoryIdMap[prod.categorySlug],
          slug: prod.slug,
          seriesCode: prod.seriesCode,
          featured: prod.featured,
          imageUrl: prod.imageUrl,
          tdsVersion: prod.tdsVersion,
          sdsAvailable: prod.sdsAvailable,
          ...prod.zh,
          _status: 'published',
        } as any,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'products',
        id: createdProd.id,
        locale: 'en',
        data: mergeRowIds(createdProd, {
          ...prod.en,
          _status: 'published',
        }),
        overrideAccess: true,
      })
      productIdMap[prod.slug] = createdProd.id
    }

    // 创建参考报价（含有效与过期归档演示）
    for (const pr of seedPkg.prices) {
      const createdPrice = await payload.create({
        collection: 'prices',
        locale: 'zh',
        data: {
          site: createdSite.id,
          product: productIdMap[pr.productSlug],
          price: pr.price,
          currency: pr.currency,
          quotedAt: pr.quotedAt,
          validUntil: pr.validUntil,
          archived: pr.archived,
          ...pr.zh,
        },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'prices',
        id: createdPrice.id,
        locale: 'en',
        data: pr.en,
        overrideAccess: true,
      })
    }

    // 创建新闻、招采公告与公示披露（并建立招标与中标双向互链）
    const postIdMap: Record<string, number> = {}
    const pendingLinks: Array<{ sourceSlug: string; targetSlug: string }> = []

    for (const post of seedPkg.posts) {
      const createdPost = await payload.create({
        collection: 'posts',
        locale: 'zh',
        data: {
          site: createdSite.id,
          slug: post.slug,
          category: post.category,
          publishedAt: post.publishedAt,
          coverImageUrl: post.coverImageUrl,
          noticeCode: (post as any).noticeCode,
          deadline: (post as any).deadline,
          procurementStage: (post as any).procurementStage,
          ...post.zh,
          _status: 'published',
        } as any,
        overrideAccess: true,
      })
      await payload.update({
        collection: 'posts',
        id: createdPost.id,
        locale: 'en',
        data: mergeRowIds(createdPost, {
          ...post.en,
          _status: 'published',
        }),
        overrideAccess: true,
      })
      postIdMap[post.slug] = createdPost.id
      if ((post as any).linkToAwardSlug) {
        pendingLinks.push({
          sourceSlug: post.slug,
          targetSlug: (post as any).linkToAwardSlug,
        })
      }
    }

    // 建立双向互链
    for (const link of pendingLinks) {
      const srcId = postIdMap[link.sourceSlug]
      const dstId = postIdMap[link.targetSlug]
      if (srcId && dstId) {
        await payload.update({
          collection: 'posts',
          id: srcId,
          data: { relatedPost: dstId },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'posts',
          id: dstId,
          data: { relatedPost: srcId },
          overrideAccess: true,
        })
      }
    }

    // 创建招聘岗位
    for (const job of seedPkg.jobs) {
      const createdJob = await payload.create({
        collection: 'jobs',
        locale: 'zh',
        data: {
          site: createdSite.id,
          jobCode: job.jobCode,
          employmentType: job.employmentType,
          deadline: job.deadline,
          status: job.status,
          ...job.zh,
        },
        overrideAccess: true,
      })
      await payload.update({
        collection: 'jobs',
        id: createdJob.id,
        locale: 'en',
        data: job.en,
        overrideAccess: true,
      })
    }

    // 创建 301 重定向示范规则
    await payload.create({
      collection: 'redirects',
      data: {
        site: createdSite.id,
        from: '/old-products',
        to: '/products',
        statusCode: '301',
        active: true,
      },
      overrideAccess: true,
    })

    // 写入六大底座扩展模块示范数据（资料下载/资质专利/FAQ/零代码自定义表单/投资者关系/供方入库）
    const ext = extensionsSeed[s.slug]
    if (ext) {
      for (const docItem of ext.documents) {
        const createdDoc = await payload.create({
          collection: 'documents',
          locale: 'zh',
          data: {
            site: createdSite.id,
            category: docItem.category,
            docCode: docItem.docCode,
            version: docItem.version,
            languageTag: docItem.languageTag,
            fileSizeLabel: docItem.fileSizeLabel,
            downloadCount: docItem.downloadCount,
            publishedAt: docItem.publishedAt,
            ...docItem.zh,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'documents',
          id: createdDoc.id,
          locale: 'en',
          data: docItem.en,
          overrideAccess: true,
        })
      }

      for (const cert of ext.certificates) {
        const createdCert = await payload.create({
          collection: 'certificates',
          locale: 'zh',
          data: {
            site: createdSite.id,
            category: cert.category,
            certCode: cert.certCode,
            issuedAt: cert.issuedAt,
            validUntil: cert.validUntil,
            hideWhenExpired: cert.hideWhenExpired,
            sortOrder: cert.sortOrder,
            ...cert.zh,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'certificates',
          id: createdCert.id,
          locale: 'en',
          data: cert.en,
          overrideAccess: true,
        })
      }

      for (const faq of ext.faqs) {
        const createdFaq = await payload.create({
          collection: 'faqs',
          locale: 'zh',
          data: {
            site: createdSite.id,
            category: faq.category,
            sortOrder: faq.sortOrder,
            ...faq.zh,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'faqs',
          id: createdFaq.id,
          locale: 'en',
          data: faq.en,
          overrideAccess: true,
        })
      }

      for (const cf of ext.customForms) {
        const createdCf = await payload.create({
          collection: 'custom-forms',
          locale: 'zh',
          data: {
            site: createdSite.id,
            slug: cf.slug,
            active: cf.active,
            ...cf.zh,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'custom-forms',
          id: createdCf.id,
          locale: 'en',
          data: mergeRowIds(createdCf, cf.en),
          overrideAccess: true,
        })
      }

      for (const ir of ext.irReports) {
        const createdIr = await payload.create({
          collection: 'ir-reports',
          locale: 'zh',
          data: {
            site: createdSite.id,
            category: ir.category,
            reportCode: ir.reportCode,
            publishedAt: ir.publishedAt,
            exchangeTag: ir.exchangeTag,
            ...ir.zh,
          },
          overrideAccess: true,
        })
        await payload.update({
          collection: 'ir-reports',
          id: createdIr.id,
          locale: 'en',
          data: ir.en,
          overrideAccess: true,
        })
      }

      for (const sup of ext.suppliers) {
        await payload.create({
          collection: 'suppliers',
          data: {
            site: createdSite.id,
            ...sup,
          },
          overrideAccess: true,
        })
      }
    }

    console.log(`已完成公司站点 [${s.slug}] ${s.zh.shortName} 的中英文全模块（含 6 大扩展底座）初始化。`)
  }

  // 4. 创建一份草稿页面用于后台总控仪表盘展示“待审核草稿”指标
  await payload.create({
    collection: 'pages',
    locale: 'zh',
    data: {
      site: siteIdMap['hytcl'],
      slug: 'global-bonded-hub-draft',
      title: '2027 欧洲港口保税仓专题（草稿待审核）',
      isHome: false,
      pageHero: {
        eyebrow: 'DRAFT PREVIEW · 待审专题页',
        imageUrl: '/images/hero-carbon-night.jpg',
        summary: '本页面处于草稿状态，前台公开访客不可见，仅后台编辑与实时预览可见。',
      },
      layout: [],
      _status: 'draft',
    } as any,
    overrideAccess: true,
  })

  // 5. 写入初始演示线索（贴合三家公司真实产品：针状焦/顺酐/集中招采/研发招聘）
  const sampleInquiries = [
    {
      receiptNo: 'XJ-20261208-1001',
      site: siteIdMap['hytcl'],
      category: 'inquiry' as const,
      status: 'new' as const,
      contactName: '周明远',
      companyName: '华东特钢炭素有限公司',
      phone: '138-5321-8890',
      email: 'zhou.my@hdcarbon.cn',
      productInterest: '油系煅后针状焦 · HY-JP-UHP（高端接头焦）',
      quantityOrBudget: '600 吨/月',
      sourcePage: '/sites/hytcl/products/uhp-calcined-needle-coke',
      message: '计划采购贵司 X-Coker™ 两炉三塔产出的高端接头焦与电极焦，烦请市场开发一部提供最新 COA 与 20kg 试样。',
    },
    {
      receiptNo: 'XJ-20261208-1002',
      site: siteIdMap['sdrlxc'],
      category: 'inquiry' as const,
      status: 'processing' as const,
      contactName: '林致远',
      companyName: '江苏科诺树脂新材料有限公司',
      phone: '139-1556-7721',
      email: 'linzy@kenuo-resin.com',
      productInterest: '顺酐（顺丁烯二酸酐）· RL-MA-L1（液态优等品）',
      quantityOrBudget: '300 吨/月',
      sourcePage: '/sites/sdrlxc/products/maleic-anhydride',
      message: '我司用于风电级不饱和聚酯树脂与 PBAT 合成，需采购 GB/T 3676-2020 I 型优等品液态顺酐（色度 ≤ 20 Hazen），请提供槽车直发报价。',
      internalNotes: '销售部（0534-8123333）已联系客户确认保温槽车卸货条件并发送最新质检单。',
    },
    {
      receiptNo: 'TS-20261207-2003',
      site: siteIdMap['hyshjt'],
      category: 'complaint' as const,
      status: 'new' as const,
      contactName: '陈先生（供应商代表）',
      companyName: '鲁北流体设备工程有限公司',
      phone: '136-0534-4410',
      email: 'compliance@lubeifluid.cn',
      productInterest: '招采流程咨询 · HYSH-ZB-2026-066',
      sourcePage: '/sites/hyshjt/contact',
      message: '反馈临邑园区智慧能源 EPC 招标技术答疑文件下载窗口期偏紧，建议在公示页补充延长 2 个工作日确认。',
    },
    {
      receiptNo: 'ZP-20261207-3004',
      site: siteIdMap['hytcl'],
      category: 'career' as const,
      status: 'new' as const,
      contactName: '王博士',
      companyName: '中国石油大学（华东）· 化学工程与技术（博士）',
      phone: '186-7312-9045',
      email: 'wang.carbon@upc.edu.cn',
      productInterest: '油系针状焦与锂电负极材料高级工艺/研发工程师（HYTC-HR-2026-01）',
      sourcePage: '/sites/hytcl/careers',
      attachmentNote: '王博士_油浆超临界萃取与针状焦研发履历_2026.pdf',
      message: '博士课题研究催化裂化油浆超临界萃取与中间相针状焦晶相调控，期望加入恒源碳材料股份有限公司研发中心。',
    },
  ]

  for (const lead of sampleInquiries) {
    await payload.create({
      collection: 'inquiries',
      data: lead,
      overrideAccess: true,
    })
  }

  // 6. 创建或更新多租户账号
  const accounts = [
    {
      email: 'admin@hengyuan.local',
      password: 'Hengyuan2026!',
      displayName: '集团平台超级管理员',
      role: 'super_admin' as const,
      department: '集团数字化与信息中心',
      sites: Object.values(siteIdMap),
    },
    {
      email: 'hytcl@hengyuan.local',
      password: 'Hengyuan2026!',
      displayName: '恒源碳材站点管理员',
      role: 'site_admin' as const,
      department: '恒源碳材市场与品牌部',
      sites: [siteIdMap['hytcl']],
    },
    {
      email: 'editor@sdrlxc.local',
      password: 'Hengyuan2026!',
      displayName: '瑞来新材内容运营编辑',
      role: 'site_editor' as const,
      department: '瑞来新材营销支持部',
      sites: [siteIdMap['sdrlxc']],
    },
  ]

  for (const acc of accounts) {
    const existing = await payload.find({
      collection: 'users',
      where: { email: { equals: acc.email } },
      limit: 1,
      overrideAccess: true,
    })

    if (existing.totalDocs === 0) {
      await payload.create({
        collection: 'users',
        data: acc,
        overrideAccess: true,
      })
    } else {
      await payload.update({
        collection: 'users',
        id: existing.docs[0].id,
        data: {
          displayName: acc.displayName,
          role: acc.role,
          department: acc.department,
          sites: acc.sites,
        },
        overrideAccess: true,
      })
    }
  }

  console.log('\n================================================')
  console.log('恒源多站门户平台 v2 初始化完成！')
  console.log('超管账号: admin@hengyuan.local / Hengyuan2026!')
  console.log('子公司管理员示例: hytcl@hengyuan.local / Hengyuan2026! (仅可见恒源碳材)')
  console.log('子公司编辑示例: editor@sdrlxc.local / Hengyuan2026! (仅可见瑞来新材)')
  console.log('================================================\n')
  process.exit(0)
}

seed().catch((err) => {
  console.error('初始化脚本执行失败:', err)
  process.exit(1)
})
