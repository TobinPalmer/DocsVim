import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { runtime, VIM, DocsInteractions } from './runtime'
import Register from '../../src/ts/vim/Register'
import { CopyTypes } from '../../src/ts/types/vimTypes'

let readText, writeText, register
beforeEach(() => {
  vi.useFakeTimers(); runtime()
  readText = vi.fn().mockResolvedValue('copied')
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText, writeText } })
  register = new Register()
  VIM.Register = register
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

it('does not read the system clipboard on startup', () => {
  expect(readText).not.toHaveBeenCalled()
  expect(register.register.size).toBe(0)
})

it.each([false, true])('reads text with correct linewise metadata (%s)', async fullLine => {
  const result = register.getClipboardContent({ fullLine })
  await vi.runAllTimersAsync()
  expect(await result).toEqual({ content: fullLine ? '\ncopied' : 'copied', type: fullLine ? CopyTypes.FULL_LINE : CopyTypes.TEXT })
  expect(readText).toHaveBeenCalledOnce()
  expect(register.register.size).toBe(0)
})

it('retries transient clipboard errors and succeeds', async () => {
  readText.mockRejectedValueOnce(Error('not focused')).mockRejectedValueOnce(Error('busy'))
  const result = register.getClipboardContent()
  await vi.runAllTimersAsync()
  expect((await result).content).toBe('copied')
  expect(readText).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
})

it('stops after ten failures and leaves the existing register untouched', async () => {
  readText.mockRejectedValue(Error('denied'))
  register.register.set('DEFAULT', { content: 'saved', type: CopyTypes.TEXT })
  vi.spyOn(DocsInteractions, 'copy').mockImplementation(() => {})
  const result = register.copyText()
  await vi.runAllTimersAsync()
  expect(await result).toBeNull()
  expect(readText).toHaveBeenCalledTimes(10)
  expect(register.register.get('DEFAULT').content).toBe('saved')
  expect(vi.getTimerCount()).toBe(0)
})

it('can copy as a detached queue callback and commits only after reading succeeds', async () => {
  vi.spyOn(DocsInteractions, 'copy').mockImplementation(() => {})
  const copy = register.copyText
  const result = copy({ fullLine: true })
  expect(register.register.size).toBe(0)
  await vi.runAllTimersAsync()
  await result
  expect(DocsInteractions.copy).toHaveBeenCalledOnce()
  expect(register.register.get('DEFAULT')).toEqual({ content: '\ncopied', type: CopyTypes.FULL_LINE })
})

it('writes to the clipboard before committing a formatted register', async () => {
  await register.formatClipboardContent('new text')
  expect(writeText).toHaveBeenCalledWith('new text')
  expect(register.register.get('DEFAULT')).toEqual({ content: 'new text', type: CopyTypes.TEXT })
})

it('preserves a saved register when a clipboard write is denied', async () => {
  register.register.set('DEFAULT', { content: 'saved', type: CopyTypes.TEXT })
  writeText.mockRejectedValue(Error('denied'))
  await expect(register.formatClipboardContent('new')).rejects.toThrow('denied')
  expect(register.register.get('DEFAULT').content).toBe('saved')
})

it('treats a null clipboard value as empty text', async () => {
  readText.mockResolvedValue(null)
  const result = register.getClipboardContent()
  await vi.runAllTimersAsync()
  expect((await result).content).toBe('')
})
