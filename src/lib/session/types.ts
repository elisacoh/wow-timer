export interface Session {
  id: string
  userId: string
  startedAt: string
  endedAt: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  version: number
  needsReview: boolean
}