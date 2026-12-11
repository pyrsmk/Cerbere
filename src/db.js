import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { config } from './config.js'

pg.types.setTypeParser(pg.types.builtins.INT8, Number)
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number)

const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 4 })

export async function query(text, params) {
  const { rows } = await pool.query(text, params)
  return rows
}

export async function migrate() {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
}
