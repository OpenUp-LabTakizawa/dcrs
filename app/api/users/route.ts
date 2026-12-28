import { auth } from "@/app/lib/auth"
import { AGREEMENT } from "@/app/lib/constant"
import { db } from "@/app/lib/db"
import { handicap, type NewUser, type User } from "@/app/lib/schema"
import { storageClient } from "@/app/lib/storage"
import { validateFile } from "@/app/register/image-validation"

export async function GET(request: Request): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }
  const getUsers: User[] = await db.select().from(handicap)
  return Response.json(
    { getUsers },
    { headers: { "Cache-Control": "no-store" } },
  )
}

export async function POST(request: Readonly<Request>): Promise<Response> {
  let body: FormData
  try {
    body = await request.formData()
  } catch {
    return Response.json({ error: "Invalid form data" }, { status: 400 })
  }
  const agreements = body.getAll("agreement")
  if (agreements.length !== 1 || agreements[0] !== AGREEMENT.placeholder) {
    return Response.json({ error: "Consent is required" }, { status: 400 })
  }
  const image = body.get("image")
  if (!(image instanceof File) || !image.name) {
    return Response.json({ error: "Missing or invalid image" }, { status: 400 })
  }
  if (image.size === 0 || validateFile(image)) {
    return Response.json(
      { error: "Invalid image type or size" },
      { status: 400 },
    )
  }

  const name = body.get("name")
  const company = body.get("company")
  const employeeId = body.get("employeeId")
  const telephone = body.get("telephone")
  const email = body.get("email")
  if (
    !isRequiredText(name) ||
    !isRequiredText(company) ||
    !isRequiredText(employeeId) ||
    !isRequiredText(telephone) ||
    !isRequiredText(email)
  ) {
    return Response.json(
      { error: "Missing or invalid registration fields" },
      { status: 400 },
    )
  }

  const key = `${employeeId}.${image.name.split(".").pop()}`

  const arrayBuffer: ArrayBuffer = await image.arrayBuffer()
  const buffer: Buffer = Buffer.from(arrayBuffer)
  try {
    await storageClient.upload({
      key,
      body: buffer,
      contentType: image.type,
      createOnly: true,
    })
  } catch {
    return Response.json({ error: "Image upload failed" }, { status: 500 })
  }

  const newUser: NewUser = {
    name,
    company,
    employeeId,
    telephone,
    email,
    image: key,
  }

  try {
    const insertUser: User[] = await db
      .insert(handicap)
      .values(newUser)
      .returning()
    return Response.json({ insertUser })
  } catch {
    try {
      await storageClient.delete(key)
    } catch {
      // Ignore storage cleanup errors
    }
    return Response.json({ error: "DB insert failed" }, { status: 500 })
  }
}

function isRequiredText(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && value.trim().length > 0
}
