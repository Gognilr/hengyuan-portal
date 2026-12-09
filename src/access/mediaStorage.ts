import path from 'node:path'
export function privateMediaDir(): string {
  const dir = path.resolve(process.env.PORTAL_MEDIA_DIR || 'data/media')
  const rel = path.relative(path.resolve('public'), dir)
  const parent = path.relative(dir, path.resolve('public'))
  if (!parent || (!parent.startsWith('..' + path.sep) && parent !== '..' && !path.isAbsolute(parent)))
    throw Error('媒体目录必须为专用目录')
  if (!rel || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel)))
    throw Error('媒体目录不能位于公共静态目录内')
  return dir
}
