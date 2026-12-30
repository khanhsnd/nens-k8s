import { ClipboardGetText } from '@bindings/runtime/runtime'

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

/** Through Wails first: the webview may ask for permission before a page reads the clipboard. */
export async function readText(): Promise<string> {
  try {
    return await ClipboardGetText()
  } catch {
    return navigator.clipboard.readText()
  }
}
