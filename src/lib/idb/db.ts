import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Session } from '../session/types'
import type { Mutation } from './queue'

const DB_NAME = 'wow-timer'
const DB_VERSION = 1

export interface WowTimerDBSchema extends DBSchema {
  sessions: {
    key: string
    value: Session
  }
  mutations: {
    key: string
    value: Mutation
  }
  meta: {
    key: string
    value: string
  }
}

let dbPromise: Promise<IDBPDatabase<WowTimerDBSchema>> | undefined

export function getDb(): Promise<IDBPDatabase<WowTimerDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<WowTimerDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('mutations')) {
          db.createObjectStore('mutations', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta')
        }
      },
    })
  }
  return dbPromise
}

export function resetDbForTests(): void {
  dbPromise = undefined
}