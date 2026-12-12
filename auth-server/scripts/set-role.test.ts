import { describe, expect, it, vi } from 'vitest'
import type { Pool, QueryResult, QueryResultRow } from 'pg'
import { ALLOWED_ROLES, setUserRole } from './set-role.js'

function makeQueryResult<T extends QueryResultRow>(rows: T[]): QueryResult<T> {
  return {
    rows,
    rowCount: rows.length,
    command: 'UPDATE',
    oid: 0,
    fields: [],
  }
}

describe('setUserRole', () => {
  it.each(ALLOWED_ROLES)(
    'promotes user to valid role "%s" using parameterized SQL with updatedAt = NOW()',
    async (role) => {
      const query = vi.fn<Pool['query']>().mockResolvedValueOnce(
        makeQueryResult([
          { id: 'usr-1', email: 'admin@somosmerki.app', role },
        ]) as never,
      )
      const pool = { query } as unknown as Pick<Pool, 'query'>

      const updated = await setUserRole(pool, '  admin@somosmerki.app  ', ` ${role} `)

      expect(updated).toEqual({
        id: 'usr-1',
        email: 'admin@somosmerki.app',
        role,
      })
      expect(query).toHaveBeenCalledTimes(1)
      const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]]
      expect(sql).toContain('"updatedAt" = NOW()')
      expect(params).toEqual([role, 'admin@somosmerki.app'])
    },
  )

  it('rejects empty or whitespace-only email without querying DB', async () => {
    const query = vi.fn<Pool['query']>()
    const pool = { query } as unknown as Pick<Pool, 'query'>

    await expect(setUserRole(pool, '   ', 'admin')).rejects.toThrow('Email is required')
    expect(query).not.toHaveBeenCalled()
  })

  it('rejects invalid role without querying DB', async () => {
    const query = vi.fn<Pool['query']>()
    const pool = { query } as unknown as Pick<Pool, 'query'>

    await expect(setUserRole(pool, 'user@somosmerki.app', 'superadmin')).rejects.toThrow(
      /Invalid role "superadmin"/,
    )
    expect(query).not.toHaveBeenCalled()
  })

  it('throws when user is not found in database', async () => {
    const query = vi.fn<Pool['query']>().mockResolvedValueOnce(makeQueryResult([]) as never)
    const pool = { query } as unknown as Pick<Pool, 'query'>

    await expect(setUserRole(pool, 'missing@somosmerki.app', 'staff')).rejects.toThrow(
      'User with email "missing@somosmerki.app" not found',
    )
  })
})
