import type { PayloadRequest } from 'payload'

// Next bundles visitor middleware and builder routes separately. The first
// request can install Payload hooks from either bundle. Both must resolve a
// command on the exact same request, never by a client-provided request ID.
export function requestMap<T>(name: string) {
  const key = Symbol.for('hengyuan-portal.' + name + '.v1')
  const registry = globalThis as typeof globalThis & { [key: symbol]: WeakMap<PayloadRequest, T> | undefined }
  return registry[key] ??= new WeakMap<PayloadRequest, T>()
}
