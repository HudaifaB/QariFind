import {similarReciters,referenceInitials} from './reciter-directory.js';
import {throwIfCancelled} from './operation.js';
import {createAccessibilityDelivery} from './accessibility-delivery.js';
import {nameLanguage} from './name-language.js';
import React, {createContext,useContext,useEffect,useRef,useState} from 'react';
import {AccessibilityInfo,ActivityIndicator,AppState,Clipboard,findNodeHandle,Image,Keyboard,Linking,Platform,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,useColorScheme,useWindowDimensions,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {loadAsync} from 'expo-font';
import {RECORD_SECONDS as SECONDS} from './audio-limits.js';
import {identify,modelFilesAvailable,prepareModel} from './model.js';
import {ModelSetupError} from './model-download.js';
import {storage} from './device-storage.js';
import {forgetReciter,inspectRemembered,readRemembered,rememberReciter,rememberedStorageMessage,rememberedKey} from './remembered.js';
import {saveMatchFeedback} from './feedback.js';
import portraitCredits from '../assets/reciters/credits.json';
import portraits from './portraits.js';

const light={paper:'#f4f1e7',forest:'#1a3028',ink:'#223429',muted:'#536055',rule:'#cbcdbd',lime:'#cdeaa9',white:'#fffdf5',active:'#f4cbaa',onDark:'#c9d9c8',controlBorder:'#7d9081',darkBorder:'#92aa94',danger:'#813b2e',focus:'#416450',primary:'#1a3028',onPrimary:'#fffdf5',completed:'#e6e9d8',onCompleted:'#1a3028',input:'#fffdf5'};
const dark={...light,paper:'#14221c',ink:'#f4f1e7',muted:'#bdcdbd',rule:'#536e5c',controlBorder:'#8da28e',danger:'#ffc2af',focus:'#cdeaa9',primary:'#cdeaa9',onPrimary:'#1a3028',completed:'#304c3e',onCompleted:'#f4f1e7',input:'#20372c'};
const ThemeContext=createContext(null);
const T={
  display:{fontFamily:Platform.select({ios:'Georgia',default:'serif'}),fontWeight:'400'},
  body:{fontSize:16,lineHeight:25},
  secondary:{fontSize:15,lineHeight:23},
  label:{fontSize:15,lineHeight:21,fontWeight:'600'},
  control:{fontSize:16,lineHeight:22,fontWeight:'600'},
  meta:{fontSize:13,lineHeight:20}
};
const arabicName = value => /[\u0600-\u06ff\u0750-\u077f\u0870-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(value ?? '');
const FILE_REQUIREMENTS='Try MP3, WAV or M4A. 6 seconds to 5 minutes, up to 25 MB. We analyze up to the first 27 seconds.';
const REMEMBER_HELP='Your chosen reciter and a voiceprint (a digital summary of the voice) are saved for future searches on this phone. Use public recitations only when you know the reciter’s name.';
const ANOTHER_SAMPLE_HELP='Adds another voiceprint for future searches on this phone. The 3 newest samples are kept for each reciter.';
const AUDIO_PRIVACY='QariFind analyzes audio on this phone without uploading it.';
const bars=[8,16,24,34,24,16,8];
const logo=require('../assets/adaptive.png');
const S={small:8,medium:12,large:16,section:24,card:16,control:8};


function Action({children,onPress,disabled=false,primary=false,onDark=false,hint,selected=false,danger=false,fill=false,completed=false,buttonRef,accessibilityLabel}) {
  const {s}=useContext(ThemeContext);
  const [focused,setFocused]=useState(false);
  return <Pressable ref={buttonRef} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={hint}
    accessibilityState={{disabled,selected}} disabled={disabled} onPress={onPress}
    onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    style={({pressed})=>[s.action,(primary || selected) && s.primary,onDark && s.darkAction,fill && s.fillAction,onDark && primary && s.darkPrimary,
      danger && s.danger,completed && s.completed,focused && (onDark?s.darkFocused:s.focused),pressed && s.pressed,disabled && !selected && !completed && s.disabled]}>
    <Text style={[s.actionText,(primary || selected) && s.primaryText,onDark && s.darkActionText,onDark && !fill && s.darkAccentText,onDark && primary && s.darkPrimaryText,danger && s.dangerText,completed && s.completedText]}>{children}</Text>
  </Pressable>;
}

function FileOption({onPress,disabled=false,onDark=false,centered=false}) {
  const {s}=useContext(ThemeContext);
  return <View style={[s.fileOption,onDark && !centered && s.darkFileOption]}>
    <Pressable accessibilityRole="button" accessibilityHint={FILE_REQUIREMENTS} accessibilityState={{disabled}}
      disabled={disabled} onPress={onPress} style={({pressed})=>[onDark?s.resultFile:s.fileLink,centered && s.centeredFile,pressed && s.pressed]}>
      <Text style={[onDark?s.resultFileText:s.fileText,disabled && s.disabled]}>Choose an audio clip</Text>
    </Pressable>
    <Text style={[s.fileRequirements,onDark && s.darkFileRequirements,centered && s.centeredText]}>{FILE_REQUIREMENTS}</Text>
  </View>;
}

function ModelWork({status,onCancel,cancelLabel,cancelling,titleRef}) {
  const {C,s}=useContext(ThemeContext);
  const [title,detail,fraction,phase]=status;
  const downloading=phase==='download';
  const determinate=typeof fraction==='number';
  return <View style={s.workCard}>
    <Text ref={titleRef} accessible accessibilityRole="header" style={s.workTitle}>{title}</Text>
    <Text style={s.workDetail}>{downloading?'These files enable voice recognition on this phone.':detail}</Text>
    {determinate ? <View accessible accessibilityRole="progressbar" accessibilityLabel={downloading?'Model download progress':'Voice comparison progress'} accessibilityValue={{min:0,max:100,now:Math.floor(fraction*100),text:detail}} style={s.progressTrack}>
      <View style={[s.progressFill,{width:`${fraction*100}%`}]}/>
    </View> : <ActivityIndicator accessibilityLabel={cancelling?'Cancelling operation':downloading?'Downloading model files':'Preparing audio or model files'} color={C.lime} style={s.workSpinner}/>}
    {downloading && <Text style={s.downloadProgress}>{detail}</Text>}
    <View style={s.buttons}><Action onDark onPress={onCancel} disabled={cancelling}>{cancelLabel}</Action></View>
  </View>;
}

function QariFind() {
  const {C,s,isDark}=useContext(ThemeContext);
  const [arabicFontLoaded,setArabicFontLoaded]=useState(false);
  const arabicFont=arabicFontLoaded ? s.arabicFont : null;
  const [library,setLibrary]=useState(()=>inspectRemembered(storage));
  const {status:libraryState,entries}=library;
  const libraryIssue=rememberedStorageMessage(libraryState);
  const [mode,setMode]=useState('idle');
  const [left,setLeft]=useState(SECONDS);
  const [status,setStatus]=useState([]);
  const [result,setResult]=useState(null);
  const [rating,setRating]=useState('');
  const [name,setName]=useState('');
  const [nameFocused,setNameFocused]=useState(false);
  const [note,setNote]=useState('');
  const consumedMatch=useRef(null);
  const [showLibrary,setShowLibrary]=useState(false);
  const [pendingForget,setPendingForget]=useState(null);
  const pendingForgetRef=useRef(null);
  pendingForgetRef.current=pendingForget;
  const [operationNotice,setOperationNotice]=useState('');
  const [creditsError,setCreditsError]=useState('');
  const [libraryNotice,setLibraryNotice]=useState('');
  const [copyNote,setCopyNote]=useState('');
  const [portraitFailed,setPortraitFailed]=useState(false);
  const [setupState,setSetupState]=useState(()=>modelFilesAvailable()?'cached':'needed');
  const [setupIssue,setSetupIssue]=useState('');
  const active=useRef(null);
  const scroll=useRef(null);
  const homeTitle=useRef(null),dial=useRef(null),listenHint=useRef(null),workTitle=useRef(null),resultTitle=useRef(null);
  const noticeRef=useRef(null),libraryHeading=useRef(null),libraryToggle=useRef(null),confirmationPrompt=useRef(null),libraryNoticeRef=useRef(null);
  const forgetButtons=useRef(new Map());
  const [foreground,setForeground]=useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  const [a11yRequest,setA11yRequest]=useState(null);
  const delivery=useRef(null);
  if (!delivery.current) delivery.current=createAccessibilityDelivery({
    isEnabled:()=>AccessibilityInfo.isScreenReaderEnabled().catch(()=>false),
    isActive:()=>!['background','inactive'].includes(AppState.currentState),
    focus:node=>{
      const tag=findNodeHandle(node);
      if (tag == null) return false;
      AccessibilityInfo.setAccessibilityFocus(tag);
      return true;
    },
    announce:message=>{
      if (Platform.OS==='ios') AccessibilityInfo.announceForAccessibilityWithOptions(message,{queue:true});
      else AccessibilityInfo.announceForAccessibility(message);
    }
  });
  function communicate(message,target=null,announceAfterFocus=false) {
    setA11yRequest(delivery.current.request(message,target,announceAfterFocus));
  }
  function refreshLibrary() {
    const snapshot=inspectRemembered(storage);
    setLibrary(snapshot);
    return snapshot;
  }
  useEffect(()=>{
    if (!foreground || !a11yRequest) return;
    const frame=requestAnimationFrame(()=>{
      void delivery.current.deliver(a11yRequest,target=>{
        if (target.startsWith('forget:')) return forgetButtons.current.get(target.slice(7));
        const targets={home:homeTitle,listen:dial,hint:listenHint,work:workTitle,result:resultTitle,notice:noticeRef,
          library:libraryHeading,libraryToggle,libraryNotice:libraryNoticeRef,confirmation:confirmationPrompt};
        return targets[target]?.current;
      });
    });
    return ()=>cancelAnimationFrame(frame);
  },[a11yRequest,foreground]);

  const {width,fontScale}=useWindowDimensions();
  const compact=width<380 || fontScale>1.3;
  const needsArabic=Boolean(mode!=='idle' || result?.first?.arabic || arabicName(result?.first?.name) || (showLibrary && entries.some(entry=>arabicName(entry.name))));
  useEffect(()=>{
    if (!needsArabic || arabicFontLoaded) return;
    let active=true;
    void loadAsync({NotoNaskhArabic:require('../assets/fonts/NotoNaskhArabic-Regular.ttf')})
      .then(()=>{if(active)setArabicFontLoaded(true);}).catch(()=>{});
    return ()=>{active=false;};
  },[needsArabic,arabicFontLoaded]);
  const busy=mode!=='idle';
  const workMode=mode==='setup' || mode==='thinking' || mode==='cancelling';

  useEffect(()=>{
    const sub=AppState.addEventListener('change',next=>{
      setForeground(next==='active');
      if (next==='active') refreshLibrary();
      if (next==='background') {
        const interruptedRemoval=pendingForgetRef.current;
        setPendingForget(null);
        if (interruptedRemoval) communicate('Removal cancelled.',`forget:${rememberedKey(interruptedRemoval)}`,true);
        if (active.current?.phase !== 'picking' && active.current?.kind === 'search') cancelCurrent();
      }
    });
    return ()=>{sub.remove();active.current?.controller.abort();delivery.current.clear();};
  },[]);

  const wasWorking=useRef(false);
  useEffect(()=>{
    if (!busy) {wasWorking.current=false;return;}
    if (workMode && status[0]) {
      communicate(status[0],wasWorking.current?null:'work');
      wasWorking.current=true;
    } else if (mode==='starting') communicate('Allow microphone access to start listening.','hint');
    else if (mode==='listening') communicate('Listening. Tap the dial to cancel.','listen');
  },[mode,status[0]]);

  function presentNotice(message) {
    setOperationNotice(message);
    communicate(message,'notice');
  }

  function presentNote(message) {
    setNote(message);
    communicate(message);
  }

  function presentLibraryNotice(message,target=null) {
    setLibraryNotice(message);
    communicate(message,target);
  }

  function presentCopyNote(message) {
    setCopyNote(message);
    communicate(message);
  }

  function setupInterrupted(error) {
    const issue=error instanceof ModelSetupError?error.message:'Could not prepare the voice model. Please try again.';
    setSetupState('error');
    setSetupIssue(issue);
    return issue;
  }

  function cancelCurrent() {
    const task=active.current;
    if (!task || task.controller.signal.aborted) return;
    task.controller.abort();
    setMode('cancelling');
    setStatus(['Cancelling…','Finishing the current step and releasing resources.',null,'prepare']);
  }

  function begin(kind,phase) {
    if (active.current) return null;
    const task={kind,phase,controller:new AbortController()};
    active.current=task;
    delivery.current.clear();
    setA11yRequest(null);
    setMode(phase);setNameFocused(false);setOperationNotice('');setShowLibrary(false);setPendingForget(null);
    scroll.current?.scrollTo({y:0,animated:false});
    return task;
  }

  function updateFor(task) {
    return (...update)=>{
      if (active.current===task && !task.controller.signal.aborted) setStatus(update);
    };
  }

  function finish() {
    active.current=null;setMode('idle');setStatus([]);
  }

  async function downloadModel() {
    const task=begin('download','setup');
    if (!task) return;
    const signal=task.controller.signal;
    setStatus(['Checking voice model','Checking for model files saved on this phone.',null,'prepare']);
    try {
      await prepareModel(updateFor(task),signal);
      throwIfCancelled(signal);
      setSetupState('ready');
      presentNotice('Voice model ready. You can listen or choose an audio clip now.');
    } catch(error) {
      if (signal.aborted) {
        setSetupState(modelFilesAvailable()?'cached':'needed');
        presentNotice('Download cancelled. Completed model files can be reused.');
      } else {
        presentNotice(setupInterrupted(error));
      }
    } finally {finish();}
  }

  async function search(source) {
    const task=begin('search',source==='mic'?'starting':'picking');
    if (!task) return;
    const signal=task.controller.signal;
    const restored=message=>presentNotice(message+(result?' Previous result restored.':''));
    if (setupState==='ready') setSetupState('cached');
    try {
      const {listen,chooseAudio}=await import('./capture.js');
      throwIfCancelled(signal);
      const pcm=source==='mic'?await listen(signal,seconds=>{
        if (!signal.aborted) {task.phase='listening';setMode('listening');setLeft(seconds);}
      }):await chooseAudio(signal,()=>{
        task.phase='thinking';setMode('thinking');
        setStatus(['Reading the audio','Preparing the audio locally on this phone.',null,'reading']);
      });
      throwIfCancelled(signal);
      if (!pcm) {restored('Audio selection cancelled.');return;}
      task.phase='thinking';setMode('thinking');
      setStatus(['Reading the audio','Preparing the audio locally on this phone.',null,'reading']);
      const match=await identify(pcm,updateFor(task),readRemembered(storage),signal);
      throwIfCancelled(signal);
      if (modelFilesAvailable()) setSetupState('cached');
      if (match.reason && result) {restored(match.reason);return;}
      setName('');setNote('');setRating('');setCopyNote('');setPortraitFailed(false);
      consumedMatch.current=null;
      setResult({...match,matchId:`${Date.now()}-${Math.random().toString(36).slice(2,8)}`,savedName:null});
      communicate(match.accepted?`Possible match: ${match.first.name}`:'No confident match. Try another clip.','result');
    } catch(error) {
      if (signal.aborted) {
        setSetupState(modelFilesAvailable()?'cached':'needed');
        restored('Search cancelled.');
      } else if (error instanceof ModelSetupError) {
        restored(setupInterrupted(error));
      } else restored(error.message || 'Could not analyze that clip. Please try again.');
    } finally {finish();}
  }
  const winner=result?.accepted?result.first:null;
  const title=winner?.name ?? 'No confident match';
  const titleIsArabic=arabicName(title);
  const titleStartsArabic=arabicName(title.trim().charAt(0));
  const distinctArabic=Boolean(winner?.arabic?.trim() && winner.arabic.trim().normalize('NFC')!==title.trim().normalize('NFC'));
  const portrait=winner && Object.hasOwn(portraits,winner.id) && !portraitFailed ? portraits[winner.id] : null;
  const photoCredit=portrait ? portraitCredits[winner.id] : null;
  const referenceMatch=Boolean(winner?.id && !winner.id.startsWith('local:'));
  function copyName() {
    if (!winner) return;
    try {
      Clipboard.setString(winner.name);
      presentCopyNote('Name copied.');
    } catch {
      presentCopyNote('Touch and hold the name to copy it.');
    }
  }
  const snapshot={matchId:result?.matchId,reciterId:winner?.id ?? null,reciterName:winner?.name ?? null};
  function vote(value) {
    const saved=saveMatchFeedback(storage,snapshot,value);
    setRating(value);
    presentNote(saved?'Feedback saved on this phone.':'Feedback couldn’t be saved on this phone. You can still try to remember this reciter.');
  }
  function remember(candidate) {
    if (!result?.voiceReference || consumedMatch.current===result.matchId) return;
    const confirmed=rating==='correct' && winner;
    const reference=confirmed && result.references?.find(reciter=>reciter.id===winner.id);
    const chosen=candidate?.name ?? (confirmed ? winner.name : name.trim());
    const referenceId=candidate?.referenceId ?? (reference ? reference.id : undefined);
    if (!candidate && !confirmed && nameSuggestions.some(item=>!item.referenceId && item.key===rememberedKey({name:chosen}))) {
      presentNote('Choose the existing remembered reciter, or enter a different name to keep the samples separate.');
      return;
    }
    const outcome=rememberReciter(storage,chosen,result.voiceReference,referenceId);
    if (outcome==='saved' || outcome==='duplicate') {
      consumedMatch.current=result.matchId;
      setName(chosen);
      setResult(previous=>previous?.matchId===result.matchId
        ? {...previous,voiceReference:null,savedName:chosen} : previous);
      refreshLibrary();
      presentNote(outcome==='saved'
        ? `Voiceprint saved for ${chosen}. Future searches on this phone will compare against it.`
        : 'This voiceprint is already saved for this reciter.');
    } else {
      if (outcome==='corrupt' || outcome==='unavailable') refreshLibrary();
      presentNote(outcome==='conflict'?'This exact voiceprint is already saved under a different reciter. Check your remembered reciters before saving again.':
        outcome==='full'?'Your remembered reciters list is full. Forget a reciter to make room.':
        rememberedStorageMessage(outcome) || 'Couldn’t save the voiceprint. Check the name or try a clearer clip.');
    }
  }
  function forget() {
    if (active.current || !pendingForget) return;
    const ok=forgetReciter(storage,pendingForget.name,pendingForget.vectors,pendingForget.referenceId);
    const updated=refreshLibrary();
    setPendingForget(null);
    presentLibraryNotice(ok?`Removed all saved voiceprints for ${pendingForget.name} from this phone.`:
      rememberedStorageMessage(updated.status) || 'Couldn’t remove these voiceprints. They may have changed. Choose Forget again.','libraryNotice');
  }
  function toggleLibrary() {
    setPendingForget(null);
    if (showLibrary) {
      setShowLibrary(false);
      communicate('Remembered reciters closed.','libraryToggle');
    } else {
      refreshLibrary();
      setLibraryNotice('');
      setShowLibrary(true);
      communicate('Remembered reciters.','library');
    }
  }
  function requestForget(entry) {
    setLibraryNotice('');
    setPendingForget(entry);
    communicate(`Remove all saved voiceprints for ${entry.name}? This cannot be undone.`,'confirmation');
  }
  function cancelForget() {
    const entry=pendingForget;
    setPendingForget(null);
    communicate('Removal cancelled.',entry?`forget:${rememberedKey(entry)}`:'library',true);
  }
  const editable=Boolean(result && (!winner || rating==='incorrect'));
  const savedName=result?.savedName;
  const hasSample=Boolean(result?.voiceReference || savedName);
  const supplemental=Boolean(hasSample && winner && rating==='correct');
  const nameSuggestions=editable && result?.voiceReference ? similarReciters(name,result.references,libraryState==='ready'?entries:[]) : [];
  const rememberHelp=savedName?`This search’s voiceprint was saved for ${savedName}. Start another search to save a different sample.`:supplemental?ANOTHER_SAMPLE_HELP:REMEMBER_HELP;
  const largeDialLabel=fontScale>1.3 || width<320;
  const dialText=mode==='listening'?left+'s':busy?'Working':'Listen';
  const mainLabel=mode==='listening'?`Cancel recording, ${left} seconds remaining`:'Listen';
  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle={isDark?'light-content':'dark-content'} backgroundColor={C.paper}/>
    <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets={Platform.OS==='ios'}
      keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
      keyboardShouldPersistTaps="handled" contentContainerStyle={s.page}>
      <View style={s.masthead}>
        <View style={s.brand} accessible accessibilityRole="header" accessibilityLabel="QariFind">
          <View style={s.logoTile}><View style={s.logoRing} accessible={false}/><Image source={logo} style={s.logoImage} accessible={false}/></View>
          <Text style={s.wordmark}>QariFind</Text>
        </View>
        <Pressable ref={libraryToggle} accessibilityRole="button" accessibilityState={{expanded:showLibrary}} onPress={toggleLibrary} style={({pressed})=>[s.libraryLink,showLibrary && s.libraryOpen,pressed && s.pressed]}>
          <Text style={s.libraryText}>Remembered reciters{libraryIssue?' · Check storage':entries.length?` (${entries.length})`:''}</Text>
        </Pressable>
      </View>
      {showLibrary && <View style={s.library}>
        <Text ref={libraryHeading} accessible accessibilityRole="header" style={s.sectionTitle}>Remembered reciters</Text>
        {!!libraryIssue && <Text style={s.notice}>{libraryIssue}</Text>}
        {!!libraryNotice && <Text ref={libraryNoticeRef} accessible style={s.notice}>{libraryNotice}</Text>}
        {!entries.length && !libraryIssue && <Text style={s.detail}>No remembered reciters yet. After a search, you can save a known public reciter’s voiceprint for future searches.</Text>}
        <Text style={s.detail}>Saved voiceprints stay in this app on this phone. Forget removes all saved voiceprints for a reciter. Clearing the app’s data also removes them.</Text>
        {entries.map(entry=><View key={rememberedKey(entry)} style={s.libraryEntry}>
          <View style={[s.listRow,compact && s.compactListRow]}><View style={compact?s.compactName:s.flex}><Text accessibilityLanguage={nameLanguage(entry.name)} style={[s.label,arabicName(entry.name) && s.arabicLibraryName,arabicName(entry.name) && arabicFont,arabicName(entry.name.trim().charAt(0)) && s.rtlName]}>{entry.name}</Text><Text style={[s.sampleCount,arabicName(entry.name.trim().charAt(0)) && s.rtlName]}>{entry.vectors.length} {entry.vectors.length===1?'sample':'samples'}{entry.referenceId?' · Reference library':''}</Text></View>
          <Action buttonRef={node=>{if(node) forgetButtons.current.set(rememberedKey(entry),node);else forgetButtons.current.delete(rememberedKey(entry));}} onPress={()=>requestForget(entry)} disabled={busy || libraryState!=='ready'} hint={`Remove all saved voiceprints for ${entry.name}`}>Forget</Action></View>
          {pendingForget && rememberedKey(pendingForget)===rememberedKey(entry) && <View style={s.confirmation}>
            <Text ref={confirmationPrompt} accessible style={s.detail}>Remove all saved voiceprints for {entry.name}? This cannot be undone.</Text>
            <View style={s.buttons}><Action onPress={cancelForget}>Cancel</Action><Action danger onPress={forget} disabled={busy}>Remove voiceprints</Action></View>
          </View>}
        </View>)}
      </View>}
      {!busy && !!operationNotice && <View style={s.confirmation}><Text ref={noticeRef} accessible style={s.notice}>{operationNotice}</Text>
        {result && ['error','needed'].includes(setupState) && <Action onPress={downloadModel}>Retry download</Action>}</View>}
      {(!result || busy) && !workMode && <View style={s.hero}>
        <Text ref={homeTitle} accessible accessibilityRole="header" style={s.title}>Who’s reciting?</Text>
        <Text style={s.sub}>Play a clear, solo Qur’an recitation nearby. QariFind listens for about 12 seconds.</Text>
        <Text style={s.privacySummary}>{AUDIO_PRIVACY}</Text>
        {!busy && ['needed','ready','error'].includes(setupState) && <View style={s.modelSetup}>
          <Text accessibilityRole="header" style={s.setupTitle}>{setupState==='ready'?'Voice model ready':setupState==='error'?'Voice model setup interrupted':'Prepare the voice model'}</Text>
          <Text style={s.detail}>{setupState==='ready'?'You can listen or choose an audio clip now.':setupState==='error'?setupIssue:'About 85 MB. Download over Wi-Fi now, or start a search and download before comparing voices. Saved model files are reused while cached.'}</Text>
          {setupState!=='ready' && <Action onPress={downloadModel} hint="Download the recognition files before listening, or start a search now.">{setupState==='error'?'Retry download':'Download model'}</Action>}
        </View>}
        <View style={s.listenCard}>
          <View style={s.listeningLabel}>
            <View style={s.listeningDot} accessible={false}/>
            <Text style={s.listeningLabelText}>Listening room</Text>
          </View>
        <Pressable ref={dial} accessibilityRole="button" accessibilityLabel={mainLabel}
          accessibilityState={{disabled:busy && mode!=='listening',selected:mode==='listening'}}
          disabled={busy && mode!=='listening'}
          onPress={()=>mode==='listening'?cancelCurrent():search('mic')}
          style={({pressed})=>[s.outerDial,pressed && s.dialPressed,busy && mode!=='listening' && s.disabled]}>
          <View style={s.dialRing}><View style={[s.dial,mode==='listening' && s.dialActive]}>
            <View style={s.wave} accessible={false}>
              {bars.map((height,i)=><View key={i} style={[s.bar,{height}]}/>)}
            </View>
            {!largeDialLabel && <Text style={s.dialLabel}>{dialText}</Text>}
          </View></View>
          {largeDialLabel && <Text style={s.dialLabelOutside}>{dialText}</Text>}
        </Pressable>
        {busy ? <Text ref={listenHint} accessible style={s.listeningHint}>{mode==='listening'?'Tap the dial to cancel':mode==='starting'?'Allow microphone access to start listening.':'Choose an audio clip to continue.'}</Text>:
          <FileOption onDark centered onPress={()=>search('file')}/>}
        {busy && <View style={s.cancelRow}><Action onDark onPress={cancelCurrent}>Cancel search</Action></View>}
        </View>
      </View>}
      {workMode && !!status.length && <ModelWork titleRef={workTitle} status={status} onCancel={cancelCurrent} cancelLabel={active.current?.kind==='download'?'Cancel download':'Cancel search'} cancelling={mode==='cancelling'}/>}
      {result && !busy && <View style={s.resultScreen}>
        <View style={s.resultFeature}>
          <View style={s.resultIdentity}>
            <View style={[s.resultIdentityRow,compact && s.compactIdentity]}>
              <View style={[s.resultName,compact && s.compactName]}>
                <Text ref={resultTitle} accessible accessibilityRole="header" accessibilityLanguage={nameLanguage(title)} accessibilityLabel={winner?(nameLanguage(title)?title:"Possible match: "+title):"No confident match. Try another clip."} selectable={Boolean(winner)} style={[s.resultTitle,titleIsArabic && s.arabicTitle,titleIsArabic && arabicFont,titleStartsArabic && s.rtlName]}>{title}</Text>
              </View>
              {portrait && <Image source={portrait} style={s.portrait} resizeMode="cover" accessibilityLabel={`Portrait of ${winner.name}`} onError={()=>setPortraitFailed(true)}/>}
              {!portrait && referenceMatch && <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.portrait,s.portraitFallback]}><Text style={s.portraitInitials} allowFontScaling={false}>{referenceInitials(winner.name)}</Text></View>}
            </View>
            {distinctArabic && <Text selectable accessibilityLanguage="ar" style={[s.resultArabic,arabicFont]}>{winner.arabic}</Text>}
            <Text style={s.resultLabel}>{winner?(winner.remembered?'From your saved samples':'Possible match'):'Try another clip'}</Text>
          </View>
          <Text style={s.resultDetail}>{winner
            ? winner.remembered
              ? 'This resembles a voiceprint you saved on this phone. It’s an estimate, not a verified identification.'
              : 'This matches a voice in the reference library. It’s an estimate, not a verified identification.'
            : result.reason || 'The voice may not be in the library, or the clip may be noisy. Try a clearer passage.'}</Text>
          {photoCredit && <View style={s.photoCredits}><Text style={s.photoCredit}>Photo: <Text accessibilityLanguage={nameLanguage(photoCredit.author)} style={[arabicName(photoCredit.author) && s.arabicCredit,arabicName(photoCredit.author) && arabicFont]}>{photoCredit.author}</Text> · {photoCredit.license} (resized, cropped for display)</Text>
            <View style={s.buttons}><CreditLink onDark onPress={()=>Linking.openURL(photoCredit.source).catch(()=>presentCopyNote('Could not open the photo source.'))}>Photo source</CreditLink><CreditLink onDark onPress={()=>Linking.openURL(photoCredit.licenseUrl).catch(()=>presentCopyNote('Could not open the photo license.'))}>License</CreditLink></View>
          </View>}
          <View style={s.resultActions}>
            {winner && <Action primary onDark fill onPress={copyName}>Copy name</Action>}
            <Action primary={!winner} onDark fill onPress={()=>search('mic')}>Listen again</Action>
          </View>
          {!!copyNote && <Text style={s.copyNote}>{copyNote}</Text>}
          <FileOption onDark onPress={()=>search('file')}/>
        </View>
        {winner && <View style={s.feedback}>
          <Text style={s.label}>Was this the right reciter?</Text>
          <View style={s.buttons}>
            <Action onPress={()=>vote('correct')} selected={rating==='correct'} disabled={rating==='correct'}>Correct</Action>
            <Action onPress={()=>vote('incorrect')} selected={rating==='incorrect'} disabled={rating==='incorrect'}>Incorrect</Action>
          </View>
        </View>}
        {(editable || supplemental) && <View style={s.form}>
          {editable && hasSample && <>
            <Text style={s.label}>Reciter’s name (if known)</Text>
            <TextInput accessibilityLabel="Reciter’s name, if known" placeholder="Enter the reciter’s name" placeholderTextColor={C.muted} autoCorrect={false}
              autoCapitalize="words" returnKeyType="done" onSubmitEditing={Keyboard.dismiss} maxLength={120} value={name} onFocus={()=>setNameFocused(true)} onBlur={()=>setNameFocused(false)} selectionColor={C.lime} onChangeText={setName} style={[s.input,nameFocused && s.focused]} editable={!savedName}/>
          </>}
          {hasSample && <View style={s.saveChoice}>
            <Text style={s.detail}>{rememberHelp}</Text>
            {!!nameSuggestions.length && <View style={s.suggestions}>
              <Text accessibilityRole="header" style={s.label}>Similar reciters</Text>
              <Text style={s.detail}>If the name refers to one of these reciters, save the sample under their existing name. You can also remember a different reciter.</Text>
              {nameSuggestions.map(candidate=><Action key={candidate.key} accessibilityLabel={'Save voiceprint for '+candidate.name+', '+candidate.source} onPress={()=>remember(candidate)}>
                <Text style={[arabicName(candidate.name) && arabicFont,arabicName(candidate.name) && s.arabicSuggestion]} accessibilityLanguage={nameLanguage(candidate.name)}>{candidate.name}</Text>
                {candidate.arabic && candidate.arabic!==candidate.name && <Text accessibilityLanguage="ar" style={[s.arabicSuggestion,arabicFont]}>{'\n'}{candidate.arabic}</Text>}
                {'\n'}<Text style={s.suggestionSource}>{candidate.source}</Text>
              </Action>)}
            </View>}
            <Action primary={!nameSuggestions.length} completed={Boolean(savedName)} hint={rememberHelp} onPress={()=>remember()} disabled={Boolean(savedName) || (editable && !name.trim())}>{savedName?'Sample saved':supplemental?'Save another sample':nameSuggestions.length?'Remember as a different reciter':'Remember this reciter'}</Action>
          </View>}
          {editable && !hasSample && <Text style={s.detail}>To remember a reciter for future matches, try another clear clip containing at least 6 seconds of recitation.</Text>}
        </View>}
      </View>}
      {!busy && !!note && <Text style={s.notice}>{note}</Text>}
      <Text style={s.footer}>{result?`${AUDIO_PRIVACY} `:''}Selected files use a temporary local copy during analysis. The voice model needs an initial download of about 85 MB. Model files are reused while cached. Saved feedback and voiceprints may be included in device backups.</Text>
      <CreditLink onPress={()=>{setCreditsError('');Linking.openURL('https://huggingface.co/KhadijaYahya/quraa-models').catch(()=>{const message='Could not open the model credits.';setCreditsError(message);if(Platform.OS==='ios') AccessibilityInfo.announceForAccessibility(message);});}}>Model credits</CreditLink>
      {!!creditsError && <Text accessibilityLiveRegion="polite" style={s.notice}>{creditsError}</Text>}
    </ScrollView>
  </SafeAreaView>;
}

function CreditLink({children,onPress,onDark=false}) {
  const {s}=useContext(ThemeContext);
  const [focused,setFocused]=useState(false);
  return <Pressable accessibilityRole="link" onPress={onPress} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} style={({pressed})=>[s.creditLink,focused && (onDark?s.darkFocused:s.focused),pressed && s.pressed]}>
    <Text style={[s.creditLinkText,onDark && s.darkAccentText]}>{children}</Text>
  </Pressable>;
}
export default function App(){
  const theme=useColorScheme()==='dark'?themes.dark:themes.light;
  return <ThemeContext.Provider value={theme}><SafeAreaProvider><QariFind/></SafeAreaProvider></ThemeContext.Provider>;
}
function makeStyles(C){return StyleSheet.create({
  safe:{flex:1,backgroundColor:C.paper},page:{alignSelf:'center',width:'100%',maxWidth:560,paddingHorizontal:20,paddingBottom:32},
  masthead:{minHeight:64,flexDirection:'row',flexWrap:'wrap',gap:S.small,justifyContent:'space-between',alignItems:'center',borderBottomWidth:1,borderColor:C.rule},
  brand:{flexDirection:'row',alignItems:'center',gap:S.small,flexShrink:1},
  logoTile:{width:36,height:36,borderRadius:S.control,backgroundColor:C.forest,overflow:'hidden',alignItems:'center',justifyContent:'center'},
  logoRing:{position:'absolute',width:28,height:28,borderRadius:14,borderWidth:1,borderColor:'#6d8978'},logoImage:{width:75.6,height:75.6},
  wordmark:{fontSize:20,lineHeight:26,fontWeight:'700',letterSpacing:-.5,color:C.ink,flexShrink:1,maxWidth:'100%'},libraryLink:{minHeight:48,justifyContent:'center',paddingHorizontal:4,flexShrink:1,maxWidth:'100%'},libraryOpen:{borderBottomWidth:2,borderColor:C.focus},
  libraryText:{...T.label,color:C.ink},hero:{alignItems:'flex-start',paddingTop:S.section,paddingBottom:S.section},
  title:{...T.display,fontSize:48,lineHeight:53,letterSpacing:-1.5,color:C.ink},sub:{...T.body,color:C.muted,marginTop:8,maxWidth:360},
  privacySummary:{...T.secondary,color:C.muted,marginTop:8,maxWidth:360},
  modelSetup:{alignSelf:'stretch',alignItems:'flex-start',borderTopWidth:1,borderColor:C.rule,paddingTop:S.large,marginTop:S.large,gap:S.small},setupTitle:{...T.control,fontWeight:'700',color:C.ink},
  listenCard:{alignSelf:'stretch',marginTop:S.section,backgroundColor:C.forest,borderRadius:S.card,padding:S.large,gap:S.small},
  listeningLabel:{flexDirection:'row',alignItems:'center',gap:6},listeningDot:{width:6,height:6,borderRadius:3,backgroundColor:C.lime},
  listeningLabelText:{...T.meta,color:C.onDark,fontWeight:'600'},
  outerDial:{alignSelf:'center',marginTop:S.small,marginBottom:S.small,alignItems:'center',gap:S.small,maxWidth:'100%'},dialRing:{borderWidth:1,borderColor:'#73917b',borderRadius:100,padding:12},
  dial:{width:132,height:132,borderRadius:100,justifyContent:'center',alignItems:'center',backgroundColor:C.lime,gap:6},
  dialActive:{backgroundColor:C.active},wave:{flexDirection:'row',gap:5,alignItems:'center',height:36},bar:{width:3,borderRadius:2,backgroundColor:C.forest},
  dialLabel:{...T.control,fontSize:18,lineHeight:24,color:C.forest,fontVariant:['tabular-nums']},
  dialLabelOutside:{...T.control,color:C.lime,textAlign:'center',maxWidth:'100%',fontVariant:['tabular-nums']},dialPressed:{opacity:.84,transform:[{scale:.97}]},listeningHint:{...T.secondary,color:C.onDark,textAlign:'center'},cancelRow:{flexDirection:'row',justifyContent:'center',marginTop:S.small},
  fileOption:{alignSelf:'stretch',alignItems:'center',gap:4},darkFileOption:{alignItems:'flex-start'},fileRequirements:{...T.secondary,color:C.muted,textAlign:'center',maxWidth:420},darkFileRequirements:{color:C.onDark,textAlign:'left'},centeredText:{textAlign:'center'},centeredFile:{alignSelf:'center'},
  fileLink:{alignSelf:'center',minHeight:48,justifyContent:'center',paddingHorizontal:12},fileText:{...T.label,color:C.ink,textDecorationLine:'underline'},
  sectionTitle:{...T.display,fontSize:28,lineHeight:34,letterSpacing:-.7,color:C.ink},
  workCard:{backgroundColor:C.forest,borderRadius:S.card,padding:20,marginVertical:S.section,gap:S.large},workTitle:{...T.display,fontSize:32,lineHeight:37,color:C.white,letterSpacing:-.8},workDetail:{...T.body,color:C.onDark},
  progressTrack:{height:9,borderRadius:5,backgroundColor:'#536e5c',overflow:'hidden',marginTop:6},progressFill:{height:'100%',backgroundColor:C.lime,borderRadius:5},workSpinner:{alignSelf:'flex-start',marginTop:5},downloadProgress:{...T.secondary,color:C.lime,fontWeight:'700',fontVariant:['tabular-nums']},
  resultScreen:{paddingTop:S.section,paddingBottom:S.section,gap:S.section},resultFeature:{backgroundColor:C.forest,borderRadius:S.card,padding:20,gap:S.large},
  resultIdentity:{gap:S.small},resultIdentityRow:{flexDirection:'row',alignItems:'flex-start',gap:S.large},compactIdentity:{flexDirection:'column'},resultName:{flex:1,minWidth:0,gap:8},compactName:{flex:0,width:'100%'},
  resultTitle:{...T.display,fontSize:38,lineHeight:43,letterSpacing:-1.3,color:C.white},
  arabicFont:{fontFamily:'NotoNaskhArabic',fontWeight:'400',letterSpacing:0},arabicTitle:{fontFamily:undefined,letterSpacing:0,fontSize:38,lineHeight:65,writingDirection:'auto',textAlign:'auto'},rtlName:{writingDirection:'rtl',textAlign:'right'},
  resultArabic:{fontSize:28,lineHeight:48,fontWeight:'400',color:C.white,writingDirection:'rtl',textAlign:'right'},
  resultLabel:{...T.label,color:C.lime},resultDetail:{...T.body,color:C.onDark},portrait:{width:96,height:96,borderRadius:12},portraitFallback:{backgroundColor:'#304c3e',alignItems:'center',justifyContent:'center'},portraitInitials:{...T.display,fontSize:30,color:C.lime},
  photoCredit:{...T.meta,lineHeight:24,color:C.onDark},photoCredits:{gap:0},creditLink:{minHeight:48,minWidth:48,justifyContent:'center',alignSelf:'flex-start',paddingHorizontal:4,maxWidth:'100%',borderRadius:S.control,borderWidth:1,borderColor:'transparent'},creditLinkText:{...T.label,color:C.focus,textDecorationLine:'underline'},arabicCredit:{fontSize:16,letterSpacing:0,fontWeight:'400'},copyNote:{...T.secondary,color:C.lime},
  resultActions:{flexDirection:'row',flexWrap:'wrap',gap:S.small},darkAction:{minHeight:48,alignItems:'center',borderColor:C.darkBorder},fillAction:{flexGrow:1,flexBasis:116},
  darkPrimary:{backgroundColor:C.lime,borderColor:C.lime},darkActionText:{color:C.white,textAlign:'center'},darkAccentText:{color:C.lime},darkPrimaryText:{color:C.forest},
  resultFile:{minHeight:48,justifyContent:'center',alignSelf:'flex-start'},resultFileText:{...T.label,color:C.lime,textDecorationLine:'underline'},
  feedback:{gap:S.small},
  detail:{...T.secondary,color:C.muted},
  buttons:{flexDirection:'row',flexWrap:'wrap',gap:S.small},action:{borderWidth:1,borderColor:C.controlBorder,borderRadius:S.control,minHeight:48,maxWidth:'100%',justifyContent:'center',paddingHorizontal:S.medium,paddingVertical:S.small},
  primary:{backgroundColor:C.primary,borderColor:C.primary},primaryText:{color:C.onPrimary},actionText:{...T.control,color:C.ink},pressed:{opacity:.82},disabled:{opacity:.5},danger:{borderColor:C.danger},dangerText:{color:C.danger},completed:{backgroundColor:C.completed,borderColor:C.controlBorder},completedText:{color:C.onCompleted},focused:{borderColor:C.focus,shadowColor:C.focus,shadowOpacity:.18,shadowRadius:2,shadowOffset:{width:0,height:1}},darkFocused:{borderColor:C.lime},
  form:{gap:S.small},label:{...T.label,color:C.ink},arabicLibraryName:{fontSize:22,lineHeight:36,fontWeight:'400',writingDirection:'auto',textAlign:'auto'},sampleCount:{...T.meta,color:C.muted},input:{...T.body,color:C.ink,minHeight:48,padding:10,borderWidth:1,borderColor:C.controlBorder,borderRadius:S.control,backgroundColor:C.input},
  suggestions:{alignSelf:'stretch',gap:S.small,borderWidth:1,borderColor:C.rule,borderRadius:S.control,padding:S.medium,marginTop:S.small},suggestionSource:{...T.meta,color:C.muted,fontWeight:'400'},arabicSuggestion:{fontSize:20,lineHeight:32,fontWeight:'400'},
  saveChoice:{alignItems:'flex-start',gap:S.medium,borderTopWidth:1,borderColor:C.rule,paddingTop:S.medium,marginTop:S.small},
  library:{paddingVertical:S.large,gap:S.medium},libraryEntry:{gap:S.small},confirmation:{borderWidth:1,borderColor:C.rule,borderRadius:S.control,padding:S.medium,gap:S.small,marginTop:S.medium},flex:{flex:1},listRow:{flexDirection:'row',alignItems:'center',gap:S.medium,borderTopWidth:1,borderColor:C.rule,paddingTop:S.medium},
  compactListRow:{flexDirection:'column',alignItems:'flex-start'},notice:{...T.secondary,color:C.ink},footer:{...T.meta,color:C.muted,borderTopWidth:1,borderColor:C.rule,paddingTop:12},
});}
const themes={light:{C:light,s:makeStyles(light),isDark:false},dark:{C:dark,s:makeStyles(dark),isDark:true}};
