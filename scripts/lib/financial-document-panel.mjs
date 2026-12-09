export function FinancialDocumentPanel({documents,spec,busy,failed,status,canRefresh,onRefresh}) {
 const {jsx,jsxs}=react_jsx_runtime,t=workbenchText
 const research=spec.widget==='research-reports'
 const [kind,setKind]=react.useState('all')
 const kinds=['年报','半年报','一季报','三季报']
 if(!documents.length){
  const message=!spec.symbols.length?(spec.linkedSourceId?'等待上游选择有效的A股标的':'在标题栏搜索并选择个股')
   :busy?'正在读取报告…':failed?status:research?'暂无相关研报':'暂无定期财报'
  return jsx(FinancialEmptyState,{message:t(message),busy,onRetry:failed&&canRefresh&&spec.symbols.length?onRefresh:null})
 }
 const published=date=>jsx('time',{dateTime:date,children:date})
 const title=document=>jsx('a',{href:document.url,target:'_blank',rel:'noopener noreferrer',onClick:financialOpenArticle,
  onPointerDown:event=>event.stopPropagation(),'data-ui-preserve':'',children:document.title})
 if(research)return jsx('ol',{className:'ew-document-research',role:'list','aria-label':t('看研报'),children:documents.map(document=>
  jsxs('li',{children:[jsxs('div',{className:'ew-document-byline',children:[
   jsx('span',document.publisher?{'data-ui-preserve':'',children:document.publisher}:{children:t('机构未标注')}),
   published(document.date)
  ]}),title(document)]},document.id))
 })
 const groups=new Map()
 for(const document of documents){
  if(kind!=='all'&&kind!==document.category)continue
  const year=document.title.match(/\b(20\d{2})\s*年/)?.[1]??''
  if(!groups.has(year))groups.set(year,[])
  groups.get(year).push(document)
 }
 return jsxs('section',{className:'ew-document-filings','aria-label':t('看财报'),children:[
  jsxs('label',{className:'ew-document-filter',children:[t('财报类型'),jsx('select',{
   value:kind,onChange:event=>setKind(event.target.value),onPointerDown:event=>event.stopPropagation(),
   children:[jsx('option',{value:'all',children:t('全部财报')},'all'),...kinds.map(value=>
    jsx('option',{value,children:t(value)},value))]
  })]}),
  groups.size?[...groups].sort(([a],[b])=>b.localeCompare(a)).map(([year,rows])=>jsxs('section',{
   className:'ew-document-year',children:[
    jsx('h4',{children:year||t('报告年度未标注')}),
    jsx('ul',{role:'list',children:rows.map(document=>jsxs('li',{children:[
     jsx('span',{className:'ew-document-kind',children:t(document.category)}),title(document),published(document.date)
    ]},document.id))})
   ]
  },year)):jsx(FinancialEmptyState,{message:t('暂无此类财报')})
 ]})
}
