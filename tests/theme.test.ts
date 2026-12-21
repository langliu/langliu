import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  appThemeCookie,
  applyAppThemeClass,
  DEFAULT_APP_THEME,
  parseAppTheme,
  readAppThemeFromCookieHeader,
  THEME_COOKIE,
  THEME_SWITCHING_CLASS,
} from '../src/app/theme.ts'

await test('parseAppTheme 只接受 light / dark', () => {
  assert.equal(parseAppTheme('light'), 'light')
  assert.equal(parseAppTheme('dark'), 'dark')
  assert.equal(parseAppTheme('sepia'), null)
  assert.equal(parseAppTheme(''), null)
  assert.equal(parseAppTheme(null), null)
  assert.equal(parseAppTheme(undefined), null)
  assert.equal(DEFAULT_APP_THEME, 'dark')
})

await test('appThemeCookie 写出一年期、同站、全路径的 cookie', () => {
  assert.equal(
    appThemeCookie('light'),
    `${THEME_COOKIE}=light; Path=/; SameSite=Lax; Max-Age=31536000`,
  )
})

await test('readAppThemeFromCookieHeader 从请求 Cookie 头里找出主题镜像', () => {
  const header = `other=1; ${THEME_COOKIE}=light; ${THEME_COOKIE}x=dark`
  assert.equal(readAppThemeFromCookieHeader(header), 'light')
  assert.equal(readAppThemeFromCookieHeader(`${THEME_COOKIE}=dark`), 'dark')
})

await test('readAppThemeFromCookieHeader 对缺失、损坏或非法值回退到 null', () => {
  assert.equal(readAppThemeFromCookieHeader(null), null)
  assert.equal(readAppThemeFromCookieHeader(undefined), null)
  assert.equal(readAppThemeFromCookieHeader(''), null)
  assert.equal(readAppThemeFromCookieHeader('foo=bar'), null)
  assert.equal(readAppThemeFromCookieHeader(`${THEME_COOKIE}=sepia`), null)
  assert.equal(readAppThemeFromCookieHeader(`${THEME_COOKIE}=%E0%A4%A`), null)
})

await test('appThemeCookie 的产物能被 readAppThemeFromCookieHeader 原样读回', () => {
  for (const theme of ['light', 'dark'] as const) {
    const header = `a=b; ${appThemeCookie(theme).split(';')[0]}; c=d`
    assert.equal(readAppThemeFromCookieHeader(header), theme)
  }
})

/** 只实现 applyAppThemeClass 用到的 classList 方法；rAF 用队列模拟逐帧回调 */
function fakeRoot(initial: string[]) {
  const classes = new Set(initial)
  const frames: Array<() => void> = []
  const root = {
    classList: {
      contains: (c: string) => classes.has(c),
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      toggle: (c: string, force: boolean) => (force ? classes.add(c) : classes.delete(c)),
    },
  }
  return {
    root: root as unknown as HTMLElement,
    classes,
    frame: () => frames.shift()!(),
    pending: () => frames.length,
    install: () => {
      const g = globalThis as unknown as { requestAnimationFrame?: (cb: () => void) => number }
      const prev = g.requestAnimationFrame
      g.requestAnimationFrame = (cb) => {
        frames.push(cb)
        return frames.length
      }
      return () => {
        g.requestAnimationFrame = prev
      }
    },
  }
}

await test('applyAppThemeClass 切换时先关过渡，渲染两帧后再恢复', () => {
  const { root, classes, frame, pending, install } = fakeRoot(['dark', 'trancy-zh-CN'])
  const restore = install()
  try {
    applyAppThemeClass(root, 'light')
    assert.deepEqual([...classes].sort(), ['light', 'trancy-zh-CN', THEME_SWITCHING_CLASS].sort())
    // 第一帧带 transition: none 计算样式，类还在；第二帧之后才移除
    frame()
    assert.ok(classes.has(THEME_SWITCHING_CLASS))
    frame()
    assert.deepEqual([...classes].sort(), ['light', 'trancy-zh-CN'].sort())
    assert.equal(pending(), 0)

    // 主题没变时什么都不做
    applyAppThemeClass(root, 'light')
    assert.deepEqual([...classes].sort(), ['light', 'trancy-zh-CN'].sort())
    assert.equal(pending(), 0)

    // 两帧内连点：等最后一次切换渲染完才移除
    applyAppThemeClass(root, 'dark')
    applyAppThemeClass(root, 'light')
    assert.deepEqual([...classes].sort(), ['light', 'trancy-zh-CN', THEME_SWITCHING_CLASS].sort())
    frame()
    frame()
    frame()
    assert.ok(classes.has(THEME_SWITCHING_CLASS))
    frame()
    assert.deepEqual([...classes].sort(), ['light', 'trancy-zh-CN'].sort())
    assert.equal(pending(), 0)
  } finally {
    restore()
  }
})
