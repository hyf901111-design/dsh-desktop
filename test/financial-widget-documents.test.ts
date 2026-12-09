import { expect, it, vi } from 'vitest'
import { createPublicFinancialWidgetData } from '../src/main/financial/public-widget-data'

it('keeps broker reports and periodic filings in separate caches and accepts only matching source documents', async () => {
 const symbol={code:'601857',market:'SH',name:'中国石油'}
 const report={stockCode:symbol.code,market:'SHANGHAI',infoCode:'AP202611171831781581',
  publishDate:'2026-11-17 00:00:00',title:'经营平稳',orgSName:'中银证券'}
 const filing={codes:[{stock_code:symbol.code,ann_type:'A,SHA'}],columns:[{column_code:'001001001004001'}],
  art_code:'AN202610281831126593',notice_date:'2026-10-29 00:00:00',title_ch:'中国石油2026年第三季度报告'}
 const fetch=vi.fn(async (input:URL|string)=>{
  const url=new URL(input)
  if(url.hostname==='reportapi.eastmoney.com'){
   expect(url.searchParams.get('code')).toBe(symbol.code)
   return Response.json({data:[report,report,{...report,infoCode:'AP202611171831781582',market:'SHENZHEN'}]})
  }
  expect(url.searchParams.get('s_node')).toBe('1')
  return Response.json({success:1,data:{list:[
   filing,
   {...filing,art_code:'AN202610281831126594',title_ch:'中国石油2026年第三季度报告摘要'},
   {...filing,art_code:'AN202610281831126595',columns:[{column_code:'001002002001005'}]},
   {...filing,art_code:'AN202610281831126596',codes:[{stock_code:symbol.code,ann_type:'A,SZA'}]}
  ]}})
 })
 const service=createPublicFinancialWidgetData({identity:()=>'guest',fetch})
 const query={action:'fundamentals',source:'eastmoney',symbols:[symbol]}
 const reports=await service.query({...query,view:'research-reports'})
 const filings=await service.query({...query,view:'financial-filings'})
 expect(reports.documents).toEqual([{id:report.infoCode,title:report.title,publisher:report.orgSName,category:'',date:'2026-11-17',
  url:'https://data.eastmoney.com/report/info/'+report.infoCode+'.html'}])
 expect(filings.documents).toEqual([{id:filing.art_code,title:filing.title_ch,publisher:'',category:'三季报',date:'2026-10-29',
  url:'https://data.eastmoney.com/notices/detail/'+symbol.code+'/'+filing.art_code+'.html'}])
 expect((await service.query({...query,view:'research-reports'})).documents).toEqual(reports.documents)
 expect((await service.query({...query,view:'financial-filings'})).documents).toEqual(filings.documents)
 expect(fetch).toHaveBeenCalledTimes(2)
 await expect(service.query({...query,view:'financial-filings',symbols:[{code:'00700',market:'HK',name:'腾讯'}]})).rejects.toThrow('请求参数无效')
})
