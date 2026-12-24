// Trusted synthetic owner. W23 authorized citation replay, W30 SQLite snapshots,
// W12 sensitive text guard. See README.md for AUTH-1, modifications and notices.
import {hash,randomBytes} from 'node:crypto'
import type {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual as same} from 'node:util'
import {openResearch} from '../../packages/research/index.ts'
import {sensitiveText} from '../../packages/memory/indexer.ts'

type Link={source:string,page:number,line:number}
type Row={id:string,label:string,minor:number,unit:string,annotation:string,citation?:Link,sum?:string[]}
export type Draft={title:string,notes:string,rows:Row[]}
type Options={db:DatabaseSync,workspace:string,account:string,owner:string,
  authorize:(subject:string,action:'view'|'edit')=>boolean,generation:()=>number,
  source?:(subject:string,id:string)=>ReturnType<Parameters<typeof openResearch>[0]['source']>}
const digest=(text:string)=>hash('sha256',text)
function check(value:unknown):asserts value{if(!value)throw Error('Artifact unavailable')}
const valid=(id:string)=>typeof id==='string'&&/^[\w-]{1,100}$/.test(id)
const positive=(n:number)=>Number.isSafeInteger(n)&&n>0
const exact=(obj:object,fields:string[])=>obj&&Object.getPrototypeOf(obj)===Object.prototype&&
  Object.keys(obj).every(k=>fields.includes(k))
// C23 high-confidence drops. Reject the whole submission before persistence.
function text(s:string,max:number){
  check(typeof s==='string'&&s.length<=max&&!/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069\ufffe\uffff]/u.test(s)&&
    !sensitiveText(s)&&!/:\/\/[^/\s]+@/.test(s))
}
type Task={id:string,depends?:string[],completed?:boolean}
// Native linked fields only. Dependency information cannot schedule actions.
export function impact(rows:Task[],changed:string){
  check(Array.isArray(rows)&&rows.length<=256)
  const edges=new Map<string,string[]>()
  for(const row of rows){
    check(exact(row,['id','depends','completed'])&&valid(row.id)&&!edges.has(row.id)&&
      (row.completed===undefined||typeof row.completed==='boolean'))
    edges.set(row.id,[])
  }
  for(const {id,depends=[],completed} of rows){
    check(Array.isArray(depends)&&depends.length<=rows.length&&new Set(depends).size===depends.length)
    for(const source of depends){
      check(edges.has(source))
      if(!completed)edges.get(source)!.push(id)
    }
  }
  check(edges.has(changed))
  const seen=new Set<string>(),stack=new Set<string>()
  let cycle=false
  function visit(id:string){
    if(stack.has(id))cycle=true
    if(seen.has(id))return
    seen.add(id);stack.add(id)
    for(const next of edges.get(id)!)visit(next)
    stack.delete(id)
  }
  visit(changed)
  return {affected:rows.filter(r=>r.id!==changed&&seen.has(r.id)).map(r=>r.id),cycle}
}
function validate(draft:Draft){
  check(exact(draft,['title','notes','rows']))
  text(draft.title,160);text(draft.notes,2048)
  check(draft.title.trim()&&Array.isArray(draft.rows)&&draft.rows.length>0&&draft.rows.length<=64)
  const prior=new Map<string,Row>()
  for(const row of draft.rows){
    check(exact(row,['id','label','minor','unit','annotation','citation','sum'])&&valid(row.id)&&!prior.has(row.id))
    text(row.label,160);text(row.annotation,1024)
    check(row.label.trim()&&Number.isSafeInteger(row.minor)&&Math.abs(row.minor)<1e15&&['SAR','USD','GBP','EUR'].includes(row.unit))
    if('citation' in row){
      const c=row.citation
      check(c&&exact(c,['source','page','line'])&&valid(c.source)&&positive(c.page)&&positive(c.line))
    }
    if('sum' in row){
      const refs=row.sum
      check(!row.citation&&Array.isArray(refs)&&refs.length>0&&refs.length<=prior.size&&new Set(refs).size===refs.length)
      let total=0
      for(const ref of refs){
        const input=prior.get(ref)
        check(input&&input.unit===row.unit)
        total+=input.minor
        check(Number.isSafeInteger(total))
      }
      check(total===row.minor)
    }
    prior.set(row.id,row)
  }
}

// W23 SpreadsheetML and self-contained presentation. Only build references
// from validated prior cell numbers. Never interpret a user-authored formula.
function render({title,notes,rows}:Draft,language:'en'|'ar'){
  check(language==='ar'||language==='en')
  const ar=language==='ar'
  const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const fields=ar?['الخلية','البيان','الوحدة الصغرى','العملة','التعليق','المصدر']:
    ['Cell','Label','Minor units','Currency','Annotation','Source']
  const cell=(s:string)=>'<Cell><Data ss:Type="String">'+escape(s)+'</Data></Cell>'
  const sheet=['<Row>'+fields.map(cell).join('')+'</Row>']
  const table:string[]=[]
  for(const {id,label,minor,unit,annotation,sum,citation:c} of rows){
    const refs=sum?.map(key=>'R'+(2+rows.findIndex(row=>row.id===key))+'C3')
    const formula=refs?' ss:Formula="='+refs.join('+')+'"':''
    const source=c?[c.source,c.page,c.line].join(' / '):sum?.join(' + ')??''
    sheet.push('<Row>'+cell(id)+cell(label)+'<Cell'+formula+'><Data ss:Type="Number">'+minor+
      '</Data></Cell>'+cell(unit)+cell(annotation)+cell(source)+'</Row>')
    const peers=rows.filter(r=>r.unit===unit).map(r=>r.minor)
    const meter='<meter aria-hidden="true" min="'+Math.min(0,...peers)+'" max="'+Math.max(1,...peers)+'" value="'+minor+'"></meter>'
    table.push('<tr><th scope="row">'+escape(id)+'</th><td dir="auto">'+escape(label)+'</td><td>'+minor+' '+meter+
      '</td><td>'+unit+'</td><td dir="auto">'+escape(annotation)+'</td><td>'+escape(source)+'</td></tr>')
  }
  sheet.push('<Row>'+cell(title)+cell(notes)+'</Row>')
  const ns='urn:schemas-microsoft-com:office:spreadsheet'
  const workbook='<?xml version="1.0" encoding="UTF-8"?><Workbook xmlns="'+ns+'" xmlns:ss="'+ns+
    '"><Worksheet ss:Name="Chart"><Table>'+sheet.join('')+'</Table></Worksheet></Workbook>'
  const slides='<!doctype html><html lang="'+language+'" dir="'+(ar?'rtl':'ltr')+'"><meta charset="utf-8"><title>'+
    escape(title)+'</title><style>body{font:1.15rem/1.6 system-ui;max-width:60em;margin:auto;padding:1rem}'+
    'section{overflow:auto}table{border-collapse:collapse}td,th{padding:.6rem;text-align:start;border-bottom:1px solid}'+
    ':focus-visible{outline:3px solid currentColor}</style><main><h1 dir="auto">'+escape(title)+
    '</h1><a href="#notes">'+(ar?'الملاحظات':'Notes')+'</a><section tabindex="0" aria-labelledby="caption"><table>'+
    '<caption id="caption">'+(ar?'مقياس منفصل لكل عملة':'Separate scale per currency')+'</caption><thead><tr>'+
    fields.map(f=>'<th scope="col">'+f+'</th>').join('')+'</tr></thead><tbody>'+table.join('')+
    '</tbody></table></section><p id="notes" tabindex="-1" dir="auto">'+escape(notes)+'</p></main></html>'
  return {workbook,slides,editable:JSON.stringify({title,notes,rows})}
}

export function openArtifacts({db,workspace,account,owner,authorize,generation,source}:Options){
  check([workspace,account,owner].every(valid)&&!db.isTransaction)
  const scope=digest(JSON.stringify([workspace,account,owner]))
  db.exec('CREATE TABLE IF NOT EXISTS artifact_revisions(scope TEXT,id TEXT,revision INTEGER,base INTEGER,conflict INTEGER,body TEXT,digest TEXT,PRIMARY KEY(scope,id,revision)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS artifact_choices(scope TEXT,id TEXT,proposal INTEGER,chosen INTEGER,PRIMARY KEY(scope,id,proposal)) STRICT;'+
    'CREATE TABLE IF NOT EXISTS artifact_links(token TEXT PRIMARY KEY,scope TEXT,id TEXT,revision INTEGER,digest TEXT,subject TEXT,generation INTEGER) STRICT')
  function transaction<T>(fn:(epoch:number)=>T){
    check(!db.isTransaction)
    db.exec('BEGIN IMMEDIATE')
    try{
      const epoch=generation()
      check(Number.isSafeInteger(epoch)&&epoch>=0)
      const result=fn(epoch)
      check(generation()===epoch)
      db.exec('COMMIT')
      return result
    }catch(error){if(db.isTransaction)db.exec('ROLLBACK');throw error}
  }
  function edit(){check(authorize(owner,'edit')===true)}
  function view(subject:string){check(valid(subject)&&subject!==owner&&authorize(subject,'view')===true)}
  // G01/G03 via W23. Persist only the selected cell coordinates and citation
  // IDs. Rebuild from each reader's authorized sources, never a bot transcript.
  function trace(draft:Draft,subject:string){
    validate(draft)
    const rows=draft.rows.filter(r=>r.citation)
    if(!rows.length)return []
    check(source)
    const reader=openResearch({workspace,profile:subject,generation,source:id=>source(subject,id),
      authorize:()=>authorize(subject,subject===owner?'edit':'view')})
    const result=reader.build({question:'Check worksheet cells',targets:rows.map(r=>({claim:r.id,...r.citation!}))})
    check(result.spans.length===rows.length)
    return rows.map((row,i)=>{
      const span=result.spans[i]!
      check(span.claim===row.id&&span.minor===row.minor&&span.unit===row.unit)
      return {id:row.id,citation:span.citation}
    })
  }
  function load(id:string,revision:number,subject=owner,shared=false){
    check(valid(id)&&positive(revision))
    const row=db.prepare('SELECT * FROM artifact_revisions WHERE scope=? AND id=? AND revision=?').get(scope,id,revision)
    check(row&&typeof row.body==='string'&&typeof row.digest==='string'&&(!shared||row.conflict===0)&&
      digest(JSON.stringify([scope,id,revision,row.base,row.conflict,row.body]))===row.digest)
    const {draft,refs}=JSON.parse(row.body) as {draft:Draft,refs:unknown}
    check(same(trace(draft,subject),refs))
    return {id,revision,digest:row.digest,...draft}
  }
  function head(id:string){
    check(valid(id))
    return Number(db.prepare('SELECT max(revision) n FROM artifact_revisions WHERE scope=? AND id=? AND conflict=0').get(scope,id)?.n)
  }
  function append(id:string,base:number,draft:Draft){
    const current=head(id)
    check(base===0||positive(base))
    if(base)check(db.prepare('SELECT 1 FROM artifact_revisions WHERE scope=? AND id=? AND revision=? AND conflict=0').get(scope,id,base))
    const conflict=Number(current!==base)
    const revision=Number(db.prepare('SELECT max(revision) n FROM artifact_revisions WHERE scope=? AND id=?').get(scope,id)?.n)+1
    const body=JSON.stringify({draft,refs:trace(draft,owner)})
    const tag=digest(JSON.stringify([scope,id,revision,base,conflict,body]))
    db.prepare('INSERT INTO artifact_revisions VALUES(?,?,?,?,?,?,?)').run(scope,id,revision,base,conflict,body,tag)
    return {state:conflict?'conflict' as const:'saved' as const,revision,digest:tag}
  }
  function privateOp<T>(fn:()=>T){
    return transaction(()=>{edit();const result=fn();edit();return result})
  }
  function token(url:string){
    check(typeof url==='string'&&/^zebot:\/\/artifact\/[0-9a-f]{64}$/.test(url))
    return digest(url)
  }
  return Object.freeze({
    save(id:string,base:number,draft:Draft){return privateOp(()=>append(id,base,structuredClone(draft)))},
    read(id:string,revision:number){return privateOp(()=>load(id,revision))},
    export(id:string,revision:number,language:'en'|'ar'='en'){
      return privateOp(()=>render(load(id,revision),language))
    },
    history(id:string){
      return privateOp(()=>{
        check(valid(id))
        return db.prepare('SELECT revision,base,digest,conflict FROM artifact_revisions WHERE scope=? AND id=? ORDER BY revision DESC')
          .all(scope,id).map(r=>({revision:Number(r.revision),base:Number(r.base),digest:String(r.digest),conflict:r.conflict===1}))
      })
    },
    diff(id:string,from:number,to:number){
      return privateOp(()=>{
        const a=load(id,from),b=load(id,to)
        const ids=new Set([...a.rows,...b.rows].map(r=>r.id))
        return {title:a.title!==b.title,notes:a.notes!==b.notes,order:!same(a.rows.map(r=>r.id),b.rows.map(r=>r.id)),
          changed:[...ids].filter(key=>!same(a.rows.find(r=>r.id===key),b.rows.find(r=>r.id===key)))}
      })
    },
    resolve(id:string,proposal:number,expectedHead:number,choice:'current'|'proposed'){
      return privateOp(()=>{
        check(positive(expectedHead)&&head(id)===expectedHead&&positive(proposal)&&(choice==='current'||choice==='proposed'))
        check(db.prepare('SELECT 1 FROM artifact_revisions WHERE scope=? AND id=? AND revision=? AND conflict=1').get(scope,id,proposal))
        const {title,notes,rows}=load(id,choice==='current'?expectedHead:proposal)
        const result=append(id,expectedHead,{title,notes,rows})
        db.prepare('INSERT INTO artifact_choices VALUES(?,?,?,?)').run(scope,id,proposal,result.revision)
        return result
      })
    },
    share(id:string,revision:number,subject:string){
      return transaction(epoch=>{
        edit();view(subject)
        const artifact=load(id,revision,owner,true)
        check(same(load(id,revision,subject,true),artifact))
        const url='zebot://artifact/'+randomBytes(32).toString('hex')
        db.prepare('INSERT INTO artifact_links VALUES(?,?,?,?,?,?,?)').run(token(url),scope,id,revision,artifact.digest,subject,epoch)
        edit();view(subject)
        return url
      })
    },
    reopen(url:string,subject:string){
      return transaction(epoch=>{
        view(subject)
        const link=db.prepare('SELECT * FROM artifact_links WHERE token=? AND scope=? AND subject=? AND generation=?')
          .get(token(url),scope,subject,epoch)
        check(link)
        const artifact=load(String(link.id),Number(link.revision),subject,true)
        check(artifact.digest===link.digest)
        view(subject)
        return artifact
      })
    },
    revoke(url:string){
      return privateOp(()=>db.prepare('DELETE FROM artifact_links WHERE scope=? AND token=?').run(scope,token(url)).changes===1)
    },
    rollback(){return privateOp(()=>db.prepare('DELETE FROM artifact_links WHERE scope=?').run(scope).changes)}
  })
}
