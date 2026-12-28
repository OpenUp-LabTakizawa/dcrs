export const maxUploadSize: number = 5 * 1024 * 1024
export const acceptedImages: { name: string; mimeType: string }[] = [
  { name: "AVIF", mimeType: "image/avif" },
  { name: "JPG", mimeType: "image/jpeg" },
  { name: "PNG", mimeType: "image/png" },
  { name: "WEBP", mimeType: "image/webp" },
] as const

export function validateFile(file: Readonly<File>): string {
  if (file.size > maxUploadSize) {
    return `ファイルサイズは最大${maxUploadSize / 1024 / 1024}MBです`
  }
  if (!acceptedImages.some((image) => image.mimeType === file.type)) {
    return "不正なファイル形式です"
  }
  return ""
}
