import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { config } from './config.js'

const run = promisify(execFile)
const PROPERTIES = ['Id', 'Description', 'Type', 'ActiveState', 'SubState', 'Result', 'ActiveEnterTimestamp', 'NRestarts', 'MemoryCurrent']

const numberOrNull = (value) => (/^\d+$/.test(value ?? '') ? Number(value) : null)
const dateOf = (stamp) => (Number(stamp?.slice(1)) > 0 ? new Date(Number(stamp.slice(1)) * 1000).toISOString() : null)

export async function services() {
  const units = config.services.map((name) => (name.includes('.') ? name : `${name}.service`))
  const { stdout } = await run('systemctl', ['show', '--timestamp=unix', `--property=${PROPERTIES.join(',')}`, ...units])
  return stdout.trim().split('\n\n').map((block) => {
    const unit = Object.fromEntries(block.split('\n').map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
    return {
      name: unit.Id.replace(/\.service$/, ''),
      description: unit.Description,
      job: unit.Type === 'oneshot',
      state: unit.ActiveState,
      result: unit.Result,
      detail: unit.SubState,
      since: dateOf(unit.ActiveEnterTimestamp),
      restarts: numberOrNull(unit.NRestarts),
      memory: numberOrNull(unit.MemoryCurrent),
    }
  })
}
