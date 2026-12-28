"use client"

import { FolderArrowDownIcon } from "@heroicons/react/24/solid"
import { type Dispatch, type JSX, type SetStateAction, useContext } from "react"
import { AlertContext } from "@/app/components/layout/alertBox"
import type { Alert } from "@/app/lib/types/alert"

export function DownloadBtn({ path }: Readonly<{ path: string }>): JSX.Element {
  const setAlert: Dispatch<SetStateAction<Alert>> = useContext(AlertContext)

  function download(): void {
    const image = document.getElementById(path)
    if (!(image instanceof HTMLImageElement) || !image.getAttribute("src")) {
      setAlert({
        eventType: "error",
        message: "画像がまだ読み込まれていません",
      })
      return
    }
    const link = document.createElement("a")
    link.href = image.src
    link.download = path
    link.click()

    setAlert({ eventType: "success", message: "ダウンロード成功！" })
  }

  return (
    <button
      type="button"
      onClick={download}
      className="[&:not(:hover)]:animate-bounce btn btn-secondary max-w-fit mx-auto"
    >
      <FolderArrowDownIcon className="size-6" />
      ダウンロード
    </button>
  )
}
