// Disposable Node import probe only. No donor build or package hooks.
import ts from 'typescript'
import {join, dirname, resolve, basename} from 'node:path'
import {readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const stage=realpathSync(process.argv[2])
assert.equal(dirname(stage),realpathSync(tmpdir()))
assert.ok(basename(stage).startsWith('ze-sdk-'))
assert.equal(ts.version,'6.0.3')
const scope=join(stage,'node_modules','@modelcontextprotocol')
mkdirSync(scope)
for(const unit of ['client','server','core','core-internal']) {
  const source=join(stage,'packages',unit,'src'), target=join(scope,unit)
  mkdirSync(target)
  const exports={'.':'./index.js'}
  if(unit==='client'||unit==='server'){
    exports['./_shims']='./shimsNode.js'
    exports['./stdio']='./stdio.js'
  }
  if(unit==='core') exports['./internal']='./internal.js'
  if(unit==='core-internal'){
    exports['./public']='./exports/public/index.js'
    exports['./validators/ajv']='./validators/ajvProvider.js'
  }
  for(const ext of ['events','skills','tasks']) exports['./ext/'+ext]='./ext/'+ext+'/index.js'
  writeFileSync(join(target,'package.json'),JSON.stringify({type:'module',exports}))
  for(const file of readdirSync(source,{recursive:true})){
    if(!file.endsWith('.ts')||file.endsWith('.d.ts')||file.endsWith('.examples.ts')) continue
    const src=join(source,file)
    const raw=readFileSync(src,'utf8')
    const {outputText}=ts.transpileModule(raw,{fileName:file,compilerOptions:{
      target:ts.ScriptTarget.ES2024,module:ts.ModuleKind.ESNext
    }})
    const out=join(target,file.slice(0,-3)+'.js')
    mkdirSync(dirname(out),{recursive:true})
    const code=outputText.replace(/(from\s*|import\s*\(\s*|import\s*)(['"])(\.\.?\/[^'"]+)\2/g,
      (match,keyword,quote,spec)=>{
        const path=resolve(dirname(src),spec)
        const suffix=existsSync(path+'.ts')?'.js':existsSync(join(path,'index.ts'))?'/index.js':''
        return keyword+quote+spec+suffix+quote
      })
    writeFileSync(out,code)
  }
}
for(const unit of ['client','server']){
  for(const entry of ['index','stdio']){
    const mod=await import(pathToFileURL(join(scope,unit,entry+'.js')))
    console.log(unit,entry,Object.keys(mod).filter(k=>/^(Client|Server|McpServer)$|Transport|HttpHandler/.test(k)))
    const type=unit==='client'?'Client':'Server'
    assert.equal(typeof mod[entry==='stdio'?'Stdio'+type+'Transport':type],'function')
  }
}
