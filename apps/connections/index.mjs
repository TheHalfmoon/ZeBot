// Adapted from n8n GmbH Nod C60/C61/E07/N02, Apache-2.0. See README.md.
// Trusted owner only. Never expose the catalog inputs or policy to a renderer.
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {connectAuthorized} from '../../packages/mcp/session.mjs'

export function connectionCenter(owner,entries){
  const accounts=new Map()
  for(const entry of entries){
    const {id,label,region,broker,destination,endpoint,version,access,revoke}=entry
    const identity=structuredClone(access.identity)
    const peer=structuredClone(entry.peer)
    // C60 loadAppCatalog and C61 ownedAccount. No display-name routing.
    if(typeof id!=='string'||!/^[a-z][a-z0-9-]{0,38}[a-z0-9]$/.test(id)||/--/.test(id)||
       accounts.has(id)||identity.principal!==owner||identity.account!==id||
       typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version)||
       typeof label!=='string'||!label.trim()||typeof region!=='string'||
       !['native','community','local','hosted'].includes(destination)||
       !['direct','broker'].includes(broker)||typeof revoke!=='function'||
       peer.kind!=='http'||typeof endpoint!=='string'||endpoint!==peer.endpoint)
      throw Error('Unavailable account')
    accounts.set(id,{info:{id,label,region,broker,destination,endpoint,version},
      peer,access:{...access,identity},revoke,status:'uninstalled'})
  }
  function select({id,broker,endpoint}){
    const account=accounts.get(id)
    if(!account||account.info.broker!==broker||account.info.endpoint!==endpoint)
      throw Error('Unavailable destination')
    return account
  }
  function search(query,region){
    const term=query.trim().toLowerCase()
    return [...accounts.values()].filter(({info})=>info.region===region&&
      [info.id,info.label,info.destination,info.broker].some(field=>field.toLowerCase().includes(term)))
      .map(({info,status})=>({...info,status}))
  }
  // E07 abort handling. Retire first, including pending discovery and approval.
  async function retire(account,status){
    const old=account.current
    account.current=undefined
    account.status=status
    old?.controller.abort()
    await old?.session?.close()
  }
  async function inspect(selection){
    const account=select(selection)
    if(account.status==='revoked'||account.status==='connecting')throw Error('Unavailable account')
    const closing=retire(account,'connecting')
    const controller=new AbortController()
    const attempt={controller}
    account.current=attempt
    try{
      await closing
      controller.signal.throwIfAborted()
      const {access,peer,info}=account
      attempt.open=()=>connectAuthorized(peer,{...access,permit(actor,envelope){
        if(actor.principal!==owner||actor.account!==info.id||envelope.target!==info.endpoint||
           account.current!==attempt)return false
        if(envelope.operation==='resources/read'&&
          (account.status!=='ready'||attempt.uri!==envelope.arguments.name))return false
        return access.permit(actor,envelope)===true&&account.current===attempt
      }},controller.signal)
      const session=await attempt.open()
      if(account.current!==attempt){
        await session.close()
        throw Error('Superseded')
      }
      attempt.session=session
      const catalog=session.discover()
      controller.signal.throwIfAborted()
      attempt.ticket=randomUUID()
      account.status='review'
      return {...info,catalog,ticket:attempt.ticket}
    }catch{
      if(account.current===attempt)await retire(account,'unavailable')
      throw Error('Connection unavailable')
    }
  }
  function approve(selection,ticket,uri){
    const account=select(selection),entry=account.current
    if(account.status!=='review'||!entry?.ticket||ticket!==entry.ticket||
       typeof uri!=='string')throw Error('Review required')
    let catalog
    try{
      catalog=entry.session.discover()
      entry.controller.signal.throwIfAborted()
    }catch{
      // retire detaches the ticket and aborts synchronously before SDK cleanup.
      if(account.current===entry)void retire(account,'unavailable').catch(()=>{})
      throw Error('Review required')
    }
    if(entry.ticket!==ticket||!catalog['resources/'+uri])throw Error('Review required')
    entry.uri=uri
    delete entry.ticket
    account.status='ready'
  }
  async function run(selection,probe){
    const account=select(selection),entry=account.current
    if(account.status!=='ready'||!entry?.uri)throw Error('Review required')
    try{
      if(probe){
        // A fresh modern server/discover and full catalog check also
        // covers peers without the legacy ping method.
        const check=await entry.open()
        try{
          if(!isDeepStrictEqual(entry.session.discover(),check.discover()))throw Error('Changed catalog')
        }finally{await check.close()}
        entry.controller.signal.throwIfAborted()
        return 'ready'
      }
      const {contents}=await entry.session.invoke('resources/read',entry.uri)
      entry.controller.signal.throwIfAborted()
      if(contents.length!==1||contents[0].uri!==entry.uri||typeof contents[0].text!=='string')
        throw Error('Unexpected content')
      // Never retain or forward a provider cursor, metadata or raw envelope.
      return contents[0].text
    }catch{
      if(account.current===entry)await retire(account,'review')
      throw Error('Review required')
    }
  }
  async function revoke(selection){
    const account=select(selection)
    if(account.revocation)return account.revocation
    const closing=retire(account,'revoked')
    account.peer=undefined
    account.revocation=Promise.all([closing,Promise.resolve().then(()=>account.revoke())]).then(()=>{})
    return account.revocation
  }
  return {search,inspect,approve,read:s=>run(s,false),probe:s=>run(s,true),revoke,
    close:()=>Promise.all([...accounts.values()].map(account=>revoke(account.info)))}
}
