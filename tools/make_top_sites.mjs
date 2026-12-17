import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'ml/data/raw/tranco.csv')
const destination = resolve(root, 'extension/public/data/top-sites.txt')
const rows = (await readFile(source, 'utf8')).split(/\r?\n/)
const domains = new Set()

for (const row of rows) {
  if (domains.size >= 5000) break
  const [rankText, domainText] = row.split(',', 2)
  const rank = Number(rankText)
  const domain = domainText?.trim().toLowerCase()
  if (!Number.isInteger(rank) || rank < 1 || rank > 5000 || !domain) continue
  domains.add(domain)
}

await writeFile(destination, `# Source: Tranco list; generated once and committed because ml/data/raw may be removed from git.\n${[...domains].join('\n')}\n`, 'utf8')
console.log(`Wrote ${domains.size} unique domains to ${destination}`)
