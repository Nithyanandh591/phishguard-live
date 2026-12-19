import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'ml/data/raw/tranco.csv')
const destination = resolve(root, 'extension/public/data/top-sites.txt')
const excludedDomains = new Set(JSON.parse(await readFile(resolve(root, 'tools/top-sites-exclusions.json'), 'utf8')))
const rows = (await readFile(source, 'utf8')).split(/\r?\n/)
const domains = new Set()
for (const row of rows) {
  const [rankText, domainText] = row.split(',', 2)
  const rank = Number(rankText)
  const domain = domainText?.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
  if (!Number.isInteger(rank) || rank < 1 || !domain) continue
  if (excludedDomains.has(domain)) continue
  domains.add(domain)
}
const selected = [...domains].slice(0, 5000)
await writeFile(destination, `# Source: Tranco list; generated once and committed because ml/data/raw may be removed from git.\n${selected.join('\n')}\n`, 'utf8')
console.log(`Wrote ${selected.length} unique domains to ${destination}`)
