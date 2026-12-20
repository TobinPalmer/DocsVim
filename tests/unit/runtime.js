import { vi } from 'vitest'
import { VIM } from '../../src/ts/main'
import Vim from '../../src/ts/vim/Vim'
import Motion from '../../src/ts/vim/Motion'
import VimBuffer from '../../src/ts/vim/VimBuffer'
import Macro from '../../src/ts/vim/Macro'
import DocsInteractions from '../../src/ts/docs/DocsInteractions'
import { PlaybackStatus } from '../../src/ts/types/vimTypes'

export { VIM, DocsInteractions }

export function runtime(mac = false) {
  document.body.innerHTML = `
    <div id="fontSizeSelect"><div class="goog-toolbar-combo-button-outer-box goog-inline-block"><input class="goog-toolbar-combo-button-input jfk-textinput" value="12"></div></div>
    <div class="kix-cursor"><div class="kix-cursor-caret"></div><div class="kix-cursor-name"></div></div>
    <iframe class="docs-texteventtarget-iframe"></iframe>`
  Object.assign(VIM, {
    isMac: mac,
    Vim: new Vim(),
    Motion: new Motion(),
    VimBuffer: new VimBuffer(),
    Macro: Macro.Instance,
    Statusline: { update: vi.fn() },
    Register: { register: new Map(), copyText: vi.fn().mockResolvedValue(undefined) },
    CommandQueue: { add: vi.fn() },
    VARIABLES: { EXCESSIVE_REPEAT: 2000 },
  })
  VIM.Macro.status = { playbackStatus: PlaybackStatus.STOPPED, register: '' }
  return VIM
}

export function feed(keys) {
  return keys.map((entry) => {
    const [key, options = {}] = Array.isArray(entry) ? entry : [entry]
    return VIM.Vim.keydown(key, { shiftKey: key.length === 1 && /[A-Z]/.test(key), ...options })
  })
}

export function effects() {
  return VIM.CommandQueue.add.mock.calls.map(([{ func, params }]) => [func === VIM.Register.copyText ? 'copyText' : func.name, params])
}
