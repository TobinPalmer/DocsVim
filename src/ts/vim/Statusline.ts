import { VIM } from '../main'
import { ErrorString } from '../types/docTypes'

export default class Statusline {
  private static _instance: Statusline
  private static message = ''
  private static error = ''
  private readonly elem: HTMLDivElement = document.createElement('div')
  private readonly cssElem: HTMLStyleElement = document.createElement('style')
  private readonly css = `
    .statusline {
        position: fixed;
        bottom: 0;
        width: 100%;
        height: 30px;
        display: flex;
        align-items: center;
        z-index: 2147483647;
        background-color: #fafbfe;
        border-top: 1px solid #c7c7c9;

        font-size: 1rem;
        align-items: center;
        padding: 0 20px;
    }
    .statusline .right {
        margin-left: auto;
        margin-right: 2rem;
    }
    .statusline .output {
      color: black;
    }
    .statusline .error {
      background-color: #ff0000;
      color: white;
    }
    .statusline .center {
        margin-left: 1.5rem
    }
    `

  private readonly modeText = document.createTextNode('')
  private readonly errorText = document.createElement('div')
  private readonly outputText = document.createElement('div')
  private readonly commandText = document.createElement('div')
  private readonly motionText = document.createElement('div')

  private constructor() {
    this.elem.classList.add('statusline')
    this.cssElem.textContent = this.css
    this.errorText.className = 'center error'
    this.outputText.className = 'center output'
    this.commandText.className = 'center'
    this.motionText.className = 'right'
    this.elem.append(this.modeText, this.errorText, this.outputText, this.commandText, this.motionText)
    document.body.append(this.elem, this.cssElem)
  }

  public static get Instance() {
    return this._instance || (this._instance = new this())
  }

  public static showMessage(message: string) {
    if (Statusline.error !== '') {
      Statusline.error = ''
    }

    Statusline.message = message
  }

  public static showError(error: ErrorString) {
    Statusline.error = error
  }

  /**
   * Updates the statusline
   */
  public update(): void {
    const values: [Node, string][] = [
      [this.modeText, `-- ${VIM.Vim.mode} --`],
      [this.errorText, Statusline.error],
      [this.outputText, Statusline.error === '' ? Statusline.message : ''],
      [this.commandText, VIM.Motion.commandKeys],
      [this.motionText, VIM.Motion.statusString],
    ]
    for (const [node, text] of values) {
      if (node.textContent !== text) node.textContent = text
    }
  }
}
