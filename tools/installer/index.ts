// AUTH-1 C14 via apps/owner/consumer.ts. No service, installer or execution capability.
import {DatabaseSync} from 'node:sqlite'
import {statfsSync,statSync,unlinkSync,existsSync} from 'node:fs'
import {randomUUID,type KeyObject} from 'node:crypto'
import {check,inspect,type Release} from './slots.ts'
import {state,migrate,validate,type Marker,type Marks} from './migrate.ts'
export {channel} from './slots.ts'
export {cuts} from './migrate.ts'
export type Environment={path:string,key:KeyObject,now:()=>number,witness:()=>Marks,available?:()=>number}

function locked<T>(env:Environment,body:(db:DatabaseSync)=>T){
  check(existsSync(env.path))
  const db=new DatabaseSync(env.path)
  try{
    db.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; BEGIN EXCLUSIVE; COMMIT')
    return body(db)
  }finally{db.close()}
}
function slot(db:DatabaseSync,id:number):Release {
  return JSON.parse(String(db.prepare('SELECT package FROM slots WHERE id=?').get(id)?.package))
}
function compatible(env:Environment,release:Release,s:ReturnType<typeof validate>){
  const data=inspect(release,env.key,env.now())
  check(data.reader>=Math.max(s.schema,s.minReader)&&data.schema<=s.schema&&
    data.sequence>=s.sequenceFloor&&data.sequence<=s.floor)
  return data
}
export function createFixture(env:Environment,first:Release){
  check(!existsSync(env.path))
  const info=inspect(first,env.key,env.now())
  check(info.schema===1&&info.sequence===1&&info.minReader===1)
  const db=new DatabaseSync(env.path)
  try{
    db.exec(`BEGIN EXCLUSIVE;
      CREATE TABLE owner(id INTEGER PRIMARY KEY,active INTEGER,floor INTEGER,minReader INTEGER,paused INTEGER,
        permits INTEGER,epoch INTEGER,deletion INTEGER,schema INTEGER);
      INSERT INTO owner VALUES(1,1,1,1,0,0,8,19,1);
      CREATE TABLE effect(id TEXT PRIMARY KEY,state TEXT);
      INSERT INTO effect VALUES('uncertain','held'),('confirmed','verified');
      CREATE TABLE slots(id INTEGER PRIMARY KEY, package TEXT);
      CREATE TABLE migrations(version INTEGER PRIMARY KEY,checksum TEXT);`)
    db.prepare('INSERT INTO slots VALUES(1,?)').run(JSON.stringify(first))
    validate(db,env.witness())
    db.exec('COMMIT')
  }finally{db.close()}
}
// Observational fixture only. Never hands out a process or an execution permit.
export function boot(env:Environment){
  try{
    return locked(env,db=>{
      const s=validate(db,env.witness())
      check(s.paused===0)
      const current=compatible(env,slot(db,s.active),s)
      return {writer:current.sequence,schema:s.schema,floor:s.floor}
    })
  }catch{return {writer:null,schema:null,floor:null}}
}
export function activate(env:Environment,input:Release,mark:Marker=()=>{}){
  const next=structuredClone(input)
  locked(env,db=>{
    const info=inspect(next,env.key,env.now())
    const old=state(db)
    check(info.sequence>old.floor&&info.schema>=old.schema&&info.reader>=old.minReader)
    const disk=statfsSync(env.path)
    const available=env.available?.()??disk.bavail*disk.bsize
    check(available>=2*(statSync(env.path).size+Buffer.byteLength(JSON.stringify(next))))
    const target=old.active===1?2:1
    db.exec('UPDATE owner SET paused=1')
    mark('pause')
    // C14 process loss barrier. Never enqueue an unresolved dispatch.
    db.exec("UPDATE effect SET state='held' WHERE state='sent'")
    validate(db,env.witness())
    mark('drain')
    const copy=env.path+'.'+randomUUID()
    try{
      db.prepare('VACUUM INTO ?').run(copy)
      mark('checkpoint')
      const shadow=new DatabaseSync(copy)
      try{migrate(shadow,info.schema,()=>{})}finally{shadow.close()}
      db.exec('BEGIN EXCLUSIVE')
      db.prepare('INSERT OR REPLACE INTO slots VALUES(?,?)').run(target,JSON.stringify(next))
      mark('stage')
      migrate(db,info.schema,mark)
      const reader=new DatabaseSync(copy,{readOnly:true})
      try{
        check(reader.prepare('PRAGMA integrity_check').get()?.integrity_check==='ok')
        const expected=validate(reader,env.witness())
        check(JSON.stringify(expected)===JSON.stringify(validate(db,env.witness())))
      }finally{reader.close()}
      mark('shadow')
      db.prepare('UPDATE owner SET active=?,floor=?,minReader=max(minReader,?)').run(target,info.sequence,info.minReader)
      mark('switch')
      compatible(env,slot(db,target),validate(db,env.witness()))
      db.exec('COMMIT')
      mark('commit')
      compatible(env,slot(db,target),validate(db,env.witness()))
      db.exec('UPDATE owner SET paused=0')
      mark('release')
    }finally{if(existsSync(copy))unlinkSync(copy)}
  })
  return boot(env)
}
export function rollback(env:Environment){
  locked(env,db=>{
    db.exec('UPDATE owner SET paused=1')
    const s=validate(db,env.witness())
    const prior=s.active===1?2:1
    try{
      const candidate=compatible(env,slot(db,prior),s)
      check(candidate.sequence<s.floor)
    }catch{return}
    // Switch code only. Never restore a previous data image or reduce a floor.
    db.prepare('UPDATE owner SET active=?,paused=0').run(prior)
  })
  return boot(env)
}
