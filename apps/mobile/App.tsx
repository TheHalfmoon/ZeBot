// AUTH-1 PocketPal P01 active role and composer adapted to a local-only editor.
// MIT © 2024 Asghar Ghorbani. See README.md for attribution and changes.
import React,{useEffect,useRef,useState} from 'react'
import {Alert,AppState,KeyboardAvoidingView,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native'
// Listen for invalidation only. Avoid the push auto-registration entry point.
import {addNotificationResponseReceivedListener} from 'expo-notifications/build/NotificationsEmitter'
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context'
import {openDatabaseSync} from 'expo-sqlite'
import {uuid} from 'expo'
import * as SecureStore from 'expo-secure-store'
import {balance,localPhone,invoiceRows,invoiceSamples,invoiceDay,workEntries,frameReview,createIndependentMobileAssistant,createMobileWorkspaceModel,type Action} from './index'

type Phone=ReturnType<typeof localPhone>
type MobileAI=ReturnType<typeof createIndependentMobileAssistant>
type Tab='chat'|'ai'|'review'|'work'

function Button({label,onPress,selected=false,disabled=false,danger=false}:{
  label:string,onPress:()=>void,selected?:boolean,disabled?:boolean,danger?:boolean
}){
  return <Pressable accessibilityRole="button" accessibilityState={{selected,disabled}}
    disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.button,selected&&s.selected,{opacity:disabled ? 0.45 : pressed ? 0.68 : 1}]}>
    <Text style={[s.label,selected&&s.white,danger&&s.red]}>{label}</Text>
  </Pressable>
}

function Desk({phone,ai}:{phone:Phone,ai:MobileAI}){
  const [state,setState]=useState(phone.state)
  const [aiState,setAiState]=useState(ai.state)
  const [aiPrompt,setAiPrompt]=useState('')
  const [aiBusy,setAiBusy]=useState(false)
  const [aiEndpoint,setAiEndpoint]=useState(ai.state().endpoint)
  const [aiModel,setAiModel]=useState(ai.state().model)
  const [aiStatus,setAiStatus]=useState('')
  const [newAgentName,setNewAgentName]=useState('')
  const [newAgentInst,setNewAgentInst]=useState('')
  const [attTitle,setAttTitle]=useState('')
  const [attBody,setAttBody]=useState('')
  const [tab,setTab]=useState<Tab>('chat')
  const ar=state.language==='ar'
  const [pinnedOnly,setPinnedOnly]=useState(false)
  const [search,setSearch]=useState('')
  const [problem,setProblem]=useState('')
  const clearRequest=useRef<object|null>(null)
  const [removal,setRemoval]=useState<Extract<Action,{kind:'remove'}>|null>(null)
  const [editSaved,setEditSaved]=useState(false)
  const [review,setReview]=useState<ReturnType<Phone['openReview']>>(null)
  const [pin,setPin]=useState<ReturnType<Phone['openPin']>>(null)
  const [receipt,setReceipt]=useState<ReturnType<Phone['confirmPin']>>(null)
  const [active,setActive]=useState(AppState.currentState==='active')
  const [refused,setRefused]=useState(false)
  const frames=React.useMemo(()=>frameReview((ms,crop)=>{
    const snapshot=phone.state()
    return {recipient:snapshot.role,epoch:snapshot.revision+1,
      allowed:AppState.currentState==='active'&&ms===1250&&crop.x===1&&crop.y===0&&crop.width===2&&crop.height===2}
  }),[phone])
  const [crop,setCrop]=useState<ReturnType<typeof frames.confirm>>(null)
  const [marked,setMarked]=useState(false)
  function dismiss(){
    clearRequest.current=null
    setRemoval(null)
    frames.dismiss()
    setCrop(null)
    setMarked(false)
    phone.dismissReview()
    setReview(null)
    setPin(null)
    setReceipt(null)
  }
  const workspaceModel=React.useMemo(()=>createMobileWorkspaceModel({
    workspaceMode:'on_this_phone',pairedWorkspaceId:null,availableRamMb:4096,airplaneMode:false
  }),[])
  function reload(){
    dismiss()
    try{
      setState(phone.reload())
      const refreshedAi=ai.reload()
      setAiState(refreshedAi)
      setAiEndpoint(refreshedAi.endpoint)
      setAiModel(refreshedAi.model)
      setActive(true)
    }
    catch{setActive(false)}
  }
  useEffect(()=>{
    const lifecycle=AppState.addEventListener('change',next=>{
      if(next==='active')reload()
      else{ai.stop();setAiBusy(false);dismiss();setSearch('');setPinnedOnly(false);setActive(false);setEditSaved(false)}
    })
    // Never use notification data to select an entry or accept an edit.
    const notices=addNotificationResponseReceivedListener(()=>{
      dismiss()
      setEditSaved(false)
      setRefused(true)
    })
    return ()=>{lifecycle.remove();notices.remove();ai.stop();phone.dismissReview();frames.dismiss()}
  },[phone,ai,frames])
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null)
  const tr=(en:string,arabic:string)=>ar?arabic:en
  const align=ar?s.right:s.left
  const role=state.role
  const thread=state[role]
  const job=thread.invoice
  const invoice=job?invoiceRows(job.text):null
  const editor=thread.items.find(item=>item.id===thread.editing)
  const assistant=role==='ze'?tr('Ze','زي'):tr('Personal assistant','مساعدي')
  const claims=tr('Saved locally. Device backups may include entries. Use sample data only. No AI model, account or sending. Names are unverified.',
    'تُحفظ البيانات محليًا وقد تشملها النسخ الاحتياطية للجهاز. استخدم بيانات تجريبية فقط. لا يتوفر نموذج ذكاء اصطناعي أو حساب أو إرسال. الأسماء غير موثّقة.')
  const amount=(n:number)=>{
    const digits=(n/100).toFixed(2)
    return ar?digits.replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'.charAt(Number(x)))+' ر.س':'SAR '+digits
  }
  function summary(text:string){
    const {total,left}=balance(text)
    if(left===null)return amount(total)
    return amount(total)+'  ·  '+amount(Math.abs(left))+' '+(left<0?tr('over','فوق الحد'):tr('left','متبقٍ'))
  }
  function act(action:Action){
    if(phone.state().role!==role)return
    dismiss()
    setRefused(false)
    setEditSaved(false)
    try{
      phone.apply(action)
      if(['role','erase','edit'].includes(action.kind)){setSearch('');setPinnedOnly(false)}
      setState(phone.state())
      setProblem('')
      if(action.kind==='save'){
        if(editor)setEditSaved(true)
        else requestAnimationFrame(()=>scroll.current?.scrollToEnd())
      }
      if(action.kind==='edit')setTab('chat')
      if(action.kind==='attach'||action.kind==='calculate')setTab('work')
    }catch(error){
      const detail=error instanceof Error?error.message:''
      setProblem(detail==='Invalid local entry'&&action.kind==='attach'?
        tr('Paste an unchanged sample invoice JSON, including its last line break.','الصق ملف JSON التجريبي دون تعديل مع فاصل السطر الأخير.') :
        detail==='Invalid local entry'&&action.kind==='save'?
        tr('Use numbers with + or − and an optional limit, like 70 − 5 + 30 = 100.',
          'استخدم الأرقام مع + أو − وحد اختياري مثل ٧٠ − ٥ + ٣٠ = ١٠٠.') :
        detail==='thread full'?tr('100 entries saved. Edit or delete an entry in Work.',
          'تم حفظ ١٠٠ سجل. عدّل سجلًا أو احذفه من تبويب الأعمال.') :
        tr('Change not saved. Reopen the app and check storage.','لم يُحفظ التغيير. أعد فتح التطبيق وتحقق من التخزين.'))
    }
  }
  function selectFrame(){
    dismiss()
    try{
      const latest=phone.reload()
      setState(latest)
      if(latest.role!==role||latest.revision!==state.revision)return
      setCrop(frames.select({ms:1250,pixels:[
        ['#303030','#15675a','#15675a','#303030'],
        ['#333333','#f8cf73','#15675a','#333333']
      ]},{x:1,y:0,width:2,height:2}))
    }catch{setRefused(true)}
  }
  function confirmFrame(){
    try{
      setState(phone.reload())
      if(frames.confirm(crop)){setMarked(true);return}
    }catch{/* Require a fresh selection. */}
    dismiss()
    setRefused(true)
  }
  function preview(){
    dismiss()
    setEditSaved(false)
    setProblem('')
    setRefused(false)
    try{
      setState(phone.reload())
      const current=phone.openReview()
      if(!current){setRefused(true);return}
      setReview(current)
      setTab('review')
    }catch{
      setProblem(tr('Check the saved entry and the amounts in your draft.','تحقق من السجل المحفوظ والمبالغ في المسودة.'))
    }
  }
  function saveReviewed(){
    setReview(null)
    try{
      if(review&&AppState.currentState==='active'&&phone.confirmEdit(review)){
        setState(phone.state())
        setTab('work')
        setEditSaved(true)
        return
      }
    }catch{/* Keep the durable draft and require a new review. */}
    setRefused(true)
    reload()
  }
  function reviewPin(id:number){
    dismiss()
    setEditSaved(false)
    setRefused(false)
    setProblem('')
    const intent=phone.openPin(id,state.revision)
    if(!intent){
      setProblem(tr('Pin review unavailable. You can still save notes.','مراجعة التثبيت غير متاحة. ما زال بإمكانك حفظ الملاحظات.'))
      return
    }
    setPin(intent)
    setTab('review')
  }
  function finishPin(){
    const result=phone.confirmPin(pin)
    reload()
    setTab('work')
    if(result)setReceipt(result)
    else setProblem(tr('Could not verify the change. Check Work before trying again.',
      'تعذّر التحقق من التغيير. راجع أعمالي قبل المحاولة مجددًا.'))
  }
  function erase(){
    dismiss()
    const request={}
    clearRequest.current=request
    const revision=state.revision
    Alert.alert(tr('Clear this conversation?','مسح هذه المحادثة؟'),assistant+' · '+
      tr('Removes the draft, entries, pins, invoice and report from this phone.','سيتم حذف المسودة والسجلات والعناصر المثبتة والفاتورة والتقرير من هذا الهاتف.'),[
      {text:tr('Cancel','إلغاء'),style:'cancel'},
      {text:tr('Clear','مسح'),style:'destructive',onPress:()=>{
        if(clearRequest.current===request&&AppState.currentState==='active'&&phone.state().revision===revision)act({kind:'erase'})
      }}
    ])
  }
  const tabs:[Tab,string][]=[['chat',tr('Conversation','المحادثة')],['ai',tr('AI & Agents','الذكاء والمساعدون')],['review',tr('Needs you','بانتظارك')],['work',tr('Work','أعمالي')]]
  const entries=tab==='work'?workEntries(state,search,pinnedOnly):thread.items
  const canEdit=thread.editing===null&&!thread.draft
  if(!active)return <View style={s.page}>
    <Text style={[s.text,align]}>{tr('Open the local copy to continue.','افتح النسخة المحلية للمتابعة.')}</Text>
    <Button label={tr('Reload','إعادة التحميل')} onPress={()=>{if(AppState.currentState==='active')reload()}}/>
  </View>
  return <KeyboardAvoidingView style={[s.page,{direction:ar?'rtl':'ltr'}]} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={s.row}>
      <Text style={s.title} accessibilityRole="header">XBot</Text>
      <Button label={ar?'English':'العربية'} onPress={()=>act({kind:'language',language:ar?'en':'ar'})}/>
    </View>
    <View style={s.row}>
      <Button label={tr('Ze','زي')} selected={role==='ze'} onPress={()=>act({kind:'role',role:'ze'})}/>
      <Button label={tr('Personal assistant','مساعدي')} selected={role==='personal'} onPress={()=>act({kind:'role',role:'personal'})}/>
    </View>
    <ScrollView key={tab+role} ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {tab!=='ai'&&<Text style={[s.muted,align]}>{claims}</Text>}
      {tab==='work'&&receipt&&receipt.role===role&&receipt.revision===state.revision&&
        <Text accessibilityRole="alert" style={[s.result,align]}>
          {receipt.pinned?tr('Pinned on this phone','تم التثبيت على هذا الهاتف'):tr('Unpinned on this phone','تم إلغاء التثبيت على هذا الهاتف')}
          {' · '+assistant+' · '+tr('Entry ','السجل ')+receipt.id+' · '+tr('Revision ','الإصدار ')+receipt.revision}
        </Text>}
      {tab==='ai'?<>
        <View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Independent Mobile AI Chat','محادثة ذكاء اصطناعي مستقلة')}</Text>
          <Text style={[s.muted,align]}>{tr('Mode: On this phone (unpaired, local-first) · Sections: ','الوضع: على هذا الهاتف (مستقل ومحلي) · الأقسام: ')+workspaceModel.navigationTabs().join(' · ')}</Text>
          <Text style={[s.muted,align]}>{tr('Select an agent, configure a local model endpoint, attach notes, and chat without desktop pairing.','اختر مساعدًا وحدد خادم النموذج المحلي وأرفق الملاحظات للمحادثة دون اقتران.')}</Text>
          <View style={s.row}>
            {aiState.agents.map(ag=><Button key={ag.id} label={ag.name} selected={ag.id===aiState.activeAgentId}
              onPress={()=>{const next=ai.selectAgent(ag.id);setAiState(next);setAiModel(next.model);setAiEndpoint(next.endpoint)}}/>)}
          </View>
          <TextInput style={[s.input,align]} value={aiEndpoint} onChangeText={setAiEndpoint}
            placeholder="http://10.0.2.2:11435" placeholderTextColor="#596965" accessibilityLabel={tr('Local model endpoint','رابط النموذج المحلي')}/>
          <TextInput style={[s.input,align]} value={aiModel} onChangeText={setAiModel}
            placeholder="qwen2.5-coder:1.5b" placeholderTextColor="#596965" accessibilityLabel={tr('Model name','اسم النموذج')}/>
          <View style={s.row}>
            <Button label={tr('Save Route','حفظ المسار')} onPress={()=>{
              try{setAiState(ai.configureRoute({endpoint:aiEndpoint,model:aiModel}));setAiStatus(tr('Route saved locally.','تم حفظ المسار محليًا.'))}
              catch(e){setAiStatus(e instanceof Error?e.message:'Invalid route')}
            }}/>
            <Button label={tr('Probe Models','فحص النماذج')} onPress={async()=>{
              setAiStatus(tr('Checking local server…','جارٍ فحص الخادم المحلي…'))
              const res=await ai.discoverModels(aiEndpoint)
              setAiStatus(res.online?tr('Models: ','النماذج: ')+(res.models.join(', ')||'none'):tr('Offline: ','غير متصل: ')+(res.error||''))
            }}/>
          </View>
          {!!aiStatus&&<Text style={[s.result,align]}>{aiStatus}</Text>}
        </View>
        <View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Create Custom Agent','إنشاء مساعد مخصص')}</Text>
          <TextInput style={[s.input,align]} value={newAgentName} onChangeText={setNewAgentName}
            placeholder={tr('Agent name','اسم المساعد')} placeholderTextColor="#596965"/>
          <TextInput style={[s.input,align]} value={newAgentInst} onChangeText={setNewAgentInst}
            placeholder={tr('Agent instructions','تعليمات المساعد')} placeholderTextColor="#596965"/>
          <Button label={tr('Save Agent','حفظ المساعد')} onPress={()=>{
            try{
              ai.createAgent({name:newAgentName,instructions:newAgentInst,model:aiModel,endpoint:aiEndpoint,language:ar?'ar':'en'})
              setNewAgentName('');setNewAgentInst('');setAiState(ai.state())
              setAiStatus(tr('Custom agent saved locally.','تم حفظ المساعد المخصص.'))
            }catch(e){setAiStatus(e instanceof Error?e.message:'Error')}
          }}/>
        </View>
        <View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Attach Local Note','إرفاق ملاحظة محلية')} ({aiState.attachments.length})</Text>
          {aiState.attachments.map(att=><Text key={att.id} style={[s.muted,align]}>• {att.name}: {att.excerpt.slice(0,80)}</Text>)}
          <TextInput style={[s.input,align]} value={attTitle} onChangeText={setAttTitle}
            placeholder={tr('Document title','عنوان المستند')} placeholderTextColor="#596965"/>
          <TextInput style={[s.input,align]} value={attBody} onChangeText={setAttBody}
            placeholder={tr('Paste text excerpt','الصق مقتطف النص')} placeholderTextColor="#596965"/>
          <View style={s.row}>
            <Button label={tr('Add Attachment','إضافة مرفق')} onPress={()=>{
              try{ai.addAttachment({name:attTitle,excerpt:attBody});setAttTitle('');setAttBody('');setAiState(ai.state())}
              catch(e){setAiStatus(e instanceof Error?e.message:'Error')}
            }}/>
            {aiState.attachments.length>0&&<Button danger label={tr('Clear Attachments','مسح المرفقات')} onPress={()=>{
              setAiState(ai.clearAttachments())
              setAiStatus(tr('Cleared attachments.','تم مسح المرفقات.'))
            }}/>}
          </View>
        </View>
        {aiState.messages.filter(m=>m.agentId===aiState.activeAgentId).map(m=><View key={m.id} style={s.card}>
          <Text style={[s.muted,align]}>{m.role==='user'?tr('You','أنت'):(m.model||tr('Assistant','المساعد'))}{m.interrupted?tr(' · Stopped',' · متوقف'):''}</Text>
          <Text selectable style={[s.text,align]}>{m.content}</Text>
        </View>)}
      </>:tab==='review'?<>
        <View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Local changes','التغييرات المحلية')} · {assistant}</Text>
          {pin?<><Text style={[s.muted,align]}>{tr('Work on this phone · Entry ','أعمالي على هذا الهاتف · السجل ')+pin.id}</Text>
            <Text selectable style={[s.text,align]}>{pin.text}</Text>
            <Button selected label={pin.pinned?tr('Pin to Work','تثبيت في أعمالي'):tr('Unpin from Work','إلغاء التثبيت في أعمالي')} onPress={finishPin}/>
            <Button label={tr('Cancel','إلغاء')} onPress={()=>{dismiss();setTab('work')}}/>
          </>:editor&&thread.draft.trim()!==editor.text?<>
            <Text style={[s.muted,align]}>{tr('Saved version','النسخة المحفوظة')}</Text>
            <Text selectable style={[s.text,align]}>{editor.text}</Text>
            {editor.mode==='sar'&&<Text style={[s.result,align]}>{summary(editor.text)}</Text>}
            {editor.pinned&&<Text style={[s.muted,align]}>{tr('Stays pinned','سيبقى مثبتًا')}</Text>}
            {review&&review.revision===state.revision?<>
              <Text style={[s.muted,align]}>{tr('Proposed change','التغيير المقترح')}</Text>
              <Text selectable style={[s.text,align]}>{review.summary}</Text>
              {editor.mode==='sar'&&<Text style={[s.result,align]}>{summary(review.summary)}</Text>}
              <Button selected label={tr('Save on this phone','حفظ على هذا الهاتف')} onPress={saveReviewed}/>
            </>:<Button selected label={tr('Review changes','مراجعة التغييرات')} disabled={!thread.draft.trim()} onPress={preview}/>}
            <Button label={tr('Continue editing','متابعة التعديل')} onPress={()=>{dismiss();setTab('chat')}}/>
          </>:<Text style={[s.text,align]}>{tr('Edit a saved entry to compare changes here.','عدّل سجلًا محفوظًا لمقارنة التغييرات هنا.')}</Text>}
        </View>
        <Text style={[s.heading,align]}>{tr('No connected device','لا يوجد جهاز متصل')}</Text>
        <Text style={[s.text,align]}>{tr('Background warnings are unavailable. Notifications cannot approve requests. No decision will be queued.',
          'تنبيهات الخلفية غير متاحة. الإشعارات لا تمنح الموافقة ولن تُحفظ قرارات للإرسال لاحقًا.')}</Text>
      </>:<>
        {job&&invoice&&<View style={s.card}>
          <Text accessibilityRole="header" style={[s.heading,align]}>{assistant+' · '+invoice.name+' · '+job.date}</Text>
          <Text accessibilityRole="alert" style={[s.result,align]}>{job.state==='waiting'?
            tr('Invoice attached · Waiting for you','الفاتورة مرفقة · بانتظارك'):job.state==='stopped'?
            tr('Calculation stopped','أُوقف الحساب'):tr('Verified on this phone','تم التحقق على هذا الهاتف')}</Text>
          <Text style={[s.muted,align]}>{tr('Invoice · Gross − discount','الفاتورة · الإجمالي − الخصم')}</Text>
          {invoice.rows.map(([name,gross,discount],i)=><Text key={i} style={[s.text,align]}>
            {name+' · '+amount(gross)+' − '+amount(discount)+(job.report?' = '+amount(job.report.net[i]):'')}
          </Text>)}
          {job.report&&<>
            <Text selectable style={[s.result,align]}>{tr('Net total','الصافي')+' · '+amount(job.report.total)}</Text>
            <Text selectable style={[s.muted,align]}>{'SHA-256 · '+job.report.inputDigest}</Text>
          </>}
          {job.state==='waiting'?<View style={s.row}>
            <Button selected label={tr('Calculate and save here','احسب واحفظ هنا')} onPress={()=>act({kind:'calculate',id:job.id})}/>
            <Button danger label={tr('Stop','إيقاف')} onPress={()=>act({kind:'stop',id:job.id})}/>
          </View>:<Button danger label={tr('Remove invoice and result','حذف الفاتورة والنتيجة')}
            onPress={()=>act({kind:'discard-report',id:job.id})}/>}
        </View>}
        {tab==='work'&&thread.items.length>0&&<>
          <TextInput accessibilityLabel={tr('Search saved entries','بحث في السجلات المحفوظة')}
            placeholder={tr('Search saved entries','بحث في السجلات المحفوظة')} placeholderTextColor="#596965"
            autoCorrect={false} maxLength={128} value={search} style={[s.input,align]} onChangeText={value=>{setRemoval(null);setSearch(value)}}/>
          <Button label={tr('Pinned only','المثبّتة فقط')} selected={pinnedOnly} onPress={()=>{dismiss();setPinnedOnly(!pinnedOnly)}}/>
          {!!search&&<Button label={tr('Clear search','مسح البحث')} onPress={()=>{setRemoval(null);setSearch('')}}/>}
          {!entries.length&&<Text accessibilityLiveRegion="polite" style={[s.muted,align]}>{tr('No matching entries','لا توجد نتائج')}</Text>}
        </>}
        {!thread.items.length&&!job&&<View style={s.card}>
          <Text style={[s.heading,align]}>{tab==='work'?tr('No saved work yet','لا توجد أعمال محفوظة'):
            role==='ze'?tr('Start a local conversation','ابدأ محادثة محلية'):tr('Keep a private draft','احتفظ بمسودة محلية')}</Text>
          <Text style={[s.text,align]}>{tr('Save text as a note or enter amounts. Use = for a spending limit.',
            'احفظ النص كملاحظة أو أدخل المبالغ. استخدم = لتحديد حد الإنفاق.')}</Text>
          {tab==='chat'&&<Button label={tr('Try 70 − 5 + 30 = 100','جرّب ٧٠ − ٥ + ٣٠ = ١٠٠')}
            disabled={!canEdit} onPress={()=>act({kind:'draft',text:tr('70 − 5 + 30 = 100','٧٠ − ٥ + ٣٠ = ١٠٠')})}/>}
        </View>}
        {tab==='chat'&&!editor&&!job&&<View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Local invoice','فاتورة محلية')}</Text>
          <Text style={[s.muted,align]}>{tr('Paste sample JSON in the draft or load a sample. Only report-01 to report-03 are supported. Review the rows before calculating. No file access.',
            'الصق بيانات JSON التجريبية في المسودة أو حمّل مثالًا. الملفات المدعومة من report-01 إلى report-03 فقط. راجع البنود قبل الحساب. لا حاجة للوصول إلى الملفات.')}</Text>
          <View style={s.row}>
            {invoiceSamples.map(({name,text})=><Button key={name} label={tr('Load ','تحميل ')+name}
              disabled={!canEdit} onPress={()=>act({kind:'draft',text})}/>)}
            <Button label={tr('Attach draft','إرفاق المسودة')} disabled={!thread.draft}
              onPress={()=>act({kind:'attach',language:ar?'ar':'en',date:invoiceDay()})}/>
          </View>
        </View>}
        {tab==='work'&&<View style={s.card}>
          <Text style={[s.heading,align]}>{tr('Sample frame · 1.250 s','إطار تجريبي · ١٫٢٥٠ ثانية')}</Text>
          <Text style={[s.muted,align]}>{tr('Review the center crop for ','راجع المقطع الأوسط لـ ')+assistant+tr(' on this screen only. Nothing is sent.',' على هذه الشاشة فقط. لن يُرسل شيء.')}</Text>
          {!crop?<Button label={tr('Select crop','اختيار المقطع')} onPress={selectFrame}/>:<>
            <View accessible accessibilityLabel={tr('Two by two crop, teal with one yellow square','مقطع ٢ في ٢ أخضر مزرق مع مربع أصفر واحد')} style={{direction:'ltr'}}>
              {crop.pixels.map((row,y)=><View key={y} style={{flexDirection:'row'}}>
                {row.map((color,x)=><View key={x} style={{width:36,height:36,backgroundColor:color}}/>)}
              </View>)}
            </View>
            {marked?<Text accessibilityRole="alert" style={[s.result,align]}>{tr('Marked for local review','تم تحديده للمراجعة المحلية')}</Text>:
              <Button label={tr('Mark for local review','تحديد للمراجعة المحلية')} onPress={confirmFrame}/>}
            <Button label={tr('Dismiss','إغلاق')} onPress={dismiss}/>
          </>}
        </View>}
        {entries.map(item=><View key={item.id} style={s.card}>
          <Text selectable style={[s.text,align]}>{item.text}</Text>
          <Text selectable style={[s.result,align]}>{assistant} · {item.mode==='sar'?summary(item.text):tr('Saved here','محفوظ هنا')}</Text>
          <View style={s.row}>
            <Button label={tr('Edit','تعديل')} disabled={!canEdit} onPress={()=>act({kind:'edit',id:item.id})}/>
            <Button label={item.pinned?tr('Unpin…','إلغاء التثبيت…'):tr('Pin…','تثبيت…')} selected={item.pinned} onPress={()=>reviewPin(item.id)}/>
            {tab==='work'&&<Button danger disabled={thread.editing===item.id} label={tr('Delete…','حذف…')}
              onPress={()=>{dismiss();setRemoval({kind:'remove',role,id:item.id,revision:state.revision})}}/>}
          </View>
          {removal?.id===item.id&&removal.role===role&&removal.revision===state.revision&&<>
            <Text accessibilityRole="alert" style={[s.text,align]}>{tr('Delete this entry and its pin from this phone? This cannot be undone.',
              'هل تريد حذف هذا السجل وتثبيته من هذا الهاتف؟ لا يمكن التراجع عن الحذف.')}</Text>
            <View style={s.row}>
              <Button label={tr('Keep','احتفاظ')} onPress={dismiss}/>
              <Button danger label={tr('Delete entry','حذف السجل')} onPress={()=>{if(AppState.currentState==='active')act(removal)}}/>
            </View>
          </>}
        </View>)}
        {tab==='work'&&<Button danger label={tr('Clear conversation','مسح المحادثة')} onPress={erase}/>}
      </>}
    </ScrollView>
    {!!problem&&<Text accessibilityRole="alert" style={[s.red,align]}>{problem}</Text>}
    {refused&&<Text accessibilityRole="alert" style={[s.red,align]}>{tr('No change saved. Review the current draft again.',
      'لم يُحفظ أي تغيير. راجع المسودة الحالية مجددًا.')}</Text>}
    {editSaved&&<Text accessibilityRole="alert" style={[s.result,align]}>{tr('Edit saved locally.','حُفظ التعديل محليًا.')}</Text>}
    {tab==='ai'&&<View style={s.composer}>
      <TextInput multiline autoCorrect={false} style={[s.input,align]} maxLength={2048} value={aiPrompt}
        accessibilityLabel={tr('Ask XBot AI','اسأل إكس بوت')} placeholder={tr('Ask your local AI assistant…','اسأل مساعد الذكاء الاصطناعي المحلي…')}
        placeholderTextColor="#596965" onChangeText={setAiPrompt}/>
      <View style={s.row}>
        <Button selected disabled={aiBusy||!aiPrompt.trim()} label={aiBusy?tr('Thinking…','جارٍ التوليد…'):tr('Send','إرسال')} onPress={async()=>{
          setAiBusy(true)
          const text=aiPrompt;setAiPrompt('')
          const res=await ai.sendMessage(text)
          setAiState(res.state);setAiBusy(false)
        }}/>
        {aiBusy&&<Button danger label={tr('Stop','إيقاف')} onPress={()=>{ai.stop()}}/>}
      </View>
    </View>}
    {tab==='chat'&&<View style={s.composer}>
      <TextInput key={role} multiline autoCorrect={false} style={[s.input,align]} maxLength={2048} value={thread.draft}
        accessibilityLabel={tr('Local draft','مسودة محلية')} placeholder={tr('Write a note or enter amounts','اكتب ملاحظة أو مبالغ')}
        placeholderTextColor="#596965" onChangeText={text=>act({kind:'draft',text})}/>
      <View style={s.row}>
        {!editor&&<Button label={tr('Save note','حفظ ملاحظة')} selected={role==='personal'}
          disabled={!thread.draft.trim()} onPress={()=>act({kind:'save',mode:'note'})}/>}
        {!editor&&<Button label={tr('Total SAR','حساب المبلغ')} selected={role==='ze'}
          disabled={!thread.draft.trim()} onPress={()=>act({kind:'save',mode:'sar'})}/>}
        {editor&&<Button selected label={tr('Review changes','مراجعة التغييرات')} onPress={preview}
          disabled={!thread.draft.trim()||editor.text===thread.draft.trim()}/>}
        {editor&&<Button label={tr('Cancel edit','إلغاء التعديل')} onPress={()=>act({kind:'cancel'})}/>}
      </View>
    </View>}
    <View style={s.row}>{tabs.map(([key,label])=><Button key={key} label={label} selected={tab===key} onPress={()=>{dismiss();setEditSaved(false);setTab(key)}}/>)}</View>
  </KeyboardAvoidingView>
}

export default function App(){
  const [phone,setPhone]=useState<Phone>()
  const [ai,setAi]=useState<MobileAI>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let db:ReturnType<typeof openDatabaseSync>|undefined
    try{
      db=openDatabaseSync('ze-local-v1.db')
      const key='ze.work.intent.v1'
      setPhone(localPhone(db,'local',{
        active:()=>AppState.currentState==='active',
        nonce:()=>uuid.v4(),
        store:value=>SecureStore.setItem(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY}),
        read:()=>SecureStore.getItem(key)
      }))
      setAi(createIndependentMobileAssistant(db))
    }
    catch{setFailed(true)}
    return ()=>db?.closeSync()
  },[])
  return <SafeAreaProvider><SafeAreaView style={s.surface}>
    <StatusBar barStyle="dark-content"/>
    {phone&&ai?<Desk phone={phone} ai={ai}/>:<Text style={s.text} accessibilityRole="alert">
      {failed?'Local storage unavailable · التخزين المحلي غير متاح':'Opening… · جارٍ الفتح'}
    </Text>}
  </SafeAreaView></SafeAreaProvider>
}

const s=StyleSheet.create({
  surface:{flex:1,backgroundColor:'#F4F6F1'},
  page:{flex:1,width:'100%',maxWidth:680,alignSelf:'center',paddingHorizontal:14,gap:6},
  row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:6,justifyContent:'space-between'},
  title:{fontSize:27,fontWeight:'800',letterSpacing:-1,color:'#143B36'},
  heading:{fontSize:23,fontWeight:'600',color:'#143B36'},
  button:{minHeight:46,minWidth:46,paddingHorizontal:12,paddingVertical:8,borderRadius:16,backgroundColor:'#E3ECE6',justifyContent:'center'},
  selected:{backgroundColor:'#106352'},label:{color:'#143B36',fontWeight:'600',fontSize:15},white:{color:'#FFFFFF'},
  content:{gap:12,paddingVertical:10},card:{padding:16,borderRadius:20,backgroundColor:'#FFFFFF',gap:12},
  text:{fontSize:17,lineHeight:25,color:'#193431'},muted:{fontSize:15,lineHeight:21,color:'#4C605A'},
  result:{fontWeight:'600',fontSize:17,color:'#106352'},red:{color:'#9D2424'},
  composer:{gap:6,paddingVertical:6},
  input:{backgroundColor:'#FFFFFF',borderRadius:14,fontSize:17,padding:12,minHeight:56,maxHeight:130,color:'#143B36',borderWidth:1,borderColor:'#A6BAB1'},
  right:{textAlign:'right',writingDirection:'rtl'},left:{textAlign:'left',writingDirection:'ltr'}
})
