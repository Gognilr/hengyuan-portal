export const stamp = (time: string | null) => time && Number.isFinite(Date.parse(time))
  ? new Date(time).toLocaleString('zh-CN', { hour12:false }) : '未知'
