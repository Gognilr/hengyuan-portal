import React from 'react'
import s from './primitives.module.css'

type Recovery = {
  kind: 'conflict'
  compare: () => void
  discardAndReload: () => void
} | {
  kind: 'timeout' | 'server-error'
  requestId: string
  retry: (requestId: string) => void
}

export function RecoveryBanner(props: Recovery) {
  return <div className={s.recovery} role="alert">
    {props.kind === 'conflict' ? <>
      <span>其他人已更新内容，本地输入仍保留。</span>
      <button type="button" onClick={props.compare}>比较最新版本</button>
      <button type="button" onClick={props.discardAndReload}>放弃本地输入并重载</button>
    </> : <>
      <span>尚未确认提交结果，请先核对保存状态。</span>
      {props.requestId.trim() && <button type="button" onClick={() => props.retry(props.requestId)}>用原编号重试</button>}
    </>}
  </div>
}
