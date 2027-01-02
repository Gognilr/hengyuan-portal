import type { DocumentCategory } from '../../lib/design/portable-sections'

export const documentLabels: Record<DocumentCategory, { zh: string; en: string }> = {
  tds: { zh: '产品技术手册 TDS', en: 'Technical Datasheets (TDS)' },
  msds: { zh: '安全说明书 MSDS/SDS', en: 'Safety Datasheets (MSDS)' },
  batch: { zh:'批次证明', en:'Batch certificates' },
  journal: { zh:'期刊', en:'Publications' },
  esg: { zh: 'ESG 与年度报告', en: 'ESG & Annual Reports' },
  brochure: { zh: '企业画册与产品目录', en: 'Brochures & Catalogs' },
  compliance: { zh: '合规政策与招采制度', en: 'Compliance & Policies' },
}
