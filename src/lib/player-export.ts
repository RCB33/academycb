import ExcelJS from 'exceljs'

export type ExportPlayer = {
  id: string; name: string; birthDate: string | null; birthYear: number | null
  category: string; club: string; clubCategory: string; division: string; team: string
  position: string; shirtSize: string; sections: string[]
  guardians: { name: string; phone: string; email: string; relationship: string; primary: boolean }[]
}

export type ExportRequest = {
  id: string; source: string; recordedOrigin: string; name: string; birthDate: string | null
  section: string; activity: string; created: string; status: string
  childId: string | null; linkType: string; guardian: string; phone: string; email: string
  category: string; club: string
}

function madridDate(value: string | Date) {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value))
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value)
  // Excel dates have no timezone: store the displayed Madrid wall-clock time.
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second')))
}

// Strings stay XLSX strings (including +phone numbers and =formula-like names).
// This also preserves leading zeros without relying on Excel's CSV inference.
export async function playerWorkbook(players: ExportPlayer[], now = new Date(), requests?: ExportRequest[]) {
  const book = new ExcelJS.Workbook()
  book.creator = 'Academy Costa Brava'
  book.created = now
  book.subject = 'Jugadores dados de alta; copia descargada, sin sincronización con el portal'
  const summary = book.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 1 }] })
  summary.columns = [{ header: 'Academy Costa Brava · Resumen', width: 42 }, { header: 'Datos de esta descarga', width: 95 }]
  summary.addRows([
    ['Descargado el (hora de Madrid)', madridDate(now)],
    ['Jugadores dados de alta, sin archivar', players.length],
    ['Contactos vinculados a jugadores', players.reduce((n, p) => n + p.guardians.length, 0)],
    ['Con vinculación actual a Academia', players.filter(p => p.sections.includes('Academia')).length],
    ['Con vinculación actual a Campus', players.filter(p => p.sections.includes('Campus')).length],
    ['Con vinculación actual a Torneos', players.filter(p => p.sections.includes('Torneos')).length],
    ['Sin vinculación actual a una sección', players.filter(p => !p.sections.length).length],
    ['Cómo leer las secciones', 'Un jugador puede participar en varias secciones. No sumes sus recuentos como si fueran personas distintas.'],
    ['Datos que faltan', 'Las celdas vacías indican que ese dato no está guardado. No se han inventado fechas, clubes ni contactos.'],
    ['Abrir listado de jugadores', { text: 'Jugadores: una fila por ficha', hyperlink: "#'Jugadores'!A1" }],
    ['Abrir contactos', { text: 'Tutores: todos los contactos de cada jugador', hyperlink: "#'Tutores'!A1" }],
    ['Uso del archivo', 'Puedes ordenar y filtrar las tablas. Esta descarga es una copia: editarla no modifica la web.'],
  ])
  summary.getCell('B2').numFmt = 'dd/mm/yyyy hh:mm'
  if (requests) {
    summary.addRow(['Solicitudes registradas en la web', requests.length])
    summary.addRow(['Solicitudes sin vínculo guardado', requests.filter(r => !r.childId).length])
    summary.addRow(['Cómo leer las solicitudes', 'Son formularios recibidos, no un recuento de niños ni de plazas confirmadas. Comprueba el estado de cada solicitud.'])
    for (const section of ['Academia', 'Campus', 'Torneos']) {
      const selected = requests.filter(r => r.section === section)
      const statuses = [...new Set(selected.map(r => r.status))].sort((a, b) => a.localeCompare(b, 'es'))
      summary.addRow([`Solicitudes · ${section}`, selected.length])
      for (const status of statuses) summary.addRow([`${section} · ${status}`, selected.filter(r => r.status === status).length])
    }
    summary.addRow(['Abrir solicitudes', { text: 'Solicitudes web: estado y vínculo con la ficha', hyperlink: "#'Solicitudes web'!A1" }])
  }
  const sheet = book.addWorksheet('Jugadores', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] })
  sheet.columns = [
    ['Jugador', 30], ['Fecha de nacimiento', 22], ['Año nacimiento', 18], ['Categoría Academy', 22],
    ['Club', 28], ['Categoría club', 19], ['División club', 23], ['Equipo Academy', 24],
    ['Secciones actuales', 30], ['Academia', 14], ['Campus', 14], ['Torneos', 14],
    ['Posición', 20], ['Talla camiseta', 18], ['Tutor principal / contacto', 30],
    ['Teléfono contacto', 23], ['Email contacto', 36], ['ID jugador', 39],
  ].map(([header, width]) => ({ header: String(header), width: Number(width) }))
  const tutors = book.addWorksheet('Tutores', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] })
  tutors.columns = [
    ['Jugador', 30], ['Tutor', 30], ['Parentesco', 20], ['Contacto principal', 22],
    ['Teléfono', 23], ['Email', 36], ['ID jugador', 39],
  ].map(([header, width]) => ({ header: String(header), width: Number(width) }))
  for (const p of [...players].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id))) {
    const contacts = [...p.guardians].sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name, 'es'))
    const contact = contacts[0]
    sheet.addRow([
      p.name, p.birthDate ? new Date(p.birthDate + 'T00:00:00Z') : null, p.birthYear,
      p.category, p.club, p.clubCategory, p.division, p.team,
      p.sections.join(' · ') || 'Sin vinculación',
      ...['Academia', 'Campus', 'Torneos'].map(s => p.sections.includes(s) ? 'Sí' : 'No'),
      p.position, p.shirtSize, contact?.name || '', contact?.phone || '', contact?.email || '', p.id,
    ])
    for (const g of contacts) tutors.addRow([p.name, g.name, g.relationship, g.primary ? 'Sí' : 'No', g.phone, g.email, p.id])
  }
  sheet.getColumn(2).numFmt = 'dd/mm/yyyy'
  sheet.getColumn(3).numFmt = '0'
  sheet.getColumn(16).numFmt = '@'
  tutors.getColumn(5).numFmt = '@'
  if (requests) {
    book.subject = 'Consolidado de registros disponibles en la web; sin formularios externos'
    sheet.getColumn(19).header = 'Solicitudes vinculadas'; sheet.getColumn(19).width = 25
    sheet.getColumn(20).header = 'Registros vinculados'; sheet.getColumn(20).width = 40
    sheet.eachRow((row, i) => {
      if (i === 1) return
      const linked = requests.filter(r => r.childId === row.getCell(18).value)
      row.getCell(19).value = linked.length
      row.getCell(20).value = [...new Set(linked.map(r => r.source))].join(' · ') || 'Sin solicitud vinculada'
    })
    const inbox = book.addWorksheet('Solicitudes web', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] })
    inbox.columns = [
      ['Jugador solicitado', 30], ['Fecha de nacimiento', 22], ['Sección', 18], ['Actividad solicitada', 38],
      ['Fecha solicitud (Madrid)', 25], ['Estado', 28], ['Registro en la web', 38], ['Origen guardado', 25],
      ['ID jugador vinculado', 39], ['Vínculo con ficha', 36], ['Nombre en ficha actual', 30],
      ['Tutor solicitante', 30], ['Teléfono', 23], ['Email', 36], ['ID solicitud', 39], ['Categoría indicada', 23], ['Club indicado', 28],
    ].map(([header, width]) => ({ header: String(header), width: Number(width) }))
    const playersById = new Map(players.map(p => [p.id, p]))
    for (const r of [...requests].sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))) {
      const linked = r.childId ? playersById.get(r.childId) : undefined
      inbox.addRow([r.name, r.birthDate ? new Date(r.birthDate + 'T00:00:00Z') : null, r.section, r.activity,
        madridDate(r.created), r.status, r.source, r.recordedOrigin,
        r.childId || '', r.childId ? `${r.linkType}${linked ? '' : ' · ficha fuera del listado actual'}` : 'Sin vínculo guardado · revisar',
        linked?.name || '', r.guardian, r.phone, r.email, r.id, r.category, r.club])
    }
    inbox.getColumn(2).numFmt = 'dd/mm/yyyy'; inbox.getColumn(5).numFmt = 'dd/mm/yyyy hh:mm'; inbox.getColumn(13).numFmt = '@'
    const guide = book.addWorksheet('Cómo consolidar')
    guide.columns = [{ header: 'Concepto', width: 38 }, { header: 'Detalle', width: 100 }]
    guide.addRows([
      ['Fecha de descarga (Madrid)', now.toLocaleString('sv-SE', { timeZone: 'Europe/Madrid' })],
      ['Jugadores sin archivar', players.length], ['Solicitudes registradas', requests.length],
      ['Alcance', 'Datos guardados en la web. Los formularios externos anteriores no están incluidos.'],
      ['Origen', 'Identifica el formulario registrado en esta web. No acredita si antes se recogió en un formulario externo.'],
      ['Cruce seguro', 'Usa ID jugador para relacionar solicitudes y fichas. Un niño puede tener varias solicitudes; no sumes las filas de ambas hojas como si fueran niños distintos.'],
      ['Sin vínculo guardado', 'Revisa nombre, nacimiento y contacto con el listado original. No se han unido personas automáticamente por nombre o email.'],
      ['Estado', 'Una solicitud pendiente o anulada no equivale a una plaza confirmada. Tener ficha tampoco confirma la inscripción a cada actividad.'],
      ['Cambios en Excel', 'Esta descarga es una copia. Editarla no modifica el portal.'],
    ])
  }
  for (const ws of book.worksheets) {
    const explanatory = ['Resumen', 'Cómo consolidar'].includes(ws.name)
    ws.properties.defaultRowHeight = 32
    ws.views = [{ state: 'frozen', ySplit: 1, xSplit: explanatory ? 0 : 1, showGridLines: false, zoomScale: 90 }]
    if (!explanatory) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, ws.rowCount), column: ws.columnCount } }
    ws.eachRow((row, i) => {
      let lines = 1
      row.eachCell(cell => {
        if (typeof cell.value === 'string') {
          const width = Math.max(8, (ws.getColumn(cell.col).width || 20) - 3)
          lines = Math.max(lines, ...cell.value.split('\n').map(line => Math.ceil(line.length / width)))
        }
      })
      row.height = Math.max(i === 1 ? 36 : 32, lines * 16 + 12)
      row.eachCell({ includeEmpty: true }, cell => {
        cell.font = { name: 'Calibri', size: 11, bold: i === 1, color: { argb: i === 1 ? 'FFFFFFFF' : 'FF17233D' } }
        cell.alignment = { vertical: 'middle', wrapText: true }
        if (i === 1 || i % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 1 ? 'FF17233D' : 'FFF1F5F9' } }
      })
      if (i > 1 && ws.name === 'Solicitudes web') {
        const status = row.getCell(6)
        const accepted = ['Inscripción aceptada', 'Inscripción confirmada'].includes(String(status.value))
        const closed = ['Descartada', 'Anulada'].includes(String(status.value))
        status.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: accepted ? 'FFDCFCE7' : closed ? 'FFE2E8F0' : 'FFFEF3C7' } }
        status.font = { name: 'Calibri', size: 11, bold: true, color: { argb: accepted ? 'FF166534' : closed ? 'FF475569' : 'FF92400E' } }
      }
    })
  }
  book.views = [{ x: 0, y: 0, width: 1440, height: 900, visibility: 'visible', activeTab: 0, firstSheet: 0 }]
  return book.xlsx.writeBuffer()
}
