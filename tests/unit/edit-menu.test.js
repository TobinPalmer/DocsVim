import menu from '../fixtures/edit-menu.html?raw'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { runtime, feed, VIM, DocsInteractions } from './runtime'
import CommandQueue from '../../src/ts/vim/CommandQueue'
import { VimMode } from '../../src/ts/types/vimTypes'

beforeEach(() => {
  vi.useFakeTimers(); runtime()
  VIM.CommandQueue = new CommandQueue()
  document.body.insertAdjacentHTML('beforeend', '<button id="docs-edit-menu"></button>' + menu)
  VIM.Vim.mode = VimMode.NORMAL
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

it.each(['u', 'U'])('%s invokes Undo exactly once using the supplied menu markup', async key => {
  const undo = vi.fn(), redo = vi.fn()
  document.getElementById(':7a').addEventListener('mousedown', undo)
  document.getElementById(':7b').addEventListener('mousedown', redo)
  feed([key])
  await vi.runAllTimersAsync()
  expect(undo).toHaveBeenCalledOnce()
  expect(redo).not.toHaveBeenCalled()
})

it('still finds Undo after all generated IDs and localized labels change', () => {
  const item = document.getElementById(':7a')
  const undo = vi.fn()
  item.id = ':a-new-session-id'
  item.querySelector('.goog-menuitem-label').textContent = 'Annuler'
  item.addEventListener('mousedown', undo)
  DocsInteractions.undo()
  expect(undo).toHaveBeenCalledOnce()
})

it.each(['aria-disabled', 'aria-hidden'])('does not invoke an Undo item marked %s', attribute => {
  const item = document.getElementById(':7a')
  item.setAttribute(attribute, 'true')
  const undo = vi.fn()
  item.addEventListener('mousedown', undo)
  DocsInteractions.undo()
  expect(undo).not.toHaveBeenCalled()
})

it('uses the visible menu when a stale hidden menu precedes it', () => {
  const hidden = document.querySelector('[role="menu"]').cloneNode(true)
  hidden.style.visibility = 'hidden'
  const staleUndo = vi.fn(), currentUndo = vi.fn()
  hidden.querySelector('[role="menuitem"]').addEventListener('mousedown', staleUndo)
  document.body.prepend(hidden)
  document.querySelectorAll('[role="menu"]')[1].querySelector('[role="menuitem"]').addEventListener('mousedown', currentUndo)
  DocsInteractions.undo()
  expect(staleUndo).not.toHaveBeenCalled()
  expect(currentUndo).toHaveBeenCalledOnce()
})

it('finds enabled Copy by its icon instead of a generated ID', () => {
  const item = document.getElementById(':7e')
  item.removeAttribute('aria-disabled')
  item.classList.remove('goog-menuitem-disabled')
  const copy = vi.fn()
  item.addEventListener('mousedown', copy)
  DocsInteractions.copy()
  expect(copy).toHaveBeenCalledOnce()
})

it('leaves Copy disabled when there is no selection', () => {
  const copy = vi.fn()
  document.getElementById(':7e').addEventListener('mousedown', copy)
  DocsInteractions.copy()
  expect(copy).not.toHaveBeenCalled()
})
