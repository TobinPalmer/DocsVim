import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { runtime, feed, VIM, DocsInteractions, effects } from './runtime'
import { VimMode } from '../../src/ts/types/vimTypes'

beforeEach(() => { vi.useFakeTimers(); runtime() })
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

describe('mode, parser, and cursor regressions', () => {
  it('changes the logical mode and cursor together, synchronously', () => {
    feed(['Escape'])
    expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
    expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('6px')
    feed(['i'])
    expect(VIM.Vim.mode).toBe(VimMode.INSERT)
    expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('2px')
  })

  it('does not turn the insertion caret into a block after queued movements', () => {
    VIM.Vim.mode = VimMode.INSERT
    DocsInteractions.correctCursorSize()
    vi.runAllTimers()
    expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('2px')
  })

  it('passes all ordinary text through Insert mode, including colon and digits', () => {
    expect(feed(['a', ':', '2', 'j', '.', 'Enter', 'Backspace'])).toEqual(Array(7).fill(false))
    expect(effects()).toEqual([])
    expect(VIM.Vim.mode).toBe(VimMode.INSERT)
    expect(VIM.Motion.commandKeys).toBe('')
  })

  it.each(['d', 'c', 'f', 'g', 'q', '@', 'y'])('Escape cancels pending %s and allows the next motion', (key) => {
    VIM.Vim.mode = VimMode.NORMAL
    feed([key, 'Escape', 'h'])
    expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
    expect(VIM.Motion.statusString).toBe('')
    expect(effects()).toEqual([['pressKey', { key: 'ArrowLeft', repeat: 1 }]])
  })

  it.each(['a', 'A', 'cc'])('%s enters Insert immediately and cannot revert after Escape', (binding) => {
    VIM.Vim.mode = VimMode.NORMAL
    feed([...binding])
    expect(VIM.Vim.mode).toBe(VimMode.INSERT)
    feed(['Escape'])
    vi.runAllTimers()
    expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  })

  it('does not consume or reinterpret browser shortcuts', () => {
    VIM.Vim.mode = VimMode.NORMAL
    expect(feed([['l', { ctrlKey: true }], ['r', { metaKey: true }]])).toEqual([false, false])
    expect(effects()).toEqual([])
  })

  it('does not crash on dot before any previous change', () => {
    VIM.Vim.mode = VimMode.NORMAL
    expect(() => feed(['.'])).not.toThrow()
  })

  it('does not execute G twice or wait for a target', () => {
    VIM.Vim.mode = VimMode.NORMAL
    feed(['G', 'h'])
    expect(effects()).toEqual([
      ['pressKey', { key: 'End', opts: { ctrlKey: true } }],
      ['pressKey', { key: 'ArrowLeft', repeat: 1 }],
    ])
  })

  it('parses exact special-key bindings', () => {
    VIM.Vim.mode = VimMode.NORMAL
    feed(['Enter', 'Backspace'])
    expect(effects()).toEqual([
      ['pressKey', { key: 'ArrowDown' }], ['pressKey', { key: 'ArrowLeft' }],
    ])
  })
})
