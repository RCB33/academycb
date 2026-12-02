import ExcelJS from 'exceljs'

export type ExportPlayer = {
  id: string; name: string; birthDate: string | null; birthYear: number | null
  category: string; club: string; clubCategory: string; division: string; team: string
  position: string; shirtSize: string; sections: string[]
  guardians: { name: string; phone: string; email: string; relationship: string; primary: boolean }[]
}

// Strings stay XLSX strings (including +phone numbers and =formula-like names).
// This also preserves leading zeros without relying on Excel's CSV inference.
export async function playerWorkbook(players: ExportPlayer[], now = new Date()) {
  const book = new ExcelJS.Workbook()
  book.creator = 'Academy Costa Brava'
  book.created = now
  book.subject = 'Jugadores dados de alta; copia descargada, sin sincronización con el portal'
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
  for (const ws of [sheet, tutors]) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, ws.rowCount), column: ws.columnCount } }
    ws.eachRow((row, i) => {
      row.height = i === 1 ? 32 : 30
      row.eachCell({ includeEmpty: true }, cell => {
        cell.font = { name: 'Calibri', size: 11, bold: i === 1, color: { argb: i === 1 ? 'FFFFFFFF' : 'FF17233D' } }
        cell.alignment = { vertical: 'middle', wrapText: true }
        if (i === 1 || i % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: i === 1 ? 'FF17233D' : 'FFF1F5F9' } }
      })
    })
  }
  return book.xlsx.writeBuffer()
}
