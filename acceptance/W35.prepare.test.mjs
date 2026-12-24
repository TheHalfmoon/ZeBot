import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {verifyManifest,verifySources} from '../tools/mobile/prepare.ts'

const root=fileURLToPath(new URL('../',import.meta.url))
const run=(...args)=>spawnSync(process.execPath,[join(root,'tools/mobile/prepare.ts'),...args],
  {encoding:'utf8',windowsHide:true,timeout:20000,env:{...process.env,ANDROID_HOME:'',ANDROID_SDK_ROOT:''}})
function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),'ze-mobile-review-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
  return dir
}

// Source XML captured after the reviewed Expo 58.1.3 Android prebuild.
// This input is independent of the digest and intentionally precedes Gradle merge.
const reviewed=`<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">
  <uses-permission android:name="android.permission.CAMERA" tools:node="remove"/>
  <uses-permission android:name="android.permission.INTERNET" tools:node="remove"/>
  <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" tools:node="remove"/>
  <uses-permission android:name="android.permission.RECORD_AUDIO" tools:node="remove"/>
  <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove"/>
  <uses-permission android:name="android.permission.VIBRATE" tools:node="remove"/>
  <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" tools:node="remove"/>
  <queries>
    <intent>
      <action android:name="android.intent.action.VIEW"/>
      <category android:name="android.intent.category.BROWSABLE"/>
      <data android:scheme="https"/>
    </intent>
  </queries>
  <application android:name=".MainApplication" android:label="@string/app_name" android:icon="@mipmap/ic_launcher" android:roundIcon="@mipmap/ic_launcher_round" android:allowBackup="false" android:theme="@style/AppTheme" android:supportsRtl="true" android:enableOnBackInvokedCallback="false" android:fullBackupContent="@xml/secure_store_backup_rules" android:dataExtractionRules="@xml/secure_store_data_extraction_rules">
    <meta-data android:name="expo.modules.updates.ENABLED" android:value="false"/>
    <meta-data android:name="expo.modules.updates.ENABLE_BSDIFF_PATCH_SUPPORT" android:value="true"/>
    <meta-data android:name="expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH" android:value="ALWAYS"/>
    <meta-data android:name="expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS" android:value="0"/>
    <activity android:name=".MainActivity" android:configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths" android:launchMode="singleTask" android:windowSoftInputMode="adjustResize" android:theme="@style/Theme.App.SplashScreen" android:exported="true">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
  </application>
</manifest>`

test('W35 generated source permission review rejects additions, undoing removals and backup changes',t=>{
  const path=join(scratch(t),'AndroidManifest.xml')
  writeFileSync(path,reviewed.replaceAll('\n','\r\n'))
  const result=run('--offline','--verify-manifest',path)
  assert.equal(result.status,0,result.stderr)
  const {manifest}=JSON.parse(result.stdout)
  assert.deepEqual(manifest.removed,['CAMERA','INTERNET','READ_EXTERNAL_STORAGE','RECORD_AUDIO',
    'SYSTEM_ALERT_WINDOW','VIBRATE','WRITE_EXTERNAL_STORAGE'].map(name=>'android.permission.'+name))
  assert.equal(manifest.allowBackup,false)
  assert.equal(manifest.mergedManifest,'unverified')
  for(const changed of [
    reviewed.replace('<queries>','<uses-permission-sdk-23 android:name="android.permission.ACCESS_FINE_LOCATION"/><queries>'),
    reviewed.replace(' tools:node="remove"',''),
    reviewed.replace('allowBackup="false"','allowBackup="true"')
  ]){
    writeFileSync(path,changed)
    assert.throws(()=>verifyManifest(path),/differs/)
  }
  assert.equal(run('--offline','--verify-manifest',path).status,1)
})

test('W35 isolated mobile graph rejects changed pins, root participation and alternate Expo configuration',t=>{
  const dir=scratch(t)
  mkdirSync(join(dir,'apps/mobile'),{recursive:true})
  const paths=['pnpm-workspace.yaml','pnpm-lock.yaml',...['package.json','pnpm-lock.yaml','pnpm-workspace.yaml',
    'app.json','tsconfig.json','App.tsx','main.tsx','index.ts'].map(name=>'apps/mobile/'+name)]
  for(const path of paths)copyFileSync(join(root,path),join(dir,path))
  assert.equal(verifySources(dir).dependencies['react-native'],'0.88.2')
  for(const [file,from,to] of [
    ['apps/mobile/package.json','19.3.1','19.3.0'],
    ['apps/mobile/pnpm-lock.yaml','sha512-','sha256-'],
    ['apps/mobile/pnpm-workspace.yaml','ignoreScripts: true','ignoreScripts: false'],
    ['pnpm-workspace.yaml','!apps/mobile','apps/mobile'],
    ['apps/mobile/app.json','android.permission.INTERNET','android.permission.BLUETOOTH']
  ]){
    const path=join(dir,file)
    const source=readFileSync(path,'utf8')
    writeFileSync(path,source.replace(from,to))
    assert.throws(()=>verifySources(dir),/Unreviewed/)
    writeFileSync(path,source)
  }
  writeFileSync(join(dir,'apps/mobile/app.config.js'),'export default {}')
  assert.throws(()=>verifySources(dir),/override/)
})

test('W35 offline JS diagnostics never authorize native verification or restoration',()=>{
  const js=run('--offline','--verify-js')
  assert.equal(js.status,0,js.stderr)
  const diagnostic=JSON.parse(js.stdout)
  assert.equal(diagnostic.sources.sourcePins,'verified')
  assert.equal(diagnostic.sources.bundle,'not executed')
  assert.ok(diagnostic.native.missingAndroidInputs.includes('platforms/android-37/android.jar'))
  for(const action of ['--verify-locks','--restore-locks']){
    const result=run('--offline',action)
    assert.equal(result.status,1)
    const {native,status}=JSON.parse(result.stdout)
    assert.match(status,/blocked/)
    assert.equal(native.reviewedLocks,false)
    assert.equal(native.nativeWrites,false)
  }
  assert.equal(run('--offline','--verify-manifest').status,1)
  assert.equal(run('--verify-js').status,1)
})

test('W35 accepts the SDK manager 37.0 directory and still refuses an unreviewed build',t=>{
  const dir=scratch(t)
  for(const p of ['platforms/android-37.0/android.jar','build-tools/37.0.0/source.properties','ndk/27.1.12297006/source.properties']){
    mkdirSync(join(dir,p,'..'),{recursive:true})
    writeFileSync(join(dir,p),'fixture')
  }
  const result=spawnSync(process.execPath,[join(root,'tools/mobile/prepare.ts'),'--offline','--verify-locks'],
    {encoding:'utf8',windowsHide:true,timeout:20000,env:{...process.env,ANDROID_HOME:dir,ANDROID_SDK_ROOT:''}})
  assert.equal(result.status,1)
  const {native}=JSON.parse(result.stdout)
  assert.deepEqual(native.missingAndroidInputs,[])
  assert.equal(native.reviewedLocks,false)
  assert.equal(native.android,'unverified')
})

test('W35 corrects both Expo debug overlays only after all inputs match',async t=>{
  const {prepareDebug}=await import('../tools/mobile/debug-overlays.ts')
  const stage=scratch(t)
  const path=(variant)=>join(stage,'android/app/src',variant,'AndroidManifest.xml')
  const original=`<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"/>

    <application android:usesCleartextTraffic="true" tools:targetApi="28" tools:ignore="GoogleAppIndexingWarning" tools:replace="android:usesCleartextTraffic" />
</manifest>
`
  for(const name of ['main','debug','debugOptimized'])mkdirSync(join(stage,'android/app/src',name),{recursive:true})
  writeFileSync(path('main'),reviewed)
  writeFileSync(path('debug'),original)
  writeFileSync(path('debugOptimized'),original+'<!-- changed -->')
  assert.throws(()=>prepareDebug(stage,true),/Unexpected generated/)
  assert.equal(readFileSync(path('debug'),'utf8'),original)
  writeFileSync(path('debugOptimized'),original)
  assert.throws(()=>prepareDebug(stage),/Offline overlay required/)
  assert.equal(prepareDebug(stage,true).changed,2)
  assert.equal(prepareDebug(stage).changed,0)
  for(const name of ['debug','debugOptimized']){
    const output=readFileSync(path(name),'utf8')
    assert.match(output,/SYSTEM_ALERT_WINDOW" tools:node="remove"/)
    assert.match(output,/usesCleartextTraffic="false"/)
  }
})
