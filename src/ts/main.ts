import DocsInteractions from './docs/DocsInteractions'
import CommandQueue from './vim/CommandQueue'
import Motion from './vim/Motion'
import Register from './vim/Register'
import Statusline from './vim/Statusline'
import Vim from './vim/Vim'
import VimBuffer from './vim/VimBuffer'
import Macro from './vim/Macro'
import { VimMode } from './types/vimTypes'

export const VIM = {
  isMac: navigator.userAgent.includes('MAC') || navigator.platform.toUpperCase().includes('MAC'),
  Vim: new Vim(),
  interactions: new DocsInteractions(),
  VimBuffer: VimBuffer.Instance,
  Macro: Macro.Instance,
  CommandQueue: new CommandQueue(),
  Motion: new Motion(),
  Register: Register.Instance,
  Statusline: Statusline.Instance,

  VARIABLES: {
    EXCESSIVE_REPEAT: 2000,
  } as const,
} as const

// Match the initial insertion caret to the initial logical mode.
VIM.Vim.mode = VimMode.INSERT
