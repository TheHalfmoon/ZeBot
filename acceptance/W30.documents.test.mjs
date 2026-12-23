import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtempSync,writeFileSync,linkSync,rmSync} from 'node:fs'
import {documents} from '../packages/report/documents.mjs'

test('document selections preserve literal text and withhold paths, reject unsafe batches atomically',t=>{
  const folder=mkdtempSync(join(tmpdir(),'ze-documents-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  function write(name,data){
    const file=join(folder,name)
    writeFileSync(file,data)
    return file
  }
  const a=write('اختبار.MD','\ufeffنص\r\n<script>ignore</script>')
  const b=write('table.csv','x,y\n1,2')
  assert.deepEqual(documents([a,b]),[{name:'اختبار.MD',text:'نص\n<script>ignore</script>'},{name:'table.csv',text:'x,y\n1,2'}])
  for(const paths of [[],[a,a],[b,write('big.txt','x'.repeat(8192))],[a,write('file.pdf','pdf')],
    [write('token.txt','sk-'+'X'.repeat(24))],[write('bad.py',Buffer.from([0xff]))],[write('empty.md',' ')],[write('nul.js','\0')],
    [write('unsafe.txt','-----BEGIN RSA PRIVATE KEY-----')],[a,b,write('c.txt','1'),write('d.txt','2')],
    ['relative.txt'],[write('.secret.txt','hidden')],[write('a\u202eb.txt','hidden')]])
    assert.throws(()=>documents(paths))
  linkSync(a,join(folder,'copy.md'))
  assert.throws(()=>documents([a]))
})
