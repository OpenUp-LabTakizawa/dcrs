import { beforeEach, describe, expect, it, mock } from "bun:test"
import * as fc from "fast-check"
import type { User } from "@/app/lib/schema"
import type { UploadParams } from "@/app/lib/storage"

const mockSession = mock(
  async (_opts: { headers: Headers }) =>
    ({ user: { id: "test" } }) as object | null,
)
mock.module("@/app/lib/auth", () => ({
  auth: { api: { getSession: mockSession } },
}))

const mockFrom = mock()
const mockSelect = mock(() => ({ from: mockFrom }))

const mockUpload = mock(async (_params: UploadParams) => ({
  url: "https://example.com/img.png",
}))
const mockDelete = mock(async (_key: string) => {})
const mockGet = mock()

mock.module("@/app/lib/db", () => ({
  db: {
    select: mockSelect,
    insert: mock(() => ({ values: mock(() => ({ returning: mock() })) })),
  },
}))

mock.module("@/app/lib/storage", () => ({
  storageClient: {
    upload: mockUpload,
    delete: mockDelete,
    get: mockGet,
  },
}))

mock.module("@/app/lib/schema", () => ({
  handicap: {},
}))

// Import the route only after registering its dependency mocks.
const { GET, POST } = await import("@/app/api/users/route")

describe("Users Route Handler", () => {
  describe("GET", () => {
    beforeEach(() => {
      mockSelect.mockClear()
      mockFrom.mockClear()
      mockSession.mockClear()
    })

    it("rejects unauthenticated reads before querying the database", async () => {
      mockSession.mockResolvedValueOnce(null)
      const response = await GET(new Request("http://localhost/api/users"))
      expect(response.status).toBe(401)
      expect(mockSelect).not.toHaveBeenCalled()
    })

    it("should return { getUsers: [] } when DB is empty", async () => {
      mockFrom.mockResolvedValueOnce([])

      const response = await GET(new Request("http://localhost/api/users"))

      expect(response.status).toBe(200)
      const json = await response.json()
      expect(json).toEqual({ getUsers: [] })
      expect(response.headers.get("Cache-Control")).toBe("no-store")
      expect(mockSelect).toHaveBeenCalledTimes(1)
      expect(mockFrom).toHaveBeenCalledTimes(1)
    })

    it("should return all records when DB has multiple entries", async () => {
      const users: User[] = [
        {
          id: 1,
          createdAt: new Date("2024-01-01T00:00:00Z"),
          name: "田中太郎",
          company: "テスト株式会社",
          employeeId: "EMP001",
          telephone: "090-1234-5678",
          email: "tanaka@example.com",
          image: "EMP001.png",
        },
        {
          id: 2,
          createdAt: new Date("2024-01-02T00:00:00Z"),
          name: "佐藤花子",
          company: "サンプル株式会社",
          employeeId: "EMP002",
          telephone: "090-8765-4321",
          email: "sato@example.com",
          image: "EMP002.jpg",
        },
      ]
      mockFrom.mockResolvedValueOnce(users)

      const response = await GET(new Request("http://localhost/api/users"))

      expect(response.status).toBe(200)
      const json = await response.json()
      expect(json.getUsers).toHaveLength(2)
      expect(json.getUsers[0].name).toBe("田中太郎")
      expect(json.getUsers[1].name).toBe("佐藤花子")
      expect(json.getUsers[0].employeeId).toBe("EMP001")
      expect(json.getUsers[1].employeeId).toBe("EMP002")
    })
  })

  describe("POST", () => {
    beforeEach(() => {
      mockUpload.mockClear()
      mockDelete.mockClear()
    })

    it("should return 400 when image field is missing", async () => {
      const formData = new FormData()
      formData.append("name", "テスト太郎")
      const request = new Request("http://localhost/api/users", {
        method: "POST",
        body: formData,
      })

      const response = await POST(request)

      expect(response.status).toBe(400)
      const json = await response.json()
      expect(json.error).toBeDefined()
    })

    it("should return 400 when image field is not a File instance", async () => {
      const formData = new FormData()
      formData.append("image", "not-a-file")
      const request = new Request("http://localhost/api/users", {
        method: "POST",
        body: formData,
      })

      const response = await POST(request)

      expect(response.status).toBe(400)
      const json = await response.json()
      expect(json.error).toBeDefined()
    })

    it("should return 400 when image File has empty name", async () => {
      const file = new File(["dummy"], "", { type: "image/png" })
      const formData = new FormData()
      formData.append("image", file)
      const request = new Request("http://localhost/api/users", {
        method: "POST",
        body: formData,
      })

      const response = await POST(request)

      expect(response.status).toBe(400)
      const json = await response.json()
      expect(json.error).toBeDefined()
    })

    it("rejects a malformed request", async () => {
      const response = await POST(
        new Request("http://localhost/api/users", {
          method: "POST",
          body: "not a form",
        }),
      )
      expect(response.status).toBe(400)
      expect(mockUpload).not.toHaveBeenCalled()
    })

    it("rejects invalid or missing registration data before uploading", async () => {
      for (const image of [
        new File(["x"], "test.svg", { type: "image/svg+xml" }),
        new File([new Uint8Array(5 * 1024 * 1024 + 1)], "test.png", {
          type: "image/png",
        }),
        new File([], "empty.png", { type: "image/png" }),
        new File(["x"], "test.png", { type: "image/png" }),
      ]) {
        const formData = new FormData()
        formData.append("name", "Test")
        formData.append("image", image)
        const response = await POST(
          new Request("http://localhost/api/users", {
            method: "POST",
            body: formData,
          }),
        )
        expect(response.status).toBe(400)
        expect(mockUpload).not.toHaveBeenCalled()
      }
    })

    describe("success flow", () => {
      const mockReturning = mock()
      const mockValues = mock(() => ({ returning: mockReturning }))
      const mockInsert = mock(() => ({ values: mockValues }))

      let db: { insert: typeof mockInsert; select: typeof mockSelect }

      beforeEach(async () => {
        mockUpload.mockClear()
        mockReturning.mockClear()
        mockValues.mockClear()
        mockInsert.mockClear()

        const dbModule = await import("@/app/lib/db")
        db = dbModule.db as unknown as typeof db
        db.insert = mockInsert
      })

      function buildFormData(fields: {
        name: string
        company: string
        employeeId: string
        telephone: string
        email: string
        image: File
      }): FormData {
        const formData = new FormData()
        formData.append("name", fields.name)
        formData.append("company", fields.company)
        formData.append("employeeId", fields.employeeId)
        formData.append("telephone", fields.telephone)
        formData.append("email", fields.email)
        formData.append("agreement", "同意する")
        formData.append("image", fields.image)
        return formData
      }

      it("rejects missing or invalid consent before uploading or inserting", async () => {
        for (const agreements of [
          [],
          [""],
          ["false"],
          ["on"],
          ["同意する", "false"],
        ]) {
          const formData = buildFormData({
            name: "Test",
            company: "Test",
            employeeId: "EMP001",
            telephone: "123",
            email: "test@example.com",
            image: new File(["data"], "photo.png", { type: "image/png" }),
          })
          formData.delete("agreement")
          for (const agreement of agreements) {
            formData.append("agreement", agreement)
          }
          const response = await POST(
            new Request("http://localhost/api/users", {
              method: "POST",
              body: formData,
            }),
          )
          expect(response.status).toBe(400)
          expect(mockUpload).not.toHaveBeenCalled()
          expect(mockInsert).not.toHaveBeenCalled()
        }
      })

      it("should upload, insert into DB, and return inserted user", async () => {
        const insertedUser: User = {
          id: 1,
          createdAt: new Date("2024-01-01T00:00:00Z"),
          name: "田中太郎",
          company: "テスト株式会社",
          employeeId: "EMP001",
          telephone: "090-1234-5678",
          email: "tanaka@example.com",
          image: "EMP001.png",
        }
        mockReturning.mockResolvedValueOnce([insertedUser])

        const formData = buildFormData({
          name: "田中太郎",
          company: "テスト株式会社",
          employeeId: "EMP001",
          telephone: "090-1234-5678",
          email: "tanaka@example.com",
          image: new File(["data"], "photo.png", { type: "image/png" }),
        })
        const request = new Request("http://localhost/api/users", {
          method: "POST",
          body: formData,
        })

        const response = await POST(request)

        expect(response.status).toBe(200)
        const json = await response.json()
        expect(json.insertUser).toHaveLength(1)
        expect(json.insertUser[0].employeeId).toBe("EMP001")
        expect(mockUpload).toHaveBeenCalledTimes(1)
        expect(mockInsert).toHaveBeenCalledTimes(1)
      })

      it("does not delete or insert when a create-only upload fails", async () => {
        mockUpload.mockRejectedValueOnce(new Error("already exists"))
        const formData = buildFormData({
          name: "Test",
          company: "Test",
          employeeId: "EMP001",
          telephone: "123",
          email: "test@example.com",
          image: new File(["data"], "photo.png", { type: "image/png" }),
        })
        const response = await POST(
          new Request("http://localhost/api/users", {
            method: "POST",
            body: formData,
          }),
        )
        expect(response.status).toBe(500)
        expect(mockUpload).toHaveBeenCalledWith(
          expect.objectContaining({ createOnly: true }),
        )
        expect(mockInsert).not.toHaveBeenCalled()
        expect(mockDelete).not.toHaveBeenCalled()
      })

      it("should generate key as 'EMP001.png' for employeeId 'EMP001' and filename 'photo.png'", async () => {
        mockReturning.mockResolvedValueOnce([])

        const formData = buildFormData({
          name: "テスト",
          company: "テスト社",
          employeeId: "EMP001",
          telephone: "000-0000-0000",
          email: "test@example.com",
          image: new File(["data"], "photo.png", { type: "image/png" }),
        })
        const request = new Request("http://localhost/api/users", {
          method: "POST",
          body: formData,
        })

        await POST(request)

        expect(mockUpload).toHaveBeenCalledWith(
          expect.objectContaining({ key: "EMP001.png" }),
        )
      })

      it("should generate key as 'EMP002.jpg' for employeeId 'EMP002' and filename 'image.test.jpg' (uses last extension)", async () => {
        mockReturning.mockResolvedValueOnce([])

        const formData = buildFormData({
          name: "テスト",
          company: "テスト社",
          employeeId: "EMP002",
          telephone: "000-0000-0000",
          email: "test@example.com",
          image: new File(["data"], "image.test.jpg", { type: "image/jpeg" }),
        })
        const request = new Request("http://localhost/api/users", {
          method: "POST",
          body: formData,
        })

        await POST(request)

        expect(mockUpload).toHaveBeenCalledWith(
          expect.objectContaining({ key: "EMP002.jpg" }),
        )
      })

      it("should call storageClient.upload before DB insert", async () => {
        const callOrder: string[] = []
        mockUpload.mockImplementationOnce(async () => {
          callOrder.push("upload")
          return { url: "https://example.com/img.png" }
        })
        mockReturning.mockImplementationOnce(async () => {
          callOrder.push("insert")
          return []
        })

        const formData = buildFormData({
          name: "テスト",
          company: "テスト社",
          employeeId: "EMP003",
          telephone: "000-0000-0000",
          email: "test@example.com",
          image: new File(["data"], "pic.png", { type: "image/png" }),
        })
        const request = new Request("http://localhost/api/users", {
          method: "POST",
          body: formData,
        })

        await POST(request)

        expect(callOrder).toEqual(["upload", "insert"])
      })
    })

    describe("Feature: test-coverage-expansion, Property 1: Key generation format", () => {
      const mockReturning = mock()
      const mockValues = mock(() => ({ returning: mockReturning }))
      const mockInsert = mock(() => ({ values: mockValues }))

      let db: { insert: typeof mockInsert; select: typeof mockSelect }

      beforeEach(async () => {
        mockUpload.mockClear()
        mockReturning.mockClear()
        mockValues.mockClear()
        mockInsert.mockClear()

        const dbModule = await import("@/app/lib/db")
        db = dbModule.db as unknown as typeof db
        db.insert = mockInsert
      })

      /**
       * **Validates: Requirements 3.2, 4.1, 4.2**
       *
       * For any valid employeeId and filename with extension,
       * the key passed to storageClient.upload must be `${employeeId}.${lastExtension}`.
       */
      it("should generate key as employeeId.lastExtension for any employeeId and filename", async () => {
        const extensionArb = fc.stringMatching(/^[a-zA-Z0-9]{1,8}$/)

        const filenameArb = fc
          .tuple(fc.stringMatching(/^[a-zA-Z0-9_-]{1,20}$/), extensionArb)
          .map(([base, ext]) => `${base}.${ext}`)

        const employeeIdArb = fc.stringMatching(/^[a-zA-Z0-9_-]{1,20}$/)

        await fc.assert(
          fc.asyncProperty(
            employeeIdArb,
            filenameArb,
            async (employeeId, filename) => {
              mockUpload.mockClear()
              mockReturning.mockResolvedValueOnce([])

              const formData = new FormData()
              formData.append("name", "テスト")
              formData.append("company", "テスト社")
              formData.append("employeeId", employeeId)
              formData.append("telephone", "000-0000-0000")
              formData.append("email", "test@example.com")
              formData.append("agreement", "同意する")
              formData.append(
                "image",
                new File(["data"], filename, { type: "image/png" }),
              )

              const request = new Request("http://localhost/api/users", {
                method: "POST",
                body: formData,
              })

              await POST(request)

              const expectedExt = filename.split(".").pop() ?? ""
              const expectedKey = `${employeeId}.${expectedExt}`

              expect(mockUpload).toHaveBeenCalledTimes(1)
              const callArgs = mockUpload.mock.calls[0][0] as { key: string }
              const actualKey = callArgs.key

              expect(actualKey).toBe(expectedKey)
              expect(actualKey).toContain(".")
              const lastDotIndex = actualKey.lastIndexOf(".")
              expect(actualKey.substring(0, lastDotIndex)).toBe(employeeId)
              expect(actualKey.substring(lastDotIndex + 1)).toBe(expectedExt)
            },
          ),
          { numRuns: 100 },
        )
      })
    })
  })
})
