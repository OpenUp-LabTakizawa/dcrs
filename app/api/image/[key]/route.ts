import { auth } from "@/app/lib/auth"
import { storageClient } from "@/app/lib/storage"

export async function GET(
  request: Request,
  { params }: Readonly<{ params: Promise<{ key: string }> }>,
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }
  const result = await storageClient.get((await params).key)
  return new Response(result.body, {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Cache-Control": "no-store",
    },
  })
}
