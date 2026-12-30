import { validations, type PayloadRequest, type TextareaFieldValidation } from 'payload'

// Only the reviewed publish operation may omit text, and only on this post.
// Draft validation and every native/ordinary write retain Payload's defaults.
const poster = Symbol.for('hengyuan.news.reviewedPoster')
export async function withPosterText<T>(req:PayloadRequest,id:number,update:()=>Promise<T>) {
  req.context.newsPoster={token:poster,id}
  try { return await update() }
  finally { delete req.context.newsPoster }
}
export const validateNewsText:TextareaFieldValidation = (value,options) => {
  const mark = options.req.context?.newsPoster as {token?:symbol;id?:number}|undefined
  if (mark?.token===poster && mark.id && String(options.id)===String(mark.id) &&
      (value==null || value==='')) return true
  return validations.textarea(value,options)
}
