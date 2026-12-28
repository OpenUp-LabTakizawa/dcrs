import { afterEach, describe, expect, mock, test } from "bun:test"
import { cleanup, fireEvent, render } from "@testing-library/react"
import { DownloadBtn } from "@/app/components/button/downloadBtn"
import { AlertContext } from "@/app/components/layout/alertBox"

afterEach(cleanup)

describe("DownloadBtn", () => {
  test("downloads the requested image rather than an unrelated preceding image", () => {
    const alert = mock(() => {})
    const clicks: { href: string; name: string }[] = []
    const original = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      clicks.push({ href: this.href, name: this.download })
    }
    try {
      const { getByRole } = render(
        <AlertContext.Provider value={alert}>
          <img src="data:image/png;base64,AA==" alt="other" />
          <img id="target.png" src="data:image/png;base64,AQ==" alt="target" />
          <DownloadBtn path="target.png" />
        </AlertContext.Provider>,
      )
      fireEvent.click(getByRole("button", { name: "ダウンロード" }))
      expect(clicks).toEqual([
        { href: "data:image/png;base64,AQ==", name: "target.png" },
      ])
      expect(alert).toHaveBeenCalledWith({
        eventType: "success",
        message: "ダウンロード成功！",
      })
    } finally {
      HTMLAnchorElement.prototype.click = original
    }
  })

  test("reports a missing preview without starting a download", () => {
    const alert = mock(() => {})
    const original = HTMLAnchorElement.prototype.click
    const click = mock(() => {})
    HTMLAnchorElement.prototype.click = click
    try {
      const { getByRole } = render(
        <AlertContext.Provider value={alert}>
          <DownloadBtn path="pending.png" />
        </AlertContext.Provider>,
      )
      fireEvent.click(getByRole("button", { name: "ダウンロード" }))
      expect(click).not.toHaveBeenCalled()
      expect(alert).toHaveBeenCalledWith({
        eventType: "error",
        message: "画像がまだ読み込まれていません",
      })
    } finally {
      HTMLAnchorElement.prototype.click = original
    }
  })
})
