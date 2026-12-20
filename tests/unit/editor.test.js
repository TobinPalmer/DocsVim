import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { runtime, feed, VIM, DocsInteractions } from './runtime'
import { installEditor } from '../fixtures/editor'
import Register from '../../src/ts/vim/Register'
import CommandQueue from '../../src/ts/vim/CommandQueue'
import { VimMode, CopyTypes } from '../../src/ts/types/vimTypes'

let editor
beforeEach(() => {
  vi.useFakeTimers()
  runtime()
  editor = installEditor(document)
  VIM.Register = new Register()
  VIM.CommandQueue = new CommandQueue()
  VIM.Vim.mode = VimMode.NORMAL
  // jsdom lacks these browser constructors; the browser suite uses native ones.
  vi.stubGlobal('DataTransfer', class {
    data = new Map()
    setData(type, value) { this.data.set(type, value) }
    getData(type) { return this.data.get(type) ?? '' }
  })
  vi.stubGlobal('ClipboardEvent', class extends Event {
    constructor(type, options) { super(type, options); this.clipboardData = options.clipboardData }
  })
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals() })

const text = 'alpha beta\ngamma delta\nomega'

describe('real parser, queue, register, and adapter against editor text', () => {
  it.each([
    [['h'], 6, 5], [['l'], 6, 7], [['j'], 6, 17], [['k'], 17, 6],
    [['0'], 6, 0], [['$'], 6, 10], [['w'], 0, 6], [['w'], 6, 11],
    [['e'], 6, 9], [['b'], 6, 0], [['g', 'g'], 17, 0], [['G'], 6, text.length],
    [['g', 'j'], 6, 17], [['g', 'k'], 17, 6], [['3', 'l'], 0, 3],
  ])('%j moves from %i to %i', async (keys, from, to) => {
    editor.reset(text, from)
    feed(keys)
    await vi.runAllTimersAsync()
    expect(editor.text).toBe(text)
    expect(editor.position).toBe(to)
    expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  })

  it.each([
    [['x'], 'alpha beta', 0, 'lpha beta', 0, 'NORMAL'],
    [['3', 'x'], 'alpha beta', 0, 'ha beta', 0, 'NORMAL'],
    [['r', 'Z'], 'alpha beta', 0, 'Zlpha beta', 0, 'NORMAL'],
    [['3', 'r', 'Z'], 'alpha beta', 0, 'ZZZha beta', 2, 'NORMAL'],
    [['d', 'i', 'w'], 'alpha beta', 2, ' beta', 0, 'NORMAL'],
    [['d', 'a', 'w'], 'alpha beta', 2, 'beta', 0, 'NORMAL'],
    [['d', 'a', 'w'], 'alpha beta', 8, 'alpha', 5, 'NORMAL'],
    [['c', 'i', 'w'], 'alpha beta', 2, ' beta', 0, 'INSERT'],
    [['c', 'a', 'w'], 'alpha beta', 2, 'beta', 0, 'INSERT'],
    [['c', 'c'], 'alpha beta\ngamma', 2, '\ngamma', 0, 'INSERT'],
    [['d', 'd'], 'alpha\nbeta\ngamma', 2, 'beta\ngamma', 0, 'NORMAL'],
    [['2', 'd', 'd'], 'alpha\nbeta\ngamma', 2, 'gamma', 0, 'NORMAL'],
    [['d', 'j'], 'alpha\nbeta\ngamma', 2, 'gamma', 0, 'NORMAL'],
    [['d', 'k'], 'alpha\nbeta\ngamma', 8, 'gamma', 0, 'NORMAL'],
    [['c', 'j'], 'alpha\nbeta\ngamma', 2, '\ngamma', 0, 'INSERT'],
    [['c', 'k'], 'alpha\nbeta\ngamma', 8, '\ngamma', 0, 'INSERT'],
    [['o'], 'alpha\nbeta', 2, 'alpha\n\nbeta', 6, 'INSERT'],
    [['O'], 'alpha\nbeta', 2, '\nalpha\nbeta', 0, 'INSERT'],
    [['J'], 'alpha\nbeta', 2, 'alpha beta', 6, 'NORMAL'],
    [['v', 'l', 'd'], 'alpha beta', 0, 'pha beta', 0, 'NORMAL'],
    [['x', '.', '.'], 'alpha beta', 0, 'ha beta', 0, 'NORMAL'],
    [['x', 'u'], 'alpha beta', 0, 'alpha beta', 0, 'NORMAL'],
  ])('%j transforms text and leaves the expected mode/caret', async (keys, before, from, after, position, mode) => {
    editor.reset(before, from)
    feed(keys)
    await vi.runAllTimersAsync()
    expect(editor.text).toBe(after)
    expect(editor.position).toBe(position)
    expect(VIM.Vim.mode).toBe(mode)
    expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe(mode === 'INSERT' ? '2px' : '6px')
  })

  it.each([
    [['f', 'a'], 0, 4], [['2', 'f', 'a'], 0, 9], [['F', 'a'], 9, 4], [['2', 'F', 'a'], 9, 0],
    [['f', 'z'], 0, 0], [['F', 'z'], 4, 4],
  ])('%j finds the correct occurrence without moving when absent', async (keys, from, to) => {
    editor.reset('alpha beta', from)
    feed(keys)
    await vi.runAllTimersAsync()
    expect(editor.position).toBe(to)
    expect(editor.text).toBe('alpha beta')
  })

  it.each([false, true])('uses the correct platform modifiers (Mac: %s)', async mac => {
    VIM.isMac = mac
    editor.reset(text)
    feed(['w'])
    await vi.runAllTimersAsync()
    expect(editor.position).toBe(6)
    const event = editor.events[0]
    expect(event.altKey).toBe(mac)
    expect(event.ctrlKey).toBe(!mac)
  })

  it('p pastes the register after the cursor', async () => {
    editor.reset('abc', 0)
    VIM.Register.register.set('DEFAULT', { content: 'XY', type: CopyTypes.TEXT })
    feed(['p'])
    await vi.runAllTimersAsync()
    expect(editor.text).toBe('aXYbc')
    expect(editor.position).toBe(2)
  })

  it('yanks and pastes a complete line', async () => {
    editor.reset('alpha\nbeta', 0)
    feed(['y', 'y'])
    await vi.runAllTimersAsync()
    expect(VIM.Register.register.get('DEFAULT')).toEqual({ content: '\nalpha', type: CopyTypes.FULL_LINE })
    feed(['p'])
    await vi.runAllTimersAsync()
    expect(editor.text).toBe('alpha\nalpha\nbeta')
  })

  it('typing immediately after ciw waits for the edit and preserves the typed text', async () => {
    editor.reset('alpha beta', 2)
    feed(['c', 'i', 'w', 'Z', 'Escape'])
    await vi.runAllTimersAsync()
    expect(editor.text).toBe('Z beta')
    expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  })

  it.each(['', 'word', 'a  b', 'café test', '... test', 'a\nb'])('word edits at boundaries do not crash or insert placeholder text: %j', async content => {
    editor.reset(content)
    feed(['d', 'i', 'w'])
    await vi.runAllTimersAsync()
    expect(editor.text).not.toContain('x')
    expect(VIM.CommandQueue.isIdle).toBe(true)
  })
})

it('clears stale clipboard text before reading an empty line prefix', async () => {
  editor.reset('alpha beta', 0)
  editor.clipboard = 'stale unrelated clipboard text'
  feed(['d', 'i', 'w'])
  await vi.runAllTimersAsync()
  expect(editor.text).toBe(' beta')
})

it.each([
  [['y', 's', 'i', 'w', '"'], 'alpha beta', 2, '"alpha" beta'],
  [['y', 's', 's', '"'], 'alpha beta', 2, '"alpha beta"'],
])('%j surrounds the intended text', async (keys, before, from, after) => {
  editor.reset(before, from)
  feed(keys)
  await vi.runAllTimersAsync()
  expect(editor.text).toBe(after)
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
})

it('siw swaps the current word with the register without placeholder text', async () => {
  editor.reset('alpha beta', 2)
  VIM.Register.register.set('DEFAULT', { content: 'NEW', type: CopyTypes.TEXT })
  feed(['s', 'i', 'w'])
  await vi.runAllTimersAsync()
  expect(editor.text).toBe('NEW beta')
  expect(VIM.Register.register.get('DEFAULT').content).toBe('alpha')
})

it('a rapid visual yank waits for the complete selection before copying', async () => {
  editor.reset('alpha beta', 0)
  feed(['v', 'l', 'y'])
  await vi.runAllTimersAsync()
  expect(editor.text).toBe('alpha beta')
  expect(VIM.Register.register.get('DEFAULT')).toEqual({ content: 'al', type: CopyTypes.TEXT })
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
})

it('a linewise visual yank retains linewise register metadata', async () => {
  editor.reset('alpha\nbeta', 2)
  feed(['V', 'y'])
  await vi.runAllTimersAsync()
  expect(editor.text).toBe('alpha\nbeta')
  expect(VIM.Register.register.get('DEFAULT')).toEqual({ content: '\nalpha', type: CopyTypes.FULL_LINE })
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
})
