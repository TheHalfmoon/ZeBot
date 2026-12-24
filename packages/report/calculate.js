// Ze Verify. Adapt W06 packages/report/index.ts validate and calculateReport
// (labs/owner-spike/zain.ts calculate, T3-Code-LICENSE.txt there). C08
// routeZeBot at dac15f2df131f5e6c1074fd84d999c76ee749e29 supplies the address
// grammar. D01 covers dependency graphs, not a literal arithmetic evaluator.
// New bounded browser parser. No formulas execute code or resolve references.
;(()=>{
  const units=new Map()
  function define(kind,symbol,factor,aliases=[]){
    for(const key of [symbol,...aliases])units.set(key,{kind,symbol,factor:BigInt(factor)})
  }
  define('length','mm',1,['millimeters'])
  define('length','cm',10,['centimeters'])
  define('length','m',1000,['meter','meters','metre','metres','متر'])
  define('length','km',1000000,['kilometer','kilometers','kilometres','كم'])
  define('mass','mg',1)
  define('mass','g',1000,['gram','grams','غرام'])
  define('mass','kg',1000000,['kilogram','kilograms','كغ'])
  define('volume','mL',1,['ml','milliliters'])
  define('volume','L',1000,['l','liter','liters','litre','litres','لتر'])
  define('time','s',1,['second','seconds','ثانية'])
  define('time','min',60,['minutes','minute','دقيقة'])
  define('time','h',3600,['hour','hours','hr','ساعة'])
  define('count','units',1,['unit','وحدة','وحدات'])
  const currencies=['USD','EUR','GBP','SAR','AED','CAD','AUD','INR','JPY','KWD','QAR','$','€','£','₹']
  for(const code of currencies)define('money',code,1)
  function unsupported(){throw Error('Unsupported expression')}
  const quantity=(n,d=1n,unit='',percent=false)=>({n,d,unit,percent})
  function literal(text){
    const [whole,fraction='']=text.split('.')
    if(whole.length+fraction.length>48)unsupported()
    return quantity(BigInt(whole+fraction),10n**BigInt(fraction.length))
  }
  function decimal({n,d}){
    if(!d)unsupported()
    const sign=(n<0n)!==(d<0n)?'-':''
    if(n<0n)n=-n
    if(d<0n)d=-d
    if(!n)return '0'
    let out=sign+String(n/d)
    n%=d
    if(n)out+='.'
    // Do not certify rounded values or unbounded decimal expansions.
    for(let places=0;n;places++){
      if(places===128)unsupported()
      n*=10n
      out+=String(n/d)
      n%=d
    }
    return out
  }
  function combine(a,op,b){
    if(op==='+'||op==='-'){
      if(a.unit!==b.unit||a.percent!==b.percent)unsupported()
      return quantity(a.n*b.d+(op==='+'?1n:-1n)*b.n*a.d,a.d*b.d,a.unit,a.percent)
    }
    if(op==='*'){
      if(a.unit&&b.unit)unsupported()
      return quantity(a.n*b.n,a.d*b.d,a.unit||b.unit)
    }
    if(!b.n||b.unit&&b.unit!==a.unit)unsupported()
    return quantity(a.n*b.d,a.d*b.n,b.unit?'':a.unit)
  }
  function evaluate(source){
    const tokens=[]
    const pattern=/\s*(\d+(?:\.\d+)?|[A-Za-z]+|[\u0621-\u064a]+|[()+*/%,$€£₹=-])/gy
    while(pattern.lastIndex<source.length){
      const match=pattern.exec(source)
      if(!match||tokens.length>=100)unsupported()
      tokens.push(match[1])
    }
    let i=0,operations=0
    function take(token){
      if(tokens[i]!==token)return false
      i++
      return true
    }
    function number(){
      const value=tokens[i++]
      if(!/^\d/.test(value))unsupported()
      return literal(value)
    }
    function atom(depth){
      if(depth>12)unsupported()
      const negative=take('-')
      let q
      if(take('(')){
        q=sum(depth+1)
        if(!take(')'))unsupported()
      }else{
        const prefix=currencies.includes(tokens[i])?tokens[i++]:''
        q=number()
        const suffix=units.get(tokens[i])
        if(prefix&&suffix)unsupported()
        if(suffix)i++
        q.unit=prefix||suffix?.symbol||''
        if(take('%')){
          if(q.unit)unsupported()
          q.d*=100n
          q.percent=true
        }
      }
      if(negative)q.n=-q.n
      return q
    }
    function product(depth){
      let value=atom(depth)
      while(['*','/'].includes(tokens[i])){
        const op=tokens[i++]
        value=combine(value,op,atom(depth))
        operations++
      }
      return value
    }
    function sum(depth){
      let value=product(depth)
      while(['+','-'].includes(tokens[i])){
        const op=tokens[i++]
        if(['+','-'].includes(tokens[i]))unsupported()
        value=combine(value,op,product(depth))
        operations++
      }
      return value
    }
    function sheet(){
      const fn=tokens[i++].toUpperCase()
      if(!take('('))unsupported()
      const values=[]
      do{
        const negative=take('-'),q=number()
        if(negative)q.n=-q.n
        values.push(q)
      }while(take(','))
      if(!take(')')||values.length<2)unsupported()
      operations++
      if(fn==='MIN'||fn==='MAX')return values.reduce((a,b)=>
        (a.n*b.d>b.n*a.d)===(fn==='MAX')?a:b)
      if(!['SUM','AVERAGE','PRODUCT'].includes(fn))unsupported()
      const total=values.reduce((a,b)=>combine(a,fn==='PRODUCT'?'*':'+',b))
      if(fn==='AVERAGE')total.d*=BigInt(values.length)
      return total
    }
    const formula=take('=')
    let value
    if(tokens[i+1]==='('&&/^[a-z]+$/i.test(tokens[i]))value=sheet()
    else if(tokens[1]==='%'&&['of','OF','Of','من'].includes(tokens[2])){
      if(formula)unsupported()
      const ratio=atom(0)
      i++
      const base=atom(0)
      if(base.percent)unsupported()
      value=combine(ratio,'*',base)
      operations++
    }else value=sum(0)
    const convert=['to','in','إلى','الى'].includes(tokens[i])
    if(convert){
      if(formula)unsupported()
      i++
      const from=units.get(value.unit),to=units.get(tokens[i++])
      if(!from||from.kind==='money'||from.kind!==to?.kind)unsupported()
      value=quantity(value.n*from.factor,value.d*to.factor,to.symbol)
      operations++
    }
    if(!operations||i!==tokens.length||value.percent)unsupported()
    return {value:decimal(value),unit:value.unit,convert}
  }
  const window=globalThis.window||globalThis
  // W06 calculateReport verifies only approved fixtures. For W30 preview
  // reuse its all-or-nothing policy and compare literal CSV rows locally.
  window.zeInvoicePreview=docs=>{
    const parse=({name,text})=>{
      if(!/\.csv$/i.test(name))return null
      const lines=text.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n')
      if(text.length>8192||lines.length<2||lines.length>65||
        lines.shift()!=='invoice,quantity,unit_price,currency,amount')return null
      const rows=[]
      let id,code,total='0'
      for(const line of lines){
        const match=/^([A-Za-z0-9_-]{1,32}),([1-9]\d{0,8}),((?:0|[1-9]\d{0,11})(?:\.\d{1,3})?),([A-Z]{3}),((?:0|[1-9]\d{0,20})(?:\.\d{1,3})?)$/.exec(line)
        if(!match)return null
        const [,invoice,count,price,currency,amount]=match
        if(!currencies.includes(currency)||id&&(id!==invoice||code!==currency))return null
        id=invoice
        code=currency
        const scale=code==='JPY'?0:code==='KWD'?3:2
        if([price,amount].some(v=>(v.split('.')[1]||'').length>scale))return null
        const value=decimal(combine(literal(count),'*',literal(price)))
        total=decimal(combine(literal(total),'+',literal(value)))
        rows.push({line:rows.length+2,count,price,value,amount,conflict:value!==decimal(literal(amount))})
      }
      return {id,code,total,rows}
    }
    const checks=docs.map(parse)
    return checks.map(check=>check&&({...check,conflict:checks.some(other=>
      other?.id===check.id&&(other.code!==check.code||other.total!==check.total))}))
  }
  window.zeCalculate=text=>{
    if(typeof text!=='string'||text.length>512||/[\r\n\u2028\u2029]/.test(text.trim()))return null
    const prefix=/^\s*(?:\/ze(?:bot)?(?=\s|$)|(?:zebot|ze|زي بوت|زيبوت)[،,:])\s*/iu.exec(text)
    let expression=text.slice(prefix?.[0].length??0).trim()
      .replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15))
      .replaceAll('٫','.').replaceAll('٪','%').replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-')
      .replace(/[?؟]$/,'').trim()
    const verb=/^(?:(?:please\s+)?(?:calculate|compute|evaluate|what is|convert)|احسب|كم يساوي|حوّل|حول)(?:\s*:\s*|\s+)/i.exec(expression)
    if(verb)expression=expression.slice(verb[0].length)
    if(!expression||/\b\d{1,4}([-\/])\d{1,2}\1\d{1,4}\b/.test(expression))return null
    if(/^\d{1,4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,4}$|^\d{4}-\d{2}$/.test(expression))return null
    try{
      const {value,unit,convert}=evaluate(expression)
      if(verb&&/convert|حوّل|حول/i.test(verb[0])&&!convert)return null
      return {expression,value,unit}
    }catch{return null}
  }
})()
