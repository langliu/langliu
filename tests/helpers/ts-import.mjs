// 源码里的相对导入不带扩展名（Vite 和 tsc 都支持），Node 原生运行 .ts 时需要补上。
import { registerHooks } from 'node:module'

const hasExtension = /\.[cm]?[jt]sx?$/

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (specifier.startsWith('.') && !hasExtension.test(specifier)) {
        return nextResolve(`${specifier}.ts`, context)
      }
      throw error
    }
  },
})
