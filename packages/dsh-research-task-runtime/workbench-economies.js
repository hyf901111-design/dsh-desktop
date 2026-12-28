// Only public economy identifiers, no indicator values or dated observations.
// World Bank Country API, 2026-12-24, region.id !== 'NA' (exclude aggregates).
// https://api.worldbank.org/v2/country?format=json&per_page=400
// The final two characters are the Bank's display code, not always ISO 3166.
const economyCodes = `
 ABWAW AFGAF AGOAO ALBAL ANDAD AREAE ARGAR ARMAM ASMAS ATGAG AUSAU AUTAT AZEAZ BDIBI
 BELBE BENBJ BFABF BGDBD BGRBG BHRBH BHSBS BIHBA BLRBY BLZBZ BMUBM BOLBO BRABR BRBBB
 BRNBN BTNBT BWABW CAFCF CANCA CHECH CHIJG CHLCL CHNCN CIVCI CMRCM CODCD COGCG COLCO
 COMKM CPVCV CRICR CUBCU CUWCW CYMKY CYPCY CZECZ DEUDE DJIDJ DMADM DNKDK DOMDO DZADZ
 ECUEC EGYEG ERIER ESPES ESTEE ETHET FINFI FJIFJ FRAFR FROFO FSMFM GABGA GBRGB GEOGE
 GHAGH GIBGI GINGN GMBGM GNBGW GNQGQ GRCGR GRDGD GRLGL GTMGT GUMGU GUYGY HKGHK HNDHN
 HRVHR HTIHT HUNHU IDNID IMNIM INDIN IRLIE IRNIR IRQIQ ISLIS ISRIL ITAIT JAMJM JORJO
 JPNJP KAZKZ KENKE KGZKG KHMKH KIRKI KNAKN KORKR KWTKW LAOLA LBNLB LBRLR LBYLY LCALC
 LIELI LKALK LSOLS LTULT LUXLU LVALV MACMO MAFMF MARMA MCOMC MDAMD MDGMG MDVMV MEXMX
 MHLMH MKDMK MLIML MLTMT MMRMM MNEME MNGMN MNPMP MOZMZ MRTMR MUSMU MWIMW MYSMY NAMNA
 NCLNC NERNE NGANG NICNI NLDNL NORNO NPLNP NRUNR NZLNZ OMNOM PAKPK PANPA PERPE PHLPH
 PLWPW PNGPG POLPL PRIPR PRKKP PRTPT PRYPY PSEPS PYFPF QATQA ROURO RUSRU RWARW SAUSA
 SDNSD SENSN SGPSG SLBSB SLESL SLVSV SMRSM SOMSO SRBRS SSDSS STPST SURSR SVKSK SVNSI
 SWESE SWZSZ SXMSX SYCSC SYRSY TCATC TCDTD TGOTG THATH TJKTJ TKMTM TLSTL TONTO TTOTT
 TUNTN TURTR TUVTV TZATZ UGAUG UKRUA URYUY USAUS UZBUZ VCTVC VENVE VGBVG VIRVI VNMVN
 VUTVU WSMWS XKXXK YEMYE ZAFZA ZMBZM ZWEZW
`.trim().split(/\s+/u)

const labels = new Map()
const labelers = ['zh-CN','en'].map(loc=>new Intl.DisplayNames([loc],{type:'region',fallback:'none'}))
for (const code of economyCodes) {
 const id=code.slice(0,3)
 labels.set(id,id)
 for(const locale of labelers){
  const label=locale.of(code.slice(3))
  if(label)labels.set(label.normalize('NFKC').toUpperCase(),id)
 }
}
for(const [id,aliases] of [['HKG',['中国香港','香港']],['MAC',['中国澳门','澳门']]]){
 for(const alias of aliases)labels.set(alias,id)
}
// Prefer the longest span, so e.g. South Sudan is never two economies.
// Bare ISO codes must be capitalized (avoid matching words such as "and").
const escape=name=>name.replace(/[.*+?^${}()|[\]\\]/gu,'\\$&')
const names=[...labels.keys()].sort((a,b)=>b.length-a.length)
const token=new RegExp(names.map(name=>/^[A-Z]/u.test(name)?
 '(?<![A-Z0-9])'+escape(name)+'(?![A-Z0-9])':escape(name)).join('|'),'giu')

// Use the same locale as the published series. If the response has a
// different label, the condition will remain unbound rather than move.
export function economyLabel(id){
 const code=economyCodes.find(token=>token.slice(0,3)===id)
 return code && labelers[0].of(code.slice(3))
}

export function namedEconomies(request){
 const text=request.normalize('NFKC')
 const result=new Map()
 for(const match of text.matchAll(token)){
  const key=match[0].toUpperCase()
  const id=labels.get(key)
  if(!id || id===key && (match[0]!==key || id==='AND' || id==='PER'&&/^\s+CAPITA/iu.test(text.slice(match.index+3))))continue
  if(!result.has(id))result.set(id,match[0])
 }
 return [...result.keys()]
}
