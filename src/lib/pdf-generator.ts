/**
 * 零外部依赖标准 PDF 1.4 文档生成器
 * 用于产品 TDS 技术数据手册与招采/公示正式附件的一键预览与下载。
 * 使用标准 Helvetica 字体输出结构化英文/ASCII 技术摘要（确保任何 PDF 阅读器 100% 兼容不乱码）。
 */

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\s+/g, ' ')
    .trim()
}

export function buildSimpleTechnicalPdf(options: {
  title: string
  subtitle: string
  company: string
  code: string
  sections: Array<{ heading: string; lines: string[] }>
}): Buffer {
  const commands: string[] = []

  // Header Banner
  commands.push('0.04 0.18 0.36 rg')
  commands.push('0 742 595 100 re f')
  commands.push('0 0.32 0.85 rg')
  commands.push('0 738 595 4 re f')

  // Header Texts
  commands.push('1 1 1 rg')
  commands.push(`BT /F1 10 Tf 44 812 Td (${escapePdfText(options.company)}) Tj ET`)
  commands.push(`BT /F2 18 Tf 44 786 Td (${escapePdfText(options.title)}) Tj ET`)
  commands.push(`BT /F1 10 Tf 44 762 Td (${escapePdfText(options.subtitle)}  |  DOC: ${escapePdfText(options.code)}) Tj ET`)

  let y = 706
  for (const sec of options.sections) {
    if (y < 90) break
    commands.push('0.04 0.18 0.36 rg')
    commands.push(`BT /F2 12 Tf 44 ${y} Td (${escapePdfText(sec.heading)}) Tj ET`)
    y -= 6
    commands.push('0.82 0.85 0.90 RG 0.7 w')
    commands.push(`44 ${y} m 551 ${y} l S`)
    y -= 16

    commands.push('0.15 0.20 0.28 rg')
    for (const rawLine of sec.lines) {
      if (y < 70) break
      const line = escapePdfText(rawLine).slice(0, 96)
      commands.push(`BT /F1 9.5 Tf 48 ${y} Td (${line}) Tj ET`)
      y -= 14
    }
    y -= 10
  }

  // Footer
  commands.push('0.85 0.88 0.92 RG 0.5 w')
  commands.push('44 52 m 551 52 l S')
  commands.push('0.45 0.50 0.58 rg')
  commands.push(
    `BT /F1 8 Tf 44 38 Td (Hengyuan Multi-Site Enterprise Portal v2  |  Official Technical & Disclosure Document  |  Generated 2026) Tj ET`,
  )

  const streamBody = commands.join('\n')
  const streamLen = Buffer.byteLength(streamBody, 'utf8')

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ]

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`

  return Buffer.from(pdf, 'utf8')
}
