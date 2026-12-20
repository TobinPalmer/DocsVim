import { writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { beforeEach, it, expect, vi } from 'vitest'
import { runtime, feed, VIM } from './runtime'
import Statusline from '../../src/ts/vim/Statusline'
import { VimMode } from '../../src/ts/types/vimTypes'

beforeEach(() => { runtime(); VIM.Statusline = new Statusline(); VIM.Vim.mode = VimMode.NORMAL })

it('keeps dispatch within an explicit latency budget with real status rendering', () => {
  // This measures JS dispatch/rendering; Docs and clipboard latency are separate.
  feed(Array(100).fill('h'))
  VIM.CommandQueue.add.mockClear()
  const samples = []
  for (let index = 0; index < 5000; index++) {
    const start = performance.now()
    VIM.Vim.keydown('h')
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const report = {
    samples: samples.length,
    meanMs: samples.reduce((sum, value) => sum + value, 0) / samples.length,
    p95Ms: samples[Math.floor(samples.length * 0.95)],
    p99Ms: samples[Math.floor(samples.length * 0.99)],
    maxMs: samples.at(-1),
    budget: { meanMs: 1, p95Ms: 4 },
    scope: 'parser dispatch plus real status rendering in jsdom; excludes Docs/clipboard latency',
  }
  writeFileSync('performance-results.json', JSON.stringify(report, null, 2) + '\n')
  console.info('Key dispatch performance:', JSON.stringify(report))
  expect(report.meanMs).toBeLessThan(report.budget.meanMs)
  expect(report.p95Ms).toBeLessThan(report.budget.p95Ms)
  expect(VIM.CommandQueue.add).toHaveBeenCalledTimes(5000)
  expect(VIM.Motion.statusString).toBe('')
})

it('does not rebuild status nodes or mutate the DOM when the display is unchanged', () => {
  const status = document.querySelector('.statusline')
  const children = [...status.childNodes]
  const observer = new MutationObserver(() => {})
  observer.observe(status, { subtree: true, childList: true, characterData: true })
  for (let index = 0; index < 1000; index++) VIM.Statusline.update()
  expect(observer.takeRecords()).toEqual([])
  expect([...status.childNodes]).toEqual(children)
  observer.disconnect()
})

it('records long macros with append operations and preserves their order', () => {
  const start = performance.now()
  for (let index = 0; index < 20000; index++) VIM.VimBuffer.setMacroMap({ key: String(index), opts: {}, register: 'a' })
  const elapsed = performance.now() - start
  const recording = VIM.VimBuffer.getMacroMap().get('a')
  expect(recording).toHaveLength(20000)
  expect(recording[0].key).toBe('0')
  expect(recording.at(-1).key).toBe('19999')
  expect(elapsed).toBeLessThan(1000)
})

it('ordinary Insert typing performs no command dispatch or status rendering', () => {
  VIM.Vim.mode = VimMode.INSERT
  const update = vi.spyOn(VIM.Statusline, 'update')
  for (let index = 0; index < 10000; index++) expect(VIM.Vim.keydown('a')).toBe(false)
  expect(update).not.toHaveBeenCalled()
  expect(VIM.CommandQueue.add).not.toHaveBeenCalled()
})
