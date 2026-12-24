// Modified Nod src/providers/composio/identity.ts, Copyright 2026 n8n GmbH.
// Apache-2.0. See NOD-LICENSE.txt, NOD-NOTICE.txt and PROVENANCE.md.
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'

export function factCodec(secret:Buffer,workspace:string) {
  if(!Buffer.isBuffer(secret)||secret.length!==32) throw Error('memory key required')
  const encryptionKey=Buffer.from(secret)
  const binding=(id:string,rev:number)=>Buffer.from(JSON.stringify(['ze-memory-v1',workspace,id,rev]))
  return {
    close(){encryptionKey.fill(0)},
    seal(id:string,rev:number,generated:string){
      const nonce=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',encryptionKey,nonce)
      cipher.setAAD(binding(id,rev))
      const ciphertext=Buffer.concat([cipher.update(generated),cipher.final()])
      return Buffer.concat([nonce,cipher.getAuthTag(),ciphertext]).toString('base64')
    },
    open(id:string,rev:number,value:string){
      const encrypted=Buffer.from(value,'base64')
      const decipher=createDecipheriv('aes-256-gcm',encryptionKey,encrypted.subarray(0,12),{authTagLength:16})
      decipher.setAAD(binding(id,rev))
      decipher.setAuthTag(encrypted.subarray(12,28))
      return Buffer.concat([decipher.update(encrypted.subarray(28)),decipher.final()]).toString('utf8')
    }
  }
}
