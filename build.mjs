// import * as esbuild from 'esbuild'
import esbuild from 'esbuild'

import { minifyTemplates, writeFiles } from 'esbuild-minify-templates'
import { copy } from 'esbuild-plugin-copy'
import eslint from 'esbuild-plugin-eslint'

const production = process.argv.includes('--build')
const watch = process.argv.includes('--watch')
const firefox = process.argv.includes('--firefox')
const outdir = firefox ? 'dist/firefox' : 'dist'

const ctx = await esbuild.context({
  banner: { js: '//DocsVim - https://github.com/TobinPalmer/DocsVim' },
  minify: production,
  bundle: true,
  entryPoints: ['./src/ts/main.ts'],
  logLevel: 'info',
  outfile: `${outdir}/main.js`,
  sourcemap: !production,
  treeShaking: true,
  drop: production ? ['debugger', 'console'] : [],
  plugins: [
    eslint({
      fix: false,
    }),
    minifyTemplates(),
    writeFiles(),
    copy({
      resolveFrom: 'cwd',
      assets: { from: [firefox ? './manifest.firefox.json' : './manifest.json'], to: [`./${outdir}/manifest.json`] },
      watch,
    }),
  ],
})

if (watch) {
  await ctx.watch()
} else {
  try {
    await ctx.rebuild()
  } finally {
    await ctx.dispose()
  }
}
