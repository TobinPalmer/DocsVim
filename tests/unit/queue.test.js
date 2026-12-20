import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { runtime, VIM, DocsInteractions } from './runtime'
import CommandQueue from '../../src/ts/vim/CommandQueue'
import Statusline from '../../src/ts/vim/Statusline'

beforeEach(() => { vi.useFakeTimers(); runtime(); VIM.CommandQueue = new CommandQueue() })
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })

describe('command queue', () => {
  it('preserves FIFO order with commands enqueued by a running command', async () => {
    const result = []
    const append = ({ value }) => result.push(value)
    VIM.CommandQueue.add({ func: () => {
      result.push('a')
      VIM.CommandQueue.add({ func: append, params: { value: 'b' } })
      result.push('c')
    }, params: [] })
    VIM.CommandQueue.add({ func: append, params: { value: 'd' } })
    await vi.runAllTimersAsync()
    expect(result).toEqual(['a', 'c', 'b', 'd'])
    expect(VIM.CommandQueue.stack).toEqual([])
    expect(VIM.CommandQueue.isIdle).toBe(true)
  })

  it('waits for async clipboard work before executing the next command', async () => {
    const result = []
    let release
    VIM.CommandQueue.add({ func: () => new Promise(resolve => { release = () => { result.push('copy'); resolve() } }), params: [] })
    VIM.CommandQueue.add({ func: () => result.push('delete'), params: [] })
    await vi.advanceTimersByTimeAsync(100)
    expect(result).toEqual([])
    release()
    await vi.runAllTimersAsync()
    expect(result).toEqual(['copy', 'delete'])
  })

  it('honors explicit delays and has at most one pending timer', async () => {
    const action = vi.fn()
    VIM.CommandQueue.add({ func: action, params: [], delay: 50 })
    VIM.CommandQueue.add({ func: action, params: [], delay: 0 })
    expect(action).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(49)
    expect(action).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(action).toHaveBeenCalledTimes(2)
    await vi.runAllTimersAsync()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([['throw', () => { throw Error('failed') }], ['reject', () => Promise.reject(Error('failed'))]])('recovers after a command %s', async (_, func) => {
    const error = vi.spyOn(Statusline, 'showError')
    const action = vi.fn()
    VIM.CommandQueue.add({ func, params: [] })
    VIM.CommandQueue.add({ func: action, params: [] })
    await vi.runAllTimersAsync()
    expect(error).toHaveBeenCalledWith('Command failed: Error: failed')
    expect(action).toHaveBeenCalledOnce()
    expect(VIM.CommandQueue.isIdle).toBe(true)
  })

  it.each([[Infinity, 2000], [2001, 2000], [-1, 0], [NaN, 0], [2.8, 2]])('bounds repeats %s without mutating caller parameters', async (repeat, expected) => {
    const action = vi.fn()
    const params = Object.freeze({ repeat })
    VIM.CommandQueue.add({ func: action, params })
    expect(action).toHaveBeenCalledWith({ repeat: expected })
    expect(params.repeat).toBe(repeat)
    await vi.runAllTimersAsync()
  })

  it('drains thousands of commands without reordering or leaking timers', async () => {
    const result = []
    for (let value = 0; value < 5000; value++) VIM.CommandQueue.add({ func: ({ value }) => result.push(value), params: { value }, delay: 0 })
    expect(vi.getTimerCount()).toBe(1)
    await vi.runAllTimersAsync()
    expect(result).toEqual(Array.from({ length: 5000 }, (_, index) => index))
    expect(VIM.CommandQueue.stack).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('resolves all idle subscribers after the final command', async () => {
    VIM.CommandQueue.add({ func: () => {}, params: [] })
    const done = vi.fn()
    VIM.CommandQueue.whenIdle().then(done)
    VIM.CommandQueue.whenIdle().then(done)
    expect(done).not.toHaveBeenCalled()
    await vi.runAllTimersAsync()
    expect(done).toHaveBeenCalledTimes(2)
  })

  it('buffers fast Insert text behind pending edits instead of letting it overtake them', async () => {
    const order = []
    vi.spyOn(DocsInteractions, 'pasteText').mockImplementation(({ text }) => order.push(text))
    VIM.CommandQueue.add({ func: () => order.push('edit'), params: [] })
    expect(VIM.Vim.keydown('z')).toBe(true)
    await vi.runAllTimersAsync()
    expect(order).toEqual(['edit', 'z'])
  })
})
