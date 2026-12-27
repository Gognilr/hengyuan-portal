import { monitorFreshMs, type MonitorMetric, type MonitorPath, type MonitorSample } from './monitor-contract'

type Conditions = Pick<MonitorSample, 'source' | 'device' | 'locale' | 'point' | 'cause'>
type Series = { conditions: Conditions; current: MonitorSample[]; previous: MonitorSample[] }

export function metricState(sample: MonitorSample, revision: number, now: number): MonitorMetric['state'] {
  const age = now - Date.parse(sample.at)
  if (sample.revision !== revision || !Number.isFinite(age) || age < 0 || age > monitorFreshMs) return 'unknown'
  switch (sample.result) {
    case 'pass': return 'normal'
    case 'fail': return 'abnormal'
    case 'maintenance': return 'maintenance'
    default: return 'unknown'
  }
}

function percentile75(samples: MonitorSample[], key: 'lcp' | 'inp' | 'cls') {
  const values: number[] = []
  for (const sample of samples) {
    const value = sample[key]
    if (sample.source === 'synthetic' && value !== null && Number.isFinite(value) && value >= 0) values.push(value)
  }
  values.sort((a, b) => a - b)
  return values[Math.ceil(values.length * 0.75) - 1] ?? null
}

// 失联与维护只反映观测条件，不能当作访客任务的成功或失败。
function statistics(samples: MonitorSample[]) {
  const tasks = samples.filter(sample => sample.result === 'pass' || sample.result === 'fail')
  return {
    total: tasks.length,
    passed: tasks.filter(sample => sample.result === 'pass').length,
    lcp: percentile75(tasks, 'lcp'),
    inp: percentile75(tasks, 'inp'),
    cls: percentile75(tasks, 'cls'),
  }
}

function comparison(previous: MonitorSample[]) {
  if (!previous.length) return null
  const { total, passed, lcp, inp, cls } = statistics(previous)
  const measures = [
    lcp === null ? '' : `LCP ${lcp} 毫秒`,
    inp === null ? '' : `INP ${inp} 毫秒`,
    cls === null ? '' : `CLS ${cls}`,
  ].filter(Boolean)
  const result = total ? `成功 ${passed}/${total}` : '无有效任务样本'
  return `版本 ${previous[0].revision} · ${result}${measures.length ? ' · P75 ' + measures.join('、') : ''}`
}

// 同时刻有冲突时保留失败或无法观测的信号，避免取决于读取顺序。
const priority = { pass: 0, maintenance: 1, offline: 2, fail: 3 }

function summarize(path: MonitorPath, series: Series, revision: number, now: number): MonitorMetric {
  const { conditions, current, previous } = series
  const history = current.length ? current : previous
  history.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || priority[b.result] - priority[a.result])
  const latest = current[0]
  const stats = statistics(current)
  let state = latest ? metricState(latest, revision, now) : 'unknown'
  let reason: string
  if (!latest) {
    reason = previous.length ? `所示时间来自变更前的版本 ${previous[0].revision}，请按原条件重新核对。` : '尚无观测，请先检查这条路径。'
  } else if (state === 'unknown') {
    reason = latest.result === 'offline' ? '观测失联，请恢复观测后重测。' : '观测已过期，请按相同条件重测。'
  } else if (state === 'maintenance') {
    reason = '维护中，结束后请按相同条件重测。'
  } else if (state === 'abnormal') {
    reason = '最近一次任务失败，请定位失败步骤，修复后按相同条件复测。'
  } else {
    const slow = [
      stats.lcp !== null && stats.lcp > 2500 && 'LCP',
      stats.inp !== null && stats.inp > 200 && 'INP',
      stats.cls !== null && stats.cls > 0.1 && 'CLS',
    ].filter(Boolean)
    if (slow.length) {
      state = 'affected'
      reason = `任务成功，${slow.join('、')} 的 P75 超出参考目标，请对比同条件版本。`
    } else {
      reason = conditions.source === 'manual' ? '本次人工复验通过。' : '本次合成任务成功，人工复验结果单列。'
    }
  }
  return {
    path, ...conditions, revision, state, reason, ...stats,
    lastAt: history[0]?.at ?? null,
    lastSuccess: history.find(sample => sample.result === 'pass')?.at ?? null,
    previous: comparison(previous),
  }
}

export function monitorMetrics(
  samples: MonitorSample[], paths: MonitorPath[], revision: number, now: number,
  defaultSource: MonitorSample['source'] = 'synthetic',
  sources: MonitorSample['source'][] = [defaultSource],
  release = 0,
): MonitorMetric[] {
  const groups = new Map<MonitorPath, Map<string, Series>>()
  for (const path of paths) groups.set(path, new Map())
  for (const sample of samples) {
    const rows = groups.get(sample.path)
    const time = Date.parse(sample.at)
    if (!rows || sample.revision > revision || !Number.isFinite(time) || time > now) continue
    const { source, device, locale, point, cause } = sample
    const key = [source, device, locale, point, cause].join('/')
    let series = rows.get(key)
    if (!series) {
      series = { conditions: { source, device, locale, point, cause }, current: [], previous: [] }
      rows.set(key, series)
    }
    if (sample.revision === revision && +sample.id > release) {
      series.current.push(sample)
    } else {
      // 比较最近有记录的较早版本，不拼接多个版本或借用其他设备的数据。
      const priorRevision = series.previous[0]?.revision
      if (priorRevision === undefined || sample.revision > priorRevision) series.previous = [sample]
      else if (sample.revision === priorRevision) series.previous.push(sample)
    }
  }
  const result: MonitorMetric[] = []
  for (const [path, rows] of groups) {
    for (const source of sources) {
      if ([...rows.values()].some(series => series.conditions.source === source)) continue
      const conditions: Conditions = { source, device: 'desktop', locale: 'zh', point: 'origin', cause: 'single' }
      rows.set(source, { conditions, current: [], previous: [] })
    }
    for (const key of [...rows.keys()].sort()) result.push(summarize(path, rows.get(key)!, revision, now))
  }
  return result
}
