import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { runtime, VIM, DocsInteractions } from './runtime'
import { installEditor } from '../fixtures/editor'
import { VimMode } from '../../src/ts/types/vimTypes'

let adapter, editor
beforeEach(() => {
  vi.useFakeTimers(); runtime()
  editor = installEditor(document)
})
afterEach(() => { adapter?.dispose(); adapter = undefined; vi.clearAllTimers(); vi.useRealTimers() })
async function attach() { adapter = new DocsInteractions(); await vi.advanceTimersByTimeAsync(20) }
function press(key, options = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  Object.defineProperty(event, 'fixtureInput', { value: true })
  editor.target.dispatchEvent(event)
  return event
}

it('attaches to the iframe without requiring it to be focused during initialization', async () => {
  document.querySelector('#fontSizeSelect input').focus()
  await attach()
  expect(press('Escape').defaultPrevented).toBe(true)
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
  expect(press('i').defaultPrevented).toBe(true)
  expect(VIM.Vim.mode).toBe(VimMode.INSERT)
  expect(press('z').defaultPrevented).toBe(false)
})

it('keeps composition and modifier keys available to the browser in Insert', async () => {
  await attach()
  for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'Dead', 'Process', 'Unidentified']) expect(press(key).defaultPrevented).toBe(false)
  expect(press('あ', { isComposing: true }).defaultPrevented).toBe(false)
  expect(press('x', { keyCode: 229 }).defaultPrevented).toBe(false)
  expect(VIM.CommandQueue.add).not.toHaveBeenCalled()
})

it('ignores inputs outside the editable target', async () => {
  await attach()
  const input = editor.frame.contentDocument.createElement('input')
  editor.frame.contentDocument.body.append(input)
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(VIM.Vim.mode).toBe(VimMode.INSERT)
})

it('does not recursively interpret generated movement events as Vim input', async () => {
  await attach()
  editor.reset('abc')
  VIM.Vim.mode = VimMode.NORMAL
  DocsInteractions.pressKey({ key: 'ArrowRight' })
  expect(editor.position).toBe(1)
  expect(VIM.CommandQueue.add).not.toHaveBeenCalled()
})

it('restores the Insert caret after Docs changes its inline style, then becomes idle', async () => {
  await attach()
  document.querySelector('.kix-cursor-caret').style.borderWidth = '20px'
  await vi.advanceTimersByTimeAsync(40)
  expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('2px')
  await vi.advanceTimersByTimeAsync(40)
  expect(vi.getTimerCount()).toBe(0)
})

it('restyles replacement local carets and leaves collaborators alone', async () => {
  await attach()
  VIM.Vim.mode = VimMode.NORMAL
  const cursor = document.querySelector('.kix-cursor')
  const replacement = cursor.cloneNode(true)
  replacement.querySelector('.kix-cursor-caret').style.borderWidth = '1px'
  cursor.replaceWith(replacement)
  await vi.advanceTimersByTimeAsync(40)
  expect(replacement.querySelector('.kix-cursor-caret').style.borderWidth).toBe('6px')
  expect(document.querySelectorAll('.kix-cursor-caret')[1].style.borderWidth).toBe('1px')
})

it('never uses a collaborator as the fallback local cursor', () => {
  document.querySelector('.kix-cursor').remove()
  expect(DocsInteractions.getUserCursor).toBeNull()
  expect(DocsInteractions.setCursorWidth({ width: 20 })).toBe(false)
  expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('1px')
})

it.each(['', 'invalid', '0', '-4'])('uses a finite fallback block size for font value %j', value => {
  document.querySelector('#fontSizeSelect input').value = value
  VIM.Vim.mode = VimMode.NORMAL
  expect(document.querySelector('.kix-cursor-caret').style.borderWidth).toBe('5.5px')
})

it('handles a missing toolbar, iframe, cursor, and caret without throwing', () => {
  document.body.replaceChildren()
  expect(() => {
    VIM.Vim.mode = VimMode.NORMAL
    DocsInteractions.pressKey({ key: 'ArrowLeft' })
    DocsInteractions.pasteText({ text: 'a' })
  }).not.toThrow()
  expect(DocsInteractions.getFontSize()).toBe(11)
})

it('does not schedule refreshes for unrelated document mutations', async () => {
  await attach()
  for (let index = 0; index < 200; index++) document.body.append(document.createElement('div'))
  await Promise.resolve()
  expect(vi.getTimerCount()).toBe(0)
})

it('detaches listeners and cancels pending refresh work on disposal', async () => {
  await attach()
  adapter.dispose()
  expect(press('Escape').defaultPrevented).toBe(false)
  expect(VIM.Vim.mode).toBe(VimMode.INSERT)
  expect(vi.getTimerCount()).toBe(0)
})

it('removes the previous document listener when Docs replaces the iframe', async () => {
  await attach()
  const oldTarget = editor.target
  const oldDocument = editor.frame.contentDocument
  const remove = vi.spyOn(oldDocument, 'removeEventListener')
  const frame = document.createElement('iframe')
  frame.className = 'docs-texteventtarget-iframe'
  editor.frame.replaceWith(frame)
  frame.contentDocument.body.innerHTML = '<div contenteditable="true"></div>'
  await vi.advanceTimersByTimeAsync(40)
  expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function), true)
  oldTarget.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(VIM.Vim.mode).toBe(VimMode.INSERT)
  frame.contentDocument.querySelector('div').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  expect(VIM.Vim.mode).toBe(VimMode.NORMAL)
})
