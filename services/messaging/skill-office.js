// Cloud renderers take bounded text only. No model-provided XML, links, paths or code.
import { strToU8, zipSync } from 'fflate/browser'

const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const presentation = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function rels(entries) {
  return '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries.map(([kind, target], i) => `<Relationship Id="rId${i + 1}" Type="${office}/${kind}" Target="${target}"/>`).join('') + '</Relationships>'
}
function pack(files, parts) {
  const overrides = Object.entries(parts).map(([path, kind]) =>
    `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${kind}+xml"/>`).join('')
  files['[Content_Types].xml'] = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides}</Types>`
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, value]) => [path, strToU8(value)])),
    { level: 4, mtime: new Date(2020, 0, 1) })
}

export function reportDocument({ title, sections }) {
  function paragraph(text, size, color, bold = false) {
    return `<w:p><w:pPr>${bold ? '<w:keepNext/>' : ''}<w:spacing w:before="${bold ? 160 : 25}" w:after="55" w:line="310" w:lineRule="auto"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="微软雅黑"/>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr><w:t>${escape(text)}</w:t></w:r></w:p>`
  }
  const body = sections.map(({ heading, points }) => paragraph(heading, 26, '09645C', true) +
    points.map(text => paragraph(text, 22, '223041')).join('')).join('')
  return pack({
    '_rels/.rels': rels([['officeDocument', 'word/document.xml']]),
    'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      ${paragraph('研究简报', 20, '5C6D80', true)}${paragraph(title, 38, '122E4C', true)}${body}
      <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1150" w:right="1200" w:bottom="1150" w:left="1200" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`
  }, { 'word/document.xml': 'wordprocessingml.document.main' })
}

const namespaces = `xmlns:p="${presentation}" xmlns:a="${drawing}" xmlns:r="${office}"`
const tree = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
const colorMap = 'accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"'
function theme() {
  const colors = { dk1: '182531', lt1: 'FFFFFF', dk2: '123953', lt2: 'F0F4F8', accent1: '00558B', accent2: 'B72832',
    accent3: 'D8AA56', accent4: '337A83', accent5: '456AA1', accent6: '707986', hlink: '00558B', folHlink: '673C73' }
  const font = '<a:latin typeface="Arial"/><a:ea typeface="微软雅黑"/><a:cs typeface="Arial"/>'
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
  return `<a:theme xmlns:a="${drawing}" name="EWork"><a:themeElements><a:clrScheme name="EWork">
    ${Object.entries(colors).map(([k,v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join('')}</a:clrScheme>
    <a:fontScheme name="EWork"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme>
    <a:fmtScheme name="EWork"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[12700,25400,38100].map(w => `<a:ln w="${w}">${fill}</a:ln>`).join('')}</a:lnStyleLst>
    <a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`
}

// Positions are in points on a 960 × 540 canvas. Use editable native text shapes.
function box(id, x, y, w, h, text, size, color, bold = false, bg) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x * 12700}" y="${y * 12700}"/><a:ext cx="${w * 12700}" cy="${h * 12700}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${bg ? `<a:solidFill><a:srgbClr val="${bg}"/></a:solidFill>` : '<a:noFill/>'}</p:spPr>
    <p:txBody><a:bodyPr anchor="ctr" lIns="0" rIns="0" tIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>
    <a:p><a:pPr algn="l"/><a:r><a:rPr lang="zh-CN" sz="${size * 100}" b="${Number(bold)}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Arial"/><a:ea typeface="微软雅黑"/></a:rPr><a:t>${escape(text)}</a:t></a:r></a:p></p:txBody></p:sp>`
}
function slide({ heading, points }, i) {
  const shapes = i === 0
    ? box(2, 0, 0, 960, 540, '', 1, 'FFFFFF', false, '103656') + box(3, 60, 127, 72, 5, '', 1, 'FFFFFF', false, 'DFB870') +
      box(4, 60, 146, 840, 130, heading, 38, 'FFFFFF', true) + box(5, 60, 298, 830, 110, points[0], 20, 'D6E7F0')
    : box(2, 52, 26, 855, 64, heading, 28, '103656', true) + box(3, 52, 98, 856, 3, '', 1, 'FFFFFF', false, 'B72832') +
      points.map((point, j) => {
        const h = Math.floor(360 / points.length), y = 110 + j * h
        return box(4 + 2*j, 52, y, 64, h, '0' + (j+1), 24, 'B72832', true) +
          box(5 + 2*j, 124, y, 780, h, point, 19, '223041')
      }).join('') + box(14, 52, 485, 856, 1, '', 1, 'FFFFFF', false, 'AABCCA') + box(15, 860, 490, 50, 30, String(i+1), 13, '516979')
  return `<p:sld ${namespaces}><p:cSld><p:spTree>${tree}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
}

export function presentationDocument({ title, subtitle, sections }) {
  const pages = [{ heading: title, points: [subtitle] }, ...sections]
  const ids = pages.map((_,i) => `<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join('')
  const blank = `<p:cSld><p:spTree>${tree}</p:spTree></p:cSld>`
  const files = {
    '_rels/.rels': rels([['officeDocument', 'ppt/presentation.xml']]),
    'ppt/presentation.xml': `<p:presentation ${namespaces}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels([['slideMaster','slideMasters/slideMaster1.xml'], ...pages.map((_,i) => ['slide', `slides/slide${i+1}.xml`])]),
    'ppt/slideMasters/slideMaster1.xml': `<p:sldMaster ${namespaces}>${blank}<p:clrMap ${colorMap}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels([['slideLayout','../slideLayouts/slideLayout1.xml'],['theme','../theme/theme1.xml']]),
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${namespaces} type="blank">${blank}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': rels([['slideMaster','../slideMasters/slideMaster1.xml']]),
    'ppt/theme/theme1.xml': theme()
  }
  const parts = { 'ppt/presentation.xml': 'presentationml.presentation.main', 'ppt/theme/theme1.xml': 'theme',
    'ppt/slideMasters/slideMaster1.xml': 'presentationml.slideMaster', 'ppt/slideLayouts/slideLayout1.xml': 'presentationml.slideLayout' }
  pages.forEach((page,i) => {
    files[`ppt/slides/slide${i+1}.xml`] = slide(page, i)
    files[`ppt/slides/_rels/slide${i+1}.xml.rels`] = rels([['slideLayout','../slideLayouts/slideLayout1.xml']])
    parts[`ppt/slides/slide${i+1}.xml`] = 'presentationml.slide'
  })
  return pack(files, parts)
}
