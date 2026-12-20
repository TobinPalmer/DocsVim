import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { runtime, feed, VIM, DocsInteractions } from './runtime'
import Macro from '../../src/ts/vim/Macro'
import CommandQueue from '../../src/ts/vim/CommandQueue'
import { VimMode, PlaybackStatus } from '../../src/ts/types/vimTypes'

beforeEach(() => { vi.useFakeTimers(); runtime(); VIM.CommandQueue = new CommandQueue() })
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

it('empty and missing macros finish without timers or exceptions', async () => {
  await Macro.runMacro({ keys: [] })
  VIM.Vim.mode = VimMode.NORMAL
  feed(['@', 'z'])
  await vi.runAllTimersAsync()
  expect(VIM.Macro.status.playbackStatus).toBe(PlaybackStatus.STOPPED)
  expect(vi.getTimerCount()).toBe(0)
})

it('playback copies its input without rewriting the recorded register', () => {
  const keys = [{ key: 'i', opts: {} }, { key: 'a', opts: {} }, { key: 'Escape', opts: {} }]
  const original = structuredClone(keys)
  const copied = Macro.getMacroText(keys)
  expect(copied).toEqual(original)
  copied[1].key = 'z'
  copied[0].opts.shiftKey = true
  expect(keys).toEqual(original)
})

it('replays movements and inserted text in order, including repeated playback', async () => {
  VIM.Vim.mode = VimMode.NORMAL
  const inserted = []
  vi.spyOn(DocsInteractions, 'pasteText').mockImplementation(({ text }) => inserted.push(text))
  const keys = ['i', 'a', 'Enter', 'b', 'Tab', 'Escape'].map(key => ({ key, opts: {} }))
  const playback = Macro.runMacro({ keys, repeat: 2 })
  await vi.runAllTimersAsync()
  await playback
  expect(inserted).toEqual(['a', '\n', 'b', '\t', 'a', '\n', 'b', '\t'])
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(VIM.Macro.status.playbackStatus).toBe(PlaybackStatus.STOPPED)
  expect(vi.getTimerCount()).toBe(0)
})

it('records the first key immediately after qa and leaves the register intact on playback', async () => {
  VIM.Vim.mode = VimMode.NORMAL
  vi.spyOn(DocsInteractions, 'pressKey').mockImplementation(() => {})
  feed(['q', 'a', 'l', 'h', 'q'])
  const recorded = structuredClone(VIM.VimBuffer.getMacroMap().get('a'))
  feed(['@', 'a'])
  await vi.runAllTimersAsync()
  expect(VIM.VimBuffer.getMacroMap().get('a')).toEqual(recorded)
  expect(recorded.map(item => item.key)).toEqual(['l', 'h'])
})

it('does not recursively launch a macro that invokes itself', async () => {
  VIM.Vim.mode = VimMode.NORMAL
  VIM.VimBuffer.getMacroMap().set('a', ['@', 'a'].map(key => ({ key, opts: {} })))
  feed(['@', 'a'])
  await vi.runAllTimersAsync()
  expect(VIM.Macro.status.playbackStatus).toBe(PlaybackStatus.STOPPED)
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(vi.getTimerCount()).toBe(0)
})

it('starts @ playback only after the target binding has reset its parser', async () => {
  VIM.Vim.mode = VimMode.NORMAL
  const pasted = vi.spyOn(DocsInteractions, 'pasteText').mockImplementation(() => {})
  VIM.VimBuffer.getMacroMap().set('a', ['i', 'z', 'Escape'].map(key => ({ key, opts: {} })))
  feed(['@', 'a'])
  await vi.runAllTimersAsync()
  expect(pasted).toHaveBeenCalledExactlyOnceWith({ text: 'z' })
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(VIM.Motion.statusString).toBe('')
})
