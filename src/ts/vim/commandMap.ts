import DocsInteractions from '../docs/DocsInteractions'
import { VIM } from '../main'
import {
  type KeyboardOpts,
  LAST_COMMAND_KEYS,
  PlaybackStatus,
  SpecialRegisters,
  VimBreakCodes,
  VimMode,
  VimRegisters,
} from '../types/vimTypes'
import Macro from './Macro'
import Statusline from './Statusline'

type KeyboardCommand = KeyboardOpts & { repeat?: number }

export const COMMAND_MAP = Object.freeze({
  INSERT: {
    escape() {
      VIM.Vim.mode = VimMode.NORMAL
    },
  },
  VISUAL_LINE: {
    d() {
      COMMAND_MAP.VISUAL.d()
    },
    y() {
      COMMAND_MAP.VISUAL.y()
    },
    escape() {
      VIM.Vim.mode = VimMode.NORMAL
      DocsInteractions.stopSelecting()
    },
    j() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowDown', opts: { shiftKey: true } },
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'End', opts: { shiftKey: true } },
      })
    },
    k() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowUp', opts: { shiftKey: true } },
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'End', opts: { shiftKey: true } },
      })
    },
  },
  VISUAL: {
    escape() {
      VIM.Vim.mode = VimMode.NORMAL
      DocsInteractions.stopSelecting()
    },
    b() {
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft', opts: { altKey: true, shiftKey: true } },
      })
    },
    d() {
      VIM.CommandQueue.add({
        params: {},
        func: VIM.Register.copyText,
        delay: 0,
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'Backspace' },
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.stopSelecting,
        params: [],
      })
    },
    y() {
      const fullLine = VIM.Vim.mode === VimMode.VISUAL_LINE
      VIM.CommandQueue.add({ func: VIM.Register.copyText, params: { fullLine } })
      VIM.CommandQueue.add({ func: DocsInteractions.stopSelecting, params: [] })
      VIM.Vim.mode = VimMode.NORMAL
    },
    w() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', opts: { altKey: true, shiftKey: true } },
        delay: 0,
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', opts: { altKey: true, shiftKey: true } },
        delay: 0,
      })
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft', opts: { altKey: true, shiftKey: true } },
        delay: 0,
      })
    },
    h() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft', opts: { shiftKey: true } },
      })
    },
    k() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowUp', opts: { shiftKey: true } },
      })
    },
    j() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowDown', opts: { shiftKey: true } },
      })
    },
    l() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', opts: { shiftKey: true } },
      })
    },
  },
  NORMAL: {
    dot(opts: KeyboardCommand = {}) {
      const command = VIM.VimBuffer.buffer.get(SpecialRegisters.LAST_COMMAND_KEYS) as LAST_COMMAND_KEYS
      if (!command) return
      const keys = command.key.split('')

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let commandFn: Record<string, any> = COMMAND_MAP.NORMAL
      for (let i = 0; i < keys.length; i++) {
        commandFn = commandFn[keys[i].toLowerCase() as keyof typeof commandFn]
      }

      const isFunction = (x: unknown): x is (options: KeyboardOpts) => void => typeof x === 'function'

      if (isFunction(commandFn)) {
        for (let i = 0; i < (opts.repeat ?? 1); i++) {
          commandFn(command.opts ?? {})
        }
      }
    },
    // eslint-disable-next-line consistent-return
    q(opts: KeyboardCommand = {}) {
      if (VIM.Macro.status.playbackStatus === PlaybackStatus.STOPPED && !opts.afterKeys) {
        return { code: VimBreakCodes.macro_register, required: 1 }
      }

      if (VIM.Macro.status.playbackStatus === PlaybackStatus.RECORDING) {
        Statusline.showMessage('')
        VIM.Statusline.update()
        VIM.Macro.status = { playbackStatus: PlaybackStatus.STOPPED, register: '' }
      }

      if (opts.afterKeys && VIM.Macro.status.playbackStatus === PlaybackStatus.STOPPED) {
        const [afterKey] = opts.afterKeys
        Statusline.showMessage(`Recording: @${afterKey.key}`)
        VIM.Statusline.update()
        Macro.clearMacro(afterKey.key)
        VIM.Macro.status = { playbackStatus: PlaybackStatus.RECORDING, register: afterKey.key }
      }
    },
    at(opts: KeyboardCommand = {}) {
      if (opts.afterKeys) {
        if (VIM.Macro.status.playbackStatus === PlaybackStatus.PLAYING) return
        const [afterKey] = opts.afterKeys
        const macro = Macro.getMacroText(VIM.VimBuffer.getMacroMap().get(afterKey.key) || [])

        Macro.runMacro({ keys: macro, repeat: opts.repeat ?? 1 })
        return
      }

      if (!opts.afterKeys) {
        // eslint-disable-next-line consistent-return
        return { code: VimBreakCodes.macro, required: 1 }
      }
    },
    o(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: opts.shiftKey ? 'Home' : 'End' },
        delay: 0,
      })
      VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'Enter' }, delay: 0 })
      if (opts.shiftKey) VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowUp' } })
      VIM.Vim.mode = VimMode.INSERT
    },
    f(opts: KeyboardCommand = {}) {
      if (!opts.afterKeys) return { code: VimBreakCodes.find, required: 1 }
      VIM.CommandQueue.add({
        func: DocsInteractions.jumpTo,
        params: { target: opts.afterKeys[0].key, forward: !opts.shiftKey, repeat: opts.repeat },
      })
      return null
    },
    j(opts: KeyboardCommand = {}) {
      const { ctrlKey, shiftKey, altKey } = opts
      if (shiftKey) {
        VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'End' }, delay: 0 })
        VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'Delete' }, delay: 0 })
        VIM.CommandQueue.add({ func: DocsInteractions.pasteText, params: { text: ' ' } })
        return null
      }
      if (!ctrlKey && !altKey && !shiftKey) {
        return VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'ArrowDown', repeat: opts.repeat },
        })
      }
      return false
    },
    g(opts: KeyboardCommand = {}) {
      if (opts.shiftKey) {
        if (opts.mac) {
          VIM.CommandQueue.add({
            func: DocsInteractions.pressKey,
            params: { key: 'ArrowDown', opts: { ctrlKey: true } },
          })
        } else {
          VIM.CommandQueue.add({
            func: DocsInteractions.pressKey,
            params: { key: 'End', opts: { ctrlKey: true } },
          })
        }
      }
      // Keys that we have motions for, ex gg, gk, gj
      if (opts.shiftKey) return null
      const gKeys = ['g', 'j', 'k']
      if (opts.afterKeys && gKeys.includes(opts.afterKeys[0].key)) {
        if (opts.afterKeys[0].key === 'g') {
          if (opts.mac) {
            VIM.CommandQueue.add({
              func: DocsInteractions.pressKey,
              params: { key: 'ArrowUp', opts: { ctrlKey: true } },
            })
          } else {
            VIM.CommandQueue.add({
              func: DocsInteractions.pressKey,
              params: { key: 'Home', opts: { ctrlKey: true } },
            })
          }
        }
        if (opts.afterKeys[0].key === 'j') {
          VIM.CommandQueue.add({
            func: DocsInteractions.pressKey,
            params: { key: 'ArrowDown', repeat: opts.repeat },
          })
        }
        if (opts.afterKeys[0].key === 'k') {
          VIM.CommandQueue.add({
            func: DocsInteractions.pressKey,
            params: { key: 'ArrowUp', repeat: opts.repeat },
          })
        }
      }
      return { code: VimBreakCodes.g, required: 1 }
    },
    i(opts: KeyboardCommand = {}) {
      if (opts.shiftKey) {
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'Home' },
        })
      }
      VIM.Vim.mode = VimMode.INSERT
    },
    a(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: opts.shiftKey ? 'End' : 'ArrowRight' } })
      VIM.Vim.mode = VimMode.INSERT
    },
    $(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: {
          key: 'End',
          repeat: opts.repeat,
        },
      })
    },
    '0'() {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'Home' },
      })
    },
    h(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft', repeat: opts.repeat },
      })
    },
    k(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowUp', repeat: opts.repeat },
      })
    },
    l(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', repeat: opts.repeat },
      })
    },
    r(opts: KeyboardCommand = {}) {
      if (!opts.afterKeys) return { code: VimBreakCodes.replace, required: 1 }
      const target = opts.afterKeys[0].key
      if (target.length !== 1) return null
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', opts: { shiftKey: true }, repeat: opts.repeat },
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pasteText,
        params: { text: target, repeat: opts.repeat },
      })
      VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowLeft' } })
      return null
    },
    w(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: {
          key: 'ArrowRight',
          opts: { altKey: true },
          repeat: (opts.repeat ?? 1) + 1,
        },
        delay: 0,
      })
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft', opts: { altKey: true } },
        delay: 0,
      })
    },
    e(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: {
          key: 'ArrowRight',
          opts: { altKey: true },
          repeat: opts.repeat,
        },
      })
      VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowLeft' } })
    },
    p(opts: KeyboardCommand = {}) {
      DocsInteractions.pasteFromRegister({ register: VimRegisters.DEFAULT, repeat: opts.repeat })
    },
    c: {
      c() {
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'Home' },
          delay: 0,
        })
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'End', opts: { shiftKey: true } },
          delay: 0,
        })
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'Backspace' },
          delay: 0,
        })

        VIM.Vim.mode = VimMode.INSERT
      },
      i: {
        w(opts: KeyboardCommand = {}) {
          VIM.CommandQueue.add({ func: DocsInteractions.editWord, params: { around: false, repeat: opts.repeat } })
          VIM.Vim.mode = VimMode.INSERT
        },
      },
      a: {
        w(opts: KeyboardCommand = {}) {
          VIM.CommandQueue.add({ func: DocsInteractions.editWord, params: { around: true, repeat: opts.repeat } })
          VIM.Vim.mode = VimMode.INSERT
        },
      },
      k(opts: KeyboardCommand = {}) {
        DocsInteractions.deleteLines({ direction: 'up', mac: opts.mac, endsOnEmptyLine: true, repeat: opts.repeat })
        VIM.Vim.mode = VimMode.INSERT
      },
      j(opts: KeyboardCommand = {}) {
        DocsInteractions.deleteLines({ direction: 'down', mac: opts.mac, endsOnEmptyLine: true, repeat: opts.repeat })
        VIM.Vim.mode = VimMode.INSERT
      },
    },
    d: {
      k(opts: KeyboardCommand = {}) {
        DocsInteractions.deleteLines({ direction: 'up', mac: opts.mac, endsOnEmptyLine: false, repeat: opts.repeat })
      },
      j(opts: KeyboardCommand = {}) {
        DocsInteractions.deleteLines({ direction: 'down', mac: opts.mac, endsOnEmptyLine: false, repeat: opts.repeat })
      },
      d(opts: KeyboardCommand = {}) {
        DocsInteractions.deleteLines({ direction: 'down', repeat: (opts.repeat ?? 1) - 1, endsOnEmptyLine: false })
      },
      i: {
        w(opts: KeyboardCommand = {}) {
          VIM.CommandQueue.add({ func: DocsInteractions.editWord, params: { around: false, repeat: opts.repeat } })
        },
      },
      a: {
        w(opts: KeyboardCommand = {}) {
          VIM.CommandQueue.add({ func: DocsInteractions.editWord, params: { around: true, repeat: opts.repeat } })
        },
      },
    },
    v(opts: KeyboardCommand = {}) {
      if (opts.shiftKey) {
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'Home' },
        })
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'End', opts: { shiftKey: true } },
        })
        VIM.Vim.mode = VimMode.VISUAL_LINE
      } else {
        VIM.CommandQueue.add({
          func: DocsInteractions.pressKey,
          params: { key: 'ArrowRight', opts: { shiftKey: true } },
        })
        VIM.Vim.mode = VimMode.VISUAL
      }
    },
    s: {
      i: {
        w(opts: KeyboardCommand = {}) {
          VIM.CommandQueue.add({ func: DocsInteractions.swapWord, params: { repeat: opts.repeat } })
        },
      },
    },
    u() {
      return VIM.CommandQueue.add({
        func: DocsInteractions.undo,
        params: [],
        delay: 0,
      })
    },
    b(opts: KeyboardCommand = {}) {
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: {
          key: 'ArrowLeft',
          opts: { altKey: true },
          repeat: opts.repeat,
        },
      })
    },
    x(opts: KeyboardCommand = {}) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowRight', repeat: opts.repeat },
        delay: 0,
      })
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'Backspace', repeat: opts.repeat },
      })
    },
    y: {
      s: {
        i: {
          w(opts: KeyboardCommand = {}) {
            if (opts.afterKeys) {
              // Key isn't a modifier key.
              if (
                !['Escape', 'Meta', 'Alt', 'Control', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
                  opts.afterKeys[0].key,
                )
              ) {
                VIM.CommandQueue.add({
                  func: DocsInteractions.pressKey,
                  params: { key: 'ArrowRight', opts: { altKey: true } },
                })
                VIM.CommandQueue.add({
                  func: DocsInteractions.pressKey,
                  params: { key: 'ArrowLeft', opts: { altKey: true } },
                })

                VIM.CommandQueue.add({
                  func: DocsInteractions.pasteText,
                  params: { text: opts.afterKeys[0].key },
                })

                VIM.CommandQueue.add({
                  func: DocsInteractions.pressKey,
                  params: { key: 'ArrowRight', opts: { altKey: true } },
                })

                VIM.CommandQueue.add({
                  func: DocsInteractions.pasteText,
                  params: { text: opts.afterKeys[0].key },
                })
              }
            }
            return { code: VimBreakCodes.wrap, required: 1 }
          },
        },
        s(opts: KeyboardCommand = {}) {
          if (opts.afterKeys) {
            // Key isn't a modifier key.
            if (
              !['Escape', 'Meta', 'Alt', 'Control', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
                opts.afterKeys[0].key,
              )
            ) {
              VIM.CommandQueue.add({
                func: DocsInteractions.pressKey,
                params: { key: 'Home' },
              })

              VIM.CommandQueue.add({
                func: DocsInteractions.pasteText,
                params: { text: opts.afterKeys[0].key },
              })

              VIM.CommandQueue.add({
                func: DocsInteractions.pressKey,
                params: { key: 'End' },
              })

              VIM.CommandQueue.add({
                func: DocsInteractions.pasteText,
                params: { text: opts.afterKeys[0].key },
              })
            }
          }
          return { code: VimBreakCodes.wrap, required: 1 }
        },
      },
      y() {
        DocsInteractions.copyCurrentLine({ fullLine: true })
      },
    },
    Enter() {
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowDown' },
      })
    },
    Backspace() {
      return VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowLeft' },
      })
    },
  },
  COMMAND: {
    escape() {
      VIM.Vim.mode = VimMode.NORMAL
    },
  },
  RUNNING: {},
} as const)
