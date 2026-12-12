import 'dotenv/config'
import { pathToFileURL } from 'node:url'
import pg, { type Pool } from 'pg'

const { Pool: PgPool } = pg

export const ALLOWED_ROLES = ['user', 'staff', 'admin'] as const
export type UserRole = (typeof ALLOWED_ROLES)[number]

export interface UpdatedUserRoleRow {
  id: string
  email: string
  role: UserRole
}

function isAllowedRole(role: string): role is UserRole {
  return (ALLOWED_ROLES as readonly string[]).includes(role)
}

export async function setUserRole(
  pool: Pick<Pool, 'query'>,
  email: string,
  role: string,
): Promise<UpdatedUserRoleRow> {
  const normalizedEmail = email.trim()
  if (!normalizedEmail) {
    throw new Error('Email is required')
  }

  const normalizedRole = role.trim()
  if (!isAllowedRole(normalizedRole)) {
    throw new Error(`Invalid role "${role}". Must be one of: ${ALLOWED_ROLES.join(', ')}`)
  }

  const result = await pool.query<UpdatedUserRoleRow>(
    `UPDATE "user" SET role = $1, "updatedAt" = NOW() WHERE email = $2 RETURNING id, email, role`,
    [normalizedRole, normalizedEmail],
  )

  const updatedUser = result.rows[0]
  if (!updatedUser) {
    throw new Error(`User with email "${normalizedEmail}" not found in better-auth users table`)
  }

  return updatedUser
}

async function main() {
  const email = process.argv[2]
  const role = process.argv[3]

  if (!email || !role) {
    console.error('Usage: npx tsx scripts/set-role.ts <email> <role>')
    console.error(`Roles: ${ALLOWED_ROLES.join(', ')}`)
    process.exit(1)
  }

  if (!isAllowedRole(role.trim())) {
    console.error(`Invalid role. Must be: ${ALLOWED_ROLES.join(', ')}`)
    process.exit(1)
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL environment variable is required')
    process.exit(1)
  }

  const pool = new PgPool({ connectionString: process.env.DATABASE_URL })

  try {
    const updated = await setUserRole(pool, email, role)
    console.log(`✅ User "${updated.email}" role updated to "${updated.role}"`)
  } finally {
    await pool.end()
  }
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  process.argv[1].length > 0 &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isEntrypoint) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
