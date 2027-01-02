import { BuilderRecords } from './collections/BuilderRecords'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildConfig } from 'payload'
import { portalSqliteAdapter } from './lib/database/portal-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { zh } from '@payloadcms/translations/languages/zh'
import { en } from '@payloadcms/translations/languages/en'
import sharp from 'sharp'
import { resolvePortalRuntime } from './portal-runtime'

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
const runtime = resolvePortalRuntime(process.env)

export default buildConfig({
  telemetry: false,
  admin: {
    user: Users.slug,
    avatar: 'default',
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: ' · 千屿工作室',
    },
    components: {
      graphics: {
        Logo: './components/admin/AdminBrand#AdminLogo',
        Icon: './components/admin/AdminBrand#AdminIcon',
      },
      header: ['./components/admin/CollectionHeader#CollectionHeader'],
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
    ...BuilderRecords,
  ],
  editor: lexicalEditor(),
  secret: runtime.secret,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: portalSqliteAdapter({
    transactionOptions: { behavior: 'immediate' },
    migrationDir: path.resolve(dirname, 'migrations'),
    push: runtime.profile === 'development',
    client: { url: runtime.databaseUri },
  },runtime.databasePath,process.env),
  sharp,
})
