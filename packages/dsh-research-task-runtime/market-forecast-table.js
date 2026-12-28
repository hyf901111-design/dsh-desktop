// Keep the original text nodes for numeric sorting, time selection,
// source inspection and copying. A shared year or UTC offset can move
// into the header only when it applies to every row in that column.
export function forecastTableLayout(data,escape){
 const {exploration:q,columns,rows}=data
 if(!q?.locationClock||q.clock!==0||q.labels?.length!==1||!Array.isArray(q.fields)||
    !rows.length||columns.length!==q.fields.length+2||columns.length>5||
    columns[0]!=='预报有效时间（'+q.zone+'）'||columns[1]!=='当地时间（'+q.labels[0]+'）'||
    !q.fields.every((f,i)=>f?.fields?.length===1&&f.fields[0]===i+2&&typeof f.unit==='string'&&
      ['下一小时降水量','气温','风速'].includes(f.name)))return
 const year=new Set(),offset=new Set()
 for(const row of rows){
  if(!/^\d{4}-\d\d-\d\d \d\d:\d\d$/u.test(row[0])||
     !/^\d{4}-\d\d-\d\d \d\d:\d\d UTC(?:[+-]\d\d:\d\d)?$/u.test(row[1]))return
  year.add(row[0].slice(0,4))
  year.add(row[1].slice(0,4))
  offset.add(row[1].slice(17))
 }
 const commonYear=year.size===1,commonZone=offset.size===1
 const displayOffset=rows[0][1].slice(17).replace(/^UTC\+00:00$/u,'UTC').replace(/:00$/u,'').replace(/([+-])0(\d)/u,'$1$2')
 const parts=[
  [q.zone==='北京时间'?'北京':q.zone,commonYear?rows[0][0].slice(0,4):'日期'],
  [q.labels[0],commonZone?displayOffset:'当地时间'],
  ...q.fields.map(f=>f.name==='下一小时降水量'?['下小时','降水 '+f.unit]:[f.name,f.unit])
 ]
 return {
  heading:(label,i)=>'<span class="fc-heading">'+escape(label)+'</span>'+
   '<span class="fc-short" aria-hidden="true" data-top="'+escape(parts[i][0])+'" data-unit="'+escape(parts[i][1])+'"></span>',
  stamp:(value,i)=>{
   const part=(name,text)=>'<span class="fc-'+name+'">'+escape(text)+'</span>'
   const day=(commonYear?part('shared',value.slice(0,5)):'')+escape(value.slice(commonYear?5:0,10))
   return '<span class="fc-stamp" title="'+escape(value)+'"><span class="fc-day">'+day+'</span>'+
    part('time',value.slice(10,16))+(i?part(commonZone?'shared':'offset',value.slice(16)):'')+'</span>'
  }
 }
}

export const FORECAST_TABLE_CSS=`
.fc-short{display:none}
@layer ework-workbench.ework-workbench{
 @media(max-width:780px){
  body table[data-forecast-table] :is(th,td){padding:4px 6px!important}
  body table[data-forecast-table] th{height:auto!important}
  body table[data-forecast-table] th button{line-height:16px!important}
  body table[data-forecast-table] .fc-heading,body table[data-forecast-table] .fc-shared{display:none!important}
  body table[data-forecast-table] .fc-short{display:inline-block!important;vertical-align:middle;line-height:16px;text-align:inherit}
  body table[data-forecast-table] .fc-short::before,body table[data-forecast-table] .fc-short::after{display:block}
  body table[data-forecast-table] .fc-short::before{content:attr(data-top)}
  body table[data-forecast-table] .fc-short::after{content:attr(data-unit);font-weight:400!important;font-size:11px!important;opacity:.8}
  body table[data-forecast-table] th>button[data-column]::after{vertical-align:middle!important;margin-left:2px!important}
  body table[data-forecast-table] th[data-numeric="true"] button{display:inline-flex!important;flex-direction:row-reverse;align-items:center;justify-content:flex-start!important}
  body table[data-forecast-table] th[data-numeric="true"] button[data-column]::after{margin:0 3px 0 0!important}
  body table[data-forecast-table] :is(th,td)[data-numeric="true"]{padding-right:7px!important}
  body table[data-forecast-table] .fc-offset{display:block;font-size:11px;opacity:.8}
 }
 @media(max-width:379px){
  body table[data-forecast-table] :is(th,td){padding:3px 4px!important}
  body table[data-forecast-table] .fc-time{display:block;line-height:16px;font-weight:550}
  body table[data-forecast-table] .fc-day{display:block;font-size:11px;line-height:15px;opacity:.8}
 }
}
`
