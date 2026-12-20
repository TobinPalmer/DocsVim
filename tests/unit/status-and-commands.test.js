import { beforeEach, it, expect, vi } from 'vitest'
import { runtime, feed, VIM } from './runtime'
import Statusline from '../../src/ts/vim/Statusline'
import cmdMap from '../../src/ts/vim/cmdMap'
import { VimMode } from '../../src/ts/types/vimTypes'

beforeEach(() => {
  runtime()
  VIM.Statusline = new Statusline()
  Statusline.showMessage('')
  VIM.Vim.mode = VimMode.NORMAL
})

it('renders the mode, command prefix, and pending motion', () => {
  feed(['3', 'd'])
  expect(document.querySelector('.statusline .right').textContent).toBe('3d')
  feed(['Escape', ':', 'w'])
  expect(document.querySelector('.statusline').textContent).toContain('COMMAND')
  expect(document.querySelector('.statusline').textContent).toContain(':w')
})

it('displays status messages as literal text, including HTML and Unicode', () => {
  const text = '<img src=x onerror="throw 1"> café 🦊'
  Statusline.showMessage(text)
  VIM.Statusline.update()
  expect(document.querySelector('.statusline .output').textContent).toBe(text)
  expect(document.querySelector('.statusline img')).toBeNull()
})

it('renders errors and clears them when a message replaces them', () => {
  Statusline.showError('bad command')
  VIM.Statusline.update()
  expect(document.querySelector('.error').textContent).toBe('bad command')
  expect(document.querySelector('.output').textContent).toBe('')
  Statusline.showMessage('recovered')
  VIM.Statusline.update()
  expect(document.querySelector('.error').textContent).toBe('')
  expect(document.querySelector('.output').textContent).toBe('recovered')
})

it.each(['w', 'write'])('executes :%s exactly once and returns to Normal', command => {
  const write = vi.spyOn(cmdMap, 'write')
  feed([':', ...command, 'Enter'])
  expect(write).toHaveBeenCalledOnce()
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(document.querySelector('.output').textContent).toBe('Written')
  expect(VIM.Motion.commandKeys).toBe('')
})

it.each(['q', 'quit', 'qa', 'wqa'])('recognizes :%s', command => {
  const quit = vi.spyOn(cmdMap, 'quit')
  feed([':', ...command, 'Enter'])
  expect(quit).toHaveBeenCalledOnce()
  expect(document.querySelector('.error').textContent).toBe('')
})

it('rejects unknown commands and recovers for the next motion', () => {
  feed([':', 'n', 'o', 'p', 'e', 'Enter', 'h'])
  expect(document.querySelector('.error').textContent).toBe('Not an editor command: nope')
  expect(VIM.CommandQueue.add).toHaveBeenCalledOnce()
})

it('supports editing command text and cancellation with Backspace and Escape', () => {
  feed([':', 'w', 'x', 'Backspace'])
  expect(VIM.Motion.commandKeys).toBe(':w')
  feed(['Enter'])
  expect(document.querySelector('.output').textContent).toBe('Written')
  feed([':', 'Backspace'])
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(VIM.Motion.statusString).toBe('')
  feed([':', 'w', 'Escape'])
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(VIM.Motion.commandKeys).toBe('')
})
