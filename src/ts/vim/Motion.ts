/* eslint-disable @typescript-eslint/no-explicit-any */
import { Keys } from '../input/FormatKey'
import { VIM } from '../main'
import { type KeyboardOpts, SpecialRegisters, VimMode } from '../types/vimTypes'
import Command from './Command'
import { COMMAND_MAP } from './commandMap'
import DocsInteractions from '../docs/DocsInteractions'

type Binding = (opts: KeyboardOpts & { repeat?: number }) => any

/** Resolves one binding at a time; target characters never execute the prefix twice. */
export default class Motion {
  private keys: string[] = []
  private count = ''
  private operatorCount = 1
  private originalOpts: KeyboardOpts = {}
  private pending: { binding: Binding; required: number; targets: { key: keyof Keys; opts: KeyboardOpts }[] } | null =
    null
  private command = ''
  private status = ''

  public get statusString() {
    return this.status
  }

  public get commandKeys() {
    return this.command
  }

  public reset() {
    this.keys = []
    this.count = ''
    this.operatorCount = 1
    this.originalOpts = {}
    this.pending = null
    this.command = ''
    this.status = ''
  }

  // The dispatch branches are covered by the binding inventory and mode matrix.
  // eslint-disable-next-line complexity
  public feedkey(key: string, opts: KeyboardOpts = {}): boolean {
    if (['Shift', 'Control', 'Alt', 'Meta', 'Dead', 'Process', 'Unidentified'].includes(key)) return false
    if (opts.ctrlKey || opts.metaKey || opts.altKey) return false
    if (key === 'Escape' || key === 'escape') {
      if ([VimMode.VISUAL, VimMode.VISUAL_LINE].includes(VIM.Vim.mode)) DocsInteractions.stopSelecting()
      this.reset()
      VIM.Vim.mode = VimMode.NORMAL
      return true
    }
    if (VIM.Vim.mode === VimMode.INSERT) return false
    if (VIM.Vim.mode === VimMode.COMMAND) return this.commandKey(key)

    this.status += key
    if (this.pending !== null) {
      this.pending.targets.push({ key: key as keyof Keys, opts })
      if (this.pending.targets.length === this.pending.required) {
        this.execute(this.pending.binding, { ...this.originalOpts, afterKeys: this.pending.targets })
      } else VIM.Statusline.update()
      return true
    }
    if (key === ':' && this.keys.length === 0) {
      this.command = ':'
      VIM.Vim.mode = VimMode.COMMAND
      return true
    }
    if (/^\d$/.test(key) && (key !== '0' || this.count !== '')) {
      this.count = String(Math.min(Number(this.count + key), VIM.VARIABLES.EXCESSIVE_REPEAT))
      VIM.Statusline.update()
      return true
    }

    if (this.keys.length === 0) this.originalOpts = opts
    const aliases: Record<string, string> = {
      ArrowLeft: 'h',
      ArrowDown: 'j',
      ArrowUp: 'k',
      ArrowRight: 'l',
      Home: '0',
      End: '$',
    }
    this.keys.push(aliases[key] ?? key)
    let node: any = COMMAND_MAP[VIM.Vim.mode]
    for (const part of this.keys) {
      const alias = { '.': 'dot', '@': 'at', ',': 'comma' }[part]
      node = node?.[alias ?? part] ?? node?.[part.toLowerCase()]
    }
    if (typeof node === 'function') this.execute(node, this.originalOpts)
    else if (node && typeof node === 'object') {
      if (this.count !== '') {
        this.operatorCount *= Number(this.count)
        this.count = ''
      }
      VIM.Statusline.update()
    } else {
      this.reset()
      VIM.Statusline.update()
    }
    return true
  }

  private execute(binding: Binding, opts: KeyboardOpts) {
    const repeat = Math.min(this.operatorCount * (Number(this.count) || 1), VIM.VARIABLES.EXCESSIVE_REPEAT)
    const result = binding({ ...opts, repeat })
    if (result && typeof result === 'object' && 'required' in result && !opts.afterKeys) {
      this.pending = { binding, required: result.required, targets: [] }
      VIM.Statusline.update()
      return
    }
    const key = this.keys.join('')
    if (/^[cdxpsor]/i.test(key) || key.startsWith('ys')) {
      VIM.VimBuffer.addToBuffer({
        buffer: SpecialRegisters.LAST_COMMAND_KEYS,
        value: { key, opts: { ...opts, repeat } },
      })
    }
    this.reset()
    VIM.Statusline.update()
  }

  private commandKey(key: string) {
    if (key === 'Enter') {
      const command = new Command(this.command)
      this.reset()
      VIM.Vim.mode = VimMode.NORMAL
      command.run()
    } else if (key === 'Backspace') {
      this.command = this.command.slice(0, -1)
      if (this.command === '') {
        this.reset()
        VIM.Vim.mode = VimMode.NORMAL
      }
    } else if (key.length === 1) this.command += key
    VIM.Statusline.update()
    return true
  }
}
