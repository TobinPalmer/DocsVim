/* eslint-disable @typescript-eslint/no-explicit-any */
import { VIM } from '../main'
import DocsInteractions from '../docs/DocsInteractions'
import { SpecialRegisters } from '../types/vimTypes'
import { ErrorString } from '../types/docTypes'
import Statusline from './Statusline'

const DEFAULT_DELAY = 5
const COMPACT_AFTER = 256

type CommandFunction = (...args: any[]) => any
interface CommandParams<T extends CommandFunction> {
  func: T
  params: Parameters<T>[0] extends undefined ? [] : Parameters<T>[0]
}
interface QueuedCommand {
  func: CommandFunction
  params: any
  delay?: number
}

/** One consumer owns the queue, including while a command awaits the clipboard. */
export default class CommandQueue {
  private commandStack: QueuedCommand[] = []
  private head = 0
  private running = false
  private idleResolvers: (() => void)[] = []

  public get isIdle() {
    return !this.running
  }

  public get stack() {
    return this.commandStack.slice(this.head)
  }

  public whenIdle(): Promise<void> {
    if (!this.running) return Promise.resolve()
    return new Promise((resolve) => this.idleResolvers.push(resolve))
  }

  public add<T extends CommandFunction>(command: CommandParams<T> & { delay?: number }): void {
    this.commandStack.push({ ...command, delay: command.delay ?? DEFAULT_DELAY })
    if (!this.running) {
      this.running = true
      this.runCommands()
    }
  }

  private runCommands(): void {
    const command = this.commandStack[this.head++]
    if (!command) {
      this.commandStack = []
      this.head = 0
      this.running = false
      this.idleResolvers.splice(0).forEach((resolve) => resolve())
      return
    }
    // Release consumed entries during a long stream without shifting on every key.
    if (this.head > COMPACT_AFTER) {
      this.commandStack = this.commandStack.slice(this.head)
      this.head = 0
    }
    const params = Array.isArray(command.params) ? command.params : { ...command.params }
    if (typeof params.repeat === 'number') {
      params.repeat = Math.max(0, Math.min(Math.floor(params.repeat) || 0, VIM.VARIABLES.EXCESSIVE_REPEAT))
    }
    const schedule = () => {
      DocsInteractions.correctCursorSize()
      setTimeout(() => this.runCommands(), command.delay)
    }
    try {
      VIM.VimBuffer.addToBuffer({
        buffer: SpecialRegisters.LAST_COMMAND,
        value: { func: command.func, params, repeat: params.repeat ?? 1 },
      })
      const result = command.func(params)
      if (result && typeof result.then === 'function') {
        result.then(schedule, (error: unknown) => {
          CommandQueue.report(error)
          schedule()
        })
      } else schedule()
    } catch (error) {
      CommandQueue.report(error)
      schedule()
    }
  }

  private static report(error: unknown) {
    Statusline.showError(`Command failed: ${String(error)}` as ErrorString)
    VIM.Statusline.update()
  }
}
