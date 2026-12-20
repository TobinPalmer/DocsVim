import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runtime, feed, VIM, DocsInteractions, effects } from './runtime'
import { COMMAND_MAP } from '../../src/ts/vim/commandMap'
import { VimMode, PlaybackStatus } from '../../src/ts/types/vimTypes'
import Macro from '../../src/ts/vim/Macro'

const key = (key, opts, repeat) => ['pressKey', { key, ...(opts ? { opts } : {}), ...(repeat !== undefined ? { repeat } : {}) }]
const shift = { shiftKey: true }
const word = { altKey: true }
const selectWord = { altKey: true, shiftKey: true }
// Independent, explicit contracts: adding a command-map leaf requires a case here.
export const cases = [
  ['INSERT', ['Escape'], [], 'NORMAL', 'escape'],
  ['VISUAL_LINE', ['Escape'], [], 'NORMAL', 'escape'],
  ['VISUAL_LINE', ['d'], [['copyText', {}], key('Backspace'), ['stopSelecting', []]], 'NORMAL', 'd'],
  ['VISUAL_LINE', ['y'], [['copyText', { fullLine: true }], ['stopSelecting', []]], 'NORMAL', 'y'],
  ['VISUAL_LINE', ['j'], [key('ArrowDown', shift), key('End', shift)], 'VISUAL_LINE', 'j'],
  ['VISUAL_LINE', ['k'], [key('ArrowUp', shift), key('End', shift)], 'VISUAL_LINE', 'k'],
  ['VISUAL', ['Escape'], [], 'NORMAL', 'escape'],
  ['VISUAL', ['b'], [key('ArrowLeft', selectWord)], 'VISUAL', 'b'],
  ['VISUAL', ['d'], [['copyText', {}], key('Backspace'), ['stopSelecting', []]], 'NORMAL', 'd'],
  ['VISUAL', ['y'], [['copyText', { fullLine: false }], ['stopSelecting', []]], 'NORMAL', 'y'],
  ['VISUAL', ['w'], [key('ArrowRight', selectWord), key('ArrowRight', selectWord), key('ArrowLeft', selectWord)], 'VISUAL', 'w'],
  ...[['h', 'ArrowLeft'], ['j', 'ArrowDown'], ['k', 'ArrowUp'], ['l', 'ArrowRight']].map(([binding, arrow]) =>
    ['VISUAL', [binding], [key(arrow, shift)], 'VISUAL', binding]),
  ['NORMAL', ['.'], [], 'NORMAL', 'dot'],
  ['NORMAL', ['q', 'a'], [], 'NORMAL', 'q'],
  ['NORMAL', ['@', 'a'], [], 'NORMAL', 'at'],
  ['NORMAL', ['o'], [key('End'), key('Enter')], 'INSERT', 'o'],
  ['NORMAL', ['f', 'z'], [['jumpTo', { target: 'z', forward: true, repeat: 1 }]], 'NORMAL', 'f'],
  ['NORMAL', ['j'], [key('ArrowDown', null, 1)], 'NORMAL', 'j'],
  ['NORMAL', ['g', 'g'], [key('Home', { ctrlKey: true })], 'NORMAL', 'g'],
  ['NORMAL', ['i'], [], 'INSERT', 'i'],
  ['NORMAL', ['a'], [key('ArrowRight')], 'INSERT', 'a'],
  ['NORMAL', ['$'], [key('End', null, 1)], 'NORMAL', '$'],
  ['NORMAL', ['0'], [key('Home')], 'NORMAL', '0'],
  ...[['h', 'ArrowLeft'], ['k', 'ArrowUp'], ['l', 'ArrowRight']].map(([binding, arrow]) =>
    ['NORMAL', [binding], [key(arrow, null, 1)], 'NORMAL', binding]),
  ['NORMAL', ['r', 'z'], [key('ArrowRight', shift, 1), ['pasteText', { text: 'z', repeat: 1 }], key('ArrowLeft')], 'NORMAL', 'r'],
  ['NORMAL', ['w'], [key('ArrowRight', word, 2), key('ArrowLeft', word)], 'NORMAL', 'w'],
  ['NORMAL', ['e'], [key('ArrowRight', word, 1), key('ArrowLeft')], 'NORMAL', 'e'],
  ['NORMAL', ['p'], [['pasteFromRegister', { register: 'DEFAULT', repeat: 1 }]], 'NORMAL', 'p'],
  ['NORMAL', ['c', 'c'], [key('Home'), key('End', shift), key('Backspace')], 'INSERT', 'cc'],
  ['NORMAL', ['c', 'i', 'w'], [['editWord', { around: false, repeat: 1 }]], 'INSERT', 'ciw'],
  ['NORMAL', ['c', 'a', 'w'], [['editWord', { around: true, repeat: 1 }]], 'INSERT', 'caw'],
  ...['c', 'd'].flatMap(operator => ['j', 'k'].map(binding => [
    'NORMAL', [operator, binding], [['deleteLines', {
      direction: binding === 'j' ? 'down' : 'up', mac: false, endsOnEmptyLine: operator === 'c',
      repeat: 1,
    }]], operator === 'c' ? 'INSERT' : 'NORMAL', operator + binding,
  ])),
  ['NORMAL', ['d', 'd'], [['deleteLines', { direction: 'down', repeat: 0, endsOnEmptyLine: false }]], 'NORMAL', 'dd'],
  ['NORMAL', ['d', 'i', 'w'], [['editWord', { around: false, repeat: 1 }]], 'NORMAL', 'diw'],
  ['NORMAL', ['d', 'a', 'w'], [['editWord', { around: true, repeat: 1 }]], 'NORMAL', 'daw'],
  ['NORMAL', ['v'], [key('ArrowRight', shift)], 'VISUAL', 'v'],
  ['NORMAL', ['s', 'i', 'w'], [['swapWord', { repeat: 1 }]], 'NORMAL', 'siw'],
  ['NORMAL', ['u'], [['undo', []]], 'NORMAL', 'u'],
  ['NORMAL', ['b'], [key('ArrowLeft', word, 1)], 'NORMAL', 'b'],
  ['NORMAL', ['x'], [key('ArrowRight', null, 1), key('Backspace', null, 1)], 'NORMAL', 'x'],
  ['NORMAL', ['y', 's', 'i', 'w', '"'], [key('ArrowRight', word), key('ArrowLeft', word),
    ['pasteText', { text: '"' }], key('ArrowRight', word), ['pasteText', { text: '"' }]], 'NORMAL', 'ysiw'],
  ['NORMAL', ['y', 's', 's', '"'], [key('Home'), ['pasteText', { text: '"' }], key('End'), ['pasteText', { text: '"' }]], 'NORMAL', 'yss'],
  ['NORMAL', ['y', 'y'], [], 'NORMAL', 'yy'],
  ['NORMAL', ['Enter'], [key('ArrowDown')], 'NORMAL', 'Enter'],
  ['NORMAL', ['Backspace'], [key('ArrowLeft')], 'NORMAL', 'Backspace'],
  ['COMMAND', ['Escape'], [], 'NORMAL', 'escape'],
]

beforeEach(() => {
  vi.useFakeTimers(); runtime()
  for (const name of ['deleteLines', 'pasteFromRegister']) vi.spyOn(DocsInteractions, name).mockImplementation(params => VIM.CommandQueue.add({ func: DocsInteractions[name], params }))
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

function leaves(node, prefix = '') {
  return Object.entries(node).flatMap(([name, child]) => typeof child === 'function' ? [prefix + name] : leaves(child, prefix + name))
}

it('has an explicit behavior contract for every declared binding in every mode', () => {
  for (const [mode, bindings] of Object.entries(COMMAND_MAP)) {
    expect([...new Set(cases.filter(row => row[0] === mode).map(row => row[4]))].sort(), mode)
      .toEqual(leaves(bindings).sort())
  }
})

describe.each(cases)('%s %j', (mode, sequence, expected, finalMode) => {
  it('produces the expected editor operations and final mode', async () => {
    VIM.Vim.mode = VimMode[mode]
    const stop = vi.spyOn(DocsInteractions, 'stopSelecting').mockImplementation(() => { VIM.Vim.mode = VimMode.NORMAL })
    vi.spyOn(DocsInteractions, 'copyCurrentLine').mockImplementation(() => {})
    for (const name of ['deleteLines', 'pasteFromRegister']) vi.spyOn(DocsInteractions, name).mockImplementation(params => VIM.CommandQueue.add({ func: DocsInteractions[name], params }))
    vi.spyOn(Macro, 'runMacro').mockImplementation(() => { VIM.Macro.status.playbackStatus = PlaybackStatus.STOPPED })
    // The queue boundary is deliberately inspected without executing the adapter.
    // Simulate only the selection completion that is responsible for a mode change.
    VIM.CommandQueue.add.mockImplementation(({ func }) => {
      if (func === stop) stop()
    })
    feed(sequence)
    await Promise.resolve()
    expect(effects()).toEqual(expected)
    expect(VIM.Vim.mode).toBe(VimMode[finalMode])
    expect(VIM.Motion.statusString).toBe('')
    const caret = document.querySelector('.kix-cursor-caret')
    expect(caret.style.borderWidth).toBe(finalMode === 'INSERT' ? '2px' : '6px')
  })
})

describe('uppercase variants, counts, and pending targets', () => {
  it.each([
    [['I'], [key('Home')], 'INSERT'],
    [['A'], [key('End')], 'INSERT'],
    [['O'], [key('Home'), key('Enter'), key('ArrowUp')], 'INSERT'],
    [['V'], [key('Home'), key('End', shift)], 'VISUAL_LINE'],
    [['J'], [key('End'), key('Delete'), ['pasteText', { text: ' ' }]], 'NORMAL'],
    [['G'], [key('End', { ctrlKey: true })], 'NORMAL'],
    [['F', 'Z'], [['jumpTo', { target: 'Z', forward: false, repeat: 1 }]], 'NORMAL'],
    [['g', 'j'], [key('ArrowDown', null, 1)], 'NORMAL'],
    [['g', 'k'], [key('ArrowUp', null, 1)], 'NORMAL'],
    [['3', 'h'], [key('ArrowLeft', null, 3)], 'NORMAL'],
    [['1', '0', 'l'], [key('ArrowRight', null, 10)], 'NORMAL'],
    [['2', 'g', 'j'], [key('ArrowDown', null, 2)], 'NORMAL'],
    [['3', 'd', '2', 'j'], [['deleteLines', { direction: 'down', mac: false, endsOnEmptyLine: false, repeat: 6 }]], 'NORMAL'],
    [['3', 'f', '2'], [['jumpTo', { target: '2', forward: true, repeat: 3 }]], 'NORMAL'],
  ])('%j', (sequence, expected, finalMode) => {
    VIM.Vim.mode = VimMode.NORMAL
    feed(sequence)
    expect(effects()).toEqual(expected)
    expect(VIM.Vim.mode).toBe(finalMode)
    expect(VIM.Motion.statusString).toBe('')
  })

  it('caps huge counts without creating one queue entry per repetition', () => {
    VIM.Vim.mode = VimMode.NORMAL
    feed([...('9'.repeat(100)), 'h'])
    expect(effects()).toEqual([key('ArrowLeft', null, 2000)])
  })

  it.each(['g', 'f', 'q', '@', 'yss', 'ysiw'])('does not run pending %s with the target options', (prefix) => {
    VIM.Vim.mode = VimMode.NORMAL
    feed([...prefix])
    expect(effects()).toEqual([])
    feed(['Escape', 'h'])
    expect(effects()).toEqual([key('ArrowLeft', null, 1)])
  })

  it('dot repeats the previous change and its count after a movement', () => {
    VIM.Vim.mode = VimMode.NORMAL
    feed(['3', 'x', 'h', '.'])
    expect(effects()).toEqual([
      key('ArrowRight', null, 3), key('Backspace', null, 3), key('ArrowLeft', null, 1),
      key('ArrowRight', null, 3), key('Backspace', null, 3),
    ])
  })

  it('a macro recording starts after the register and stops without recording q', async () => {
    VIM.Vim.mode = VimMode.NORMAL
    feed(['q', 'a'])
    await vi.runAllTimersAsync()
    feed(['h', 'l', 'q'])
    expect(VIM.Macro.status.playbackStatus).toBe(PlaybackStatus.STOPPED)
    expect(VIM.VimBuffer.getMacroMap().get('a').map(item => item.key)).toEqual(['h', 'l'])
  })

  it('visual yank copies once before returning to Normal mode', async () => {
    VIM.Vim.mode = VimMode.VISUAL
    feed(['y'])
    await Promise.resolve()
    expect(effects().filter(([name]) => name === 'copyText')).toHaveLength(1)
  })
})
