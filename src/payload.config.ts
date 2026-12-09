import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig } from 'payload'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { zh } from '@payloadcms/translations/languages/zh'
import { en } from '@payloadcms/translations/languages/en'
import sharp from 'sharp'

import { Sites } from './collections/Sites'
import { Pages } from './collections/Pages'
import { ProductCategories } from './collections/ProductCategories'
import { Products } from './collections/Products'
import { Prices } from './collections/Prices'
import { Posts } from './collections/Posts'
import { Jobs } from './collections/Jobs'
import { Inquiries } from './collections/Inquiries'
import { Documents } from './collections/Documents'
import { Certificates } from './collections/Certificates'
import { Suppliers } from './collections/Suppliers'
import { Faqs } from './collections/Faqs'
import { CustomForms, FormSubmissions } from './collections/CustomForms'
import { IrReports } from './collections/IrReports'
import { Redirects } from './collections/Redirects'
import { Media } from './collections/Media'
import { Users } from './collections/Users'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: ' · 恒源多站门户总控台',
    },
    components: {
      graphics: {
        Logo: './components/admin/AdminBrand#AdminLogo',
        Icon: './components/admin/AdminBrand#AdminIcon',
      },
      beforeDashboard: ['./components/admin/PlatformDashboard#PlatformDashboard'],
    },
    livePreview: {
      breakpoints: [
        { label: '大厂宽屏桌面', name: 'desktop', width: 1440, height: 900 },
        { label: '标准笔记本', name: 'laptop', width: 1280, height: 800 },
        { label: '移动端竖屏', name: 'mobile', width: 390, height: 844 },
      ],
    },
  },
  i18n: {
    supportedLanguages: { zh, en },
    fallbackLanguage: 'zh',
  },
  localization: {
    locales: [
      { label: '简体中文', code: 'zh' },
      { label: 'English', code: 'en' },
    ],
    defaultLocale: 'zh',
    fallback: true,
  },
  collections: [
    Sites,
    Pages,
    ProductCategories,
    Products,
    Prices,
    Posts,
    Jobs,
    Inquiries,
    Documents,
    Certificates,
    Suppliers,
    Faqs,
    CustomForms,
    FormSubmissions,
    IrReports,
    Redirects,
    Media,
    Users,
  ],
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || 'hengyuan-v2-local-dev-secret-2026',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  // 本地开发默认 SQLite 零依赖秒启；生产环境可直接切换 @payloadcms/db-postgres
  db: sqliteAdapter({
    push: true,
    client: {
      url: process.env.DATABASE_URI || 'file:./data/hengyuan-platform.db',
    },
  }),
  sharp,
})
