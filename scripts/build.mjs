/** Produce Node ESM for the maintained progress plugin; the translation plugin was removed. */
import { build } from 'esbuild'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

for (const name of ['dsh-progress-commentary']) {
  const dir = resolve('packages', name)
  await rm(`${dir}/lib`, { recursive: true, force: true })
  await mkdir(`${dir}/lib`, { recursive: true })
  await build({ entryPoints: [`${dir}/src/index.ts`], outfile: `${dir}/lib/index.js`, bundle: true,
    platform: 'node', target: 'node24', format: 'esm', packages: 'external', sourcemap: true })
  // Preserve source for users; .d.ts emission is intentionally not advertised without a declaration build.
  const manifest = JSON.parse(await readFile(`${dir}/package.json`, 'utf8'))
  if (!manifest.dsh?.bundle?.patch) throw new Error(`Missing DSH bundle manifest: ${name}`)
}
console.log('Built 1 host plugin.')