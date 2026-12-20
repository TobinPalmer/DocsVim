import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { runtime, VIM, DocsInteractions } from './runtime'
import { installEditor } from '../fixtures/editor'
import Register from '../../src/ts/vim/Register'
import CommandQueue from '../../src/ts/vim/CommandQueue'
import Format from '../../src/ts/input/FormatKey'

let editor
beforeEach(() => {
  vi.useFakeTimers(); runtime()
  editor = installEditor(document)
  VIM.Register = new Register()
  VIM.CommandQueue = new CommandQueue()
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

it.each([['copyToStart', 'alpha '], ['copyToEnd', 'beta']])('%s copies the right text and restores the original position', async (method, expected) => {
  editor.reset('alpha beta', 6)
  DocsInteractions[method]()
  await vi.runAllTimersAsync()
  expect(VIM.Register.register.get('DEFAULT').content).toBe(expected)
  expect(editor.position).toBe(6)
  expect(editor.text).toBe('alpha beta')
})

it('imports system clipboard text into the requested register', async () => {
  editor.clipboard = 'from system'
  const result = DocsInteractions.getTextFromRegister({ register: 'DEFAULT' })
  await vi.runAllTimersAsync()
  expect((await result).content).toBe('from system')
  expect(VIM.Register.register.get('DEFAULT').content).toBe('from system')
})

it('leaves saved registers intact when clipboard reads fail', async () => {
  vi.spyOn(VIM.Register, 'getClipboardContent').mockResolvedValue(null)
  VIM.Register.register.set('DEFAULT', { content: 'saved', type: 'Text' })
  await expect(DocsInteractions.getTextFromRegister({ register: 'DEFAULT' })).resolves.toBeNull()
  expect(VIM.Register.register.get('DEFAULT').content).toBe('saved')
})

it('clears a Mac document through selection without leaving queued work', async () => {
  editor.reset('alpha\nbeta', 4)
  DocsInteractions.clearDocument({ mac: true })
  await vi.runAllTimersAsync()
  expect(editor.text).toBe('')
  expect(VIM.CommandQueue.isIdle).toBe(true)
})

it.each([false, true].flatMap(mac => [['toggleBold', 'b', mac], ['toggleItalic', 'i', mac], ['toggleUnderline', 'u', mac]]))('%s emits the platform shortcut (%s, Mac %s)', (method, key, mac) => {
  VIM.isMac = mac
  editor.reset('text')
  DocsInteractions[method]()
  expect(editor.events).toEqual([{ key, ctrlKey: !mac, metaKey: mac, altKey: false, shiftKey: false }])
})

it('selects a text color and opens the correct menu', () => {
  const menu = document.createElement('button')
  menu.id = 'textColorButton'
  const swatch = document.createElement('button')
  swatch.className = 'docs-material-colorpalette-colorswatch'
  swatch.title = 'red'
  document.body.append(menu, swatch)
  const open = vi.fn(), choose = vi.fn()
  menu.addEventListener('click', open)
  swatch.addEventListener('click', choose)
  DocsInteractions.pickColor({ color: 'red' })
  expect(open).toHaveBeenCalledOnce()
  expect(choose).toHaveBeenCalledOnce()
})

it.each(['red', 'none'])('selects the requested highlight %s', color => {
  document.body.insertAdjacentHTML('beforeend', `<button id="bgColorButton"></button>
    <div class="goog-menu goog-menu-vertical docs-colormenuitems docs-material goog-menu-noaccel">
      <span id=":b1"></span><div class="docs-material-colorpalette"><button class="docs-material-colorpalette-colorswatch" title="red"></button></div>
    </div><button class="goog-menuitem colormenuitems-no-color"></button>`)
  const selector = color === 'none' ? '.colormenuitems-no-color' : '[title="red"]'
  const choose = vi.fn()
  document.querySelector(selector).addEventListener('click', choose)
  DocsInteractions.pickHighlight({ color })
  expect(choose).toHaveBeenCalledOnce()
})

it('sends complete mouse event sequences for repeated menu actions', () => {
  const target = document.createElement('button')
  target.id = 'target'
  document.body.append(target)
  const events = []
  for (const type of ['mouseenter', 'mousedown', 'mouseup', 'click', 'mouseleave']) target.addEventListener(type, () => events.push(type))
  DocsInteractions.pressHTMLElement({ selector: '#target', clickingMenuItem: true, repeat: 2 })
  expect(events).toEqual(['mouseenter', 'mousedown', 'mouseup', 'click', 'mouseleave', 'mouseenter', 'mousedown', 'mouseup', 'click', 'mouseleave'])
  expect(() => DocsInteractions.pressHTMLElement({ selector: '#missing' })).not.toThrow()
})

it('resolves the existing input target', async () => {
  editor.target.focus()
  await expect(DocsInteractions.textTarget()).resolves.toBe(editor.target)
})

it('waits for a late-loading Docs iframe', async () => {
  editor.frame.remove()
  const result = DocsInteractions.textTarget()
  const frame = document.createElement('iframe')
  frame.className = 'docs-texteventtarget-iframe'
  document.body.append(frame)
  await expect(result).resolves.toBe(frame.contentDocument.body)
})

it('formats the platform control key without changing ordinary keys', () => {
  expect(Format.format('ctrl')).toBe('Control')
  expect(Format.format('ctrl', true)).toBe('Meta')
  expect(Format.format('ArrowLeft')).toBe('ArrowLeft')
})
