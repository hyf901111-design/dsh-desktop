import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import {
  address, chartSourceRows, MAX_COLUMNS, parseRange, type Cell, type Sheet, type Workbook, type WorkbookChart
} from '../../shared/spreadsheet/workbook'

const chartNs = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
const drawNs = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const sheetDrawNs = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'
const relNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const pkgRelNs = 'http://schemas.openxmlformats.org/package/2006/relationships'
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const contentType = 'application/vnd.openxmlformats-officedocument.'
const axisIds = '<c:axId val="1"/><c:axId val="2"/>'
const emuPerPixel = 9525

function xml(value: string | number): string {
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function absoluteAddress(row: number, col: number): string {
  return address(row, col).replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2')
}

function dataReference(formula: string, values: (string | number | undefined)[], numeric: boolean): string {
  const prefix = numeric ? 'num' : 'str'
  const points = values.map((value, index) => value === undefined ? ''
    : `<c:pt idx="${index}"><c:v>${xml(value)}</c:v></c:pt>`).join('')
  return `<c:${prefix}Ref><c:f>${xml(formula)}</c:f><c:${prefix}Cache>` +
    (numeric ? '<c:formatCode>General</c:formatCode>' : '') +
    `<c:ptCount val="${values.length}"/>${points}</c:${prefix}Cache></c:${prefix}Ref>`
}

function stringValue(cell?: Cell): string | undefined {
  if (cell?.v == null || cell.v === '') return
  return cell.t === 3 ? (cell.v ? 'TRUE' : 'FALSE') : String(cell.v)
}

function numberValue(cell?: Cell): number | undefined {
  return cell?.t !== 3 && cell?.t !== 4 && typeof cell?.v === 'number' ? cell.v : undefined
}

function richTitle(title?: string): string {
  return title ? '<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r>' +
    `<a:t>${xml(title)}</a:t></a:r></a:p></c:rich></c:tx><c:layout/><c:overlay val="0"/></c:title>` : ''
}

function axis(id: number, position: string, type: 'catAx' | 'valAx', title?: string, gridlines = false): string {
  return `<c:${type}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
    `<c:delete val="0"/><c:axPos val="${position}"/>${gridlines ? '<c:majorGridlines/>' : ''}${richTitle(title)}` +
    `<c:tickLblPos val="nextTo"/><c:crossAx val="${id === 1 ? 2 : 1}"/><c:crosses val="autoZero"/>` +
    (type === 'catAx' ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>'
      : '<c:crossBetween val="between"/>') + `</c:${type}>`
}

function chartPart(chart: WorkbookChart, sheet: Sheet): string {
  const bounds = parseRange(chart.range)
  const headers = chart.headers !== false
  const { byRows, category, series, rows, composition } = chartSourceRows(
    { ...chart, headers }, bounds, (row, col) => sheet.cellData[row]?.[col]
  )
  const start = Number(headers)
  const points = rows.slice(start)
  const sheetPrefix = "'" + sheet.name.replace(/'/g, "''") + "'!"
  const cellAddress = (field: number, point: number) => byRows
    ? absoluteAddress(bounds.r0 + field, bounds.c0 + point)
    : absoluteAddress(bounds.r0 + point, bounds.c0 + field)
  const range = (field: number) => sheetPrefix + cellAddress(field, start) + ':' + cellAddress(field, rows.length - 1)
  const scatter = chart.kind === 'scatter'
  const categories = scatter
    ? dataReference(range(category), points.map(row => numberValue(row[0])), true)
    : dataReference(range(category), points.map(row => stringValue(row[0])), false)
  const rendered = series.map((field, index) => {
    const header = start && stringValue(rows[0]?.[index + 1])
    const name = header ? dataReference(sheetPrefix + cellAddress(field, 0), [header], false)
      : `<c:v>${byRows ? (bounds.r0 + field + 1) + ' 行' : address(0, bounds.c0 + field).slice(0, -1) + ' 列'}</c:v>`
    const values = dataReference(range(field), points.map(row => numberValue(row[index + 1])), true)
    return `<c:ser><c:idx val="${index}"/><c:order val="${index}"/><c:tx>${name}</c:tx>` +
      (scatter ? `<c:xVal>${categories}</c:xVal><c:yVal>${values}</c:yVal>`
        : `<c:cat>${categories}</c:cat><c:val>${values}</c:val>`) + '</c:ser>'
  })
  const dataLabels = chart.labels
    ? '<c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>' +
      '<c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>'
    : ''
  const plot = (type: string, settings: string, data = rendered.join(''), extras = '') =>
    `<c:${type}>${settings}${data}${dataLabels}${extras}${composition ? '' : axisIds}</c:${type}>`
  const grouping = (value: string) => `<c:grouping val="${value}"/>`
  const bars = (data?: string) => {
    const stacked = chart.kind === 'stackedBar'
    const direction = chart.kind === 'horizontal' ? 'bar' : 'col'
    return plot('barChart', `<c:barDir val="${direction}"/>${grouping(stacked ? 'stacked' : 'clustered')}`,
      data, stacked ? '<c:overlap val="100"/>' : '')
  }
  let graph: string
  switch (chart.kind) {
    case 'bar':
    case 'horizontal':
    case 'stackedBar': graph = bars(); break
    case 'combo': graph = bars(rendered[0]!) + (rendered.length > 1
      ? plot('lineChart', grouping('standard'), rendered.slice(1).join('')) : ''); break
    // Legacy DrawingML has no native step chart. Use an editable line on the source range.
    case 'line':
    case 'step': graph = plot('lineChart', grouping('standard')); break
    case 'area': graph = plot('areaChart', grouping('standard')); break
    case 'pie': graph = plot('pieChart', '<c:varyColors val="1"/>'); break
    case 'donut': graph = plot('doughnutChart', '<c:varyColors val="1"/>', undefined, '<c:holeSize val="50"/>'); break
    case 'scatter': graph = plot('scatterChart', '<c:scatterStyle val="marker"/>'); break
  }
  const horizontal = chart.kind === 'horizontal'
  const axes = composition ? '' : axis(1, horizontal ? 'l' : 'b', scatter ? 'valAx' : 'catAx', horizontal ? chart.axisY : chart.axisX) +
    axis(2, horizontal ? 'b' : 'l', 'valAx', horizontal ? chart.axisX : chart.axisY, chart.gridlines !== false)
  return declaration + `<c:chartSpace xmlns:c="${chartNs}" xmlns:a="${drawNs}"><c:chart>` +
    (chart.showTitle === false ? '<c:autoTitleDeleted val="1"/>' : richTitle(chart.title)) +
    `<c:plotArea><c:layout/>${graph}${axes}</c:plotArea>` +
    (chart.legend === false ? '' : '<c:legend><c:legendPos val="b"/><c:layout/><c:overlay val="0"/></c:legend>') +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="${chart.emptyValues === 'zero' ? 'zero' : 'gap'}"/>` +
    '</c:chart></c:chartSpace>'
}

function drawingAnchor(chart: WorkbookChart, sheet: Sheet, index: number): string {
  const bounds = parseRange(chart.range)
  const layout = chart.layout
  function offset(pixels: number, limit: number, size: (i: number) => number): [number, number] {
    let cell = 0
    for (; cell < limit - 1 && pixels >= size(cell); cell++) pixels -= size(cell)
    return [cell, pixels * emuPerPixel]
  }
  const sizeOr = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback
  const defaultWidth = sizeOr(sheet.defaultColumnWidth, 100)
  const defaultHeight = sizeOr(sheet.defaultRowHeight, 30)
  const [col, colOff] = layout ? offset(layout.x, sheet.columnCount, i => sizeOr(sheet.columnData?.[i]?.w, defaultWidth))
    : [Math.min(bounds.c1 + 1, MAX_COLUMNS - 1), (12 + index * 18) * emuPerPixel]
  const [row, rowOff] = layout ? offset(layout.y, sheet.rowCount, i => sizeOr(sheet.rowData?.[i]?.h, defaultHeight))
    : [bounds.r0, (12 + index * 18) * emuPerPixel]
  const id = index + 1
  return '<xdr:oneCellAnchor><xdr:from>' +
    `<xdr:col>${col}</xdr:col><xdr:colOff>${Math.round(colOff)}</xdr:colOff>` +
    `<xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round(rowOff)}</xdr:rowOff></xdr:from>` +
    `<xdr:ext cx="${(layout?.width ?? 400) * emuPerPixel}" cy="${(layout?.height ?? 278) * emuPerPixel}"/>` +
    `<xdr:graphicFrame><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="Chart ${id}"/>` +
    '<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
    `<a:graphic><a:graphicData uri="${chartNs}"><c:chart r:id="rId${id}"/></a:graphicData></a:graphic>` +
    '</xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>'
}

function relationship(id: number, kind: string, target: string): string {
  return `<Relationship Id="rId${id}" Type="${relNs}/${kind}" Target="${target}"/>`
}

function relationships(entries: string): Uint8Array {
  return strToU8(declaration + `<Relationships xmlns="${pkgRelNs}">${entries}</Relationships>`)
}

/** ExcelJS writes the cells. Attach native DrawingML charts to those generated worksheet parts. */
export function attachXlsxCharts(bytes: Buffer, workbook: Workbook): Buffer {
  const workbookCharts = workbook.charts
  if (!workbookCharts?.length) return bytes
  const parts = unzipSync(bytes)
  const overrides: string[] = []
  let chartIndex = 0
  workbook.sheetOrder.forEach((sheetId, index) => {
    const charts = workbookCharts.filter(chart => chart.sheetId === sheetId)
    if (!charts.length) return
    const sheet = workbook.sheets[sheetId]!
    const id = index + 1
    const drawing = `drawing${id}.xml`
    const worksheet = `sheet${id}.xml`
    const worksheetPart = `xl/worksheets/${worksheet}`
    const drawingPart = `xl/drawings/${drawing}`
    const chartRels = charts.map((chart, chartOnSheet) => {
      const name = `chart${++chartIndex}.xml`
      const part = `xl/charts/${name}`
      parts[part] = strToU8(chartPart(chart, sheet))
      overrides.push(`<Override PartName="/${part}" ContentType="${contentType}drawingml.chart+xml"/>`)
      return relationship(chartOnSheet + 1, 'chart', `../charts/${name}`)
    })
    parts[drawingPart] = strToU8(declaration +
      `<xdr:wsDr xmlns:xdr="${sheetDrawNs}" xmlns:a="${drawNs}" xmlns:c="${chartNs}" xmlns:r="${relNs}">` +
      charts.map((chart, chartOnSheet) => drawingAnchor(chart, sheet, chartOnSheet)).join('') + '</xdr:wsDr>')
    parts[`xl/drawings/_rels/${drawing}.rels`] = relationships(chartRels.join(''))
    parts[`xl/worksheets/_rels/${worksheet}.rels`] = relationships(relationship(1, 'drawing', `../drawings/${drawing}`))
    parts[worksheetPart] = strToU8(strFromU8(parts[worksheetPart]!).replace('</worksheet>', '<drawing r:id="rId1"/></worksheet>'))
    overrides.push(`<Override PartName="/${drawingPart}" ContentType="${contentType}drawing+xml"/>`)
  })
  const types = '[Content_Types].xml'
  parts[types] = strToU8(strFromU8(parts[types]!).replace('</Types>', overrides.join('') + '</Types>'))
  return Buffer.from(zipSync(parts))
}
