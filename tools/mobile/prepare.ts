// W35 offline preflight. Reuse W01's reviewed manifest pins and ordinary-file checks.
// No package manager, prebuild, SDK discovery over the network or native writes.
import {existsSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {profile,sha} from '../intake/check-lock.ts'
import {readOrdinary} from '../intake/notice-check.ts'

const root=fileURLToPath(new URL('../../',import.meta.url))
const pinned:Record<string,string>={
  'apps/mobile/app.json':'6bc9e04f42a8c508d8c53b767915dc4c131967f674881aa023e62d1d9c17abfd',
  'apps/mobile/tsconfig.json':'f88c2102ccaf987a2e7cd71a43328e3818b984a770c77b3cc92bc11991cce5ec'
}
for(const file of ['pnpm-workspace.yaml','pnpm-lock.yaml','apps/mobile/pnpm-workspace.yaml',
  'apps/mobile/pnpm-lock.yaml','apps/mobile/package.json'])pinned[file]=profile.manifests[file]

const canonical=(bytes:Buffer)=>bytes.toString('utf8').replace(/\r\n/g,'\n')
export function verifySources(base:string){
  for(const [file,digest] of Object.entries(pinned)){
    if(sha(canonical(readOrdinary(base,file)))!==digest)throw Error('Unreviewed manifest or lock: '+file)
  }
  const mobile='apps/mobile/'
  for(const file of ['.npmrc','.pnpmfile.cjs','.pnpmfile.mjs','pnpmfile.cjs','app.config.js','app.config.ts','app.config.mjs']){
    if(existsSync(join(base,mobile,file)))throw Error('Unreviewed mobile override: '+file)
  }
  for(const source of ['main.tsx','App.tsx','index.ts']){
    if(!canonical(readOrdinary(base,mobile+source)).trim())throw Error('Empty mobile entry: '+source)
  }
  const manifest=JSON.parse(canonical(readOrdinary(base,mobile+'package.json')))
  return {workspace:manifest.name,dependencies:manifest.dependencies,sourcePins:'verified',bundle:'not executed'}
}

// Expo 58.1.3 generated android/app/src/main/AndroidManifest.xml, reviewed before
// Gradle merging. Pin the whole XML to reject comments, namespace changes, extra
// components and alternative permission tags as well as new permission requests.
const androidHash='719b36d9992bb3998bfac8074f8bb6128b95a34d8ef099ea9582c8259357183a'
export function verifyManifest(path:string){
  const file=resolve(path)
  const xml=canonical(readOrdinary(dirname(file),basename(file)))
  if(sha(xml)!==androidHash)throw Error('Generated Android manifest differs from permission review')
  const removed=Array.from(xml.matchAll(/<uses-permission android:name="([^"]+)" tools:node="remove"\/>/g),m=>m[1])
  return {sha256:androidHash,removed,allowBackup:false,mergedManifest:'unverified'}
}

function nativeStatus(){
  const sdk=process.env.ANDROID_HOME||process.env.ANDROID_SDK_ROOT
  // SDK manager 22 uses the explicit major.minor directory, including .0.
  const platform=sdk&&existsSync(join(sdk,'platforms/android-37.0/android.jar'))?
    'platforms/android-37.0/android.jar':'platforms/android-37/android.jar'
  const tools=[platform,'build-tools/37.0.0/source.properties','ndk/27.1.12297006/source.properties']
  const locks=['gradle.lockfile','Podfile.lock'].map(name=>'apps/mobile/locks/'+name)
  return {
    missingLocks:locks.filter(path=>!existsSync(join(root,path))),
    reviewedLocks:false,
    missingAndroidInputs:tools.filter(path=>!sdk||!existsSync(join(sdk,path))),
    android:'unverified',ios:process.platform==='darwin'?'unverified':'requires macOS and Xcode',
    nativeWrites:false
  }
}

function run(args:string[]){
  const [offline,action,path]=args
  if(offline!=='--offline'||!action||!['--verify-js','--verify-manifest','--verify-locks','--restore-locks'].includes(action)||
    (action==='--verify-manifest'?args.length!==3||!path||path.startsWith('--'):args.length!==2)){
    throw Error('Expected --offline and one of --verify-js, --verify-manifest <file>, --verify-locks, --restore-locks')
  }
  const sources=verifySources(root)
  const native=nativeStatus()
  const manifest=path?verifyManifest(path):undefined
  const blocked=action==='--verify-locks'||action==='--restore-locks'
  // There is no reviewed native lock digest set. Mere file presence cannot
  // authorize either native operation, even on a machine with both SDKs.
  console.log(JSON.stringify({sources,manifest,native,
    status:blocked?'blocked: reviewed native lock digests required':'diagnostic only'}))
  if(blocked)process.exitCode=1
}

if(import.meta.main){
  try{run(process.argv.slice(2))}
  catch(error){console.error(error instanceof Error?error.message:'Mobile preflight failed');process.exitCode=1}
}
