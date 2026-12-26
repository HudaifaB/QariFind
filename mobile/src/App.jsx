import React, {useEffect,useRef,useState} from 'react';
import {AppState,Keyboard,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {chooseAudio,listen,SECONDS} from './capture.js';
import {identify} from './model.js';
import {storage} from './device-storage.js';
import {forgetReciter,readRemembered,rememberReciter} from './remembered.js';
import {saveMatchFeedback} from './feedback.js';

const C={paper:'#f4f1e7',forest:'#1a3028',ink:'#22372e',muted:'#4a6055',rule:'#c7cebe',lime:'#cdeaa9',white:'#fffdf5'};
const bars=[10,16,24,33,23,14,9];

function Action({children,onPress,disabled=false,primary=false}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.action,primary && s.primary,pressed && s.pressed,disabled && s.disabled]}>
    <Text style={[s.actionText,primary && s.primaryText]}>{children}</Text>
  </Pressable>;
}

function QariFind() {
  const [entries,setEntries]=useState(()=>readRemembered(storage));
  const [mode,setMode]=useState('idle');
  const [left,setLeft]=useState(SECONDS);
  const [status,setStatus]=useState([]);
  const [result,setResult]=useState(null);
  const [rating,setRating]=useState('');
  const [name,setName]=useState('');
  const [note,setNote]=useState('');
  const [saved,setSaved]=useState(false);
  const [showLibrary,setShowLibrary]=useState(false);
  const [pendingForget,setPendingForget]=useState('');
  const active=useRef(null);
  const busy=mode!=='idle';

  useEffect(()=>{
    const sub=AppState.addEventListener('change',next=>{
      if (next==='background') active.current?.recording?.abort();
    });
    return ()=>{sub.remove();active.current?.recording?.abort();};
  },[]);

  async function search(source) {
    if (active.current) return;
    const operation={recording:source==='mic'?new AbortController():null};
    active.current=operation;
    setMode(source==='mic'?'starting':'picking');
    setResult(null);setName('');setNote('');setRating('');setStatus([]);setSaved(false);
    try {
      const pcm = source==='mic' ? await listen(operation.recording.signal,seconds=>{setMode('listening');setLeft(seconds);}) : await chooseAudio();
      if (!pcm) return;
      setMode('thinking');
      const match=await identify(pcm,(title,detail)=>setStatus([title,detail]),readRemembered(storage));
      setResult({...match,matchId:`${Date.now()}-${Math.random().toString(36).slice(2,8)}`});
    } catch(e) {setNote(e.message || 'Could not analyze that clip. Please try again.');}
    finally {active.current=null;setMode('idle');setStatus([]);}
  }
  const winner=result?.accepted?result.first:null;
  const snapshot={matchId:result?.matchId,reciterId:winner?.id ?? null,reciterName:winner?.name ?? null};
  function vote(value,actual='') {
    if (!saveMatchFeedback(storage,snapshot,value,actual)) {setNote('Feedback couldn’t be saved on this phone.');return false;}
    setRating(value);
    setNote(value==='incorrect'?'':'Feedback saved on this phone.');
    return true;
  }
  function remember() {
    const chosen=name.trim() || (rating==='correct'?winner?.name:'') || '';
    const outcome=rememberReciter(storage,chosen,result.voiceReference);
    if (outcome==='saved') {
      setEntries(readRemembered(storage));setSaved(true);setNote(`Remembered ${chosen} on this phone.`);
    } else setNote(outcome==='full'?'Your list is full. Forget a reciter to make room.':'Couldn’t save that sample. Enter a name and try again.');
  }
  function forget() {
    const ok=forgetReciter(storage,pendingForget);
    setNote(ok?`Forgot ${pendingForget}.`:'Couldn’t remove that voiceprint.');
    if(ok) setEntries(readRemembered(storage));
    setPendingForget('');
  }
  const editable=Boolean(result && (!winner || rating==='incorrect'));
  const supplemental=Boolean(result?.voiceReference && winner && rating==='correct');
  const mainLabel=mode==='listening'?`Cancel recording, ${left} seconds remaining`:'Listen';
  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="dark-content" backgroundColor={C.paper}/>
    <ScrollView automaticallyAdjustKeyboardInsets={Platform.OS==='ios'}
      keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
      keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
      <View style={s.masthead}>
        <Text style={s.wordmark} accessibilityRole="header">QariFind</Text>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:showLibrary}} onPress={()=>setShowLibrary(v=>!v)} style={s.libraryLink}>
          <Text style={s.libraryText}>Remembered{entries.length?` (${entries.length})`:''}</Text>
        </Pressable>
      </View>
      {showLibrary && <View style={s.library}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Remembered reciters</Text>
        {!entries.length && <Text style={s.detail}>Voiceprints you choose to save will appear here.</Text>}
        {entries.map(entry=><View key={entry.name} style={s.listRow}>
          <View style={s.flex}><Text style={s.label}>{entry.name}</Text><Text style={s.detail}>{entry.vectors.length} {entry.vectors.length===1?'sample':'samples'}</Text></View>
          <Action onPress={()=>setPendingForget(entry.name)} disabled={busy}>Forget</Action>
        </View>)}
        {!!pendingForget && <View><Text style={s.detail}>Remove all saved samples for {pendingForget}?</Text>
          <View style={s.buttons}><Action onPress={forget} disabled={busy}>Remove samples</Action><Action onPress={()=>setPendingForget('')}>Cancel</Action></View></View>}
      </View>}
      <View style={s.hero}>
        <Text accessibilityRole="header" style={s.title}>Who’s reciting?</Text>
        <Text style={s.sub}>Play a Qur’an recitation nearby. QariFind listens for about 12 seconds.</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={mainLabel}
          disabled={busy && mode!=='listening'}
          onPress={()=>mode==='listening'?active.current?.recording?.abort():search('mic')}
          style={({pressed})=>[s.outerDial,pressed && s.pressed]}>
          <View style={[s.dial,mode==='listening' && s.dialActive]}>
            <View style={s.wave} accessible={false}>
              {bars.map((height,i)=><View key={i} style={[s.bar,{height},mode==='listening' && s.activeBar]}/>)}
            </View>
            <Text style={[s.dialLabel,mode==='listening' && s.activeLabel]}>{mode==='listening'?`${left}s`:busy?'Working':'Listen'}</Text>
          </View>
        </Pressable>
        {mode==='listening'?<Text style={s.detail}>Tap the dial to cancel</Text>:
          <Pressable accessibilityRole="button" disabled={busy} onPress={()=>search('file')} style={s.fileLink}>
            <Text style={[s.fileText,busy && s.disabled]}>Choose an audio clip  ↗</Text>
          </Pressable>}
      </View>
      {!!status.length && <View style={s.result} accessibilityLiveRegion="polite">
        <Text style={s.sectionTitle}>{status[0]}</Text><Text style={s.detail}>{status[1]}</Text>
      </View>}
      {result && <View style={s.result} accessibilityLiveRegion="polite">
        <Text style={s.eyebrow}>{winner?(winner.remembered?'FROM YOUR SAVED SAMPLES':'POSSIBLE MATCH'):'NO CONFIDENT MATCH'}</Text>
        <Text accessibilityRole="header" style={s.sectionTitle}>{winner?.name ?? 'Try another passage'}</Text>
        {!!winner?.arabic && <Text style={s.detail}>{winner.arabic}</Text>}
        {!winner && <Text style={s.detail}>{result.reason || 'If you know the reciter, you can save a sample of their voice.'}</Text>}
        {winner && <View style={s.buttons}>
          <Action onPress={()=>vote('correct')} disabled={rating==='correct'}>Correct</Action>
          <Action onPress={()=>vote('incorrect')} disabled={rating==='incorrect'}>Incorrect</Action>
        </View>}
        {(editable || supplemental) && result.voiceReference && <View style={s.form}>
          {editable && <>
            <Text style={s.label}>Who was it?</Text>
            <TextInput accessibilityLabel="Reciter name" placeholder="Reciter’s name" placeholderTextColor={C.muted} autoCorrect={false}
              autoCapitalize="words" returnKeyType="done" onSubmitEditing={Keyboard.dismiss} maxLength={120} value={name} onChangeText={v=>{setName(v);setSaved(false);}} style={s.input}/>
          </>}
          <View style={s.buttons}>
            <Action primary onPress={remember} disabled={saved || (editable && !name.trim())}>{saved?'Sample saved':supplemental?'Save another sample':'Remember this reciter'}</Action>
            {editable && <Action onPress={()=>vote(winner?'incorrect':'no-match',name)} disabled={!name.trim()}>Save name only</Action>}
          </View>
          <Text style={s.detail}>Only save samples of public reciters.</Text>
        </View>}
      </View>}
      {!!note && <Text accessibilityLiveRegion="polite" style={s.notice}>{note}</Text>}
      <Text style={s.footer}>Audio is analyzed on this phone, never uploaded.</Text>
    </ScrollView>
  </SafeAreaView>;
}

export default function App(){return <SafeAreaProvider><QariFind/></SafeAreaProvider>;}
const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:C.paper},page:{alignSelf:'center',width:'100%',maxWidth:560,paddingHorizontal:24,paddingBottom:32},
  masthead:{minHeight:60,flexDirection:'row',justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderColor:C.rule},
  wordmark:{fontFamily:'serif',fontSize:24,fontWeight:'700',color:C.ink},libraryLink:{minHeight:44,justifyContent:'center',paddingHorizontal:2},
  libraryText:{color:C.ink,fontSize:14,fontWeight:'700'},hero:{alignItems:'flex-start',paddingTop:33,paddingBottom:23},
  title:{fontFamily:'serif',fontSize:49,letterSpacing:-2,color:C.ink},sub:{fontSize:16,lineHeight:24,color:C.muted,marginTop:7,maxWidth:290},
  outerDial:{alignSelf:'center',marginTop:30,marginBottom:15,borderWidth:1,borderColor:C.rule,borderRadius:130,padding:10},
  dial:{width:150,height:150,borderRadius:100,justifyContent:'center',alignItems:'center',backgroundColor:C.forest,gap:7},
  dialActive:{backgroundColor:C.lime},wave:{flexDirection:'row',gap:5,alignItems:'center',height:35},bar:{width:3,borderRadius:2,backgroundColor:C.lime},
  activeBar:{backgroundColor:C.forest},dialLabel:{fontSize:17,fontWeight:'700',color:C.white},activeLabel:{color:C.forest},
  fileLink:{alignSelf:'center',minHeight:44,justifyContent:'center',paddingHorizontal:12},fileText:{color:C.ink,fontSize:15,fontWeight:'700',textDecorationLine:'underline'},
  result:{paddingVertical:19,borderTopWidth:1,borderColor:C.rule,gap:6},sectionTitle:{fontFamily:'serif',fontSize:28,color:C.ink},
  eyebrow:{letterSpacing:1.1,fontSize:11,fontWeight:'700',color:C.muted},detail:{color:C.muted,fontSize:14,lineHeight:21},
  buttons:{paddingTop:7,flexDirection:'row',flexWrap:'wrap',gap:8},action:{borderWidth:1,borderColor:C.rule,borderRadius:6,minHeight:44,justifyContent:'center',paddingHorizontal:11},
  primary:{backgroundColor:C.forest,borderColor:C.forest},primaryText:{color:C.white},actionText:{fontSize:14,color:C.ink,fontWeight:'700'},pressed:{opacity:.75},disabled:{opacity:.5},
  form:{marginTop:10,gap:7},label:{color:C.ink,fontSize:15,fontWeight:'700'},input:{color:C.ink,minHeight:46,padding:10,borderWidth:1,borderColor:C.rule,borderRadius:6,fontSize:16,backgroundColor:C.white},
  library:{paddingVertical:14,gap:8},flex:{flex:1},listRow:{flexDirection:'row',alignItems:'center',gap:8,borderTopWidth:1,borderColor:C.rule,paddingTop:8},
  notice:{fontSize:15,color:C.ink,marginVertical:8},footer:{color:C.muted,borderTopWidth:1,borderColor:C.rule,paddingTop:12,fontSize:13,lineHeight:19},
});
