import { beforeEach, it, expect } from 'vitest'
import { runtime, feed, VIM, effects } from './runtime'
import { VimMode } from '../../src/ts/types/vimTypes'

beforeEach(() => runtime())
const printable = Array.from({ length: 95 }, (_, index) => String.fromCharCode(index + 32))
it.each(printable)('passes printable Insert text %j without interpreting it as a binding', key => {
  expect(feed([key])).toEqual([false])
  expect(VIM.Vim.mode).toBe(VimMode.INSERT)
  expect(effects()).toEqual([])
  expect(VIM.Motion.commandKeys).toBe('')
})
it.each(printable)('preserves the exact printable character %j in command input', key => {
  VIM.Vim.mode = VimMode.NORMAL
  feed([':', key])
  expect(VIM.Motion.commandKeys).toBe(':' + key)
  expect(effects()).toEqual([])
})
it.each(Object.values(VimMode).flatMap(mode => ['ctrlKey', 'metaKey', 'altKey'].map(modifier => [mode, modifier])))('%s preserves %s shortcuts', (mode, modifier) => {
  VIM.Vim.mode = mode
  expect(feed([['l', { [modifier]: true }]])).toEqual([false])
  expect(effects()).toEqual([])
  expect(VIM.Vim.mode).toBe(mode)
})
it.each([
  ['ArrowLeft', 'ArrowLeft'], ['ArrowRight', 'ArrowRight'], ['ArrowUp', 'ArrowUp'], ['ArrowDown', 'ArrowDown'],
])('supports the native movement key %s', (input, expected) => {
  VIM.Vim.mode = VimMode.NORMAL
  feed([input])
  expect(effects()).toEqual([['pressKey', { key: expected, repeat: 1 }]])
})
