import {useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Linking,Pressable,RefreshControl,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {StatusBar} from 'expo-status-bar';
import {Ionicons} from '@expo/vector-icons';
import {authAvailable,getClient,signIn,verifyMembership} from './src/auth';
import {REALVOLT_URL} from './src/policy';
import {loadWorkspace,sampleWorkspace,type Workspace,type Contact} from './src/workspace';

const color={ink:'#142F27',green:'#176747',lime:'#DDF6A5',muted:'#687B73',canvas:'#F5F7F4',white:'#FFFFFF',line:'#DFE7E0',orange:'#B76525'};
type Icon=React.ComponentProps<typeof Ionicons>['name'];
type Tab='Home'|'CRM'|'Pipeline'|'Tasks'|'More';
const tabs:{name:Tab;icon:Icon}[]=[{name:'Home',icon:'home-outline'},{name:'CRM',icon:'people-outline'},{name:'Pipeline',icon:'stats-chart-outline'},{name:'Tasks',icon:'checkbox-outline'},{name:'More',icon:'grid-outline'}];
function Brand(){return <View style={s.brand}><View style={s.logo}><Ionicons name="flash" color={color.lime} size={22}/></View><Text style={s.wordmark}>RealVolt<Text style={{color:color.green}}>.</Text></Text></View>}
function Action({label,onPress,secondary=false,disabled=false}:{label:string;onPress:()=>void;secondary?:boolean;disabled?:boolean}){
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed})=>[s.button,secondary&&s.secondary,disabled&&{opacity:0.45},pressed&&{opacity:0.8}]}><Text style={[s.buttonText,secondary&&{color:color.ink}]}>{label}</Text><Ionicons name="arrow-forward" size={18} color={secondary?color.ink:color.white}/></Pressable>
}
function ContactRow({item}:{item:Contact}){return <View style={s.contact}><View style={s.avatar}><Text style={s.avatarText}>{item.full_name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</Text></View><View style={{flex:1,gap:3}}><Text style={s.itemTitle}>{item.full_name}</Text><Text style={s.small}>{item.contact_type||'Contact'}{item.email?' · '+item.email:''}</Text>{item.phone?<Text style={s.small}>{item.phone}</Text>:null}</View><View style={s.pill}><Text style={s.pillText}>{item.stage}</Text></View></View>}
function TaskRows({workspace}:{workspace:Workspace}){return <View style={s.panel}>{workspace.tasks.length===0?<Text style={s.empty}>No outstanding CRM tasks.</Text>:workspace.tasks.map((task)=><View style={s.task} key={task.id}><Ionicons name="ellipse-outline" size={23} color={color.green}/><View style={{flex:1}}><Text style={s.itemTitle}>{task.title}</Text><Text style={s.small}>{task.due_date||'No due date'}</Text></View>{task.priority==='High'?<Text style={{color:color.orange,fontWeight:'700',fontSize:12}}>HIGH</Text>:null}</View>)}</View>}
function WorkspaceView({workspace,onExit,onRefresh,refreshing,error}:{workspace:Workspace;onExit:()=>void;onRefresh:()=>void;refreshing:boolean;error:string}){
  const [tab,setTab]=useState<Tab>('Home');
  const [query,setQuery]=useState('');
  const [stage,setStage]=useState('All');
  const stages=['New','Contacted','Qualified','Active','Under contract','Closed','Lost'];
  const data=workspace.contacts.filter(c=>(stage==='All'||c.stage===stage)&&[c.full_name,c.email,c.phone].some(v=>(v||'').toLowerCase().includes(query.toLowerCase())));
  const modules:{label:string;icon:Icon;desc:string}[]=[
    {label:'Open Houses',icon:'qr-code-outline',desc:'Visitor registration and QR check-in'},
    {label:'SignVolt',icon:'create-outline',desc:'Document signing and tracking'},
    {label:'Transactions',icon:'document-text-outline',desc:'Listings, offers and closing files'},
    {label:'Social Studio',icon:'images-outline',desc:'Marketing and content creation'},
  ];
  const nav=(next:Tab)=>{setTab(next);setStage('All');setQuery('');};
  return <SafeAreaView style={s.screen}>
    <StatusBar style="dark"/>
    <View style={s.topbar}><Brand/><View style={s.account}><Text style={s.accountText}>{workspace.demo?'DEMO':'BETA'}</Text></View></View>
    <View style={s.modeStrip}><Ionicons name={workspace.demo?'eye-outline':'lock-closed-outline'} size={15} color={color.green}/><Text style={s.modeText}>{workspace.demo?'Sample data only — not your live account':'Read-only mobile beta · existing RealVolt workspace'}</Text></View>
    {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
    <ScrollView style={{flex:1}} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} enabled={!workspace.demo} tintColor={color.green}/>}>
      {tab==='Home'&&<>
        <Text style={s.eyebrow}>YOUR REAL ESTATE WORKSPACE</Text><Text style={s.heading}>Hello, {workspace.name.split(' ')[0]}.</Text><Text style={s.sub}>Your business, wherever you go.</Text>
        <View style={s.hero}><Text style={s.heroLabel}>WORKSPACE OVERVIEW</Text><Text style={s.heroHeading}>{workspace.plan==='agent'?'Independent agent':workspace.plan==='brokerage'?'Brokerage admin':'Brokerage agent'}</Text><View style={s.metrics}><Pressable accessibilityRole="button" onPress={()=>nav('CRM')} style={s.metric}><Text style={s.number}>{workspace.contactCount}</Text><Text style={s.metricLabel}>CRM contacts</Text></Pressable><View style={s.metricLine}/><Pressable accessibilityRole="button" onPress={()=>nav('Tasks')} style={s.metric}><Text style={s.number}>{workspace.taskCount}</Text><Text style={s.metricLabel}>Open CRM tasks</Text></Pressable></View></View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>Quick access</Text></View>
        <View style={s.quickGrid}>{[{label:'Contacts',icon:'people-outline',tab:'CRM'},{label:'Pipeline',icon:'stats-chart-outline',tab:'Pipeline'},{label:'Tasks',icon:'checkbox-outline',tab:'Tasks'},{label:'More tools',icon:'grid-outline',tab:'More'}].map((m)=><Pressable accessibilityRole="button" key={m.label} onPress={()=>nav(m.tab as Tab)} style={s.quickTile}><View style={s.quickIcon}><Ionicons name={m.icon as Icon} size={23} color={color.green}/></View><Text style={s.quickTitle}>{m.label}</Text><Ionicons name="arrow-up-outline" size={16} color={color.muted}/></Pressable>)}</View>
        <View style={s.sectionHead}><Text style={s.sectionTitle}>Recent contacts</Text><Pressable onPress={()=>nav('CRM')} accessibilityRole="button"><Text style={s.link}>View all</Text></Pressable></View><View style={s.panel}>{workspace.contacts.length?workspace.contacts.slice(0,3).map(c=><ContactRow key={c.id} item={c}/>):<Text style={s.empty}>No CRM contacts yet.</Text>}</View>
      </>}
      {tab==='CRM'&&<>
        <Text style={s.heading}>Contacts</Text><Text style={s.sub}>{workspace.contactCount} CRM contacts{workspace.contactCount>workspace.contacts.length?' · showing first 100':''}</Text>
        <View style={s.search}><Ionicons name="search-outline" size={20} color={color.muted}/><TextInput accessibilityLabel="Search contacts" value={query} onChangeText={setQuery} autoCorrect={false} placeholder="Search name, email or phone" placeholderTextColor={color.muted} style={s.input}/></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{['All',...stages].map(x=><Pressable key={x} accessibilityRole="button" accessibilityState={{selected:x===stage}} onPress={()=>setStage(x)} style={[s.filter,x===stage&&s.filterActive]}><Text style={[s.filterText,x===stage&&{color:color.white}]}>{x}</Text></Pressable>)}</ScrollView>
        <View style={s.panel}>{data.length?data.map(c=><ContactRow item={c} key={c.id}/>):<Text style={s.empty}>No matching contacts.</Text>}</View>
      </>}
      {tab==='Pipeline'&&<>
        <Text style={s.heading}>Pipeline</Text><Text style={s.sub}>View your contacts by their CRM stage{workspace.contactCount>workspace.contacts.length?' (first 100 contacts)':''}.</Text>
        {stages.map(x=>{const contacts=workspace.contacts.filter(c=>c.stage===x);return <View key={x} style={s.panel}><View style={s.stageHeader}><Text style={s.sectionTitle}>{x}</Text><Text style={s.pillText}>{contacts.length}</Text></View>{contacts.length?contacts.map(c=><ContactRow key={c.id} item={c}/>):<Text style={s.small}>No contacts in this stage.</Text>}</View>})}
      </>}
      {tab==='Tasks'&&<><Text style={s.heading}>CRM tasks</Text><Text style={s.sub}>{workspace.taskCount} outstanding{workspace.taskCount>workspace.tasks.length?' · showing first 100':''}</Text><TaskRows workspace={workspace}/></>}
      {tab==='More'&&<><Text style={s.heading}>More tools</Text><Text style={s.sub}>Native modules planned for later builds.</Text><View style={s.panel}>{modules.map(m=><View style={s.task} key={m.label}><View style={s.quickIcon}><Ionicons name={m.icon} size={22} color={color.green}/></View><View style={{flex:1}}><Text style={s.itemTitle}>{m.label}</Text><Text style={s.small}>{m.desc}</Text></View><Text style={s.small}>Planned</Text></View>)}</View><Action label="Open RealVolt website" onPress={()=>void Linking.openURL(REALVOLT_URL)}/><Action secondary label={workspace.demo?'Exit preview':'Sign out of this device'} onPress={onExit}/></>}
    </ScrollView>
    <View style={s.tabBar}>{tabs.map(t=><Pressable key={t.name} onPress={()=>nav(t.name)} accessibilityRole="tab" accessibilityState={{selected:t.name===tab}} style={s.tab}><View style={t.name===tab?s.tabActive:undefined}><Ionicons name={t.icon} size={22} color={t.name===tab?color.green:color.muted}/></View><Text style={[s.tabLabel,t.name===tab&&{color:color.green,fontWeight:'800'}]}>{t.name}</Text></Pressable>)}</View>
  </SafeAreaView>;
}
function Mobile(){
  const [workspace,setWorkspace]=useState<Workspace|null>(null);
  const [busy,setBusy]=useState(authAvailable);
  const [error,setError]=useState('');
  const generation=useRef(0);
  const inFlight=useRef(false);
  const demo=useRef(false);
  async function refresh(){
    if(!authAvailable||demo.current||inFlight.current)return;
    inFlight.current=true;const id=++generation.current;
    setBusy(true);setError('');setWorkspace(null);
    try{
      const db=getClient();const result=await db.auth.getSession();
      if(result.error)throw new Error('Session unavailable.');
      if(!result.data.session)return;
      const account=await verifyMembership(db,result.data.session);
      const value=await loadWorkspace(db,account.userId,account.membership.plan);
      if(id===generation.current)setWorkspace(value);
    }catch{
      if(id===generation.current)setError('Unable to verify your workspace. Sign in again or finish registration on RealVolt.ca.');
    }finally{inFlight.current=false;if(id===generation.current)setBusy(false);}
  }
  useEffect(()=>{
    if(!authAvailable)return;
    const db=getClient();
    const app=AppState.addEventListener('change',state=>{
      if(state==='active'){db.auth.startAutoRefresh();void refresh();}
      else db.auth.stopAutoRefresh();
    });
    const auth=db.auth.onAuthStateChange((event)=>{
      if(event==='SIGNED_OUT'&&!demo.current){generation.current++;setWorkspace(null);setBusy(false);}
    });
    void refresh();
    return()=>{generation.current++;app.remove();auth.data.subscription.unsubscribe();db.auth.stopAutoRefresh();};
  },[]);
  async function login(){
    if(!authAvailable||inFlight.current)return;
    inFlight.current=true;setError('');setBusy(true);
    const id=++generation.current;
    try{
      const session=await signIn();
      if(!session)return;
      const db=getClient();
      const account=await verifyMembership(db,session);
      const value=await loadWorkspace(db,account.userId,account.membership.plan);
      if(id===generation.current)setWorkspace(value);
    }catch{if(id===generation.current)setError('Secure sign-in did not complete. Confirm your existing membership and try again.');}
    finally{inFlight.current=false;if(id===generation.current)setBusy(false);}
  }
  async function exit(){
    generation.current++;setWorkspace(null);setError('');setBusy(false);
    if(demo.current){demo.current=false;return;}
    if(authAvailable){
      const result=await getClient().auth.signOut({scope:'local'}).catch(()=>({error:true}));
      if(result.error)setError('Device sign-out could not be confirmed. Please retry.');
    }
  }
  if(workspace)return <WorkspaceView workspace={workspace} onExit={()=>void exit()} onRefresh={()=>void refresh()} refreshing={busy} error={error}/>;
  return <SafeAreaView style={s.screen}><StatusBar style="dark"/><View style={s.topbar}><Brand/><View style={s.account}><Text style={s.accountText}>V0.1</Text></View></View><ScrollView contentContainerStyle={[s.landing,{flexGrow:1}]}>
    <View style={s.landingHero}><View style={s.largeLogo}><Ionicons name="flash" size={42} color={color.lime}/></View><Text style={s.landingTitle}>Real estate.{'\n'}Powerhouse.</Text><Text style={s.landingSub}>Clients, deals and daily tasks. Your RealVolt workspace in your pocket.</Text></View>
    <View style={s.loginCard}><Text style={s.sectionTitle}>Welcome to RealVolt</Text><Text style={s.sub}>Use your existing RealVolt account. No new membership required.</Text>
      {busy?<ActivityIndicator size="large" color={color.green}/>:null}
      {error?<Text style={s.error} accessibilityRole="alert">{error}</Text>:null}
      <Action label="Sign in to RealVolt" disabled={!authAvailable||busy} onPress={()=>void login()}/>
      {!authAvailable?<Text style={s.small}>Live sign-in is disabled until the native beta is configured.</Text>:null}
      <Action label="Explore sample workspace" disabled={busy} secondary onPress={()=>{demo.current=true;setWorkspace(sampleWorkspace);setError('');}}/>
      <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL(REALVOLT_URL)}><Text style={[s.link,{textAlign:'center'}]}>Visit RealVolt.ca</Text></Pressable>
    </View>
  </ScrollView></SafeAreaView>;
}
export default function App(){return <SafeAreaProvider><Mobile/></SafeAreaProvider>}
const s=StyleSheet.create({
 screen:{flex:1,backgroundColor:color.canvas},topbar:{paddingHorizontal:22,paddingVertical:15,flexDirection:'row',justifyContent:'space-between',alignItems:'center',backgroundColor:color.white},
 brand:{flexDirection:'row',alignItems:'center',gap:8},logo:{width:35,height:35,borderRadius:11,backgroundColor:color.ink,justifyContent:'center',alignItems:'center'},wordmark:{fontSize:25,fontWeight:'900',letterSpacing:-1.3,color:color.ink},
 account:{borderColor:color.line,borderWidth:1,borderRadius:30,paddingHorizontal:12,paddingVertical:6},accountText:{fontSize:11,fontWeight:'800',color:color.green,letterSpacing:0.7},
 modeStrip:{backgroundColor:'#E7F0E8',paddingHorizontal:22,paddingVertical:9,flexDirection:'row',gap:6,alignItems:'center'},modeText:{fontSize:12,color:color.green,flex:1},
 content:{padding:20,paddingBottom:30,gap:14},eyebrow:{fontSize:10,letterSpacing:1.2,fontWeight:'800',color:color.green},heading:{fontSize:32,fontWeight:'800',letterSpacing:-1,color:color.ink},sub:{fontSize:15,lineHeight:21,color:color.muted},
 hero:{backgroundColor:color.ink,borderRadius:23,padding:22,gap:12},heroLabel:{color:color.lime,fontSize:10,fontWeight:'800',letterSpacing:1.2},heroHeading:{fontSize:23,fontWeight:'800',color:color.white,letterSpacing:-0.6},metrics:{flexDirection:'row',alignItems:'center',marginTop:10,gap:15},metric:{flex:1},number:{fontSize:39,fontWeight:'800',color:color.lime,letterSpacing:-1},metricLabel:{color:'#D6E7DC',fontSize:13},metricLine:{width:1,height:45,backgroundColor:'#547165'},
 sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:5},sectionTitle:{fontSize:19,fontWeight:'800',color:color.ink,letterSpacing:-0.3},link:{fontSize:14,fontWeight:'700',color:color.green},
 quickGrid:{flexDirection:'row',flexWrap:'wrap',gap:10},quickTile:{width:'48%',flexGrow:1,minHeight:112,borderRadius:17,padding:13,gap:7,backgroundColor:color.white,borderWidth:1,borderColor:color.line},quickTitle:{color:color.ink,fontSize:15,fontWeight:'700'},quickIcon:{backgroundColor:'#E7F3E8',width:42,height:42,alignItems:'center',justifyContent:'center',borderRadius:13},
 panel:{backgroundColor:color.white,borderRadius:17,borderColor:color.line,borderWidth:1,padding:13,gap:6},contact:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:color.line},avatar:{backgroundColor:'#DDECE1',width:40,height:40,borderRadius:20,alignItems:'center',justifyContent:'center'},avatarText:{fontWeight:'800',color:color.green,fontSize:12},itemTitle:{fontSize:15,fontWeight:'700',color:color.ink},small:{fontSize:12,color:color.muted,lineHeight:17},
 pill:{backgroundColor:'#E7F3E8',paddingHorizontal:8,paddingVertical:5,borderRadius:20,maxWidth:124},pillText:{color:color.green,fontSize:12,fontWeight:'700'},empty:{paddingVertical:13,color:color.muted},task:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:color.line},
 tabBar:{backgroundColor:color.white,borderTopColor:color.line,borderTopWidth:1,flexDirection:'row',paddingTop:9,paddingBottom:4},tab:{flex:1,alignItems:'center',gap:5,paddingVertical:3},tabActive:{backgroundColor:'#E7F3E8',borderRadius:16,paddingHorizontal:16,paddingVertical:4},tabLabel:{fontSize:11,color:color.muted},
 search:{backgroundColor:color.white,borderWidth:1,borderColor:color.line,borderRadius:13,flexDirection:'row',alignItems:'center',paddingHorizontal:12,minHeight:49,gap:8},input:{flex:1,fontSize:15,color:color.ink,paddingVertical:10},
 filter:{borderWidth:1,borderColor:color.line,backgroundColor:color.white,borderRadius:20,paddingVertical:9,paddingHorizontal:14},filterActive:{backgroundColor:color.green,borderColor:color.green},filterText:{fontSize:13,fontWeight:'600',color:color.ink},stageHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
 button:{backgroundColor:color.green,minHeight:52,borderRadius:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,paddingHorizontal:17},buttonText:{fontSize:15,fontWeight:'800',color:color.white,flex:1},secondary:{backgroundColor:color.white,borderWidth:1,borderColor:color.line},
 error:{padding:12,backgroundColor:'#FDE9DF',color:'#934321',borderRadius:10,fontSize:13,lineHeight:19},
 landing:{padding:20,gap:18,justifyContent:'center'},landingHero:{backgroundColor:color.ink,borderRadius:26,padding:28,gap:19,minHeight:260,justifyContent:'center'},largeLogo:{width:68,height:68,borderRadius:21,backgroundColor:'#285A47',alignItems:'center',justifyContent:'center'},landingTitle:{fontWeight:'900',fontSize:43,lineHeight:45,letterSpacing:-1.9,color:color.white},landingSub:{fontSize:15,lineHeight:22,color:'#D5E4DA'},loginCard:{backgroundColor:color.white,borderRadius:22,padding:20,gap:15,borderWidth:1,borderColor:color.line}
});
