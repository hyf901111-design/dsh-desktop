// A metric expression can look just like owner/project. Keep URLs,
// literal repository names and standalone names intact. Do not put
// a formula in the network request next to the user's repositories.
const openCount = '(?:开放(?:事)?项|未关闭的?事项)'
const count = '(?:stars?|forks?|星标|'+openCount+')'
// GitHub's open_issues_count includes pull requests. Do not offer
// repository metadata for an issue-only calculation.
export function excludesPullRequests(text){
 return /(?:不(?:包)?含|不包括|不计(?:入)?|不算|除去|去掉|排除|扣除|剔除|忽略)\s*(?:全部|所有(?:的)?)?\s*(?:拉取请求|PRs?|pull requests?)|(?:拉取请求|PRs?|pull requests?)\s*(?:除外|不算|不计入)/iu.test(text)
}
const pair = new RegExp('(?<![\\w./@-])('+count+')\\s*/\\s*('+count+')(?![\\w./-])','giu')
export function separateRepositoryMetrics(text){
 if(!/github/iu.test(text)||!text.includes('/'))return text
 return text.replace(pair,(token,a,b,start)=>{
  const head=text.slice(0,start)
  if(/(?:仓库名|项目名|仓库叫|项目叫)(?:为|是)?\s*$/u.test(head))return token
  const rest=head+' '+text.slice(start+token.length)
  if(!/[\w.-]+\/[\w.-]+/u.test(rest)||
     !/(?:比[率例值]|之比|多少倍|几倍|倍数|百分比|算式|相除|计算|排序|排名|原数|指标|分[母子])/iu.test(rest)&&!/[比按算看]\s*$/u.test(head))return token
  return a+'÷'+b
 })
}

// Project names such as StarDive can contain a metric word. Keep
// paired metric expressions, but mask owner/project before inferring
// which counts should be shown alongside the timestamps.
export function repositoryWords(text){
 return text.replace(/https?:\/\/[^\s，。；、]+|[\w.-]+\/[\w.-]+/giu,
  token=>/^(?:stars?|forks?)\/(?:stars?|forks?)$/iu.test(token)?token:' ')
}

const column=s=>/^fork/iu.test(s)?2:/^(?:开放|未关闭)/u.test(s)?6:1
const metric='('+count+')\\s*(?:数(?:量)?)?'
const per=new RegExp('每\\s*(百|千|万|一百|一千|一万|1|100|1000|10000)\\s*(?:个|次)?\\s*'+metric+
 '\\s*(?:对应|有|能有|相当于|平均有|产生|约有)?\\s*(?:多少|几|的)?\\s*(?:个|次)?\\s*'+metric,'iu')
const fraction=new RegExp(metric+'\\s*(?:与|和|跟|比上|除以|相对(?:于)?|占|[÷/])\\s*'+metric,'giu')
export function repositoryRatio(raw){
 if(typeof raw!=='string'||raw.length>2400||excludesPullRequests(raw))return
 const text=repositoryWords(raw.normalize('NFKC'))
 const scaled=per.exec(text)
 const choices=[]
 for(const hit of scaled?[scaled]:text.matchAll(fraction)){
  const before=text.slice(0,hit.index).split(/[。，,；]/u).at(-1)
  if(/(?:不要|不用|不需|(?<![分区])别|不想|忽略|无需|不看|不算|排除).{0,12}$/u.test(before))continue
  const tail=text.slice(hit.index+hit[0].length).split(/[。，,；]/u)[0].trimStart().slice(0,18)
  // Listing two fields is not enough. In “两项各自的占比” the
  // denominator is the sum across projects for each individual field.
  if(!scaled){
   const literal=/(?:除以|÷|比上)/u.test(hit[0])
   const divided=hit[0].includes('/')&&(/排名|排序|排[序一下名]|高低|从高到低|分[子母]|计算/u.test(text)||/[按算看]\s*$/u.test(before))
   const percent=hit[0].includes('占')&&/^(?:的?百分比|的?比例|多少|几成|的?百分之几|的?比[率重])/u.test(tail)
   if(!literal&&!divided&&!percent&&!/^(?:的|是|约是|约为|为)?\s*(?:百分比|比值|比率|比例|多少倍|几倍|倍数|之比|比重|%)/u.test(tail))continue
  }
  const a=column(hit[scaled?3:1]),b=column(hit[2])
  if(a===b)continue
  const unit=scaled?({百:100,千:1000,万:10000}[scaled[1].replace(/^一/u,'')]??Number(scaled[1])):
   /百分比|比率|比例|占比|%|几成|比重/u.test(tail)||hit[0].includes('占')&&!/倍/u.test(tail)?'%':1
  choices.push('ratio: '+a+'/'+b+' '+unit)
 }
 if(new Set(choices).size===1)return choices[0]
}
