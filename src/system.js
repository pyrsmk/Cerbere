import { readFile, statfs } from 'node:fs/promises'
import { cpus, hostname, loadavg, release, uptime } from 'node:os'

let previous

async function cpuTimes() {
  const [, ...fields] = (await readFile('/proc/stat', 'utf8')).split('\n')[0].trim().split(/\s+/)
  const [user, nice, system, idle, iowait, irq, softirq, steal] = fields.map(Number)
  return { total: user + nice + system + idle + iowait + irq + softirq + steal, idle: idle + iowait, iowait }
}

async function memory() {
  const lines = (await readFile('/proc/meminfo', 'utf8')).split('\n').filter(Boolean)
  return Object.fromEntries(lines.map((line) => {
    const [key, value] = line.split(':')
    return [key, parseInt(value, 10) * 1024]
  }))
}

async function network() {
  const lines = (await readFile('/proc/net/dev', 'utf8')).split('\n').slice(2).filter(Boolean)
  return lines.reduce((sum, line) => {
    const [name, data] = line.split(':')
    if (name.trim() === 'lo') return sum
    const fields = data.trim().split(/\s+/).map(Number)
    return { rx: sum.rx + fields[0], tx: sum.tx + fields[8] }
  }, { rx: 0, tx: 0 })
}

export async function sampleSystem() {
  const [cpu, mem, net, disk] = await Promise.all([cpuTimes(), memory(), network(), statfs('/')])
  const at = Date.now()
  const sample = {
    cpu: null,
    iowait: null,
    load: loadavg()[0],
    mem_used: mem.MemTotal - mem.MemAvailable,
    mem_total: mem.MemTotal,
    swap_used: mem.SwapTotal - mem.SwapFree,
    swap_total: mem.SwapTotal,
    disk_used: (disk.blocks - disk.bfree) * disk.bsize,
    disk_total: disk.blocks * disk.bsize,
    rx: null,
    tx: null,
  }
  if (previous) {
    const ticks = cpu.total - previous.cpu.total
    const seconds = (at - previous.at) / 1000
    sample.cpu = 1 - (cpu.idle - previous.cpu.idle) / ticks
    sample.iowait = (cpu.iowait - previous.cpu.iowait) / ticks
    sample.rx = (net.rx - previous.net.rx) / seconds
    sample.tx = (net.tx - previous.net.tx) / seconds
  }
  previous = { at, cpu, net }
  return sample
}

export async function hostInfo() {
  const os = await readFile('/etc/os-release', 'utf8').catch(() => '')
  return {
    name: hostname(),
    os: os.match(/^PRETTY_NAME="?([^"\n]*)"?/m)?.[1] ?? null,
    kernel: release(),
    cpus: cpus().length,
    uptime: uptime(),
  }
}
