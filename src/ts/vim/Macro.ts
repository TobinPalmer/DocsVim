import { KeyboardOpts, LAST_COMMAND_KEYS, MacroStatus, PlaybackStatus, VimMode } from '../types/vimTypes'
import { VIM } from '../main'
import DocsInteractions from '../docs/DocsInteractions'

export default class Macro {
  private static _instance: Macro

  private constructor() {
    this._status = { playbackStatus: PlaybackStatus.STOPPED, register: '' }
  }

  public static get Instance() {
    return this._instance || (this._instance = new this())
  }

  private _status: MacroStatus

  public get status() {
    return this._status
  }

  public set status(value: MacroStatus) {
    this._status = value
  }

  public static record(key: string, opts: KeyboardOpts, register: string) {
    VIM.VimBuffer.setMacroMap({ key, opts, register })
  }

  // eslint-disable-next-line complexity
  public static async runMacro({ keys, repeat = 1 }: { keys: LAST_COMMAND_KEYS[]; repeat?: number }) {
    if (VIM.Macro.status.playbackStatus === PlaybackStatus.PLAYING) return
    VIM.Macro.status.playbackStatus = PlaybackStatus.PLAYING
    repeat = Math.min(Math.max(0, Math.floor(repeat) || 0), VIM.VARIABLES.EXCESSIVE_REPEAT)
    try {
      // A target-key binding must reset its parser before playback feeds more keys.
      await Promise.resolve()
      for (let iteration = 0; iteration < repeat; iteration++) {
        for (const { key, opts } of keys) {
          if (VIM.Macro.status.playbackStatus !== PlaybackStatus.PLAYING) return
          const insert = VIM.Vim.mode === VimMode.INSERT
          const handled = VIM.Vim.keydown(key, opts)
          if (insert && !handled) {
            if (key.length === 1) DocsInteractions.pasteText({ text: key })
            else if (key === 'Enter') DocsInteractions.pasteText({ text: '\n' })
            else if (key === 'Tab') DocsInteractions.pasteText({ text: '\t' })
            else if (key === 'Backspace') DocsInteractions.pressKey({ key: 'Backspace' })
          }
          await VIM.CommandQueue.whenIdle()
        }
      }
    } finally {
      VIM.Macro.status.playbackStatus = PlaybackStatus.STOPPED
    }
  }

  public static clearMacro(register: string) {
    VIM.VimBuffer.getMacroMap().delete(register)
  }

  /** Copy recordings before playback so running a macro never rewrites its register. */
  public static getMacroText(keys: LAST_COMMAND_KEYS[]) {
    return keys.map(({ key, opts }) => ({ key, opts: { ...opts } }))
  }
}
