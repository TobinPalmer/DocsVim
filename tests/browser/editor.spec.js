import { test, expect } from '@playwright/test'
import path from 'node:path'
import { installEditor } from '../fixtures/editor.js'

let errors = []
test.beforeEach(async ({ page }) => {
  errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.setContent('<!doctype html><html><body></body></html>')
  await page.evaluate(installEditor)
  await page.addScriptTag({ path: path.resolve('dist/firefox/main.js') })
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
  // Wait for iframe listener attachment, which is coalesced into one animation frame.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
})
test.afterEach(() => { expect(errors).toEqual([]) })

async function reset(page, text = 'alpha beta\ngamma delta', position = 0) {
  await page.evaluate(({ text, position }) => window.editorFixture.reset(text, position), { text, position })
}
async function keys(page, sequence) {
  for (const key of sequence) await page.keyboard.press(key)
}
async function state(page) {
  return page.evaluate(() => ({
    text: window.editorFixture.text,
    position: window.editorFixture.position,
    selected: window.editorFixture.selected,
  }))
}

test('native Insert typing, colon, numbers, and punctuation remain native', async ({ page }) => {
  await reset(page, '')
  await page.keyboard.type('hello: 123.@')
  expect((await state(page)).text).toBe('hello: 123.@')
  await expect(page.locator('.statusline')).toContainText('INSERT')
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
})

test('rapid Escape, append, typing, and Escape agree with the visible caret', async ({ page }) => {
  await reset(page, 'abc')
  await keys(page, ['Escape', 'a', 'Z', 'Escape'])
  await expect.poll(async () => (await state(page)).text).toBe('aZbc')
  await expect(page.locator('.statusline')).toContainText('NORMAL')
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '6px')
})

for (const [binding, input, position, expected] of [
  [['x'], 'alpha beta', 0, 'lpha beta'],
  [['x', 'u'], 'alpha beta', 0, 'alpha beta'],
  [['x', 'Shift+u'], 'alpha beta', 0, 'alpha beta'],
  [['3', 'x'], 'alpha beta', 0, 'ha beta'],
  [['r', 'Z'], 'alpha beta', 0, 'Zlpha beta'],
  [['d', 'i', 'w'], 'alpha beta', 2, ' beta'],
  [['d', 'a', 'w'], 'alpha beta', 2, 'beta'],
  [['d', 'd'], 'alpha\nbeta\ngamma', 2, 'beta\ngamma'],
  [['d', 'j'], 'alpha\nbeta\ngamma', 2, 'gamma'],
  [['x', '.', '.'], 'alpha beta', 0, 'ha beta'],
  [['v', 'l', 'd'], 'alpha beta', 0, 'pha beta'],
  [['Shift+j'], 'alpha\nbeta', 2, 'alpha beta'],
]) {
  test(`${binding.join(' ')} changes text through native keyboard events`, async ({ page }) => {
    await reset(page, input, position)
    await keys(page, ['Escape', ...binding])
    await expect.poll(async () => (await state(page)).text).toBe(expected)
    await expect(page.locator('.statusline')).toContainText('NORMAL')
    await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '6px')
  })
}

test('ciw plus immediate native typing preserves the edit order and insertion caret', async ({ page }) => {
  await reset(page, 'alpha beta', 2)
  await keys(page, ['Escape', 'c', 'i', 'w', 'Z'])
  await expect.poll(async () => (await state(page)).text).toBe('Z beta')
  await expect(page.locator('.statusline')).toContainText('INSERT')
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
})

test('pending operators can be cancelled and special keys still work', async ({ page }) => {
  await reset(page, 'alpha\nbeta', 2)
  await keys(page, ['Escape', 'd', 'Escape', 'Enter'])
  await expect.poll(async () => (await state(page)).position).toBe(8)
  await keys(page, ['Backspace'])
  await expect.poll(async () => (await state(page)).position).toBe(7)
  expect((await state(page)).text).toBe('alpha\nbeta')
})

test('new local cursors and Google style changes retain the current mode', async ({ page }) => {
  await reset(page)
  await page.evaluate(() => {
    const caret = document.querySelector('.kix-cursor-caret')
    caret.style.borderWidth = '14px'
  })
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
  await page.evaluate(() => {
    const cursor = document.querySelector('.kix-cursor')
    cursor.replaceWith(cursor.cloneNode(true))
    document.querySelector('.kix-cursor-caret').style.borderWidth = '14px'
  })
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
  await keys(page, ['Escape'])
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '6px')
  await expect(page.locator('.kix-cursor-caret').nth(1)).toHaveCSS('border-width', '1px')
})

test('font changes resize only the Normal block caret', async ({ page }) => {
  await reset(page)
  await keys(page, ['Escape'])
  await page.locator('#fontSizeSelect input').fill('24')
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '12px')
  await page.frameLocator('iframe').locator('textarea').focus()
  await keys(page, ['i'])
  await expect(page.locator('.kix-cursor-caret').first()).toHaveCSS('border-width', '2px')
})

test('replacing the Docs input iframe attaches a single working listener', async ({ page }) => {
  await page.evaluate(() => {
    const old = document.querySelector('iframe')
    const frame = document.createElement('iframe')
    frame.className = old.className
    old.replaceWith(frame)
    frame.contentDocument.body.innerHTML = '<textarea contenteditable="true"></textarea>'
  })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.frameLocator('iframe').locator('textarea').focus()
  await keys(page, ['Escape', 'i', 'z'])
  await expect(page.frameLocator('iframe').locator('textarea')).toHaveValue('z')
  await expect(page.locator('.statusline')).toContainText('INSERT')
})

test('recording and replaying inserted text works repeatedly without corrupting the macro', async ({ page }) => {
  await reset(page, '')
  await keys(page, ['Escape', 'q', 'a', 'i', 'z', 'Escape', 'q', '@', 'a', '@', 'a'])
  await expect.poll(async () => (await state(page)).text).toBe('zzz')
  await expect(page.locator('.statusline')).toContainText('NORMAL')
})

test('rapid Visual yank waits for selection and preserves the copied text', async ({ page }) => {
  await reset(page, 'alpha beta', 0)
  await keys(page, ['Escape', 'v', 'l', 'y'])
  await expect.poll(() => page.evaluate(() => window.editorFixture.clipboard)).toBe('al')
  await expect(page.locator('.statusline')).toContainText('NORMAL')
  expect((await state(page)).text).toBe('alpha beta')
})
