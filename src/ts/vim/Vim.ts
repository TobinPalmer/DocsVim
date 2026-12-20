import DocsInteractions from '../docs/DocsInteractions'
import { VIM } from '../main'
import { type KeyboardOpts, PlaybackStatus, VimMode } from '../types/vimTypes'
import Macro from './Macro'
import { Keys } from '../input/FormatKey'

/**
 * Vim class that handles different vim modes and input
 */
export default class Vim {
  private _mode: VimMode = VimMode.INSERT

  /**
   * Gets the current mode
   */
  public get mode(): VimMode {
    return this._mode
  }

  /**
   * Sets the current mode
   * @param mode the mode to set
   */
  public set mode(mode: VimMode) {
    this._mode = mode
    DocsInteractions.correctCursorSize()
    VIM.Statusline.update()
  }

  /**
   * Handles a key down press event.
   * @param key the key to handle
   * @param opts the options to pass to the keydown event
   */
  // eslint-disable-next-line complexity
  public keydown(key: string, opts: KeyboardOpts = {}): boolean {
    opts.mac ??= VIM.isMac
    const recording = VIM.Macro.status.playbackStatus === PlaybackStatus.RECORDING
    const result = VIM.Motion.feedkey(key, opts)
    if (recording && VIM.Macro.status.playbackStatus === PlaybackStatus.RECORDING) {
      Macro.record(key, opts, VIM.Macro.status.register)
    }
    if (
      !result &&
      this._mode === VimMode.INSERT &&
      VIM.CommandQueue.isIdle === false &&
      !(opts.ctrlKey || opts.metaKey || opts.altKey)
    ) {
      if (key.length === 1 || key === 'Enter' || key === 'Tab') {
        const special: Record<string, string> = { Enter: '\n', Tab: '\t' }
        VIM.CommandQueue.add({ func: DocsInteractions.pasteText, params: { text: special[key] ?? key } })
        return true
      }
      if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) {
        VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: key as keyof Keys, opts } })
        return true
      }
    }
    return result
  }
}
