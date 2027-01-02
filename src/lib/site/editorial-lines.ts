// A line break supplied by the editor takes priority. Older single-line
// layouts reserve space for a number of ideographs or whole English words.
export function headlineParts(text:string,characters=0,words=0):[string,string?] {
  const newline = /\r?\n/.exec(text)
  if (newline) return [text.slice(0,newline.index),text.slice(newline.index+newline[0].length)]
  if (characters && /^\p{Script=Han}/u.test(text)) {
    const letters = Array.from(text)
    if (letters.length > characters && letters.slice(0,characters).every(letter => /^\p{Script=Han}$/u.test(letter))) {
      return [letters.slice(0,characters).join(''),letters.slice(characters).join('')]
    }
  }
  if (words && /^[A-Za-z]/.test(text)) {
    const pieces = Array.from(text.matchAll(/\S+\s+/g))
    const last = pieces[words-1]
    if (last) {
      const split = last.index! + last[0].length
      return [text.slice(0,split),text.slice(split)]
    }
  }
  return [text]
}
