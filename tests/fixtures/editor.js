/** A controlled Docs adapter fixture, not an emulator of Google Docs internals. */
export function installEditor(doc = document) {
  const win = doc.defaultView
  doc.body.innerHTML = `
    <div id="fontSizeSelect"><input value="12"></div>
    <div class="kix-cursor"><div class="kix-cursor-caret" style="border-style:solid"></div><span class="kix-cursor-name"></span></div>
    <div class="kix-cursor"><div class="kix-cursor-caret" style="border-style:solid;border-width:1px"></div><span class="kix-cursor-name">Collaborator</span></div>
    <button id="docs-edit-menu"></button>
    <div class="goog-menu" role="menu">
      <div role="menuitem" id=":7e"><div class="docs-icon-editors-ia-content-copy"></div></div>
      <div role="menuitem" id=":7a"><div class="docs-icon-editors-ia-undo"></div></div>
    </div>
    <iframe class="docs-texteventtarget-iframe"></iframe>`
  const frame = doc.querySelector('iframe')
  const targetDoc = frame.contentDocument
  targetDoc.body.innerHTML = '<textarea contenteditable="true" aria-label="Document" style="width:600px;height:300px"></textarea>'
  const target = targetDoc.querySelector('textarea')
  let clipboard = ''
  const history = []
  const events = []
  const selection = () => ({ start: target.selectionStart, end: target.selectionEnd, direction: target.selectionDirection })
  const replace = text => {
    history.push({ text: target.value, ...selection() })
    target.setRangeText(text, target.selectionStart, target.selectionEnd, 'end')
  }
  const move = (position, shift) => {
    const anchor = target.selectionDirection === 'backward' ? target.selectionEnd : target.selectionStart
    position = Math.max(0, Math.min(target.value.length, position))
    if (!shift) target.setSelectionRange(position, position)
    else target.setSelectionRange(Math.min(anchor, position), Math.max(anchor, position), position < anchor ? 'backward' : 'forward')
  }
  target.addEventListener('keydown', event => {
    if (event.isTrusted || event.fixtureInput) return // Native typing is handled by the actual browser.
    events.push({ key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey })
    let pos = target.selectionDirection === 'backward' ? target.selectionStart : target.selectionEnd
    const text = target.value
    const word = event.altKey || event.ctrlKey
    const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1
    const nextBreak = text.indexOf('\n', pos)
    const lineEnd = nextBreak < 0 ? text.length : nextBreak
    switch (event.key) {
      case 'ArrowLeft':
        if (!event.shiftKey && target.selectionStart !== target.selectionEnd) pos = target.selectionStart
        else if (event.metaKey) pos = lineStart
        else if (word) {
          while (pos > 0 && /\s/.test(text[pos - 1])) pos--
          while (pos > 0 && !/\s/.test(text[pos - 1])) pos--
        } else pos--
        move(pos, event.shiftKey); break
      case 'ArrowRight':
        if (!event.shiftKey && target.selectionStart !== target.selectionEnd) pos = target.selectionEnd
        else if (event.metaKey) pos = lineEnd
        else if (word) {
          while (pos < text.length && /\s/.test(text[pos])) pos++
          while (pos < text.length && !/\s/.test(text[pos])) pos++
        } else pos++
        move(pos, event.shiftKey); break
      case 'Home': move(event.ctrlKey || event.metaKey ? 0 : lineStart, event.shiftKey); break
      case 'End': move(event.ctrlKey || event.metaKey ? text.length : lineEnd, event.shiftKey); break
      case 'ArrowUp': {
        if (event.metaKey) move(0, event.shiftKey)
        else {
          const previousStart = text.lastIndexOf('\n', Math.max(0, lineStart - 2)) + 1
          move(Math.min(Math.max(0, lineStart - 1), previousStart + pos - lineStart), event.shiftKey)
        }
        break
      }
      case 'ArrowDown': {
        if (event.metaKey) move(text.length, event.shiftKey)
        else {
          const nextStart = Math.min(text.length, lineEnd + 1)
          const nextEnd = text.indexOf('\n', nextStart)
          move(Math.min(nextEnd < 0 ? text.length : nextEnd, nextStart + pos - lineStart), event.shiftKey)
        }
        break
      }
      case 'Backspace':
        if (target.selectionStart === target.selectionEnd) target.setSelectionRange(Math.max(0, pos - 1), pos)
        replace(''); break
      case 'Delete':
        if (target.selectionStart === target.selectionEnd) target.setSelectionRange(pos, Math.min(text.length, pos + 1))
        replace(''); break
      case 'Enter': replace('\n'); break
      default: break
    }
    event.preventDefault()
  })
  target.addEventListener('paste', event => {
    replace(event.clipboardData.getData('text/plain'))
    event.preventDefault()
  })
  doc.querySelector('.docs-icon-editors-ia-content-copy').closest('[role="menuitem"]').addEventListener('mousedown', () => { if (target.selectionStart !== target.selectionEnd) clipboard = target.value.slice(target.selectionStart, target.selectionEnd) })
  doc.querySelector('.docs-icon-editors-ia-undo').closest('[role="menuitem"]').addEventListener('mousedown', () => {
    const previous = history.pop()
    if (previous) { target.value = previous.text; target.setSelectionRange(previous.start, previous.end, previous.direction) }
  })
  Object.defineProperty(win.navigator, 'clipboard', { configurable: true, value: {
    readText: async () => clipboard,
    writeText: async text => { clipboard = text },
  } })
  const fixture = {
    target, frame, events,
    reset(text, position = 0) { target.value = text; target.setSelectionRange(position, position); events.length = 0; history.length = 0; target.focus() },
    get text() { return target.value },
    get position() { return target.selectionStart },
    get selected() { return target.value.slice(target.selectionStart, target.selectionEnd) },
    get clipboard() { return clipboard },
    set clipboard(value) { clipboard = value },
  }
  win.editorFixture = fixture
  return fixture
}
