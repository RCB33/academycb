// Render the family route with synthetic links and errors. No database or network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { renderToStaticMarkup } = require('react-dom/server')
const file = 'src/app/portal/(authenticated)/calendario/page.tsx'
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  fileName: file,
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText
let failing,
  rows = []
const supabase = {
  from(table) {
    const result =
      table === failing
        ? { data: null, error: { message: 'private error' } }
        : { data: table === 'guardians' ? { id: 'guardian' } : rows, error: null }
    return {
      select() {
        return this
      },
      eq() {
        return this
      },
      single() {
        return result
      },
      maybeSingle() {
        return result
      },
      then(resolve) {
        resolve(result)
      },
    }
  },
}
const fixtures = {
  '@/lib/i18n/server': { getT: () => (x) => x },
  '@/lib/admin-view': { getPortalViewer: () => ({ user: { id: 'test' }, supabase }) },
  '@/components/portal/portal-page-header': { PortalPageHeader: () => null },
  '@/components/portal/calendar-unavailable': { CalendarUnavailable: () => 'retry' },
  '@/components/ui/monthly-calendar': {},
  '@/lib/portal-calendar-read': {},
}
const mod = {}
new Function('require', 'exports', js)((n) => fixtures[n] || require(n), mod)
;(async () => {
  const render = async () => renderToStaticMarkup(await mod.default())
  assert.match(await render(), /No tienes alumnos vinculados/)
  for (failing of ['guardians', 'child_guardians']) {
    const html = await render()
    assert.doesNotMatch(html, /private error|No tienes alumnos vinculados/, failing)
    assert.match(html, /retry/)
  }
  console.log('PASS family calendar distinguishes empty links from guardian and player lookup failures')
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
