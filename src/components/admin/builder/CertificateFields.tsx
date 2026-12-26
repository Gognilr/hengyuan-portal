'use client'

import React from 'react'
import { certificateCategories, certificateTerm } from '../../../lib/trust/certificate'
import type { CertificateContent, CertificateCopy } from '../../../lib/builder/certificate-contract'
import s from './studio.module.css'
import a from './management.module.css'

export const termLabel = {
  future:'尚未生效', incomplete:'资料待补', hidden:'已到期 · 隐藏', historical:'已到期 · 历史记录',
  honor:'历史荣誉',current:'现行有效',expiring:'30 日内到期',
}

export function CertificateSummary({ value,today }: { value:CertificateContent; today:string }) {
  const term = certificateTerm(value,today)
  return <div className={a.summary}>
    <strong>{value.zh.title}　{value.certCode}</strong>
    <div>{value.zh.holder} · {value.zh.issuer}</div>
    <div>{value.zh.scope}</div>
    <div>{value.issuedAt} {value.category !== 'honor' && '至 ' + (value.validUntil || '长期')}　
      {term === 'current' ? '' : termLabel[term]}</div>
    <small>{certificateCategories[value.category]} · 排序 {value.sortOrder}
      {value.validUntil && (value.hideWhenExpired ? ' · 到期后隐藏' : ' · 到期后标记为历史')}</small>
    {Object.values(value.en).some(Boolean) ? <div lang="en">
      <strong>{value.en.title}</strong>{value.en.holder} · {value.en.issuer}<div>{value.en.scope}</div>
    </div> : <small>仅中文，无英文展示</small>}
  </div>
}

export function CertificateFields({ value,disabled,renewal,onChange }: {
  value:CertificateContent; disabled:boolean; renewal:boolean; onChange:(content:CertificateContent) => void
}) {
  function patch(next:Partial<CertificateContent>) { onChange({ ...value,...next }) }
  function localized(locale:'zh' | 'en',key:keyof CertificateCopy,text:string) {
    patch({ [locale]:{ ...value[locale],[key]:text } })
  }
  const honor = value.category === 'honor'
  return <fieldset disabled={disabled} className={a.fields}>
    <label>资质类别<select value={value.category} disabled={disabled || renewal}
      onChange={e => patch({ category:e.target.value as CertificateContent['category'] })}>
      {Object.entries(certificateCategories).map(([key,title]) => <option key={key} value={key}>{title}</option>)}
    </select></label>
    <label>证书或专利编号<input maxLength={128} value={value.certCode}
      onChange={e => patch({ certCode:e.target.value })} /></label>
    <label>{honor ? '获奖日期' : '发证日期'}<input type="date" value={value.issuedAt}
      onChange={e => patch({ issuedAt:e.target.value })} /></label>
    <label>{honor ? '展示截止日（可留空）' : '有效期至（长期有效可留空）'}<input type="date" min={value.issuedAt}
      value={value.validUntil} onChange={e => patch({ validUntil:e.target.value })} /></label>
    <label>到期处理<select value={value.hideWhenExpired ? 'hide' : 'history'}
      onChange={e => patch({ hideWhenExpired:e.target.value === 'hide' })}>
      <option value="hide">自动隐藏</option><option value="history">保留为历史记录</option>
    </select></label>
    <label>排序<input type="number" step="1" value={value.sortOrder}
      onChange={e => patch({ sortOrder:Number(e.target.value) })} /></label>
    {(['zh','en'] as const).map(locale => <React.Fragment key={locale}>
      <div className={a.full}><h3>{locale === 'zh' ? '中文' : '英文'}</h3>
        {locale === 'en' && <small>与中文共用编号和期限。留空全部英文字段后发布，将撤下对应英文展示。</small>}
      </div>
      <label className={a.full}>名称<input maxLength={200} value={value[locale].title}
        onChange={e => localized(locale,'title',e.target.value)} /></label>
      <label>获证主体<input maxLength={200} value={value[locale].holder}
        onChange={e => localized(locale,'holder',e.target.value)} /></label>
      <label>颁发机构<input maxLength={200} value={value[locale].issuer}
        onChange={e => localized(locale,'issuer',e.target.value)} /></label>
      <label className={a.full}>范围或说明<textarea maxLength={2000} value={value[locale].scope}
        onChange={e => localized(locale,'scope',e.target.value)} /></label>
    </React.Fragment>)}
    <small className={a.full + ' ' + s.muted}>仅填写企业证照、专利与荣誉。网站安全证书由运维管理。</small>
  </fieldset>
}
