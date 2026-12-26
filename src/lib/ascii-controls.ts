// ASCII only. C1 (U+0080–U+009F) and Unicode whitespace have separate rules.
function isAsciiControl(code: number) {
  return code < 0x20 || code === 0x7f
}

export function hasAsciiControl(value: string, allow?: 'DEL' | 'TAB+LF') {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (!isAsciiControl(code)) continue
    if (allow === 'DEL' && code === 0x7f) continue
    if (allow === 'TAB+LF' && (code === 9 || code === 10)) continue
    return true
  }
  return false
}

// Preserve one space per control, including adjacent controls.
export function spaceAsciiControls(value: string) {
  let result = ''
  let start = 0
  for (let i = 0; i < value.length; i++) {
    if (!isAsciiControl(value.charCodeAt(i))) continue
    result += value.slice(start, i) + ' '
    start = i + 1
  }
  return result + value.slice(start)
}
