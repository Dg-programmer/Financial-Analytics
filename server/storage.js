import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const issuerLimit = 80
const historyLimit = 250

export async function createStore(directory) {
  await mkdir(directory, { recursive: true })
  const path = join(directory, 'workspace.json')
  let state = { issuers: [], history: [] }
  try {
    const persisted = JSON.parse(await readFile(path, 'utf8'))
    if (!Array.isArray(persisted.issuers) || !Array.isArray(persisted.history)) {
      throw new Error('Expected a workspace with issuers and history arrays.')
    }
    state = persisted
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Cash Flow Lab could not read its workspace file.', { cause: error })
  }
  let pending = Promise.resolve()

  function update(transform) {
    const operation = pending.then(async () => {
      const { next, result } = transform(state)
      const temporary = join(directory, 'workspace-' + randomUUID() + '.tmp')
      try {
        await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' })
        await rename(temporary, path)
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => {})
        throw error
      }
      state = next
      return result
    })
    pending = operation.catch(() => {})
    return operation
  }

  return {
    get issuers() { return state.issuers },
    get history() { return state.history },
    createIssuer(values) {
      return update((current) => {
        if (current.issuers.length >= issuerLimit) throw new RangeError('This workspace supports up to ' + issuerLimit + ' custom companies.')
        const issuer = { ...values, id: randomUUID(), kind: 'custom' }
        return { next: { ...current, issuers: [...current.issuers, issuer] }, result: issuer }
      })
    },
    updateIssuer(id, values) {
      return update((current) => {
        const index = current.issuers.findIndex((issuer) => issuer.id === id)
        if (index === -1) throw new RangeError('Select a custom company to edit.')
        const issuer = { ...values, id, kind: 'custom' }
        const issuers = current.issuers.map((previous, position) => position === index ? issuer : previous)
        return { next: { ...current, issuers }, result: issuer }
      })
    },
    saveScenario(details) {
      return update((current) => {
        const scenario = { id: randomUUID(), createdAt: new Date().toISOString(), ...details }
        return { next: { ...current, history: [scenario, ...current.history].slice(0, historyLimit) }, result: scenario }
      })
    },
  }
}
