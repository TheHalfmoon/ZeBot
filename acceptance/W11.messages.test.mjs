import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openRosters} from '../packages/teams/rosters.mjs'
import {openMessages} from '../packages/teams/messages.mjs'

const bots=['a','b','c','d','outside'].map(id=>({id,name:'Same',instructions:'private '+id,
  provider:'ollama',model:'local'}))
const draft={op:'rosterSave',title:'Review',ids:['a','b','c','d'],lead:'b',paused:['d']}
function open(db){
  const roster=openRosters(db)
  const messages=openMessages(db,roster)
  return {roster:cmd=>roster(cmd,bots),run:(cmd,current=bots)=>messages(cmd,current)}
}
function setup(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const {roster,run}=open(db)
  const {id,revision}=roster(draft)
  return {db,roster,run,ref:{id,revision},
    post:(text,recipients)=>run({op:'messagePost',id,revision,text,recipients}),
    context:(recipients,seqs)=>run({op:'messageContext',id,revision,recipients,seqs})}
}

test('W11 selected context must cover contributors and downstream reviewers by ID',t=>{
  const {context,post}=setup(t)
  const first=post('Only A',['a'])
  const second=post('مراجعة مشتركة',['a','b'])
  const third=post('Shared follow-up',['a','b','c'])
  assert.deepEqual(context(['a']),[])
  assert.deepEqual(context(['a'],[first.seq]),[{seq:first.seq,author:'user',text:first.text}])
  assert.deepEqual(context(['a','b'],[third.seq,second.seq]),[second,third].map(({seq,author,text})=>({seq,author,text})))
  for(const targets of [['b'],['a','b'],['a','c'],['c']])
    assert.throws(()=>context(targets,[first.seq,third.seq]),{code:'STALE_TEAM'})
  assert.throws(()=>context(['c'],[second.seq]))
  assert.throws(()=>context(['a'],[third.seq+1]))
})

test('W11 refuses missing, ambiguous, paused or stale audiences and forged authors',t=>{
  const {ref,run,post,context}=setup(t)
  const base={op:'messagePost',...ref,text:'test',recipients:['a']}
  for(const recipients of [undefined,null,[],['a','a'],['d'],['outside'],['Same'],['a','missing'],Array(1)]){
    assert.throws(()=>post('test',recipients))
    assert.throws(()=>context(recipients,[]))
  }
  for(const text of [' ','bad\0text','x'.repeat(4097),'Bearer mock-credential',{},null])
    assert.throws(()=>post(text,['a']))
  for(const patch of [{author:'a'},{task:'broadcast'},{seq:1},{revision:0},{op:'messageSend'}])
    assert.throws(()=>run({...base,...patch}))
  for(const seqs of [null,[0],['1'],[1,1],Array.from({length:17},(_,i)=>i+1)])assert.throws(()=>context(['a'],seqs))
  for(const current of [bots.slice(1),[...bots,bots[0]],[{...bots[0],disabled:true},...bots.slice(1)],
    [{...bots[0],model:'replacement'},...bots.slice(1)]]){
    assert.throws(()=>run(base,current))
    assert.throws(()=>run({op:'messageList',...ref},current))
  }
  assert.deepEqual(run({op:'messageList',...ref}),[])
})

test('W11 history is scoped to roster and revision, and deletion removes all revisions',t=>{
  const {db,roster,run,ref,post}=setup(t)
  const {seq}=post('private',['a'])
  const other=roster(draft)
  const next=roster({...draft,...ref,paused:['a']})
  assert.throws(()=>post('late',['a']))
  assert.throws(()=>run({op:'messageList',...ref}))
  for(const {id,revision} of [other,next]){
    assert.deepEqual(run({op:'messageList',id,revision}),[])
    assert.throws(()=>run({op:'messageContext',id,revision,seqs:[seq],recipients:['b']}))
    run({op:'messagePost',id,revision,recipients:['b'],text:'hello'})
  }
  roster({op:'rosterDelete',id:next.id,revision:next.revision})
  assert.deepEqual(db.prepare('SELECT roster FROM team_messages').all().map(row=>row.roster),[other.id])
})

test('W11 owner history reopens in chronological pages without implicit dispatch',t=>{
  const root=mkdtempSync(join(tmpdir(),'ze-messages-'))
  const file=join(root,'team-jobs.sqlite')
  let db=new DatabaseSync(file)
  t.after(()=>{db.close();rmSync(root,{recursive:true,force:true,maxRetries:4})})
  const {roster,run}=open(db)
  const {id,revision}=roster(draft)
  const rows=Array.from({length:52},(_,i)=>run({op:'messagePost',id,revision,text:String(i),recipients:['a']}))
  db.close()
  db=new DatabaseSync(file)
  const {run:again}=open(db)
  const list={op:'messageList',id,revision}
  const page=again(list)
  assert.deepEqual(page,rows.slice(2))
  assert.deepEqual(again({...list,before:page[0].seq}),rows.slice(0,2))
  assert.throws(()=>again({...list,before:0}))
  assert.deepEqual(again({op:'messageContext',id,revision,recipients:['a']}),[])
})

test('W11 page cursors follow the selected roster revision across gaps and refuse stale membership',t=>{
  const {ref,run,post,roster,context}=setup(t)
  const other=roster({...draft,title:'Separate'})
  const rows=[]
  for(let i=0;i<100;i++){
    rows.push(post('Note '+i,['a']))
    run({op:'messagePost',id:other.id,revision:other.revision,text:'Other',recipients:['b']})
  }
  const base={...ref,op:'messagePage'}
  const latest=run(base)
  assert.deepEqual(latest.rows,rows.slice(50))
  assert.equal(latest.older,rows[50].seq)
  post('New',['a','b'])
  const older=run({...base,before:latest.older})
  assert.deepEqual(older,{rows:rows.slice(0,50),older:null})
  assert.throws(()=>context(['a','b'],[older.rows[0].seq,latest.rows[0].seq]))
  assert.throws(()=>run({...base,before:-1}))
  roster({...draft,...ref,title:'Revised'})
  assert.throws(()=>run({...base,before:latest.older}),{code:'STALE_TEAM'})
})
