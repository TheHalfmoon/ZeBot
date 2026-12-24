// AUTH-1 PocketPal P01 active role and composer adapted to a local-only editor.
// MIT © 2024 Asghar Ghorbani. See README.md for attribution and changes.
import React,{useEffect,useRef,useState} from 'react'
import {Alert,KeyboardAvoidingView,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native'
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context'
import {openDatabaseSync} from 'expo-sqlite'
import {balance,localPhone,type Action} from './index'

type Phone=ReturnType<typeof localPhone>
type Tab='chat'|'review'|'work'

function Button({label,onPress,selected=false,disabled=false,danger=false}:{
  label:string,onPress:()=>void,selected?:boolean,disabled?:boolean,danger?:boolean
}){
  return <Pressable accessibilityRole="button" accessibilityState={{selected,disabled}}
    disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.button,selected&&s.selected,{opacity:disabled ? 0.45 : pressed ? 0.68 : 1}]}>
    <Text style={[s.label,selected&&s.white,danger&&s.red]}>{label}</Text>
  </Pressable>
}

function Desk({phone}:{phone:Phone}){
  const [state,setState]=useState(phone.state)
  const [tab,setTab]=useState<Tab>('chat')
  const [ar,setArabic]=useState(false)
  const [problem,setProblem]=useState('')
  const [editSaved,setEditSaved]=useState(false)
  const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null)
  const tr=(en:string,arabic:string)=>ar?arabic:en
  const align=ar?s.right:s.left
  const role=state.role
  const thread=state[role]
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
    setEditSaved(false)
    try{
      phone.apply(action)
      setState(phone.state())
      setProblem('')
      if(action.kind==='save'){
        if(editor)setEditSaved(true)
        else requestAnimationFrame(()=>scroll.current?.scrollToEnd())
      }
      if(action.kind==='edit')setTab('chat')
    }catch(error){
      const detail=error instanceof Error?error.message:''
      setProblem(detail==='Invalid local entry'&&action.kind==='save'?
        tr('Use numbers with + or − and an optional limit, like 70 − 5 + 30 = 100.',
          'استخدم الأرقام مع + أو − وحد اختياري مثل ٧٠ − ٥ + ٣٠ = ١٠٠.') :
        detail==='thread full'?tr('100 entries saved. Edit an entry or clear this conversation.',
          'تم حفظ ١٠٠ سجل. عدّل سجلًا أو امسح المحادثة.') :
        tr('Change not saved. Reopen the app and check storage.','لم يُحفظ التغيير. أعد فتح التطبيق وتحقق من التخزين.'))
    }
  }
  function erase(){
    const revision=state.revision
    Alert.alert(tr('Clear this conversation?','مسح هذه المحادثة؟'),assistant+' · '+
      tr('Removes its draft, saved entries and pins from this phone.','سيتم حذف المسودة والسجلات والعناصر المثبتة من هذا الهاتف.'),[
      {text:tr('Cancel','إلغاء'),style:'cancel'},
      {text:tr('Clear','مسح'),style:'destructive',onPress:()=>{
        if(phone.state().revision===revision)act({kind:'erase'})
      }}
    ])
  }
  const tabs:[Tab,string][]=[['chat',tr('Conversation','المحادثة')],['review',tr('Needs you','بانتظارك')],['work',tr('Work','أعمالي')]]
  const entries=tab==='work'?[...thread.items].reverse().sort((a,b)=>Number(b.pinned)-Number(a.pinned)):thread.items
  const canEdit=thread.editing===null&&!thread.draft
  return <KeyboardAvoidingView style={[s.page,{direction:ar?'rtl':'ltr'}]} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={s.row}>
      <Text style={s.title} accessibilityRole="header">ZeBot</Text>
      <Button label={ar?'English':'العربية'} onPress={()=>setArabic(!ar)}/>
    </View>
    {tab!=='review'&&<View style={s.row}>
      <Button label={tr('Ze','زي')} selected={role==='ze'} onPress={()=>act({kind:'role',role:'ze'})}/>
      <Button label={tr('Personal assistant','مساعدي')} selected={role==='personal'} onPress={()=>act({kind:'role',role:'personal'})}/>
    </View>}
    <ScrollView key={tab+role} ref={scroll} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={[s.muted,align]}>{claims}</Text>
      {tab==='review'?<>
        <Text style={[s.heading,align]}>{tr('No connected device','لا يوجد جهاز متصل')}</Text>
        <Text style={[s.text,align]}>{tr('Background warnings are unavailable. Notifications cannot approve requests. No decision will be queued.',
          'تنبيهات الخلفية غير متاحة. الإشعارات لا تمنح الموافقة ولن تُحفظ قرارات للإرسال لاحقًا.')}</Text>
      </>:<>
        {!entries.length&&<View style={s.card}>
          <Text style={[s.heading,align]}>{tab==='work'?tr('No saved work yet','لا توجد أعمال محفوظة'):
            role==='ze'?tr('Start a local conversation','ابدأ محادثة محلية'):tr('Keep a private draft','احتفظ بمسودة محلية')}</Text>
          <Text style={[s.text,align]}>{tr('Save text as a note or enter amounts. Use = for a spending limit.',
            'احفظ النص كملاحظة أو أدخل المبالغ. استخدم = لتحديد حد الإنفاق.')}</Text>
          {tab==='chat'&&<Button label={tr('Try 70 − 5 + 30 = 100','جرّب ٧٠ − ٥ + ٣٠ = ١٠٠')}
            disabled={!canEdit} onPress={()=>act({kind:'draft',text:tr('70 − 5 + 30 = 100','٧٠ − ٥ + ٣٠ = ١٠٠')})}/>}
        </View>}
        {entries.map(item=><View key={item.id} style={s.card}>
          <Text selectable style={[s.text,align]}>{item.text}</Text>
          <Text selectable style={[s.result,align]}>{assistant} · {item.mode==='sar'?summary(item.text):tr('Saved here','محفوظ هنا')}</Text>
          <View style={s.row}>
            <Button label={tr('Edit','تعديل')} disabled={!canEdit} onPress={()=>act({kind:'edit',id:item.id})}/>
            <Button label={item.pinned?tr('Unpin','إلغاء التثبيت'):tr('Pin','تثبيت')} selected={item.pinned} onPress={()=>act({kind:'pin',id:item.id})}/>
          </View>
        </View>)}
        {tab==='work'&&<Button danger label={tr('Clear conversation','مسح المحادثة')} onPress={erase}/>}
      </>}
    </ScrollView>
    {!!problem&&<Text accessibilityRole="alert" style={[s.red,align]}>{problem}</Text>}
    {editSaved&&<Text accessibilityRole="alert" style={[s.result,align]}>{tr('Edit saved locally.','حُفظ التعديل محليًا.')}</Text>}
    {tab==='chat'&&<View style={s.composer}>
      <TextInput key={role} multiline style={[s.input,align]} maxLength={2048} value={thread.draft}
        accessibilityLabel={tr('Local draft','مسودة محلية')} placeholder={tr('Write a note or enter amounts','اكتب ملاحظة أو مبالغ')}
        placeholderTextColor="#596965" onChangeText={text=>act({kind:'draft',text})}/>
      <View style={s.row}>
        {(!editor||editor.mode==='note')&&<Button label={tr('Save note','حفظ ملاحظة')} selected={role==='personal'||!!editor}
          disabled={!thread.draft.trim()} onPress={()=>act({kind:'save',mode:'note'})}/>}
        {(!editor||editor.mode==='sar')&&<Button label={tr('Total SAR','حساب المبلغ')} selected={role==='ze'||!!editor}
          disabled={!thread.draft.trim()} onPress={()=>act({kind:'save',mode:'sar'})}/>}
        {editor&&<Button label={tr('Cancel edit','إلغاء التعديل')} onPress={()=>act({kind:'cancel'})}/>}
      </View>
    </View>}
    <View style={s.row}>{tabs.map(([key,label])=><Button key={key} label={label} selected={tab===key} onPress={()=>{setEditSaved(false);setTab(key)}}/>)}</View>
  </KeyboardAvoidingView>
}

export default function App(){
  const [phone,setPhone]=useState<Phone>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    let db:ReturnType<typeof openDatabaseSync>|undefined
    try{db=openDatabaseSync('ze-local-v1.db');setPhone(localPhone(db,'local'))}
    catch{setFailed(true)}
    return ()=>db?.closeSync()
  },[])
  return <SafeAreaProvider><SafeAreaView style={s.surface}>
    <StatusBar barStyle="dark-content"/>
    {phone?<Desk phone={phone}/>:<Text style={s.text} accessibilityRole="alert">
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
