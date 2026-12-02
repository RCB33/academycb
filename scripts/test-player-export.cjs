const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const ExcelJS = require('exceljs')
function load(path, mocks = {}) {
  const m = { exports: {} }
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('module', 'exports', 'require', js)(m, m.exports, n => n === 'server-only' ? {} : mocks[n] || require(n))
  return m.exports
}
const { playerWorkbook } = load('src/lib/player-export.ts')
const { adminReadAll } = load('src/lib/admin-read-all.ts')
;(async () => {
  const player = { id: 'p1', name: '=2+2', birthDate: '2016-01-31', birthYear: 2016, category: 'Alevín', club: 'Club Àlex', clubCategory: 'S11', division: 'Preferente', team: '', position: '', shirtSize: '', sections: ['Academia', 'Torneos'], guardians: [
    { name: 'Otro tutor', phone: '0034600000000', email: 'otro@example.invalid', primary: false, relationship: 'Madre' },
    { name: 'Ángela', phone: '+34612345678', email: 'principal@example.invalid', primary: true, relationship: 'Madre' },
    { name: 'Tercer tutor', phone: '000123', email: '', primary: false, relationship: '' },
  ] }
  const bytes = await playerWorkbook([player, { ...player, id: 'p2', name: 'Sin fecha', birthDate: null, birthYear: 2015, guardians: [], sections: [] }])
  const book = new ExcelJS.Workbook(); await book.xlsx.load(bytes)
  const sheet = book.getWorksheet('Jugadores'), tutors = book.getWorksheet('Tutores')
  assert.equal(sheet.rowCount, 3); assert.equal(tutors.rowCount, 4)
  assert.equal(sheet.getCell('A2').value, '=2+2'); assert.equal(sheet.getCell('A2').type, ExcelJS.ValueType.String)
  assert.equal(sheet.getCell('B2').value.toISOString(), '2016-01-31T00:00:00.000Z')
  assert.equal(sheet.getCell('B3').value, null); assert.equal(sheet.getCell('C3').value, 2015)
  assert.equal(sheet.getCell('O2').value, 'Ángela'); assert.equal(sheet.getCell('P2').value, '+34612345678')
  assert.equal(tutors.getCell('E3').value, '0034600000000'); assert.equal(tutors.getCell('E4').value, '000123')
  assert.equal(sheet.getCell('I3').value, 'Sin vinculación'); assert.equal(sheet.getCell('L2').value, 'Sí')
  assert.equal(sheet.views[0].ySplit, 1); assert.ok(sheet.autoFilter)
  const empty = new ExcelJS.Workbook(); await empty.xlsx.load(await playerWorkbook([])); assert.equal(empty.getWorksheet('Jugadores').rowCount, 1)
  const request = { id: 'r1', source: 'Formulario de inscripción', recordedOrigin: 'public_enrollment', name: '=2+2', birthDate: '2016-01-31', section: 'Academia', activity: 'Academia 2026', created: '2026-12-01T10:00:00Z', status: 'Inscripción aceptada', childId: 'p1', linkType: 'Vinculado al aceptar', guardian: 'Ángela', phone: '+34612345678', email: 'principal@example.invalid', category: '', club: '' }
  const requests = [request, { ...request, id: 'r2', childId: null, status: 'Pendiente' }, { ...request, id: 'r3', childId: 'archived' }]
  const combined = new ExcelJS.Workbook(); await combined.xlsx.load(await playerWorkbook([player], new Date(), requests))
  const inbox = combined.getWorksheet('Solicitudes web')
  assert.equal(inbox.rowCount, 4); assert.equal(combined.getWorksheet('Jugadores').rowCount, 2)
  assert.equal(combined.getWorksheet('Jugadores').getCell('S2').value, 1)
  assert.match(inbox.getCell('J3').value, /Sin vínculo guardado/)
  assert.equal(inbox.getCell('I3').value, ''); assert.match(inbox.getCell('J4').value, /fuera del listado/)
  assert.equal(inbox.getCell('E2').value.toISOString(), '2026-12-01T11:00:00.000Z')
  assert.equal(inbox.getCell('F3').value, 'Pendiente'); assert.equal(inbox.getCell('M2').value, '+34612345678')
  assert.equal(combined.worksheets.length, 5)
  assert.equal(combined.worksheets[0].name, 'Resumen')
  assert.equal(combined.getWorksheet('Resumen').getCell('B3').value, 1)
  assert.equal(inbox.getCell('F3').fill.fgColor.argb, 'FFFEF3C7')
  const summer = new ExcelJS.Workbook(); await summer.xlsx.load(await playerWorkbook([player], new Date('2026-07-01T10:00:00Z')))
  assert.equal(summer.getWorksheet('Resumen').getCell('B2').value.toISOString(), '2026-07-01T12:00:00.000Z')
  let pages = 0
  const many = await adminReadAll(async (from, to) => { pages++; assert.equal(to - from, 499); return { data: Array.from({ length: Math.min(500, 1001 - from) }, (_, i) => from + i), error: null } })
  assert.equal(many.data.length, 1001); assert.equal(pages, 3)
  await assert.rejects(() => adminReadAll(async () => ({ data: null, error: { message: 'private error' } })))
  let allowed = false, reads = 0, broken = false
  const { GET } = load('src/app/api/admin/players/export/route.ts', {
    '@/lib/auth': { requireAdmin: async () => { if (!allowed) throw Error('denied'); return { supabase: {} } } },
    '@/lib/player-export-data': { getExportPlayers: async () => { reads++; if (broken) throw Error('private data'); return [player] }, getExportRequests: async () => { reads++; return requests } },
    '@/lib/player-export': { playerWorkbook },
  })
  assert.equal((await GET()).status, 403); assert.equal(reads, 0)
  allowed = true
  const response = await GET(); assert.equal(response.status, 200); assert.equal(reads, 1)
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store'); assert.match(response.headers.get('Content-Disposition'), /\.xlsx/)
  const downloaded = new ExcelJS.Workbook(); await downloaded.xlsx.load(Buffer.from(await response.arrayBuffer())); assert.equal(downloaded.getWorksheet('Jugadores').rowCount, 2)
  const consolidated = await GET(new Request('https://example.invalid/api/admin/players/export?include=requests'))
  assert.equal(consolidated.status, 200); assert.match(consolidated.headers.get('Content-Disposition'), /consolidado-web/)
  const full = new ExcelJS.Workbook(); await full.xlsx.load(Buffer.from(await consolidated.arrayBuffer())); assert.equal(full.getWorksheet('Solicitudes web').rowCount, 4)
  allowed = false; const before = reads
  assert.equal((await GET(new Request('https://example.invalid/api/admin/players/export?include=requests'))).status, 403); assert.equal(reads, before)
  allowed = true
  broken = true; const failure = await GET(); assert.equal(failure.status, 500); assert.ok(!(await failure.text()).includes('private data'))
  console.log('PASS: XLSX round trip, dates, Unicode, formula-like strings, leading zeros, all guardians, empty export, >1000 rows, authorization before reads, no cache and failure handling.')
})().catch(error => { console.error(error); process.exitCode = 1 })
