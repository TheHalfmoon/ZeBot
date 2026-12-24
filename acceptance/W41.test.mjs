import test from 'node:test'
import assert from 'node:assert/strict'
import {hash,generateKeyPairSync,sign} from 'node:crypto'
import {openBriefing,statement} from '../packages/briefing/index.ts'
import {SimulatedDevices} from '../packages/devices/simulator.ts'
import {voiceSeats} from '../packages/voice/index.ts'
import {localSpeech,reviewStatus,voicePreferences} from '../packages/speech/index.ts'
import {previewTarget} from '../packages/speech/preview.ts'

function fixture(t){
  const frames=[],events=[]
  const grant={generation:1,microphone:'desk',permission:true,muted:false,
    echo:false,wakeOptIn:false,wakeApproved:false}
  const bytes=Buffer.alloc(65539,65)
  const registry=voiceSeats({now:()=>1,permit:()=>grant.permission,microphone:()=>grant.microphone,
    inhibit:id=>events.push('stop '+id),silence:id=>events.push('silence '+id)})
  const seat=registry.open('one')
  const speech=localSpeech(seat,{asset:()=>bytes,pin:hash('sha256',bytes),device:()=>grant,
    frame:sequence=>frames.push(sequence)})
  t.after(()=>speech.unload())
  return {speech,frames,events,grant,bytes,registry,seat}
}
test('AW41 PH02 local asset tail, denied permission, echo and both wake gates block capture',t=>{
  const {speech,frames,events,grant,bytes}=fixture(t)
  for(const patch of [{},{wakeApproved:true},{wakeApproved:false,wakeOptIn:true},
    {wakeApproved:true,echo:true},{echo:false,permission:false}]){
    Object.assign(grant,patch)
    assert.throws(()=>speech.start('wake'))
  }
  grant.permission=true
  bytes[65538]++
  assert.throws(()=>speech.start('press'))
  assert.deepEqual(events,[])
  assert.deepEqual(frames,[])
  bytes[65538]--
  const wake=speech.start('wake')
  wake.sample()
  grant.wakeOptIn=false
  assert.throws(()=>wake.sample())
  assert.equal(wake.signal.aborted,true)
  assert.equal(speech.state().capturing,false)
  assert.deepEqual(frames,[1])
})
test('AW41 PH01–04 mixed correction interrupts playback and supersedes incomplete targets',t=>{
  const {speech,events}=fixture(t)
  const turn=speech.start('press')
  assert.throws(()=>speech.start('press'))
  turn.partial('Ze check phones')
  assert.equal(speech.state().target,null)
  const text='Ze check phones أقصد اللابتوبات'
  assert.deepEqual(turn.finish(text,.93),{kind:'preview',target:'laptops'})
  assert.equal(turn.signal.aborted,true)
  assert.deepEqual(speech.state(),{capturing:false,caption:text,final:true,announcement:'polite',dir:'auto',target:'laptops'})
  const correction=speech.start('press')
  assert.equal(speech.state().target,null)
  assert.throws(()=>turn.finish('Ze check phones',1))
  assert.equal(correction.finish('زي افحص اللابتوبات I mean phones',1).target,'phones')
  assert.equal(speech.start('press').finish('Ze check phones',.79).kind,'clarify')
  assert.equal(speech.state().target,null)
  assert.deepEqual(events,['silence one','silence one','silence one'])
})
test('W41 typed phrases have no Stop or inferred negation and cannot target an unlisted seat',()=>{
  for(const text of ['Ze stop all','زي أوقف الكل','ze check phones not laptops',
    'لا تفحص الجوالات','Ze check phones\n','Ze check phones\u202e','Ze check Lab',null,42])
    assert.equal(previewTarget(text),null)
  assert.equal(previewTarget('Ze check all devices'),'all')
  assert.equal(previewTarget('زي افحص الجوالات'),'phones')
  assert.equal(previewTarget('Ze check laptops أقصد الجوالات'),'phones')
  assert.equal(previewTarget('زي افحص الجوالات I mean laptops'),'laptops')
})
test('AW41 PH09–16 consent, equipment and mute retire live frames and preserve exact captions',t=>{
  const {speech,grant,frames}=fixture(t)
  const texts=['وش عندي بكرة في تقويم العمل','Send Sam SAR 42.50','يا نورة USD ١٢٫٥٠','أرسل Sam ٤٢ ريال']
  for(const text of texts){
    const turn=speech.start('press')
    turn.partial(text)
    assert.equal(speech.state().caption,text)
    turn.finish(text,1)
    assert.equal(speech.state().caption,text)
    assert.equal(speech.state().target,null)
  }
  for(const change of [()=>speech.mute(),()=>grant.permission=false,()=>grant.microphone='headset',
    ()=>grant.generation++,()=>grant.echo=true,()=>grant.muted=true]){
    const turn=speech.start('press')
    for(let i=0;i<128;i++)turn.sample()
    const before=frames.length
    change()
    for(let i=0;i<32;i++)assert.throws(()=>turn.sample())
    assert.equal(frames.length,before)
    assert.equal(speech.state().capturing,false)
    assert.equal(speech.state().caption,'')
    Object.assign(grant,{permission:true,echo:false,muted:false})
    assert.throws(()=>turn.finish('Ze check phones',1))
  }
  const last=speech.start('press')
  speech.unload()
  assert.throws(()=>last.sample())
  assert.throws(()=>speech.start('press'))
  assert.equal(previewTarget('Ze check laptops'),'laptops')
})
test('T03 final desktop correction stops both seats with no automatic handback',t=>{
  const {speech,events,registry}=fixture(t)
  const other=registry.open('two').press()
  const turn=speech.start('press')
  turn.partial('افتحه على اللابتوب')
  assert.equal(speech.state().target,null)
  const result=turn.finish('افتحه على اللابتوب أقصد جهاز المكتب ثم توقف',1)
  assert.equal(result.kind,'stopped')
  assert.equal(result.preview,'desktop')
  assert.equal(other.signal.aborted,true)
  assert.deepEqual(events.slice(-2),['stop one','stop two'])
  assert.throws(()=>speech.start('press'))
})
test('AV3-11 PH14 only the edited voice changes in a bilingual team',t=>{
  const {speech}=fixture(t)
  const prefs=voicePreferences(['one','two'])
  const team=[
    {id:'main',language:'ar',route:{model:'local-a',account:'personal'},memory:{scope:'me',revision:3}},
    {id:'calendar',language:'en',route:{model:'local-b',account:'work'},memory:{scope:'work',revision:7}}
  ]
  const original=structuredClone(team)
  prefs.choose('main','one')
  prefs.choose('calendar','one')
  const initial=team.map(prefs.project)
  assert.deepEqual(initial,original.map(bot=>({...bot,voice:'one'})))
  speech.start('press').finish('وش عندي بكرة في تقويم العمل',1)
  const before=speech.state()
  prefs.choose('main','two')
  assert.equal(prefs.read('main'),'two')
  assert.equal(prefs.read('calendar'),'one')
  const updated=team.map(prefs.project)
  assert.deepEqual(updated,[{...initial[0],voice:'two'},initial[1]])
  assert.equal(updated[0].language,'ar')
  assert.equal(updated[1].language,'en')
  updated[0].route.account='changed'
  updated[1].memory.revision++
  assert.deepEqual(team,original)
  assert.deepEqual(team.map(prefs.project),[{...original[0],voice:'two'},{...original[1],voice:'one'}])
  assert.deepEqual(speech.state(),before)
  assert.throws(()=>prefs.choose('main','unapproved'))
})
test('PD19 target readback and independent W19 status receipt stop on focus change or takeover',t=>{
  const {speech,seat}=fixture(t)
  const devices=new SimulatedDevices()
  t.after(()=>devices.close())
  const approved=devices.register('Lab'),other=devices.register('Lab')
  devices.consent(approved.id,'status',true)
  const target={...approved,category:'laptops'}
  let visible={...target,generation:1}
  const probes=[]
  const observer={prepare(id,operation){
    const probe=devices.prepare(id,operation)
    return ()=>{probes.push({id,operation});return probe()}
  }}
  function review(){
    speech.start('press').finish('Ze check phones أقصد اللابتوبات',.95)
    return reviewStatus(speech,observer,target,()=>visible)
  }
  const first=review()
  assert.deepEqual(first(),{id:approved.id,fingerprint:approved.fingerprint,category:'laptops',operation:'status'})
  assert.throws(first)
  const stale=review()
  visible={...other,category:'laptops',generation:1}
  assert.throws(stale)
  visible={...target,generation:2}
  assert.throws(stale)
  const refocused=review()
  visible.generation+=2
  assert.throws(refocused)
  const corrected=review()
  speech.start('press').finish('Ze check phones',1)
  assert.throws(corrected)
  assert.throws(()=>reviewStatus(speech,observer,target,()=>visible))
  const hidden=review()
  visible=null
  assert.throws(hidden)
  visible={...target,generation:6}
  const held=review()
  seat.hardwareStop()
  assert.throws(held,/Speech unavailable|Voice unavailable/)
  assert.deepEqual(probes,[{id:approved.id,operation:'status'}])
})
test('PD19 a changed focus or substituted peer during a probe suppresses the receipt',t=>{
  const {speech}=fixture(t)
  const devices=new SimulatedDevices()
  t.after(()=>devices.close())
  const phone=devices.register('Lab'),other=devices.register('Lab')
  devices.consent(phone.id,'status',true)
  const approved={...phone,category:'phones'}
  const focus={...approved,generation:1}
  speech.start('press').finish('Ze check phones',1)
  for(const changed of ['focus','peer']){
    const observer={prepare(id,operation){
      const probe=devices.prepare(id,operation)
      return ()=>{
        const result=probe()
        if(changed==='focus')focus.generation++
        return changed==='peer'?other:result
      }
    }}
    const release=reviewStatus(speech,observer,approved,()=>focus)
    assert.throws(release,/Speech unavailable/)
    assert.throws(release)
  }
})
test('T18 only the approved calendar specialist can supply a private Arabic work event',t=>{
  const {speech}=fixture(t)
  const phrase='وش عندي بكرة في تقويم العمل'
  speech.start('press').finish(phrase,.5)
  assert.throws(()=>speech.readback())
  speech.start('press').finish(phrase,.98)
  const read=speech.readback()
  assert.deepEqual(read(),{text:phrase,target:null})
  const now=Date.parse('2026-06-01T08:00Z')
  const keys=generateKeyPairSync('ed25519')
  const scope={workspace:'office',owner:'alice',account:'work',author:'calendar',epoch:1}
  const calendar=openBriefing({...scope,file:':memory:',publicKey:keys.publicKey,zone:'Asia/Riyadh',
    quietStart:0,quietEnd:0,now:()=>now,authorize:s=>s.owner==='alice'&&s.account==='work'&&s.author==='calendar'})
  t.after(()=>calendar.close())
  const feed={...scope,from:now-30000,to:now,sent:now,rescue:now+30000,cursor:1,
    rows:[{kind:'calendar',id:'review',due:now+86400000,title:'مراجعة الميزانية'}]}
  const accept=event=>calendar.accept(event,sign(null,statement(event),keys.privateKey))
  assert.throws(()=>accept({...feed,account:'personal'}))
  assert.throws(()=>accept({...feed,author:'main'}))
  assert.equal(accept(feed),true)
  const ticket=calendar.compose('alice')
  assert.throws(()=>calendar.deliver(ticket,'group','ar'))
  const reply=calendar.deliver(ticket,'alice','ar')
  assert.equal(reply.owner,'alice')
  assert.equal(reply.lines.length,1)
  assert.match(reply.lines[0],/مراجعة الميزانية/)
  speech.start('press')
  assert.throws(read)
})

for(const [words,preview] of [
  ['افتحه على جهاز المكتب أقصد اللابتوب ثم توقف','laptops'],
  ['open it on the laptop I mean the phone then stop','phones'],
  ['افتحه على الجوال أقصد the desktop ثم توقف','desktop']
])test('W41 explicit final correction and interruption · '+preview,t=>{
  const {speech,registry}=fixture(t)
  const sibling=registry.open('other').press()
  const result=speech.start('press').finish(words,1)
  assert.equal(result.kind,'stopped')
  assert.equal(result.preview,preview)
  assert.ok(sibling.signal.aborted)
  assert.equal(speech.state().target,null)
})

test('W41 local measurement · final transcript to corrected preview',async t=>{
  const {speech}=fixture(t)
  const ms=[]
  for(let i=0;i<100;i++){
    const turn=speech.start('press')
    turn.partial('Ze check phones')
    const start=performance.now()
    assert.equal(turn.finish('Ze check phones أقصد اللابتوبات',.93).target,'laptops')
    ms.push(+(performance.now()-start).toFixed(4))
  }
  const sorted=ms.toSorted((a,b)=>a-b)
  t.diagnostic(JSON.stringify({order:'W41',cost:0,p50:sorted[49],p95:sorted[94],ms}))
})
