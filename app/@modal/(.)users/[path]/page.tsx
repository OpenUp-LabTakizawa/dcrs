import { type JSX, Suspense } from "react"
import { Modal } from "@/app/@modal/(.)users/[path]/modal"
import { ImagePreview } from "@/app/components/layout/imagePreview"

export default async function ImageModal({
  params,
}: Readonly<{ params: Promise<{ path: string }> }>): Promise<JSX.Element> {
  const path = (await params).path
  return (
    <Modal path={path}>
      <Suspense fallback={<Skelton />}>
        <ImagePreview path={path} />
      </Suspense>
    </Modal>
  )
}

function Skelton(): JSX.Element {
  return (
    <>
      <h1 className="mx-auto">
        <p className="h-6 skeleton w-32" />
      </h1>
      <div className="h-64 skeleton w-full" />
    </>
  )
}
