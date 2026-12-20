import FormatKey, { Keys } from '../input/FormatKey'
import { VIM } from '../main'
import { type Color } from '../types/docTypes'
import { ClipboardContent, CopyTypes, type KeyboardOpts, VimMode, VimRegisters } from '../types/vimTypes'

/**
 * This class is used to interact with the Google Docs page
 */
const COMPOSITION_KEY_CODE = 229

export default class DocsInteractions {
  private static readonly generatedEvents = new WeakSet<Event>()
  private activeDocument: Document | null = null
  private activeFrame: HTMLIFrameElement | null = null
  private detachDocument: (() => void) | null = null
  private detachFrame: (() => void) | null = null
  private readonly cleanup: (() => void)[] = []
  private refreshFrame: number | null = null
  private readonly observer: MutationObserver
  private readonly cursorObserver: MutationObserver

  constructor() {
    this.cursorObserver = new MutationObserver(() => this.scheduleRefresh())
    this.observer = new MutationObserver((records) => {
      const relevant = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return false
          const element = node as Element
          const selector = '.kix-cursor, .kix-cursor-caret, .docs-texteventtarget-iframe, #fontSizeSelect'
          return element.matches(selector) || element.querySelector(selector) !== null
        }),
      )
      if (relevant) this.scheduleRefresh()
    })
    this.observer.observe(document.body, { childList: true, subtree: true })
    const fontChanged = () => this.scheduleRefresh()
    document.addEventListener('input', fontChanged)
    document.addEventListener('change', fontChanged)
    this.cleanup.push(() => {
      document.removeEventListener('input', fontChanged)
      document.removeEventListener('change', fontChanged)
    })
    // Initialization runs after the shared VIM object has finished construction.
    this.scheduleRefresh()
  }

  public dispose() {
    this.observer.disconnect()
    this.cursorObserver.disconnect()
    if (this.refreshFrame !== null) cancelAnimationFrame(this.refreshFrame)
    this.cleanup.forEach((cleanup) => cleanup())
    this.detachDocument?.()
    this.detachFrame?.()
  }

  private scheduleRefresh() {
    if (this.refreshFrame !== null) return
    this.refreshFrame = requestAnimationFrame(() => {
      this.refreshFrame = null
      this.attachTarget()
      this.cursorObserver.disconnect()
      DocsInteractions.correctCursorSize()
      const caret = DocsInteractions.getUserCursor?.querySelector('.kix-cursor-caret')
      if (caret) this.cursorObserver.observe(caret, { attributes: true, attributeFilter: ['style'] })
    })
  }

  private attachTarget() {
    const frame = document.querySelector<HTMLIFrameElement>('.docs-texteventtarget-iframe')
    if (!frame) return
    if (this.activeFrame !== frame) {
      this.detachFrame?.()
      this.activeFrame = frame
      const load = () => this.scheduleRefresh()
      frame.addEventListener('load', load)
      this.detachFrame = () => frame.removeEventListener('load', load)
    }
    const targetDocument = frame.contentDocument
    if (!targetDocument || this.activeDocument === targetDocument) return
    this.detachDocument?.()
    this.activeDocument = targetDocument
    const keydown = (event: KeyboardEvent) => {
      if (DocsInteractions.generatedEvents.has(event) || event.isComposing || event.keyCode === COMPOSITION_KEY_CODE)
        return
      const target = event.target as Element | null
      if (!target?.closest?.('[contenteditable="true"]')) return
      if (
        VIM.Vim.keydown(event.key, {
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
        })
      ) {
        event.preventDefault()
        event.stopImmediatePropagation()
      }
    }
    targetDocument.addEventListener('keydown', keydown, true)
    this.detachDocument = () => targetDocument.removeEventListener('keydown', keydown, true)
  }

  /**
   * Gets the users cursors element
   */
  static get getUserCursor(): Element | null {
    let cursor: Element | null = null

    document.querySelectorAll('.kix-cursor').forEach((element) => {
      const caretColor = element.querySelector('.kix-cursor-caret')
      if (caretColor === null) return

      const cursorName = (element.querySelector('.kix-cursor-name')?.textContent ?? '').trim()

      if (cursorName.length <= 0) cursor = element
    })
    return cursor
  }

  /**
   * Gets the google docs text target
   */
  public static get textTarget(): () => Promise<HTMLElement> {
    return async () =>
      (
        (
          (await this._waitForElm({
            selector: '.docs-texteventtarget-iframe',
          })) as HTMLIFrameElement
        ).contentDocument as Document
      ).activeElement as HTMLElement
  }

  /**
   * Returns the font size of the Google doc
   */
  public static getFontSize(): number {
    const input = document.querySelector<HTMLInputElement>('#fontSizeSelect input')
    const size = parseFloat(input?.value ?? '')
    const defaultSize = 11
    return Number.isFinite(size) && size > 0 ? size : defaultSize
  }

  public static correctCursorSize() {
    const insert = VIM.Vim.mode === VimMode.INSERT
    this.setCursorWidth({ width: insert ? 2 : this.getFontSize() / 2, isInsertMode: insert })
  }

  /**
   * Stops selecting text
   */
  public static stopSelecting() {
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'ArrowRight' },
    })
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'ArrowLeft' },
    })
    VIM.Vim.mode = VimMode.NORMAL
  }

  /**
   * Pastes text into the Google Docs text target
   * @param text the selector to press
   * @param repeat the number of times to paste
   */
  public static pasteText({ text, repeat = 1 }: { text: string; repeat?: number }): typeof DocsInteractions {
    const frame = document.querySelector<HTMLIFrameElement>('.docs-texteventtarget-iframe')
    const element = frame?.contentDocument?.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!element) return this

    const data = new DataTransfer()
    data.setData('text/plain', text.repeat(repeat))

    const paste = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    if (paste.clipboardData !== null) paste.clipboardData.setData('text/plain', text.repeat(repeat))

    element.dispatchEvent(paste)
    return this
  }

  public static async getTextFromRegister({ register: buffer }: { register: keyof typeof VimRegisters }) {
    const text = await VIM.Register.getClipboardContent()
    if (text === null) return null
    VIM.Register.register.set(buffer, text)
    return text
  }

  /**
   * Pastes the current text in a buffer
   */
  public static pasteFromRegister({
    register: buffer,
    repeat = 1,
  }: {
    register: keyof typeof VimRegisters
    repeat?: number
  }) {
    const text = VIM.Register.register.get(buffer)

    if (!text) return

    if (text?.type === CopyTypes.FULL_LINE) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'End' },
      })
    } else {
      VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowRight' }, delay: 0 })
    }
    VIM.CommandQueue.add({ func: DocsInteractions.pasteText, params: { text: text.content ?? '', repeat }, delay: 0 })
    VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowLeft' } })
  }

  /**
   * Copies the text from the cursor to the start of the line
   */
  public static copyToStart({ fullLine }: { fullLine?: boolean } = {}) {
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'Home', opts: { shiftKey: true } },
    })

    VIM.CommandQueue.add({ func: VIM.Register.copyText, params: { fullLine: fullLine ?? false } })
    VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowRight' } })
  }

  /**
   * Copies the text from the cursor to the end of the line
   */
  public static copyToEnd({ fullLine }: { fullLine?: boolean } = {}) {
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'End', opts: { shiftKey: true } },
    })

    VIM.CommandQueue.add({ func: VIM.Register.copyText, params: { fullLine: fullLine ?? false } })
    VIM.CommandQueue.add({ func: DocsInteractions.pressKey, params: { key: 'ArrowLeft' } })
  }

  /**
   * Copies the current line
   */
  public static copyCurrentLine({ fullLine = false }: { fullLine?: boolean } = {}) {
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'Home' },
    })
    VIM.CommandQueue.add({
      func: DocsInteractions.pressKey,
      params: { key: 'End', opts: { shiftKey: true } },
    })

    VIM.CommandQueue.add({ func: VIM.Register.copyText, params: { fullLine } })
    VIM.CommandQueue.add({ func: DocsInteractions.stopSelecting, params: [] })
  }

  /**
   * @param width the width to set the cursor.
   * @param isInsertMode changes the color of the cursor depending on mode.
   */
  public static setCursorWidth({ width, isInsertMode }: { width: number; isInsertMode?: boolean }) {
    const cursor = this.getUserCursor

    if (cursor === null) return false
    const caret = cursor.querySelector<HTMLElement>('.kix-cursor-caret')
    if (caret === null) return false

    if (caret.style.borderWidth !== `${width}px` || caret.style.getPropertyPriority('border-width') !== 'important')
      caret.style.setProperty('border-width', `${width}px`, 'important')
    const HALF_OPACITY = 0.5
    const cursorColor = `rgba(0, 0, 0, ${isInsertMode ? 1 : HALF_OPACITY})`
    // const cursorColor = `rgba(0, 0, 0, 0.5)`
    if (caret.style.borderColor !== cursorColor) caret.style.setProperty('border-color', cursorColor, 'important')
    if (caret.style.mixBlendMode !== 'difference') caret.style.mixBlendMode = 'difference'
    return true
  }

  /**
   * Clears the document of all text
   * @param mac if the user is on a Mac
   */
  public static clearDocument({ mac }: { mac?: boolean }): void {
    mac ??= VIM.isMac
    if (mac) {
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'ArrowUp', opts: { ctrlKey: true, mac: true } },
        delay: 0,
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: {
          key: 'ArrowDown',
          opts: { ctrlKey: true, mac: true, shiftKey: true },
        },
        delay: 0,
      })
      VIM.CommandQueue.add({
        func: DocsInteractions.pressKey,
        params: { key: 'Backspace' },
      })
    }
  }

  /**
   * Deletes Lines relative to the cursor
   * @param mac if the user is on a Mac
   * @param repeat how many lines to delete
   * @param direction the direction to delete in
   * @param endsOnEmptyLine if the cursor should end on an empty line
   */
  public static deleteLines({
    direction,
    repeat = 1,
    endsOnEmptyLine = false,
  }: {
    mac?: boolean
    repeat?: number
    direction: 'up' | 'down'
    endsOnEmptyLine?: boolean
  }): void {
    const queue = VIM.CommandQueue
    queue.add({ func: DocsInteractions.pressKey, params: { key: direction === 'up' ? 'End' : 'Home' }, delay: 0 })
    queue.add({
      func: DocsInteractions.pressKey,
      params: { key: direction === 'up' ? 'ArrowUp' : 'ArrowDown', opts: { shiftKey: true }, repeat },
      delay: 0,
    })
    queue.add({
      func: DocsInteractions.pressKey,
      params: { key: direction === 'up' ? 'Home' : 'End', opts: { shiftKey: true } },
      delay: 0,
    })
    queue.add({ func: VIM.Register.copyText, params: { fullLine: true }, delay: 0 })
    queue.add({ func: DocsInteractions.pressKey, params: { key: 'Backspace' }, delay: 0 })
    if (!endsOnEmptyLine) queue.add({ func: DocsInteractions.pressKey, params: { key: 'Delete' }, delay: 0 })
  }

  /**
   * Presses a key (not types a letter)
   * @param key the key to press
   * @param opts the options for the key
   * @param repeat how many times to repeat the key
   */
  // eslint-disable-next-line complexity
  public static pressKey({
    key,
    opts = {},
    repeat = 1,
  }: {
    key: keyof Keys
    opts?: KeyboardOpts
    repeat?: number
  }): typeof DocsInteractions {
    opts = { ...opts, mac: opts.mac ?? VIM.isMac }
    const frame = document.querySelector<HTMLIFrameElement>('.docs-texteventtarget-iframe')
    const targetDocument = frame?.contentDocument
    const element = targetDocument?.querySelector<HTMLElement>('[contenteditable="true"]')
    if (!element) return this

    const keyMapper = {
      ArrowUp: 38,
      ArrowDown: 40,
      ArrowLeft: 37,
      ArrowRight: 39,
      Backspace: 8,
      Delete: 46,
      Enter: 13,
      Home: 36,
      End: 35,
      Escape: 27,
    } as const

    const event = new KeyboardEvent('keydown', {
      keyCode: keyMapper[key as keyof typeof keyMapper] ?? 0,
      bubbles: true,
      cancelable: true,
      key: FormatKey.format(key, opts.mac),
      ctrlKey: !opts.mac && (opts.ctrlKey || opts.altKey),
      shiftKey: opts.shiftKey,
      altKey: opts.mac && opts.altKey,
      metaKey: opts.metaKey || (opts.mac && opts.ctrlKey),
    })

    DocsInteractions.generatedEvents.add(event)
    repeat = Math.max(0, Math.min(Math.floor(repeat) || 0, VIM.VARIABLES.EXCESSIVE_REPEAT))
    for (let i = 0; i < repeat; i++) element.dispatchEvent(event)
    return this
  }

  /**
   * Jumps to a letter, either forward or backward
   * @param target The letter to jump to
   * @param forward Whether to go forward or backward
   * @param repeat How many times to repeat
   */
  // eslint-disable-next-line complexity
  public static async jumpTo({
    target,
    forward = true,
    repeat = 1,
  }: {
    target: string
    forward?: boolean
    repeat?: number
  }): Promise<void> {
    DocsInteractions.pressKey({ key: forward ? 'End' : 'Home', opts: { shiftKey: true } })
    const content = await DocsInteractions.readSelection()
    if (content?.content) DocsInteractions.pressKey({ key: forward ? 'ArrowLeft' : 'ArrowRight' })
    if (content === null) return
    const text = content.content ?? ''
    let found = -1
    let remaining = repeat
    for (
      let index = forward ? 1 : text.length - 1;
      forward ? index < text.length : index >= 0;
      index += forward ? 1 : -1
    ) {
      if (text[index] === target && --remaining === 0) {
        found = index
        break
      }
    }
    if (found !== -1)
      DocsInteractions.pressKey({
        key: forward ? 'ArrowRight' : 'ArrowLeft',
        repeat: forward ? found : text.length - found,
      })
  }

  private static async readSelection() {
    // Copying an empty selection may leave the clipboard unchanged in Docs.
    try {
      await navigator.clipboard.writeText('')
    } catch {
      return null
    }
    DocsInteractions.copy()
    return VIM.Register.getClipboardContent()
  }

  /** Select a word using line text, including adjacent whitespace for aw. */
  // eslint-disable-next-line complexity
  public static async editWord({ around = false, repeat = 1 }: { around?: boolean; repeat?: number }) {
    DocsInteractions.pressKey({ key: 'Home', opts: { shiftKey: true } })
    const before = await DocsInteractions.readSelection()
    if (before?.content) DocsInteractions.pressKey({ key: 'ArrowRight' })
    if (before === null) return false
    DocsInteractions.pressKey({ key: 'End', opts: { shiftKey: true } })
    const after = await DocsInteractions.readSelection()
    if (after?.content) DocsInteractions.pressKey({ key: 'ArrowLeft' })
    if (after === null) return false
    const prefix = before.content ?? ''
    const text = prefix + (after.content ?? '')
    if (!text) return false
    const cursor = Math.min(prefix.length, text.length - 1)
    const tokens = [...text.matchAll(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]+|\s+/gu)]
    const tokenIndex = tokens.findIndex(
      (token) => (token.index ?? 0) <= cursor && (token.index ?? 0) + token[0].length > cursor,
    )
    if (tokenIndex < 0) return false
    let start = tokens[tokenIndex].index ?? 0
    let end = start + tokens[tokenIndex][0].length
    let remaining = repeat - 1
    for (let index = tokenIndex + 1; index < tokens.length && remaining > 0; index++) {
      end = (tokens[index].index ?? 0) + tokens[index][0].length
      if (!/^\s+$/.test(tokens[index][0])) remaining--
    }
    if (around) {
      if (/\s/.test(text[end] ?? '')) while (end < text.length && /\s/.test(text[end])) end++
      else while (start > 0 && /\s/.test(text[start - 1])) start--
    }
    const content = text.slice(start, end) as ClipboardContent
    VIM.Register.register.set(VimRegisters.DEFAULT, { content, type: CopyTypes.TEXT })
    DocsInteractions.pressKey({ key: 'ArrowLeft', repeat: prefix.length - start })
    DocsInteractions.pressKey({ key: 'ArrowRight', opts: { shiftKey: true }, repeat: end - start })
    DocsInteractions.pressKey({ key: 'Backspace' })
    return true
  }

  public static async swapWord({ repeat = 1 }: { repeat?: number }) {
    const saved = VIM.Register.register.get(VimRegisters.DEFAULT)?.content
    if (saved === null || typeof saved === 'undefined') return
    if (await DocsInteractions.editWord({ repeat })) {
      DocsInteractions.pasteText({ text: saved })
      DocsInteractions.pressKey({ key: 'ArrowLeft' })
    }
  }

  /**
   * Picks a highlight color
   * @param color the color to pick
   */
  public static pickColor({ color }: { color: Color }): void {
    DocsInteractions._openColorMenu()

    DocsInteractions.pressHTMLElement({
      selector: `.docs-material-colorpalette-colorswatch[title="${color}"]`,
      clickingMenuItem: true,
    })
  }

  /**
   * Undoes the last action
   */
  public static undo(): void {
    DocsInteractions._pressEditMenuItem('undo')
  }

  /**
   * Copies the selected text to your system clipboard
   */
  public static copy(): void {
    DocsInteractions._pressEditMenuItem('content-copy')
  }

  /**
   * Gets the google docs text target
   */
  public static pickHighlight({ color }: { color: Color | 'none' }): void {
    DocsInteractions._openHighlightMenu()
    if (color === 'none') {
      DocsInteractions.pressHTMLElement({
        selector: '.goog-menuitem.colormenuitems-no-color',
        clickingMenuItem: true,
      })
      return
    }
    DocsInteractions.pressHTMLElement({
      selector: `.goog-menu.goog-menu-vertical.docs-colormenuitems.docs-material.goog-menu-noaccel [id=":b1"] + .docs-material-colorpalette .docs-material-colorpalette-colorswatch[title="${color}"]`,
      clickingMenuItem: true,
    })
  }

  /**
   * Toggles Bold
   */
  public static toggleBold() {
    DocsInteractions.pressKey({
      key: 'b',
      opts: { ctrlKey: true, shiftKey: false, mac: VIM.isMac },
    })
  }

  /**
   * Toggles Italic
   */
  public static toggleItalic() {
    DocsInteractions.pressKey({
      key: 'i',
      opts: { ctrlKey: true, shiftKey: false, mac: VIM.isMac },
    })
  }

  /**
   * Toggles Underline
   */
  public static toggleUnderline() {
    DocsInteractions.pressKey({
      key: 'u',
      opts: { ctrlKey: true, shiftKey: false, mac: VIM.isMac },
    })
  }

  /**
   * Presses on an HTML element.
   * @param selector the selector to press
   * @param clickingMenuItem whether or not the element is a menu item
   * @param repeat the number of times to repeat the action
   */
  public static pressHTMLElement({
    selector,
    element,
    clickingMenuItem = false,
    repeat = 1,
  }: {
    selector?: string
    element?: Element
    clickingMenuItem?: boolean
    repeat?: number
  }) {
    const target = element ?? (selector ? document.querySelector(selector) : null)
    if (!target) return

    const opts = { bubbles: true }

    if (!clickingMenuItem) {
      const mousedown = new MouseEvent('mousedown', opts)
      for (let i = 0; i < repeat; i++) target.dispatchEvent(mousedown)
    }

    const events = {
      mouseenter: new MouseEvent('mouseenter', opts),
      mousedown: new MouseEvent('mousedown', opts),
      mouseup: new MouseEvent('mouseup', opts),
      click: new MouseEvent('click', opts),
      mouseleave: new MouseEvent('mouseleave', opts),
    }

    for (let i = 0; i < repeat; i++) {
      target.dispatchEvent(events.mouseenter)
      target.dispatchEvent(events.mousedown)
      target.dispatchEvent(events.mouseup)
      target.dispatchEvent(events.click)
      target.dispatchEvent(events.mouseleave)
    }
  }

  /**
   * Opens the color menu
   */
  private static _openColorMenu(): void {
    DocsInteractions.pressHTMLElement({ selector: '#textColorButton' })
  }

  /**
   * Opens the highlights menu
   */
  private static _openHighlightMenu(): void {
    DocsInteractions.pressHTMLElement({ selector: '#bgColorButton' })
  }

  /** Generated menu IDs change between Docs sessions; icons identify the action. */
  private static _pressEditMenuItem(action: 'undo' | 'content-copy') {
    DocsInteractions._openEditMenu()
    const icons = document.querySelectorAll(`.goog-menu .docs-icon-editors-ia-${action}`)
    for (const icon of icons) {
      const item = icon.closest('[role="menuitem"]')
      const menu = item?.closest('[role="menu"]')
      if (!item || !menu) continue
      const style = getComputedStyle(menu)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      if (item.matches('.goog-menuitem-disabled, [aria-disabled="true"], [aria-hidden="true"]')) continue
      DocsInteractions.pressHTMLElement({ element: item, clickingMenuItem: true })
      return
    }
  }

  /**
   * Opens the undo menu
   */
  private static _openEditMenu(): void {
    DocsInteractions.pressHTMLElement({ selector: '#docs-edit-menu' })
  }

  /**
   * Waits for element to exist, then runs callback
   */
  private static _waitForElm({ selector }: { selector: string }): Promise<HTMLElement> {
    return new Promise((resolve) => {
      if (document.querySelector(selector)) return resolve(document.querySelector(selector) as HTMLElement)

      const observer = new MutationObserver(() => {
        if (document.querySelector(selector)) {
          resolve(document.querySelector(selector) as HTMLElement)
          observer.disconnect()
        }
      })

      return observer.observe(document.body, {
        childList: true,
        subtree: true,
      })
    })
  }
}
