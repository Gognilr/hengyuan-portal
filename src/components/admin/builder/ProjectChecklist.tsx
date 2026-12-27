'use client'

import React, { useState } from 'react'
import type { ProjectItem, ProjectTask, ProjectView } from '../../../lib/builder/project-contract'
import { same } from './merge'
import { itemProblem, personOption, projectLinks, projectPerson, taskDate, type ProjectDestinations } from './project-view'
import { Dialog, Notice, useLeaveWarning } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

type Props = {
  view:ProjectView; items:ProjectItem[]; destinations:ProjectDestinations; locked:boolean
  editing?:number; select:(index?:number) => void; update:(items:ProjectItem[]) => void
}

export function ProjectChecklist({view,items,destinations,locked,editing,select,update}:Props) {
  return <section className={a.panel}>
    <header className={a.head}>
      <h2>交付清单</h2><small>关键项须全部核对。其他未完成项请指定跟进人和日期。</small>
    </header>
    <div className={a.labels}><span>阶段与交付物</span><span>责任人、日期与成果编号</span><span>核对状态</span></div>
    {view.tasks.map((task,index) => {
      const item = items[index]
      const changed = !same(item,{key:task.key,ownerId:task.ownerId,due:task.due,evidence:task.evidence,done:task.done})
      return <div key={task.key} className={a.module} data-selected={editing === index}>
        <button type="button" aria-haspopup="dialog" onClick={() => select(index)}>
          <span><small>{task.stage} · {task.required ? '关键项' : '可跟进'}</small>{task.title}</span>
        </button>
        <span>{projectPerson(view,item.ownerId)}{item.due && ' · ' + taskDate(item)}
          <small>{item.evidence || '未登记成果编号'}{changed ? ' · 待保存' : task.problem && ' · ' + task.problem}</small>
        </span>
        <button type="button" aria-haspopup="dialog" aria-label={task.title + '，' + (view.canEdit ? '核对' : '查看')}
          onClick={() => select(index)}>{item.done ? '已核对' : '待跟进'}</button>
      </div>
    })}
    {editing !== undefined && <TaskEditor key={items[editing].key} task={view.tasks[editing]} view={view}
      initial={items[editing]} readOnly={!view.canEdit || locked} destinations={destinations} close={() => select()}
      apply={item => { update(items.map(row => row.key === item.key ? item : row)); select() }} />}
  </section>
}

function TaskEditor({view,task,initial,readOnly,destinations,close,apply}:{
  view:ProjectView; task:ProjectTask; initial:ProjectItem; readOnly:boolean; destinations:ProjectDestinations
  close:() => void; apply:(item:ProjectItem) => void
}) {
  const [item,setItem] = useState(initial)
  const dirty = !same(item,initial)
  const issue = itemProblem(item,view)
  const original = task.link && destinations[task.link]
  useLeaveWarning(dirty)
  return <Dialog title={task.title} close={close}>
    <strong>{task.stage} · {task.required ? '交接前须完成' : '未完成时请安排责任人和跟进日期'}</strong>
    {task.problem && <Notice tone="warning">上次读取时，{task.problem}</Notice>}
    <label>责任人
      <select disabled={readOnly} value={item.ownerId} onChange={e => setItem({...item,ownerId:e.target.value})}>
        <option value="">尚未指定</option>
        {item.ownerId && !view.people.some(row => row.id === item.ownerId) &&
          <option disabled value={item.ownerId}>{projectPerson(view,item.ownerId)} · 须重新指定</option>}
        {view.people.map(row => <option key={row.id} value={row.id}>{personOption(row)}</option>)}
      </select>
    </label>
    <label>复核或跟进日期（北京时间）<input type="date" readOnly={readOnly} value={item.due}
      onChange={e => setItem({...item,due:e.target.value})} /></label>
    <label>成果编号<input type="text" maxLength={64} readOnly={readOnly} value={item.evidence}
      onChange={e => setItem({...item,evidence:e.target.value})} />
      <small>只登记原任务或交付物编号，材料和业务原文保留在原处。</small>
    </label>
    <label className={s.check}><input type="checkbox" checked={item.done} disabled={readOnly}
      onChange={e => setItem({...item,done:e.target.checked})} />已核对交付物</label>
    {issue && <Notice tone="warning">{issue}</Notice>}
    {task.link && !original && <small>核对位置　{projectLinks[task.link]}</small>}
    <div className={s.row}>
      {original && task.link && <button type="button" disabled={dirty} onClick={original}>前往{projectLinks[task.link]}</button>}
      <button type="button" onClick={close}>{dirty ? '放弃本项修改' : '返回清单'}</button>
      {!readOnly && <button type="button" className={s.primary} disabled={!dirty || !!issue}
        onClick={() => apply({...item,evidence:item.evidence.trim()})}>加入待保存清单</button>}
    </div>
  </Dialog>
}
