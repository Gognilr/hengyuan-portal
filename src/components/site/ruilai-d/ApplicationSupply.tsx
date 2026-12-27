import React from 'react'
import { Icon, Threads } from './Icon'
import { Quiet, Tag } from './CatalogueParts'
import type { RuilaiLinks } from './model'

const states = [
  ['可供应','已有相应的供货依据','具体数量、交期和价格另行确认','M12 2l9 4v5q0 7-9 11-9-4-9-11V6ZM8 11l3 3 5-5'],
  ['研发中','尚在研究或开发阶段','不能据此安排采购','M8 2H16M10 2v6L3 20q0 2 2 2h14q2 0 2-2L14 8V2M7 14h10'],
  ['示意','仅用于介绍概念或展示资料','不提供交易依据','M2 4q7-1 10 2 3-3 10-2v16q-7-1-10 2-3-3-10-2ZM12 6v16'],
  ['待核','暂缺当前有效的供货信息','请先确认能否供货','M9 9q0-4 3-4t3 3q0 2-3 4v2m0 3v1'],
]

export function ApplicationSupply({links}:{links:RuilaiLinks}) {
  const inquiry = links.inquiry ?? links.contact
  return <div className="rd-apps rd-supply-section tech">
    <section className="pad ui-lead fit"><Threads/>
      <article><Tag a="化工产品" b="采购参考"/><h1 className="hd">供应状态说明<i/></h1>
        <p>产品名称可以帮助识别材料。实际供应还要确认品级、数量、交付条件和有效时间。</p>
      </article>
    </section>
    <section className="pad section tx-statuses">
      <div className="tx-ttl"><Tag a="状态释义"/><h2 className="hd">如何理解供应信息<i/></h2></div>
      <p>以下仅为状态示例，不指向任何具体产品。</p>
      <div className="tx-statuslist">{states.map(([label,meaning,terms,path],i)=>
        <article key={label}>
          <strong><svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
            {i===3 && <circle cx="12" cy="12" r="10"/>}<path d={path}/>
          </svg>{label}</strong>
          <b>{meaning}</b><span>{terms}</span>
        </article>)}</div>
    </section>
    <section className="pad section tx-split tx-wash">
      <div className="tx-ttl"><Tag a="常见问题"/><h2>有生产记录，<br/>就能订货吗？</h2></div>
      <div><p>生产记录说明企业曾经产出该产品。要确认当前是否可订货，请向业务人员核实所需形态、品级、数量和预计交付时间。</p>
        <div className="tx-action">
          {inquiry && <a className="cta red" href={inquiry}>产品咨询<Icon name="ar"/></a>}
          <Quiet href={links.products}>产品目录</Quiet>
        </div>
      </div>
    </section>
  </div>
}
