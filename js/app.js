'use strict';
var APP_VERSION='1.13.26';
/* Nour TV - original IPTV player for Samsung Tizen and browsers. */
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function load(k,d){try{var v=localStorage.getItem('nourtv.'+k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){var t=JSON.stringify(v);try{localStorage.setItem('nourtv.'+k,t);return true}catch(e){try{Object.keys(localStorage).forEach(function(x){if(x.indexOf('nourtv.cache.')===0||x.indexOf('nourtv.epgCache.')===0)localStorage.removeItem(x)});localStorage.setItem('nourtv.'+k,t);return true}catch(e2){return false}}}
function saveCritical(k,v){if(!save(k,v))toast('مساحة التخزين مليانة، ما اتحفظش التغيير')}
document.addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG')t.style.display='none'},true);
var settings=Object.assign({preset:'balanced',bufferSeconds:4,resumeBufferSeconds:6,retries:3,zapDelayMs:350,stallSeconds:8,failover:'alternative',displayMode:'smart',uhdMode:'auto',startScreen:'home',infobarSeconds:6,autoCategories:'on',lockPin:'',refreshMinutes:0,guideRefreshHours:12,guideHours:24,showAdult:'off',relayFetch:''},load('settings',{}));
var ACTIVATION_SERVER_URL='https://nourtv-activation.amedeo2072.workers.dev';
var TRIAL_DAYS=30;
var activationStart=load('activationStart',0)||load('trialStartBackup',0);
if(!activationStart){activationStart=Date.now()}
save('activationStart',activationStart);save('trialStartBackup',activationStart);
var activated=load('activated',false)===true;
/* وقت التجربة بيتحسب بوقت مصحح من سيرفر التفعيل، مش بساعة التلفزيون الخام:
   السيرفر بيبعت serverTime في كل رد، وبنحفظ الإزاحة بينه وبين ساعة التلفزيون.
   قفزة ساعة لقدام ما تنهيش التجربة، والتاريخ المستقبلي الملوث ما بيتحفظش. */
var activationServerOffset=load('activationServerOffset',null);
if(typeof activationServerOffset!=='number'||!isFinite(activationServerOffset))activationServerOffset=null;
var activationServerAnchor=null; /* {server,mono} لتصحيح داخل نفس الجلسة حتى لو الساعة اتغيرت */
var activationServerLocked=load('activationServerLocked',false)===true;
function activationMono(){try{if(typeof performance!=='undefined'&&performance.now)return performance.now()}catch(e){}return null}
function correctedNow(){
  var mono=activationMono();
  if(activationServerAnchor&&mono!==null)return activationServerAnchor.server+(mono-activationServerAnchor.mono);
  if(activationServerOffset!==null)return Date.now()+activationServerOffset;
  return Date.now();
}
function applyServerTime(serverTime){
  serverTime=+serverTime;
  if(!serverTime||!isFinite(serverTime)||serverTime<1000000000000)return false;
  activationServerOffset=serverTime-Date.now();
  save('activationServerOffset',activationServerOffset);
  var mono=activationMono();
  activationServerAnchor=mono!==null?{server:serverTime,mono:mono}:null;
  /* إصلاح تلوث قديم: تاريخ محفوظ في المستقبل بالنسبة لوقت السيرفر يتصلح فورًا */
  var last=+load('activationLastSeen',0)||0;
  if(last>serverTime+300000)save('activationLastSeen',serverTime);
  if(activationStart>serverTime+300000){
    activationStart=serverTime;save('activationStart',activationStart);save('trialStartBackup',activationStart);
  }
  return true;
}
function setActivationStart(ts,force){ts=+ts;if(ts>0&&(force||ts<activationStart)){activationStart=ts;save('activationStart',ts);save('trialStartBackup',ts);return true}return false}
function activationNow(){
  var now=correctedNow(),last=+load('activationLastSeen',0)||0;
  if(last>0){
    if(now<last)now=last; /* الساعة رجعت أو الإزاحة قديمة: نثبت على آخر وقت مؤكد لحد المزامنة الجاية */
    else if(!activationServerAnchor&&now-last>45*86400000)now=last; /* قفزة ضخمة من غير تأكيد سيرفر: ما ننهيش التجربة بالغلط */
  }
  if(now!==last)save('activationLastSeen',now);
  return now;
}
function activationExpiry(){return activationStart+TRIAL_DAYS*86400000}
function activationDaysLeft(){return Math.max(0,Math.min(TRIAL_DAYS,Math.ceil((activationExpiry()-activationNow())/86400000)))}
function activationExpired(){return !activated&&(activationServerLocked||activationNow()>=activationExpiry())}
function knownDeviceIds(){
  var ids=[],seen={};
  function add(id){id=String(id||'').trim();if(id&&!seen[id]){seen[id]=1;ids.push(id)}}
  add(load('stableDeviceId',''));
  add(load('installId',''));
  var known=load('knownDeviceIds',[]);
  if(Array.isArray(known))known.forEach(add);
  return ids.slice(0,12);
}
function rememberDeviceId(id){
  id=String(id||'').trim();if(!id)return;
  var ids=knownDeviceIds();
  if(ids.indexOf(id)<0){ids.unshift(id);save('knownDeviceIds',ids.slice(0,12))}
  if(id.indexOf('install-')!==0){var curStable=load('stableDeviceId','');if(!curStable||(curStable.indexOf(':')>=0&&id.indexOf(':')<0))save('stableDeviceId',id)}
}
function activationDeviceId(){
  var id=tvDeviceId();
  if(id){rememberDeviceId(id);return id}
  id=load('installId','');
  if(!id){id='install-'+Date.now()+'-'+Math.random().toString(36).slice(2);save('installId',id)}
  rememberDeviceId(id);
  return id;
}
function activationAliasIds(primary){
  return knownDeviceIds().filter(function(id){return id!==primary});
}
/* سر هوية عشوائي محفوظ على التلفزيون نفسه: رقم الجهاز (DUID/MAC) مش سر
   وبيظهر في الإعدادات، فالسيرفر ما بيدمجش هويات تلفزيون تاني لمجرد إن
   حد بعت رقمه كـ alias؛ الدمج بيحتاج السر ده أو ربط مثبت من قبل. */
function identitySecret(){
  var sec=load('identitySecret','');
  if(!sec||sec.length<16){
    var bytes=[];
    try{if(window.crypto&&crypto.getRandomValues){var nb=new Uint8Array(24);crypto.getRandomValues(nb);for(var i=0;i<24;i++)bytes.push(nb[i])}}catch(e){}
    while(bytes.length<24)bytes.push(Math.floor(Math.random()*256));
    sec=bytes.map(function(b){return('0'+b.toString(16)).slice(-2)}).join('');
    save('identitySecret',sec);
  }
  return sec;
}
async function activationServerPost(path,body){
  var r=await fetch(ACTIVATION_SERVER_URL+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  var data=await r.json().catch(function(){return{}});
  if(data&&data.serverTime)applyServerTime(data.serverTime);
  else{try{var dh=r.headers&&r.headers.get?r.headers.get('date'):'';var dt=dh?Date.parse(dh):0;if(dt)applyServerTime(dt)}catch(e){}}
  if(!r.ok){var err=new Error(data.error||'activation server error');err.status=r.status;throw err}
  return data;
}
function applyActivationStatus(st){
  if(!st)return;
  if(st.serverTime)applyServerTime(st.serverTime);
  if(st.activated){activated=true;save('activated',true);activationServerLocked=false;save('activationServerLocked',false)}
  else if(st.trialExpiry){
    /* أقدم بداية تجربة هي المعتمدة، وبداية مستقبلية ملوثة بتتصلح لبداية السيرفر */
    var serverStart=st.trialExpiry-TRIAL_DAYS*86400000;
    if(activationStart>serverStart&&st.serverTime&&activationStart>st.serverTime+300000)setActivationStart(serverStart,true);
    else setActivationStart(serverStart);
    activated=false;save('activated',false);
    activationServerLocked=!!st.locked;save('activationServerLocked',activationServerLocked);
  }
}
var activationCheckTries=0,activationCheckTimer=0,activationIdentityWaitStart=Date.now(),lastStatusDeviceId='';
function scheduleActivationCheck(ms){
  if(activationCheckTimer)return;
  activationCheckTimer=setTimeout(function(){activationCheckTimer=0;checkActivationServer()},ms);
}
async function checkActivationServer(force){
  if(!ACTIVATION_SERVER_URL)return;
  activationCheckTries++;
  try{
    var stableId=tvDeviceId();
    if(!stableId&&typeof refreshDeviceIdAsync==='function'){
      stableId=await new Promise(function(resolve){refreshDeviceIdAsync(resolve)});
    }
    if(!stableId&&!force&&Date.now()-activationIdentityWaitStart<75000){
      /* ما نسجلش هوية مؤقتة جديدة قبل ما ندور كفاية على رقم التلفزيون الحقيقي */
      scheduleActivationCheck(5000);return;
    }
    var primary=stableId||activationDeviceId();
    rememberDeviceId(primary);
    var st=await activationServerPost('/status',{deviceId:primary,aliasIds:activationAliasIds(primary),identitySecret:identitySecret()});
    lastStatusDeviceId=primary;
    applyActivationStatus(st);
    var dl=activationDaysLeft();
    if(!activated&&dl>0&&dl<=7){var warnKey='trialWarn'+dl;if(load(warnKey,'')!==new Date(activationNow()).toDateString()){save(warnKey,new Date(activationNow()).toDateString());toast('فاضل '+dl+' يوم في فترة التجربة')}}
    if(activationExpired()&&$('lock').classList.contains('hidden'))showActivationLock(function(){render()});
    else if(screen==='settings')renderSettings();
  }catch(e){
    if(activationCheckTries<8)scheduleActivationCheck(15000);
  }
}
var UPDATE_URL='https://amedeo2027.github.io/easy4samsung/version',latestVersion=load('latestVersion','');
function compareVersions(a,b){
  var pa=String(a).split('.'),pb=String(b).split('.');
  for(var i=0;i<Math.max(pa.length,pb.length);i++){
    var na=parseInt(pa[i]||'0',10)||0,nb=parseInt(pb[i]||'0',10)||0;
    if(na!==nb)return na-nb;
  }
  return 0;
}
async function checkForUpdate(){
  try{
    var text=await fetchText(UPDATE_URL+'/?t='+Date.now(),15000);
    var m=text.match(/"version"\s*:\s*"([0-9]+(?:\.[0-9]+)*)"/);
    if(!m)return;
    latestVersion=m[1];save('latestVersion',latestVersion);
    if(compareVersions(latestVersion,APP_VERSION)>0){
      status('يوجد تحديث جديد: '+latestVersion);
      var noticeKey='updateNotice.'+latestVersion+'.'+new Date().toDateString();
      if(!load(noticeKey,false)){save(noticeKey,true);toast('يوجد تحديث جديد لبرنامج Nour TV: '+latestVersion)}
    }
    if(screen==='settings')renderSettings();
  }catch(e){}
}
async function countInstallOnce(){
  try{
    if(load('installCounted4',false))return;
    var r=await fetch('https://abacus.jasoncameron.dev/hit/nourtv-bd29bc283075c331/installs');
    if(r.ok)save('installCounted4',true);
  }catch(e){}
}
function sha256Bytes(ascii){
  function rr(v,a){return (v>>>a)|(v<<(32-a))}
  var maxWord=Math.pow(2,32),i,j,result='';
  var words=[],asciiBitLength=ascii.length*8;
  var hash=sha256Bytes.h=sha256Bytes.h||[],k=sha256Bytes.k=sha256Bytes.k||[];
  var primeCounter=k.length,isComposite={};
  for(var candidate=2;primeCounter<64;candidate++){
    if(!isComposite[candidate]){
      for(i=0;i<313;i+=candidate)isComposite[i]=candidate;
      hash[primeCounter]=(Math.pow(candidate,.5)*maxWord)|0;
      k[primeCounter++]=(Math.pow(candidate,1/3)*maxWord)|0;
    }
  }
  ascii+='\x80';
  while(ascii.length%64-56)ascii+='\x00';
  for(i=0;i<ascii.length;i++){
    j=ascii.charCodeAt(i);
    if(j>>8)return null;
    words[i>>2]|=j<<((3-i)%4)*8;
  }
  words[words.length]=(asciiBitLength/maxWord)|0;
  words[words.length]=asciiBitLength;
  for(j=0;j<words.length;){
    var w=words.slice(j,j+=16),oldHash=hash;
    hash=hash.slice(0,8);
    for(i=0;i<64;i++){
      var w15=w[i-15],w2=w[i-2];
      var a=hash[0],e=hash[4];
      var temp1=hash[7]
        +(rr(e,6)^rr(e,11)^rr(e,25))
        +((e&hash[5])^((~e)&hash[6]))
        +k[i]
        +(w[i]=(i<16)?w[i]:(w[i-16]+(rr(w15,7)^rr(w15,18)^(w15>>>3))+w[i-7]+(rr(w2,17)^rr(w2,19)^(w2>>>10)))|0);
      var temp2=(rr(a,2)^rr(a,13)^rr(a,22))+((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
      hash=[(temp1+temp2)|0].concat(hash);
      hash[4]=(hash[4]+temp1)|0;
    }
    for(i=0;i<8;i++)hash[i]=(hash[i]+oldHash[i])|0;
  }
  var out=[];
  for(i=0;i<8;i++)for(j=3;j>=0;j--)out.push((hash[i]>>(j*8))&255);
  return out;
}
function bytesToB64(bytes){
  var s='';for(var i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64ToBytes(b64){
  var s=atob(b64),out=[];for(var i=0;i<s.length;i++)out.push(s.charCodeAt(i));
  return out;
}
function utf8Bytes(text){
  var s=unescape(encodeURIComponent(text)),out=[];
  for(var i=0;i<s.length;i++)out.push(s.charCodeAt(i));
  return out;
}
function bytesToUtf8(bytes){
  var s='';for(var i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);
  return decodeURIComponent(escape(s));
}
function bytesToHex(bytes){
  return bytes.map(function(b){return ('0'+b.toString(16)).slice(-2)}).join('');
}
function qrEncrypt(text,secret){
  var key=sha256Bytes('nourtv-key:'+secret);
  var nonce=[];
  if(window.crypto&&crypto.getRandomValues){var nb=new Uint8Array(16);crypto.getRandomValues(nb);for(var i=0;i<16;i++)nonce.push(nb[i])}
  else for(var i=0;i<16;i++)nonce.push(Math.floor(Math.random()*256));
  var plain=utf8Bytes(text),cipher=[];
  for(var block=0;block*32<plain.length;block++){
    var stream=sha256Bytes(bytesToHex(key)+':'+bytesToHex(nonce)+':'+block);
    for(var j=0;j<32&&block*32+j<plain.length;j++)cipher.push(plain[block*32+j]^stream[j]);
  }
  var mac=bytesToHex(sha256Bytes(bytesToHex(key)+':mac:'+bytesToHex(nonce)+':'+bytesToHex(cipher))).slice(0,32);
  return 'NOURTV_ENC1:'+bytesToB64(nonce)+':'+mac+':'+bytesToB64(cipher);
}
function qrDecrypt(payload,secret){
  var parts=String(payload||'').split(':');
  if(parts.length!==4||parts[0]!=='NOURTV_ENC1')return null;
  var key=sha256Bytes('nourtv-key:'+secret);
  var nonce=b64ToBytes(parts[1]),cipher=b64ToBytes(parts[3]);
  var mac=bytesToHex(sha256Bytes(bytesToHex(key)+':mac:'+bytesToHex(nonce)+':'+bytesToHex(cipher))).slice(0,32);
  if(mac!==parts[2])return null;
  var plain=[];
  for(var block=0;block*32<cipher.length;block++){
    var stream=sha256Bytes(bytesToHex(key)+':'+bytesToHex(nonce)+':'+block);
    for(var j=0;j<32&&block*32+j<cipher.length;j++)plain.push(cipher[block*32+j]^stream[j]);
  }
  return bytesToUtf8(plain);
}

var _stableDeviceId=load('stableDeviceId','');
function validDeviceId(id){
  id=String(id==null?'':id).trim();
  if(id.length<4)return '';
  var low=id.toLowerCase();
  if(low==='null'||low==='undefined'||low==='unknown'||low==='default'||low==='test'||low==='none'||low==='-'||low==='n/a')return '';
  if(/^[0:-]+$/.test(id))return '';
  var compact=low.replace(/[:\-]/g,'');
  if(/^(.)\1+$/.test(compact))return ''; /* 0000… / ffff… placeholder على أجهزة كتير */
  if(compact.length>=8&&'0123456789abcdef'.indexOf(compact)>=0)return '';
  if(/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(low)){
    if(parseInt(low.slice(0,2),16)&1)return ''; /* broadcast/multicast */
    if(low==='02:00:00:00:00:00')return '';
  }
  if(/[\s\x00-\x1f\x7f]/.test(id)||id.length>128)return '';
  return id;
}
function adoptDeviceId(id){
  id=validDeviceId(id);
  if(!id)return '';
  var isNew=id!==_stableDeviceId;
  _stableDeviceId=id;
  if(typeof rememberDeviceId==='function')rememberDeviceId(id);
  else save('stableDeviceId',id);
  return id;
}
function isMacId(id){return /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(String(id||''))}
function tvDeviceId(){
  var duid='',mac='';
  try{if(window.webapis&&webapis.productinfo&&webapis.productinfo.getDuid)duid=validDeviceId(webapis.productinfo.getDuid())}catch(e){}
  try{
    if(window.webapis&&webapis.network&&webapis.network.getMac){
      try{mac=validDeviceId(webapis.network.getMac())}catch(e1){}
      if(!mac&&webapis.network.getActiveConnectionType){
        try{mac=validDeviceId(webapis.network.getMac(webapis.network.getActiveConnectionType()))}catch(e2){}
      }
    }
  }catch(e){}
  /* اجمع الهويتين معًا كل مرة: لو ظهرت واحدة بس في فتح والتانية في فتح تاني،
     السيرفر لازم يعرف إنهم لنفس التلفزيون عشان ما يبدأش تجربة 30 جديدة */
  if(duid)rememberDeviceId(duid);
  if(mac)rememberDeviceId(mac);
  var id=duid||mac;
  if(id)return adoptDeviceId(id);
  return validDeviceId(_stableDeviceId);
}
var _deviceIdSearch=null,_macsCollected=false;
function refreshDeviceIdAsync(done){
  var id=tvDeviceId();
  if(_macsCollected){if(done)done(id);return}
  if(_deviceIdSearch){_deviceIdSearch.push(done);return}
  var waiters=[done];_deviceIdSearch=waiters;
  /* اجمع MAC الواي فاي والإيثرنت معًا: التلفزيون ممكن يبدل الوصلة، ولو
     DUID مش مقروء لازم أي MAC فيهم يرجع لنفس السجل بدل تجربة 30 جديدة */
  var sources=['NETWORK','WIFI_NETWORK','ETHERNET_NETWORK'],pending=sources.length,finished=false,responded=0;
  function finish(){
    if(finished)return;finished=true;_macsCollected=responded>0;_deviceIdSearch=null;
    var out=tvDeviceId();
    waiters.forEach(function(cb){if(cb)cb(out||'')});
  }
  if(!(window.tizen&&tizen.systeminfo&&tizen.systeminfo.getPropertyValue)){finish();return}
  sources.forEach(function(prop){
    var called=false;
    var guard=setTimeout(function(){if(!called){called=true;if(--pending<=0)finish()}},4000);
    try{
      tizen.systeminfo.getPropertyValue(prop,function(n){
        if(called)return;called=true;responded++;clearTimeout(guard);
        var mac=validDeviceId(n&&(n.macAddress||n.mac));
        if(mac)rememberDeviceId(mac);
        if(--pending<=0)finish();
      },function(){
        if(called)return;called=true;responded++;clearTimeout(guard);
        if(--pending<=0)finish();
      });
    }catch(e){if(!called){called=true;clearTimeout(guard);if(--pending<=0)finish()}}
  });
  if(pending<=0)finish();
}
var _identityRetryTimer=0;
function startDeviceIdentity(){
  var delays=[0,2000,5000,10000,20000,40000,70000,120000],step=0,seenCount=knownDeviceIds().length;
  function attempt(){
    refreshDeviceIdAsync(function(id){
      var count=knownDeviceIds().length;
      if(id&&(count!==seenCount||(lastStatusDeviceId&&lastStatusDeviceId!==id)))checkActivationServer(true);
      else if(id&&!lastStatusDeviceId)scheduleActivationCheck(500);
      seenCount=count;
      if(screen==='settings')renderSettings();
      step++;
      if((!id||isMacId(id))&&step<delays.length)_identityRetryTimer=setTimeout(attempt,delays[step]-delays[step-1]);
    });
  }
  attempt();
}
var playlists=load('playlists',[]),activeId=load('activePlaylist',''),channels=[],groups=[],epg={},epgByName={},epgNormIndex={},epgIndexGen=0,screen='home',focusIndex=0,groupIndex=0,current=-1,lastChannelKey='',showHidden=false,digitBuffer='',digitTimer=0,zapTimer=0,retryCount=0,stallTimer=0,lastProgress=0,menuItems=[],menuIndex=0,pinTyped='',unlocked=!settings.lockPin,settingsUnlocked=false,playGeneration=0,isPaused=false,failoverCount=0,startedLastChannel=false;
var profiles=load('profiles',[{id:'default',name:'الرئيسي'}]),activeProfile=load('activeProfile','default');
if(!profiles.some(function(x){return x.id===activeProfile}))activeProfile='default';
function profileKey(base){return activeProfile==='default'?base:base+'.'+activeProfile}
function playlist(){for(var i=0;i<playlists.length;i++)if(playlists[i].id===activeId)return playlists[i];return playlists[0]||null}
function storeKey(suffix){var p=playlist();return suffix+'.'+(p?p.id:'none')+(activeProfile==='default'?'':'.'+activeProfile)}
function storeKeyFor(id,suffix){return suffix+'.'+id+(activeProfile==='default'?'':'.'+activeProfile)}
var epgState='loading',guideOffset=0,playbackFailed=false;
function resetServerState(){channels=[];epg={};epgByName={};epgNormIndex={};epgIndexGen++;serverInfo=null;serverInfoState='';serverInfoError='';serverInfoAt=0;vodCache={};vodIndex=null;vodIndexPromise=null;vodItems=[];vodCats=[];searchResults=[];epgState='loading';guideOffset=0;buildGroups()}
var _cachedStore={};
function cachedStore(k,build){
  var raw=null;try{raw=localStorage.getItem('nourtv.'+k)}catch(e){}
  var hit=_cachedStore[k];if(hit&&hit.raw===raw)return hit.value;
  var parsed=[];try{parsed=raw?JSON.parse(raw):[]}catch(e){parsed=[]}
  if(!Array.isArray(parsed))parsed=[];
  var value=build(parsed);_cachedStore[k]={raw:raw,value:value};return value;
}
function favorites(){return cachedStore(storeKey('favorites'),function(a){return new Set(a)})}
function hiddenSet(){return cachedStore(storeKey('hidden'),function(a){return new Set(a)})}
function channelKey(c){return c.name+'|'+c.group+'|'+(c.streamId||c.id||'')}
function isHiddenChannel(c){var h=hiddenSet();return h.has(channelKey(c))||h.has(legacyChannelKey(c))}
function isFavoriteChannel(c){var f=favorites();return f.has(channelKey(c))||f.has(legacyChannelKey(c))}
function legacyChannelKey(c){return c.name+'|'+c.group}
function customGroups(){return cachedStore(storeKey('customGroups'),function(a){return a})}
function lockedGroups(){return cachedStore(storeKey('lockedGroups'),function(a){return a})}
var unlockedGroups={},lockCancel=null,playedOnce=false;
function channelCat(c){if(c._cat===undefined)c._cat=isKidsChannel(c)?1:isSportChannel(c)?2:isNewsChannel(c)?3:0;return c._cat}
function channelLocked(c){
  if(!c||c.vodType||!settings.lockPin)return false;
  var L=lockedGroups();if(!L.length)return false;
  var names=[c.group,'All channels'],cat=channelCat(c);
  if(cat===1)names.push('Kids');else if(cat===2)names.push('Sport');else if(cat===3)names.push('News');
  if(settings.autoCategories==='on'&&(!c.group||c.group==='All channels'))names.push(categoryOf(c.name));
  for(var j=0;j<names.length;j++)if(L.indexOf(names[j])>=0&&!unlockedGroups[names[j]])return true;
  var k=channelKey(c);
  if(L.indexOf('Favorites')>=0&&favorites().has(k))names.push('Favorites');
  if(L.some(function(n){return n.indexOf('★ ')===0}))customGroups().forEach(function(cg){if((cg.keys||[]).indexOf(k)>=0)names.push('★ '+cg.name)});
  for(var i=0;i<names.length;i++)if(L.indexOf(names[i])>=0&&!unlockedGroups[names[i]])return true;
  return false;
}
function channelPlayable(c){return !!c&&!channelLocked(c)&&(showHidden||!isHiddenChannel(c))}
function ensureGroupUnlocked(index,done,previousIndex,previousScreen){
  var g=groups[index];if(!g||lockedGroups().indexOf(g.name)<0||unlockedGroups[g.name]){done();return}
  if(!settings.lockPin){toast('حط PIN في الإعدادات الأول عشان قفل المجموعات يشتغل');done();return}
  var previous=typeof previousIndex==='number'?previousIndex:groupIndex;unlocked=false;
  lockCancel=function(){groupIndex=previous;if(previousScreen)screen=previousScreen;focusIndex=0;render()};
  showLock(function(){unlockedGroups[g.name]=true;lockCancel=null;done()});
}
function toast(t){var e=$('toast');e.textContent=t;e.classList.remove('hidden');clearTimeout(toast.timer);toast.timer=setTimeout(function(){e.classList.add('hidden')},3200)}
function status(t){$('status').textContent=t||''}
function clock(){var d=new Date();$('clock').textContent=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});var de=$('date');if(de)de.textContent=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]+', '+d.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]+' '+d.getFullYear()}
setInterval(clock,1000);clock();

function attr(line,name){var m=line.match(new RegExp(name+'="([^"]*)"','i'));return m?m[1]:''}
function parseM3U(text){
  var lines=text.split(/\r?\n/),out=[],epgUrl='',meta=null;
  for(var i=0;i<lines.length;i++){var line=lines[i].trim();
    if(line.indexOf('#EXTM3U')===0){epgUrl=attr(line,'url-tvg')||attr(line,'x-tvg-url')}
    else if(line.indexOf('#EXTINF')===0){var comma=line.indexOf(',',line.lastIndexOf('"'));if(comma<0)comma=line.indexOf(',');meta={name:comma>=0?line.slice(comma+1).trim():'Channel',logo:attr(line,'tvg-logo'),id:attr(line,'tvg-id'),group:attr(line,'group-title')||'All channels'}}
    else if(line&&line[0]!=='#'&&meta){if(!/\/(movie|series)\//i.test(line)&&out.length<20000){meta.url=line;meta.index=out.length;out.push(meta)}meta=null}
  }
  return{channels:out,epgUrl:epgUrl.split(',')[0]}
}

function runWorker(path,data,timeoutMs){
  return new Promise(function(resolve,reject){
    var worker;
    try{worker=new Worker(path)}catch(e){reject(e);return}
    var timer=setTimeout(function(){try{worker.terminate()}catch(e){}reject(new Error('Worker timeout'))},timeoutMs||20000);
    worker.onmessage=function(e){clearTimeout(timer);try{worker.terminate()}catch(err){}if(e.data&&e.data.ok)resolve(e.data.result);else reject(new Error((e.data&&e.data.error)||'Worker failed'))};
    worker.onerror=function(e){clearTimeout(timer);try{worker.terminate()}catch(err){}reject(new Error(e.message||'Worker error'))};
    worker.postMessage(data);
  });
}
async function parseM3UAsync(text){try{return await runWorker('js/playlist-worker.js',text,20000)}catch(e){return parseM3U(text)}}
async function parseGuideAsync(text){
  var ids=[],names=[],seen={};
  channels.forEach(function(c){if(c.id&&!seen['i'+c.id]){seen['i'+c.id]=1;ids.push(c.id)}var n=String(c.name||'').toLowerCase();if(n&&!seen['n'+n]){seen['n'+n]=1;names.push(n)}});
  return await runWorker('js/epg-worker.js',{text:text,guideHours:settings.guideHours,ids:ids,names:names},45000);
}
function cacheGuide(idOnly,guideNames,pl){
  try{
    var now=Date.now(),hi=now+settings.guideHours*3600000;
    /* names maps EPG channel id -> display name, so name-only matches survive a restart */
    var namesOnly={};Object.keys(idOnly).forEach(function(k){if(guideNames&&guideNames[k])namesOnly[k]=guideNames[k]});
    var pastHours=[48,24,12,6,1];
    for(var w=0;w<pastHours.length;w++){
      var lo=now-pastHours[w]*3600000,slim={};
      Object.keys(idOnly).forEach(function(k){var l=idOnly[k].filter(function(p){return p.stop>lo&&p.start<hi}).map(function(p){return{start:p.start,stop:p.stop,title:String(p.title||'').slice(0,80)}});if(l.length)slim[k]=l});
      var data={at:now,epg:slim,names:namesOnly};
      if(JSON.stringify(data).length<2000000){save(pl?storeKeyFor(pl.id,'epgCache'):storeKey('epgCache'),data);return}
    }
  }catch(e){}
}
function categoryOf(name){
  var n=' '+name.toLowerCase()+' ';
  if(/kids|cartoon|disney|nick|أطفال|اطفال/.test(n))return'Kids';
  if(/sport|football|soccer|tennis|\bnba\b|\bf1\b|racing|رياض/.test(n))return'Sport';
  if(/news|\bbbc\b|\bcnn\b|sky news|أخبار|اخبار/.test(n))return'News';
  if(/movie|film|cinema|أفلام|افلام/.test(n))return'Movies';
  if(/music|\bmtv\b|موسيقى/.test(n))return'Music';
  return'Entertainment';
}
function groupPriority(name){
  var n=String(name||'').toLowerCase();
  if(/[\u0600-\u06FF]/.test(n)||/arab|egypt|saudi|kuwait|qatar|emirates|morocco|algeria|tunisia|lebanon|jordan|iraq|mbc|rotana|osn/.test(n))return 0;
  if(/sport|football|soccer|tennis|racing|bein|alkass|ssc/.test(n)&&!/ital/.test(n))return 1;
  if(/ital|italia|rai |mediaset/.test(n))return 2;
  return 3;
}
function buildGroups(){
  var map={},hid=hiddenSet(),byKey={},all=[],sport=[],kids=[],news=[];
  channels.forEach(function(c){
    byKey[channelKey(c)]=c;var legacy=legacyChannelKey(c);if(!byKey[legacy])byKey[legacy]=c;
    if(!showHidden&&isHiddenChannel(c))return;
    all.push(c);
    var g=settings.autoCategories==='on'&&(!c.group||c.group==='All channels')?categoryOf(c.name):c.group;
    (map[g]=map[g]||[]).push(c);
    var cat=channelCat(c);
    if(cat===1)kids.push(c);else if(cat===2)sport.push(c);else if(cat===3)news.push(c);
  });
  var favSeen={},favItems=load(storeKey('favorites'),[]).map(function(k){return byKey[k]}).filter(function(c){if(!c||favSeen[channelKey(c)])return false;favSeen[channelKey(c)]=1;return showHidden||!isHiddenChannel(c)});
  groups=[{name:'Favorites',items:favItems},{name:'All channels',items:all},{name:'Sport',items:sport},{name:'Kids',items:kids},{name:'News',items:news}];
  customGroups().forEach(function(cg){groups.push({name:'★ '+cg.name,customName:cg.name,items:(cg.keys||[]).map(function(k){return byKey[k]}).filter(function(c){return c&&(showHidden||!isHiddenChannel(c))})})});
  Object.keys(map).sort(function(a,b){return groupPriority(a)-groupPriority(b)||(a<b?-1:a>b?1:0)}).forEach(function(g){
    if(/^(sport|kids|news)$/i.test(g))return;
    groups.push({name:g,items:map[g]});
  });
}
function displayGroupName(name){return{Favorites:'المفضلة','All channels':'كل القنوات',Sport:'رياضة',Kids:'أطفال',News:'أخبار'}[name]||name}
function groupScreen(name){
  if(name==='Favorites')return'favorites';
  if(name==='Sport')return'sport';
  if(name==='Kids')return'kids';
  if(name==='News')return'news';
  return'live';
}
var fetchDiag=[];
function diagHost(url){var m=String(url||'').match(/^https?:\/\/([^\/]+)(\/[^?]*)?/i);return m?m[1]+(m[2]||''):String(url||'').slice(0,60)}
function diagPush(method,url,info){fetchDiag.push(method+' '+diagHost(url)+' '+info);if(fetchDiag.length>8)fetchDiag.shift()}
function diagText(){return fetchDiag.slice(-4).join(' | ')}
function xhrText(url,timeoutMs,wantBuffer){
  return new Promise(function(resolve,reject){
    var xhr=new XMLHttpRequest();
    xhr.open('GET',url,true);
    xhr.timeout=timeoutMs||30000;
    if(wantBuffer)xhr.responseType='arraybuffer';
    xhr.onload=function(){
      var size=wantBuffer?(xhr.response?xhr.response.byteLength:0):(xhr.responseText?xhr.responseText.length:0);
      diagPush('XHR',url,'HTTP '+xhr.status+' '+size+'B');
      if(xhr.status>=200&&xhr.status<300)resolve(wantBuffer?xhr.response:xhr.responseText);
      else reject(new Error('HTTP '+xhr.status));
    };
    xhr.onerror=function(){diagPush('XHR',url,'Network error');reject(new Error('Network error'))};
    xhr.ontimeout=function(){diagPush('XHR',url,'Timeout');reject(new Error('Timeout'))};
    xhr.send();
  });
}
async function fetchViaFetch(url,timeoutMs){
  var controller=window.AbortController?new AbortController():null;
  var timer=controller?setTimeout(function(){controller.abort()},timeoutMs||30000):0;
  try{
    var r=await fetch(url,{signal:controller?controller.signal:undefined});
    var text=await r.text();
    diagPush('Fetch',url,'HTTP '+r.status+' '+text.length+'B');
    if(!r.ok)throw new Error('HTTP '+r.status);
    return text;
  }catch(e){if(!/HTTP/.test(e.message))diagPush('Fetch',url,e.name==='AbortError'?'Timeout':'Network error');throw e}
  finally{clearTimeout(timer)}
}
/* نطاقات الوسيط الخاص البديلة: الأساسي والبديل بيوصلوا لنفس الريلاي ونفس
   الحالة (المواضيع مشتركة)، فالتبديل بينهم ما بيغيّرش الموضوع ولا الكود.
   بنجرّب آخر نطاق اشتغل الأول وبنحفظه، ولو الاتصال فشل شبكيًا (حجب/قطع/
   مهلة) بنبدّل للبديل مرة واحدة ونفتكر اللي اشتغل. أي رد HTTP من الريلاي —
   حتى خطأ مقصود زي 400/404/413/429 — معناه النطاق واصل، فما بنعيدش الطلب
   على النطاق التاني؛ التبديل لفشل الاتصال بس. كل طلبات الريلاي (جلب قائمة
   احتياطي، أجزاء النسخة الاحتياطية، poll، ورابط QR) بتعدي على النطاق
   الشغال من هنا. ده ما بيغيّرش موافقة جلب القائمة عبر الوسيط (opt-in). */
/* RELAY_HOSTS_START */
var RELAY_HOSTS=['https://nourtv-relay.amedeo2072.workers.dev','https://nourtv-relay-alt.amedeo2072.workers.dev'];
var relayHostSaved=load('relayHost','');
var relayHostIndex=RELAY_HOSTS.indexOf(relayHostSaved);
if(relayHostIndex<0)relayHostIndex=0;
function relayBase(){return RELAY_HOSTS[relayHostIndex]}
function relayHostOrder(){var order=[relayHostIndex];for(var i=0;i<RELAY_HOSTS.length;i++)if(i!==relayHostIndex)order.push(i);return order}
function rememberRelayHost(index){
  if(index<0||index>=RELAY_HOSTS.length)return;
  if(relayHostIndex!==index||relayHostSaved!==RELAY_HOSTS[index]){
    relayHostIndex=index;relayHostSaved=RELAY_HOSTS[index];save('relayHost',relayHostSaved);
  }
}
function relayAttempt(index,path,options,timeoutMs,readText){
  var controller=null;
  try{if(typeof AbortController!=='undefined')controller=new AbortController()}catch(e){}
  var opts={},key;
  for(key in options)if(Object.prototype.hasOwnProperty.call(options,key))opts[key]=options[key];
  if(controller)opts.signal=controller.signal;
  var work=(async function(){
    var r=await fetch(RELAY_HOSTS[index]+path,opts);
    if(readText){var text=await r.text();return{status:r.status,ok:r.ok,text:text}}
    return r;
  })();
  if(!timeoutMs)return work;
  var timer=0;
  var timeout=new Promise(function(resolve,reject){
    timer=setTimeout(function(){
      if(controller){try{controller.abort()}catch(e){}}
      var err=new Error('Timeout');err.name='AbortError';reject(err);
    },timeoutMs);
  });
  return Promise.race([work,timeout]).then(function(v){clearTimeout(timer);return v},function(e){clearTimeout(timer);throw e});
}
async function relayRequest(path,options,timeoutMs,readText){
  var order=relayHostOrder(),lastErr=null;
  for(var i=0;i<order.length;i++){
    try{
      var result=await relayAttempt(order[i],path,options||{},timeoutMs,readText);
      rememberRelayHost(order[i]);
      return result;
    }catch(e){lastErr=e}
  }
  throw lastErr||new Error('Relay connection failed');
}
function relayFetch(path,options,timeoutMs){return relayRequest(path,options,timeoutMs,false)}
function relayFetchText(path,options,timeoutMs){return relayRequest(path,options,timeoutMs,true)}
/* فحص قصير قبل رسم QR عشان الباركود ما يطلعش على نطاق محجوب: بنجرّب آخر
   نطاق اشتغل الأول، ولو ما ردش بـ ok بنبدّل للبديل ونحفظ اللي اشتغل. لو
   الاتنين فشلوا بنسيب آخر نطاق معروف زي ما هو والواجهة تكمل عادي. */
async function ensureRelayHost(){
  var order=relayHostOrder();
  for(var i=0;i<order.length;i++){
    try{
      var r=await relayAttempt(order[i],'/health',{},3500,false);
      if(r&&r.ok){rememberRelayHost(order[i]);return true}
    }catch(e){}
  }
  return false;
}
/* RELAY_HOSTS_END */
/* الجلب عبر الوسيط الخاص اختياري تمامًا: الافتراضي مقفول، وأول مرة نحتاجه
   بنسأل بحوار عربي واضح لأن رابط السيرفر ببيانات الدخول بيعدي على وسيطنا.
   الاختيار بيتحفظ ويتغير من الإعدادات «السماح بالجلب عبر الوسيط الخاص». */
var RELAY_OFF_MSG='الاتصال المباشر فشل، والجلب عبر الوسيط الخاص مقفول — فعّله من الإعدادات «السماح بالجلب عبر الوسيط الخاص» لو عايز تجربه';
function relayAllowed(){return settings.relayFetch==='on'}
function relayOffError(){
  var e=new Error(RELAY_OFF_MSG);e.relayOff=true;return e;
}
function relayEligible(url){
  return /\/(player_api|get|xmltv)\.php(\?|$)/i.test(url)||/\.m3u8?(\?|$)/i.test(url)||/\.xml(\?|$)/i.test(url);
}
var relayConsentPromise=null,relayPromptResolve=null;
function settleRelayConsent(allowed){
  settings.relayFetch=allowed?'on':'off';
  save('settings',settings);
  toast(allowed?'اتفعّل الجلب عبر الوسيط الخاص':'اترفض الجلب عبر الوسيط الخاص، بياناتك مش هتتبعت له');
  var resolve=relayPromptResolve;relayPromptResolve=null;relayConsentPromise=null;
  if(resolve)resolve(allowed);
}
function askRelayConsent(){
  if(settings.relayFetch==='on')return Promise.resolve(true);
  if(settings.relayFetch==='off')return Promise.resolve(false);
  if(relayConsentPromise)return relayConsentPromise;
  relayConsentPromise=new Promise(function(resolve){
    relayPromptResolve=resolve;
    menuItems=[
      {label:'الاتصال المباشر بالسيرفر فشل. الجلب عبر الوسيط الخاص بتاعنا ممكن ينجح، بس رابط السيرفر ببيانات الدخول (اليوزر والباسورد) هيعدي على الوسيط الخاص بينا في الطلب ده. تسمح؟ تقدر تغيّر اختيارك بعدين من الإعدادات.',run:function(){drawMenu()}},
      {label:'تفعيل الجلب عبر الوسيط الخاص',run:function(){settleRelayConsent(true)}},
      {label:'رفض — ما تبعتش بياناتي للوسيط',run:function(){settleRelayConsent(false)}}
    ];
    menuIndex=2;drawMenu();
  });
  return relayConsentPromise;
}
async function fetchViaRelay(url,timeoutMs){
  /* Last resort only, after direct XHR and fetch both fail, and only with
     explicit user consent: our private relay fetches the playlist URL
     server-side, so credentials inside that URL pass through our relay. */
  if(!relayAllowed())throw relayOffError();
  try{
    /* نفس مهلة المحاولة الحالية من غير تقصير (قوائم كبيرة بتاخد وقتها)؛
       لو الاتصال فشل شبكيًا على نطاق، relayFetchText بيجرّب البديل مرة. */
    var r=await relayFetchText('/fetch',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:url})},Math.min(timeoutMs||30000,90000));
    diagPush('Relay',url,'HTTP '+r.status+' '+r.text.length+'B');
    if(!r.ok)throw new Error('Relay HTTP '+r.status+' '+r.text.slice(0,80));
    return r.text;
  }catch(e){if(!/Relay HTTP/.test(e.message))diagPush('Relay',url,e.name==='AbortError'?'Timeout':'Network error');throw e}
}
function looksLikeHtmlError(url,text){
  return /(player_api|get|xmltv)\.php/i.test(url)&&/^\s*</.test(String(text||''));
}
async function fetchText(url,timeoutMs){
  if(/\.gz($|\?)/i.test(url)){
    if(window.pako&&pako.inflate){
      var buf=await xhrText(url,timeoutMs,true);
      return pako.inflate(new Uint8Array(buf),{to:'string'});
    }
    throw new Error('Gzip guide is not supported on this TV');
  }
  var lastErr=null,methods=[
    function(){return xhrText(url,timeoutMs,false)},
    function(){return fetchViaFetch(url,timeoutMs)}
  ];
  for(var i=0;i<methods.length;i++){
    try{
      var text=await methods[i]();
      if(looksLikeHtmlError(url,text)){diagPush('Check',url,'HTML error page '+text.length+'B');throw new Error('HTML error page')}
      return text;
    }catch(e){lastErr=e}
  }
  if(relayEligible(url)){
    var allowed=relayAllowed();
    if(!allowed&&settings.relayFetch!=='off')allowed=await askRelayConsent();
    if(!allowed){
      diagPush('Relay',url,'مقفول من الإعدادات، ما اتبعتش أي بيانات دخول');
      throw relayOffError();
    }
    try{
      var relayText=await fetchViaRelay(url,timeoutMs);
      if(looksLikeHtmlError(url,relayText)){diagPush('Check',url,'HTML error page '+relayText.length+'B');throw new Error('HTML error page')}
      return relayText;
    }catch(e){lastErr=e}
  }
  throw lastErr||new Error('Fetch failed');
}

function isAdult(c){return /adult|xxx|\+18|18\+|porn|erotic|للكبار|اباحي|إباحي/i.test((c.group||'')+' '+(c.name||''))}
function normalizeServerHost(host){
  host=String(host||'').trim().replace(/\s+/g,'');
  if(!/^https?:\/\//i.test(host))host='http://'+host;
  /* Keep scheme, host, explicit port (any port, e.g. :88/:8080/:25461) and
     any path prefix exactly as entered; only strip a trailing endpoint the
     user may have pasted (get.php / player_api.php / xmltv.php) and slashes. */
  host=host.replace(/\/(get|player_api|xmltv)\.php(\?.*)?$/i,'').replace(/\/+$/,'');
  return host;
}
function xtreamInfo(url){
  var m=String(url||'').match(/^(https?:\/\/[^\/]+(?:\/[^?]*?)?)\/get\.php\?(.+)$/i);if(!m)return null;
  var q={};m[2].split('&').forEach(function(kv){var i=kv.indexOf('=');if(i>0)try{q[kv.slice(0,i)]=decodeURIComponent(kv.slice(i+1))}catch(e){q[kv.slice(0,i)]=kv.slice(i+1)}});
  if(!q.username||!q.password)return null;
  return{host:m[1],user:q.username,pass:q.password};
}
function checkServerExpiry(){
  if(!serverInfo||!serverInfo.exp_date)return;
  var days=Math.ceil((+serverInfo.exp_date*1000-Date.now())/86400000),pl=playlist(),key=(pl?pl.id:'')+':'+serverInfo.exp_date+':'+new Date().toDateString();
  if(days<=7&&expiryAlertedFor!==key){expiryAlertedFor=key;toast(days<0?'السيرفر منتهي':days===0?'السيرفر بينتهي النهارده':'السيرفر فاضل له '+days+' يوم وينتهي')}
}
function parseExtraInfo(x){
  if(!x)return{};if(typeof x==='object')return x;
  try{return JSON.parse(x)}catch(e){return{raw:String(x)}}
}
function updateStreamInfo(){
  try{
    var av=window.webapis&&webapis.avplay;
    if(av&&window.tizen&&av.getCurrentStreamInfo){
      var info=av.getCurrentStreamInfo(),extra=parseExtraInfo(info&&info.extra_info),parts=[];
      var w=extra.Width||extra.width,h=extra.Height||extra.height,br=extra.Bitrate||extra.bitrate,fps=extra.Fps||extra.fps;
      if(w&&h)parts.push(w+'x'+h);if(br)parts.push(Math.round(br/1000)+' kbps');if(fps)parts.push(fps+' fps');
      if(parts.length)lastStreamInfo=parts.join(' · ');
      return lastStreamInfo;
    }
  }catch(e){}
  var v=$('video');if(v&&v.videoWidth)lastStreamInfo=v.videoWidth+'x'+v.videoHeight;
  return lastStreamInfo;
}
async function speedTest(){
  if(document.body.classList.contains('playing')){toast('وقف التشغيل الأول وبعدين اعمل فحص السرعة');return}
  var list=visibleChannels(),c=list[0];
  if(!c){toast('لا توجد قناة لفحص السرعة');return}
  status('جاري فحص السرعة...');speedResult='جاري الفحص';
  var controller=window.AbortController?new AbortController():null,timer=controller?setTimeout(function(){controller.abort()},6000):0;
  var started=Date.now(),bytes=0;
  try{
    var r=await fetch(c.url,{signal:controller?controller.signal:undefined});
    if(!r.body||!r.body.getReader)throw new Error('لا توجد بيانات');
    var reader=r.body.getReader();
    while(bytes<1048576&&Date.now()-started<6000){
      var chunk=await reader.read();if(chunk.done)break;bytes+=chunk.value?chunk.value.length:0;
    }
    try{reader.cancel()}catch(e){}
    var seconds=Math.max(.1,(Date.now()-started)/1000),mbps=(bytes*8/seconds/1000000);
    speedResult=mbps.toFixed(1)+' Mbps';speedResultAt=Date.now();save('speedResult',{text:speedResult,at:speedResultAt});status('سرعة الاتصال بالسيرفر: '+speedResult);toast('سرعة السيرفر '+speedResult);
  }catch(e){
    speedResult='تعذر القياس';status('تعذر قياس السرعة من القناة دي');toast('تعذر قياس السرعة');
  }finally{clearTimeout(timer);if(screen==='settings')renderSettings()}
}
function xtreamLiveUrl(xi,id){return xi.host+'/live/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+id+'.ts'}
function buildXtreamLive(streams,cats,info){
  var out=[];
  for(var i=0;i<streams.length&&out.length<20000;i++){
    var st=streams[i],name=st.name||'Channel',group=cats[st.category_id]||'Live TV';
    if(settings.showAdult!=='on'&&isAdult({name:name,group:group}))continue;
    out.push({name:name,logo:st.stream_icon||'',id:st.epg_channel_id||'',group:group,index:out.length,streamId:st.stream_id,archive:+st.tv_archive===1,archiveDays:+st.tv_archive_duration||0,key:name+'|'+group,url:xtreamLiveUrl(info,st.stream_id)});
  }
  return out;
}
async function loadXtreamLive(info){
  var base=info.host+'/player_api.php?username='+encodeURIComponent(info.user)+'&password='+encodeURIComponent(info.pass);
  status('جاري تحميل القنوات...');
  var results=await Promise.all([
    fetchText(base,30000).then(function(t){return JSON.parse(t)}).catch(function(){return null}),
    fetchText(base+'&action=get_live_categories',30000).then(function(t){return JSON.parse(t)}).catch(function(){return []}),
    fetchText(base+'&action=get_live_streams',60000)
  ]);
  var accountInfo=results[0];
  if(!applyServerAccountInfo(accountInfo)){serverInfoState='';serverInfoAttemptAt=0}
  var cats={};
  (Array.isArray(results[1])?results[1]:[]).forEach(function(c){cats[c.category_id]=c.category_name});
  var out;
  try{out=await runWorker('js/xtream-worker.js',{kind:'live',text:results[2],cats:cats,host:info.host,user:info.user,pass:info.pass,showAdult:settings.showAdult},60000)}
  catch(e){var streams=JSON.parse(results[2]);if(!Array.isArray(streams))throw new Error('No live channels');out=buildXtreamLive(streams,cats,info)}
  if(!out.length){diagPush('API',info.host,accountInfo&&accountInfo.user_info?('auth='+accountInfo.user_info.auth+' status='+(accountInfo.user_info.status||'')):'empty streams');throw new Error('No live channels')}
  return out;
}
function cacheChannels(pl){
  try{
    pl=pl||playlist();var xi=pl&&xtreamInfo(pl.url);
    var compact={at:Date.now(),adult:settings.showAdult,url:pl?pl.url:'',items:channels.map(function(c){var u=(xi&&c.streamId&&c.url===xtreamLiveUrl(xi,c.streamId))?'':c.url;return[c.name,c.logo||'',c.id||'',c.group,u,c.streamId||'',c.archive?1:0,c.archiveDays||0]})};
    var text=JSON.stringify(compact);
    if(text.length<2500000&&pl)localStorage.setItem('nourtv.'+storeKeyFor(pl.id,'cache'),text);
  }catch(e){}
}
function cachedChannels(pl){
  pl=pl||playlist();var cached=pl?load(storeKeyFor(pl.id,'cache'),null):null;
  if(!cached||Date.now()-cached.at>=6*3600*1000||(cached.adult&&cached.adult!==settings.showAdult)||(cached.url&&pl&&cached.url!==pl.url))return null;
  cachedChannels.age=Date.now()-cached.at;
  if(Array.isArray(cached.items)){var cpl=pl,cxi=cpl&&xtreamInfo(cpl.url);return cached.items.map(function(a,i){return{name:a[0],logo:a[1],id:a[2],group:a[3],url:a[4]||(cxi&&a[5]?xtreamLiveUrl(cxi,a[5]):''),streamId:a[5],archive:!!a[6],archiveDays:a[7]||0,index:i,key:a[0]+'|'+a[3]}})}
  if(Array.isArray(cached.channels))return cached.channels;
  return null;
}
var playlistLoading=false,playlistGen=0,pendingReload=null;
async function loadPlaylist(force){
  if(playlistLoading){pendingReload=!!force||pendingReload;playlistGen++;return}
  playlistLoading=true;var gen=++playlistGen;
  try{await loadPlaylistInner(force,gen)}finally{playlistLoading=false;
    if(pendingReload!==null){var f=pendingReload;pendingReload=null;loadPlaylist(f)}}
}
var playlistRefreshScheduled=false;
async function loadPlaylistInner(force,gen){
  var p=playlist();if(!p||!p.url){channels=[];buildGroups();render();return}
  status('جاري تحميل القائمة...');
  try{
    var fromCache=false;
    if(!force){
      var cached=cachedChannels(p);
      if(cached&&cached.length){channels=cached;fromCache=true;status(channels.length+' قناة')}
    }
    if(!fromCache){
      var xi=xtreamInfo(p.url),loaded=false;
      if(xi){try{channels=await loadXtreamLive(xi);loaded=true}catch(e){status('جاري تحميل القائمة...')}}
      if(!loaded){
        var parsed=await parseM3UAsync(await fetchText(p.url,60000));channels=parsed.channels;
        if(settings.showAdult!=='on')channels=channels.filter(function(c){return !isAdult(c)});
        channels.forEach(function(c,i){c.index=i;c.key=c.name+'|'+c.group});
        if(!p.epgUrl&&parsed.epgUrl)p.epgUrl=parsed.epgUrl;
      }
      if(gen!==playlistGen)return;
      save('playlists',playlists);cacheChannels(p);status(channels.length+' قناة')
    }
    if(gen!==playlistGen)return;
    buildGroups();render();fetchServerInfo(false);
    setTimeout(function(){if(gen===playlistGen)loadGuide(force,gen,p)},fromCache?2500:1200);
    if(fromCache&&cachedChannels.age>3600000&&!playlistRefreshScheduled){
      playlistRefreshScheduled=true;
      setTimeout(function(){playlistRefreshScheduled=false;if(!document.body.classList.contains('playing'))loadPlaylist(true)},4000);
    }
    if(settings.startScreen==='last'&&!startedLastChannel){startedLastChannel=true;var last=load(storeKey('last'),'');var c=channels.filter(function(x){return channelKey(x)===last})[0];if(c)play(c)}
  }catch(e){if(gen!==playlistGen)return;channels=[];buildGroups();status('خطأ في القائمة | '+diagText()+' — الزر الأحمر لإعادة المحاولة');toast('تعذر تحميل القائمة: '+e.message);render()}
}
function xmltvDate(s){var m=String(s||'').match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);if(!m)return 0;var d=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);if(m[7]){var sign=m[7][0]==='+'?1:-1;d-=sign*((+m[7].slice(1,3))*60+(+m[7].slice(3)))*60000}return d}
async function loadGuide(force,gen,p){
  p=p||playlist();if(!p||!p.epgUrl){epgState='empty';if(screen==='guide')render();return}
  var cached=load(storeKeyFor(p.id,'epgCache'),null);
  if(cached&&!force&&Date.now()-cached.at<Math.min(settings.guideRefreshHours,settings.guideHours)*3600*1000){epg=cached.epg||{};if(cached.names)Object.keys(cached.names).forEach(function(id){if(epg[id])epg['name:'+cached.names[id].toLowerCase()]=epg[id]});indexEpg();epgState=Object.keys(epg).length?'ready':'empty';render();return}
  epgState='loading';try{status('جاري تحميل دليل البرامج...');
    var text=await fetchText(p.epgUrl,60000),out,guideNames={};if(text.length>60000000){epgState='error';status(channels.length+' قناة (الدليل كبير جدًا)');if(screen==='guide')render();return}
    try{var parsedGuide=await parseGuideAsync(text);out=parsedGuide.epg||parsedGuide;guideNames=parsedGuide.names||{}}catch(workerError){
      var doc=new DOMParser().parseFromString(text,'text/xml'),names={},now=Date.now(),until=now+settings.guideHours*3600*1000;out={};guideNames=names;
      Array.prototype.forEach.call(doc.querySelectorAll('channel'),function(ch){var dn=ch.querySelector('display-name');names[ch.getAttribute('id')]=dn?dn.textContent.trim():ch.getAttribute('id')});
      Array.prototype.forEach.call(doc.querySelectorAll('programme'),function(pr){var start=xmltvDate(pr.getAttribute('start')),stop=xmltvDate(pr.getAttribute('stop'));if(stop<now-48*3600000||start>until)return;var id=pr.getAttribute('channel'),title=pr.querySelector('title');var item={start:start,stop:stop,title:title?title.textContent.trim():''};(out[id]=out[id]||[]).push(item);var nm=names[id];if(nm)(out['name:'+nm.toLowerCase()]=out['name:'+nm.toLowerCase()]||[]).push(item)});
    }
    if(gen&&gen!==playlistGen)return;epg=out;var idOnly={};Object.keys(out).forEach(function(k){if(k.indexOf('name:')!==0)idOnly[k]=out[k]});cacheGuide(idOnly,guideNames,p);indexEpg();epgState=Object.keys(epg).length?'ready':'empty';status(channels.length+' قناة');render();
  }catch(e){epgState='error';status('الدليل غير متاح: '+e.message);if(screen==='guide')render()}
}
function normName(x){return String(x||'').toLowerCase().replace(/[إأآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[ً-ٰٟ]/g,'').replace(/ـ/g,'').replace(/\b(hd|fhd|uhd|sd|4k|hevc|vip|premium)\b/g,'').replace(/[^a-z0-9\u0600-\u06FF]+/g,'')}
function indexEpg(){
  /* فهرس أسماء مطبعة مرة واحدة: المطابقة بعد كده بحث مباشر، مش لف على
     أسماء الدليل كلها لكل قناة (كان بيجمد التلفزيون مع قوائم كبيرة). */
  epgByName={};epgNormIndex={};epgIndexGen++;
  Object.keys(epg).forEach(function(k){
    epg[k].sort(function(a,b){return a.start-b.start});
    if(k.indexOf('name:')===0){
      var nm=k.slice(5);epgByName[nm]=epg[k];
      var norm=normName(nm);
      if(norm&&!epgNormIndex[norm])epgNormIndex[norm]=epg[k];
    }
  });
}
function programmes(c){
  if(c._epgGen===epgIndexGen&&c._epgList)return c._epgList;
  var list=null;
  var byId=c.id?epg[c.id]:null;
  if(byId&&byId.length)list=byId;
  else{
    var byName=epgByName[c.name.toLowerCase()];
    if(byName&&byName.length)list=byName;
    else{
      var want=normName(c.name);
      list=(want&&epgNormIndex[want])||[];
    }
  }
  c._epgGen=epgIndexGen;c._epgList=list;
  return list;
}
function nowNext(c){var now=Date.now(),list=programmes(c),cur=null,next=null;for(var i=0;i<list.length;i++){if(list[i].start<=now&&list[i].stop>now)cur=list[i];else if(list[i].start>now){next=list[i];break}}return{now:cur,next:next}}
function fmt(t){return new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}

var detailLoaded=false,navIndex=0,focusZone='sidebar',searchResults=[],searchQuery='',qrTopic='',qrCode='',qrTimer=0,qrDeadline=0,qrMode='server',qrRelayReady=true,qrShownHost='',qrSession=0,qrPollBusy=false,qrParts={},qrPartTotal=0,qrReceived=[],qrSeen={},currentPlaying=null,lastFailure='',lastStreamInfo='',speedResult=(load('speedResult',{})||{}).text||'',speedResultAt=(load('speedResult',{})||{}).at||0,expiryAlertedFor='',lastPlaybackSeconds=0,lastPlaybackDuration=0,lastPositionSave=0,vodIndex=null,vodIndexPromise=null,detailItem=null,detailData=null,detailReturnScreen='movies',livePausedAt=0,livePausedChannel=null,homeSport=[],homeLive=[];
var nav=[['home','الرئيسية','■'],['live','البث المباشر','▶'],['sport','رياضة','●'],['movies','أفلام','▣'],['series','مسلسلات','▤'],['guide','دليل البرامج','▦'],['favorites','المفضلة','♥'],['recordings','التسجيلات','●'],['settings','الإعدادات','✳']];
function renderNav(){
  document.body.setAttribute('data-focus',focusZone);
  var sidebar=$('sidebar');
  if(!sidebar.querySelector('[data-nav]')){
    sidebar.innerHTML='<img class="sideLogo" src="icon.png" alt="Nour TV">'+nav.map(function(n){return '<div class="nav" data-nav="'+n[0]+'"><span class="navIcon">'+n[2]+'</span>'+n[1]+'</div>'}).join('');
    Array.prototype.forEach.call(sidebar.querySelectorAll('[data-nav]'),function(e){e.onclick=function(){go(e.getAttribute('data-nav'))}});
  }
  Array.prototype.forEach.call(sidebar.querySelectorAll('[data-nav]'),function(e,i){
    e.className='nav'+(focusZone==='sidebar'&&i===navIndex?' focus':'')+(screen===nav[i][0]?' active':'');
  });
}
function groupByName(name){for(var i=0;i<groups.length;i++)if(groups[i].name===name)return i;return -1}
function isKidsChannel(c){
  var name=String(c.name||''),group=String(c.group||'');
  if(/sport|رياض|football|news|أخبار|اخبار|movie|film|cinema|أفلام|افلام/i.test(name))return false;
  if(/kids|cartoon|disney|nickelodeon|nick jr|boomerang|cartoon network|cn arabia|أطفال|اطفال|كرتون|براعم|طيور الجنة|ماجد|majid|spacetoon|سبيستون|jeem|جيم|baraem|mbc ?3|بطوط|سبيس باور|space ?power|سمسم|baby ?tv|junior/i.test(name))return true;
  return /kids|children|أطفال|اطفال|cartoon|كرتون/i.test(group);
}
function isSportChannel(c){
  var name=String(c.name||''),group=String(c.group||'');
  if(/kids|cartoon|disney|أطفال|اطفال|كرتون|movie|film|cinema|أفلام|افلام|news|أخبار|اخبار|music|موسيقى|drama|series|مسلسلات|fatafeat|فتافيت|entertainment|junior/i.test(name)&&!/sport|رياض/i.test(name))return false;
  if(/sport|رياض|football|soccer|tennis|bein sports|alkass|al-kass|ssc sport|dazn|eurosport|premier sports|laliga|serie a|bundesliga|champions league|كأس|الدوري|مباريات|on sport|أون سبورت|abu dhabi sports|dubai sports|sharjah sports|kuwait sport|oman sport|bahrain sport|jordan sport|iraq sport|libya sport|tunisia sport|morocco sport|algeria sport|egypt sport|saudi sport|qatar sport|arena sport|sky sport|canal\+ sport|rmc sport|movistar.*deportes|deportes|futbol|fútbol|calcio|motogp|formula 1|\bf1\b|nba tv|nfl|ufc|wwe|boxing|golf|olympic|\bbein\b|\bssc\b|al ?ahly|الأهلي|zamalek|الزمالك/i.test(name))return true;
  return /sport|رياض|\bbein\b|\bssc\b|alkass|الكأس/i.test(group);
}
function isNewsChannel(c){
  var name=String(c.name||''),group=String(c.group||'');
  if(/sport|رياض|football|soccer|tennis|racing|bein|alkass|ssc|dazn|eurosport|kids|cartoon|disney|movie|film|cinema|أفلام|افلام|music|موسيقى|وثائق|documentary|national geographic|nat ?geo|الشرقية/i.test(name))return false;
  if(/news|أخبار|اخبار|الجزيرة|aljazeera|al jazeera|العربية|alarabiya|الحدث|alhadath|sky news|bbc news|cnn|euronews|france ?24|dw news|rt news|trt world|bloomberg|cnbc|سكاي نيوز|الشرق للأخبار|الشرق نيوز|asharq|الحرة|alhurra|i24|الغد|alghad|النيل للأخبار|nile news|extra news|اكسترا نيوز|القاهرة الإخبارية|صدى البلد|dmc news/i.test(name))return true;
  return /^(news|أخبار|اخبار|news channels|قنوات إخبارية|قنوات اخبارية)$/i.test(group.trim());
}
function currentGroup(){
  var named={favorites:'Favorites',sport:'Sport',kids:'Kids',news:'News'}[screen];
  if(named){var i=groupByName(named);if(i>=0)return groups[i]}
  return groups[groupIndex]||groups[1]||{name:'القنوات',items:[]};
}
function go(s){
  if((s==='live'||s==='sport'||s==='favorites')&&settings.lockPin){
    var gn=s==='live'?'الكل':s==='sport'?'رياضة':'المفضلة';
    if(lockedGroups().indexOf(gn)>=0&&!unlockedGroups[gn]){promptPin('مجموعة '+gn+' مقفولة',function(){unlockedGroups[gn]=true;go(s)});return}
  }
  if(screen==='settings'&&s!=='settings')settingsUnlocked=false;
  clearTimeout(digitTimer);digitBuffer='';
  if(s!=='qr')stopQr();if(s==='settings'&&settings.lockPin&&!settingsUnlocked){unlocked=false;lockCancel=function(){render()};showLock(function(){settingsUnlocked=true;lockCancel=null;go('settings')});return}screen=s;focusIndex=0;
  if(s==='live')groupIndex=1;
  else if(s==='favorites')groupIndex=0;
  else if(s==='sport'||s==='kids'||s==='news'){var si=groupByName(s.charAt(0).toUpperCase()+s.slice(1));groupIndex=si>=0?si:1}
focusZone=(s==='live'||s==='favorites'||s==='sport'||s==='kids'||s==='news')?'channels':(s==='movies'||s==='series')?'groups':'main';if(s==='movies'||s==='series')loadVodCategories(s);for(var i=0;i<nav.length;i++)if(nav[i][0]===s)navIndex=i;if(document.body.classList.contains('playing'))stopPlayer();document.body.classList.remove('playing');render();if(s==='settings')setTimeout(focusSetting,50)}
function card(c,i){var nn=nowNext(c);return '<div class="card '+(i===focusIndex?'focus':'')+'" data-ch="'+c.index+'"><span class="chNum">'+(c.index+1)+'</span>'+(c.logo?'<img src="'+esc(c.logo)+'" >':'')+'<b>'+esc(c.name)+'</b><div class="small">'+esc(nn.now?nn.now.title:c.group)+'</div></div>'}
function bindCards(){Array.prototype.forEach.call(document.querySelectorAll('[data-ch]'),function(e){e.onclick=function(){play(channels[+e.getAttribute('data-ch')])}})}
function render(){
  if(focusZone==='channels'){
    var flen=(screen==='movies'||screen==='series')?vodItems.length:(currentGroup()?currentGroup().items.length:0);
    if(flen&&focusIndex>=flen)focusIndex=flen-1;if(focusIndex<0)focusIndex=0;
  }
  renderNav();var m=$('main');
  if(screen==='qr'){
    var pairCode=qrCode;var pairShown=pairCode.replace(/(.{4})(.{4})(.{4})/,'$1-$2-$3');
    var qrTitle=qrMode==='backup'?'نسخة احتياطية على الهاتف':qrMode==='restore'?'استعادة نسخة احتياطية':'إضافة سيرفر من الهاتف';
    if(!qrRelayReady){
      /* لسه بنتأكد من النطاق الشغال بـ /health؛ ما نرسمش QR قبلها عشان
         ما يطلعش على نطاق محجوب. الواجهة شغالة والرجوع متاح عادي. */
      m.innerHTML='<div class="qrLayout"><div class="qrCard"><div id="qrCanvasBox"></div></div>'+
      '<div class="qrText"><h1>'+qrTitle+'</h1><p class="small" id="qrStatus">جاري التأكد من الاتصال...</p></div></div>';
      return;
    }
    var qrUrl=relayBase()+'/form?code='+encodeURIComponent(pairShown)+(qrMode==='server'?'':'&mode='+qrMode);
    qrShownHost=relayBase();
    var qrBody=qrMode==='backup'?'<ol><li>امسح الكود بكاميرا الهاتف</li><li>نزّل ملف النسخة الاحتياطية واحفظه في مكان خاص</li></ol><p>النسخة فيها بيانات السيرفرات، ما تشاركش الكود أو الملف مع حد.</p>':
      qrMode==='restore'?'<ol><li>امسح الكود بكاميرا الهاتف</li><li>اختار ملف النسخة الاحتياطية أو الصق نصها</li><li>دوس إرسال الاستعادة إلى التلفزيون</li></ol>':
      '<ol><li>امسح الكود بكاميرا الهاتف</li><li>املأ خانات السيرفر واسم المستخدم وكلمة المرور</li></ol><p>أو الصق رابط M3U كامل في خانة السيرفر وسيب الباقي فاضي.</p><p>وبعدين دوس «إرسال إلى التلفزيون»، والتلفزيون هيضيف السيرفر لوحده.</p>';
    var qrConfirm='';
    if(qrMode==='server'&&qrReceived.length){
      qrConfirm='<p>✅ وصل: <b>'+esc(qrReceived[qrReceived.length-1].name)+'</b> <span class="small">'+esc(qrReceived[qrReceived.length-1].state||'')+'</span>'+(qrReceived.length>1?' ('+qrReceived.length+' سيرفرات)':'')+'</p>'+
      '<p class="small">تقدر تبعت سيرفر تاني من نفس صفحة الموبايل من غير مسح جديد.</p>'+
      '<div class="row '+(focusIndex===0?'focus':'')+'" id="qrAddMore">➕ إضافة سيرفر آخر</div>'+
      '<div class="row '+(focusIndex===1?'focus':'')+'" id="qrDone">✔ تم — الذهاب للقنوات</div>';
    }
    m.innerHTML='<div class="qrLayout"><div class="qrCard"><div id="qrCanvasBox"></div></div>'+
    '<div class="qrText"><h1>'+qrTitle+'</h1>'+qrBody+qrConfirm+
    '<p class="small" id="qrStatus">في انتظار الهاتف...</p><p class="small">امسح الـQR وهيتعبّى الكود لوحده. الكود ده بديل بس لو فتحت الصفحة يدويًا:</p><h1>'+esc(pairShown)+'</h1></div></div>';
    var qa=$('qrAddMore');if(qa)qa.onclick=function(){qrAddMore()};
    var qd=$('qrDone');if(qd)qd.onclick=function(){qrFinish()};
    try{var q=qrcode(0,'M');q.addData(qrUrl);q.make();var n=q.getModuleCount(),cell=Math.floor(448/n),size=n*cell;$('qrCanvasBox').innerHTML='<canvas class="qrImg" width="'+size+'" height="'+size+'"></canvas>';var ctx=$('qrCanvasBox').firstChild.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size,size);ctx.fillStyle='#000000';for(var r=0;r<n;r++)for(var c=0;c<n;c++)if(q.isDark(r,c))ctx.fillRect(c*cell,r*cell,cell,cell)}catch(e){$('qrCanvasBox').innerHTML='<img class="qrImg" src="img/qr-'+(qrMode==='backup'?'backup':qrMode==='restore'?'restore':'server')+'.png" alt="QR">'}
    return;
  }
  if((!playlist()||(!playlist().url&&!playlists.some(function(x){return x.url})))&&screen!=='settings'){m.innerHTML='<div class="welcome"><div class="welcomeIcon">▶</div><h1>أهلًا بيك</h1><p>ضيف سيرفر من الإعدادات عشان تبدأ المشاهدة.</p><button id="openSettingsBtn" class="'+(focusZone!=='sidebar'?'btnFocus':'')+'" >فتح الإعدادات</button><div class="welcomeHint">اضغط ENTER أو الزر الأزرق D</div></div>';var b=$('openSettingsBtn');if(b)b.onclick=function(){go('settings')};return}
  if(screen==='home'){
    var fav=groups[0]?groups[0].items:[],allGroup=groups[1]?groups[1].items:channels;
    var sportGroup=groups[groupByName('Sport')],kidsGroup=groups[groupByName('Kids')],newsGroup=groups[groupByName('News')];
    var live=(fav.length?fav:allGroup).filter(function(c){return !channelLocked(c)}).slice(0,6),sport=(sportGroup?sportGroup.items:[]).filter(function(c){return !channelLocked(c)}).slice(0,6);
    homeLive=live;homeSport=sport;
    var heroC=live[0],heroNN=heroC?nowNext(heroC):null;
    var heroTitle=heroNN&&heroNN.now?heroNN.now.title:(channels.length?'كل قنواتك في البث المباشر.':'جاري تحميل دليل البرامج');
    var heroSub=heroC?heroC.name+' · '+channels.length+' قناة':'كل قنواتك في البث المباشر.';
    function homeCards(list,empty,base){return list.length?'<div class="cards">'+list.map(function(c,ci){var nn=nowNext(c);return '<div class="card '+(focusZone==='main'&&focusIndex===base+ci?'focus':'')+'" data-ch="'+c.index+'">'+(c.logo?'<img src="'+esc(c.logo)+'" >':'<div class="cardPlay">▶</div>')+'<b>'+esc(c.name)+'</b><div class="small">'+esc(nn.now?nn.now.title:c.group)+'</div></div>'}).join('')+'</div>':'<p class="small">'+empty+'</p>'}
    m.innerHTML='<div class="homePills"><div class="searchPill '+(focusZone==='main'&&focusIndex===6?'focus':'')+'" id="homeSearch">⌕&nbsp; ابحث في القنوات والبرامج</div><div class="searchPill qrPill '+(focusZone==='main'&&focusIndex===7?'focus':'')+'" id="homeQr">▦&nbsp; إضافة سيرفر بالتليفون (QR)</div></div>'+
    '<div class="tiles">'+[['live','البث المباشر','▭',allGroup.length],['sport','رياضة','⚽',sportGroup?sportGroup.items.length:0],['kids','أطفال','☺',kidsGroup?kidsGroup.items.length:0],['news','أخبار','▤',newsGroup?newsGroup.items.length:0],['guide','دليل البرامج','▦',''],['favorites','المفضلة','♥',fav.length]].map(function(t,i){return '<div class="tile tile'+i+' '+(focusZone==='main'&&i===focusIndex?'focus':'')+'" data-tile="'+t[0]+'"><span>'+t[2]+'</span><label>'+t[1]+(t[3]!==''?' · '+t[3]:'')+'</label></div>'}).join('')+'</div>'+
    '<h2>يعرض الآن</h2>'+homeCards(live,'جاري تحميل دليل البرامج',10)+
    '<h2>رياضة اليوم</h2>'+homeCards(sport,'جاري تحميل دليل البرامج',20);
    Array.prototype.forEach.call(document.querySelectorAll('[data-tile]'),function(e){e.onclick=function(){openTile(e.getAttribute('data-tile'))}});
    var hs=$('homeSearch');if(hs)hs.onclick=function(){go('search')};var hq=$('homeQr');if(hq)hq.onclick=function(){openQr()};bindCards();
  }else if(screen==='live'||screen==='favorites'||screen==='sport'||screen==='kids'||screen==='news'){
    var g=currentGroup();var gi=groups.indexOf(g);if(gi>=0)groupIndex=gi;
    var start=Math.max(0,Math.min(focusIndex-4,Math.max(0,g.items.length-10))),view=g.items.slice(start,start+10);
    var gStart=Math.max(0,Math.min(groupIndex-5,Math.max(0,groups.length-12)));m.innerHTML='<div class="pageHead"><h1>'+esc(displayGroupName(g.name))+'</h1><span>'+esc((playlist()||{}).name||'')+' · '+g.items.length+' قناة</span></div><div class="layout"><div class="list groupsList">'+groups.slice(gStart,gStart+12).map(function(x,j){var i=gStart+j;return '<div class="row '+(i===groupIndex?'active':'')+(focusZone==='groups'&&i===groupIndex?' focus':'')+'" data-group="'+i+'">'+esc(displayGroupName(x.name))+' <span class="count">'+x.items.length+'</span></div>'}).join('')+'</div><div class="list channelsList">'+(view.length?view.map(function(c,i){var nn=nowNext(c);return '<div class="row '+((focusZone==='channels'&&(start+i)===focusIndex)?'focus':'')+'" data-ch="'+c.index+'">'+(c.logo?'<img src="'+esc(c.logo)+'" >':'<span class="chNum">'+(c.index+1)+'</span>')+'<span class="chName">'+esc(c.name)+(isFavoriteChannel(c)?' ♥':'')+'</span> <span class="small">'+esc(nn.now?nn.now.title:'')+'</span></div>'}).join(''):'<p class="small">لا توجد قنوات هنا بعد.</p>')+'</div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-group]'),function(e){e.onclick=function(){var gi=+e.getAttribute('data-group');ensureGroupUnlocked(gi,function(){groupIndex=gi;focusIndex=0;screen=groupScreen(groups[gi].name);focusZone='channels';render()},groupIndex)}});bindCards();
  }else if(screen==='movies'||screen==='series'){
    var vStart=Math.max(0,Math.min(focusIndex-4,Math.max(0,vodItems.length-10))),vView=vodItems.slice(vStart,vStart+10);
    var vcStart=Math.max(0,Math.min(vodCatIndex-5,Math.max(0,vodCats.length-12)));
    m.innerHTML='<div class="pageHead"><h1>'+(screen==='movies'?'أفلام':'مسلسلات')+'</h1><span>'+vodItems.length+' عنوان</span></div><div class="layout"><div class="list groupsList">'+
    (vodCats.length?vodCats.slice(vcStart,vcStart+12).map(function(c,j){var i=vcStart+j;return '<div class="row '+(i===vodCatIndex?'active':'')+(focusZone==='groups'&&i===vodCatIndex?' focus':'')+'" data-vodcat="'+i+'">'+esc(c.category_name)+'</div>'}).join(''):'<p class="small">لا توجد فئات. الأفلام والمسلسلات تحتاج سيرفر Xtream مضاف بالـQR.</p>')+
    '</div><div class="list channelsList">'+(vView.length?vView.map(function(c,i){var cont=continueEntry(c);return '<div class="row '+((focusZone==='channels'&&(vStart+i)===focusIndex)?'focus':'')+'" data-vod="'+(vStart+i)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" >':'<span class="chNum">'+(vStart+i+1)+'</span>')+'<span class="chName">'+esc(c.name)+'</span>'+(isVodFavorite(c)?' <span class="small">♥</span>':'')+(cont?' <span class="small">أكمل من '+formatClock(cont.seconds)+'</span>':'')+'</div>'}).join(''):'<p class="small">اختر فئة من الشمال.</p>')+'</div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-vodcat]'),function(e){e.onclick=function(){vodCatIndex=+e.getAttribute('data-vodcat');loadVodItems()}});
    Array.prototype.forEach.call(document.querySelectorAll('[data-vod]'),function(e){e.onclick=function(){var it=vodItems[+e.getAttribute('data-vod')];if(it&&(it.vodType==='movie'||it.vodType==='series'))openDetails(it);else if(it)play(it)}});
  }else if(screen==='details'&&detailItem){
    var info=detailData||{},poster=info.movie_image||info.cover||info.cover_big||detailItem.logo||'';
    var meta=[info.releaseDate||info.releasedate||info.year,info.genre,info.rating?('★ '+info.rating):'',info.duration||info.episode_run_time].filter(Boolean).join(' · ');
    var plot=info.plot||info.description||'';
    var people=[info.cast?('الممثلون: '+esc(info.cast)):'',info.director?('المخرج: '+esc(info.director)):''].filter(Boolean).join('<br>');
    m.innerHTML='<div class="detailsLayout"><div class="detailsPoster">'+(poster?'<img src="'+esc(poster)+'" >':'<div class="cardPlay">▣</div>')+'</div><div class="detailsBody"><h1>'+esc(detailItem.name)+'</h1>'+
    (meta?'<p class="detailsMeta">'+esc(meta)+'</p>':'')+(plot?'<p class="detailsPlot">'+esc(plot)+'</p>':detailLoaded?'<p class="detailsPlot">لا توجد قصة متاحة من السيرفر.</p>':'<p class="detailsPlot">جاري تحميل التفاصيل...</p>')+(people?'<p class="small">'+people+'</p>':'')+
    '<div class="detailsButtons"><button data-detail="0" class="'+(focusIndex===0?'btnFocus':'')+'">'+(detailItem.vodType==='series'?'عرض الحلقات':continueEntry(detailItem)?'أكمل من '+formatClock(continueEntry(detailItem).seconds):'تشغيل')+'</button><button data-detail="1" class="'+(focusIndex===1?'btnFocus':'')+'">'+(isVodFavorite(detailItem)?'إزالة من المفضلة':'إضافة للمفضلة')+'</button>'+(continueEntry(detailItem)&&detailItem.vodType!=='series'?'<button data-detail="3" class="'+(focusIndex===3?'btnFocus':'')+'">من البداية</button>':'')+'<button data-detail="2" class="'+(focusIndex===2?'btnFocus':'')+'">رجوع</button></div></div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-detail]'),function(e){e.onclick=function(){focusIndex=+e.getAttribute('data-detail');activateDetail()}});
  }else if(screen==='recordings'){
    var recs=recordings();
    m.innerHTML='<div class="pageHead"><h1>التسجيلات</h1><span>'+recs.length+' تسجيل</span></div><div class="list">'+
    (recs.length?recs.slice(Math.max(0,Math.min(focusIndex-5,Math.max(0,recs.length-12))),Math.max(0,Math.min(focusIndex-5,Math.max(0,recs.length-12)))+12).map(function(r,j){var i=j+Math.max(0,Math.min(focusIndex-5,Math.max(0,recs.length-12)));var ready=Date.now()>=r.stop&&r.archive;return '<div class="row '+(focusZone==='main'&&i===focusIndex?'focus':'')+'" data-rec="'+i+'"><span class="chName">'+esc(r.title)+'</span> <span class="small">'+esc(r.channelName)+' · '+new Date(r.start).toLocaleString()+' · '+(ready?'جاهز':Date.now()<r.stop?'بيتسجل / مجدول':'غير متاح من السيرفر')+'</span></div>'}).join(''):'<p class="small">لا توجد تسجيلات. افتح قائمة قناة فيها أرشيف واختار تسجيل البرنامج.</p>')+'</div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'),function(e){e.onclick=function(){focusIndex=+e.getAttribute('data-rec');playRecording(recordings()[focusIndex])}});
  }else if(screen==='guide'){
    var now=Date.now(),winStart=Math.floor(now/1800000)*1800000-1800000+guideOffset*3600000,winEnd=winStart+7200000;var guideChannels=channels.filter(function(c){return !channelLocked(c)&&(showHidden||!isHiddenChannel(c))});if(focusIndex>=guideChannels.length)focusIndex=Math.max(0,guideChannels.length-1);
    var times='';for(var ti=0;ti<5;ti++){var tt=winStart+ti*1800000;times+='<span style="left:'+(ti*25)+'%">'+fmt(tt)+'</span>'}
    var hasGuide=Object.keys(epg).length>0;
    var gStart2=Math.max(0,Math.min(focusIndex-4,Math.max(0,guideChannels.length-9)));var rows=guideChannels.slice(gStart2,gStart2+9).map(function(c,ci){ci=ci+gStart2;
      var blocks=programmes(c).filter(function(pr){return pr.stop>winStart&&pr.start<winEnd}).map(function(pr){
        var left=Math.max(0,(pr.start-winStart)/(winEnd-winStart)*100),width=Math.max(1,(Math.min(pr.stop,winEnd)-Math.max(pr.start,winStart))/(winEnd-winStart)*100);
        return '<div class="gBlock" style="left:'+left+'%;width:'+width+'%">'+esc(pr.title)+'</div>'}).join('');
      return '<div class="gRow '+(focusZone==='main'&&ci===focusIndex?'focus':'')+'" data-ch="'+c.index+'"><div class="gName">'+esc(c.name)+'</div><div class="gTrack">'+blocks+'</div></div>'}).join('');
    m.innerHTML='<div class="guideHead"><span>'+new Date(winStart+1800000).toLocaleDateString([],{weekday:'long',day:'numeric',month:'short'})+(guideOffset?' · يمين/شمال للوقت':'')+'</span><div class="gTimes">'+times+'</div></div>'+
    (hasGuide?'<div class="gGrid"><div class="nowLine" style="left:calc(300px + (100% - 300px) * '+((now-winStart)/(winEnd-winStart))+')"></div>'+rows+'</div>':'<div class="guideEmpty">'+(epgState==='error'?'الدليل غير متاح من السيرفر — دوس الزر الأحمر لإعادة المحاولة':epgState==='empty'?'لا يوجد دليل برامج لهذا السيرفر':'دليل البرامج لسه بيتحمل')+'</div><div class="gGrid emptyGrid"><div class="nowLine" style="left:calc(300px + (100% - 300px) * '+((now-winStart)/(winEnd-winStart))+')"></div></div>');
    bindCards();
  }else if(screen==='search'){
    m.innerHTML='<div class="pageHead"><h1>بحث</h1><span>بحث شامل في القنوات والبرامج وكل الأفلام والمسلسلات</span></div><input id="q" class="searchInput '+(focusIndex===0?'setting-focus':'')+'" placeholder="ابحث في القنوات والبرامج والأفلام والمسلسلات" autocomplete="off" value="'+esc(searchQuery)+'"><div id="results" class="list"></div>';
    var q=$('q');q.oninput=function(){searchQuery=q.value;clearTimeout(q._deb);q._deb=setTimeout(function(){refreshSearchResults();if(searchQuery.trim().length>=2&&!vodIndex)loadVodIndex().then(refreshSearchResults)},220)};refreshSearchResults();
  }else if(screen==='settings'){renderSettings()}
}

function randomTopic(){var chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',out='';var buf=new Uint32Array(12);if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(buf);else for(var k=0;k<12;k++)buf[k]=Math.floor(Math.random()*4294967296);for(var i=0;i<12;i++)out+=chars[buf[i]%chars.length];return 'nourtv-'+out}
function stopQr(){qrSession++;if(qrTimer){clearInterval(qrTimer);qrTimer=0}}
function collectBackup(){
  var perProfile={};
  profiles.forEach(function(pr){
    var per={};
    playlists.forEach(function(pl){
      var suffix=pl.id+(pr.id==='default'?'':'.'+pr.id);
      per[pl.id]={favorites:load('favorites.'+suffix,[]),hidden:load('hidden.'+suffix,[]),last:load('last.'+suffix,''),customGroups:load('customGroups.'+suffix,[]),lockedGroups:load('lockedGroups.'+suffix,[])};
    });
    var pk=function(k){return k+(pr.id==='default'?'':'.'+pr.id)};
    perProfile[pr.id]={perPlaylist:per,vodFavorites:load(pk('vodFavorites'),[]),continueWatching:load(pk('continueWatching'),[]),reminders:load(pk('reminders'),[]),recordings:load(pk('recordings'),[])};
  });
  var backupSettings=Object.assign({},settings);delete backupSettings.lockPin;delete backupSettings.relayFetch;
  var mine=perProfile[activeProfile]||{};
  return{app:'NourTV',version:3,exportedAt:new Date().toISOString(),settings:backupSettings,playlists:playlists,activeId:activeId,
    perPlaylist:mine.perPlaylist||{},perProfile:perProfile,profiles:profiles,activeProfile:activeProfile,
    vodFavorites:mine.vodFavorites||[],continueWatching:mine.continueWatching||[],reminders:mine.reminders||[],recordings:mine.recordings||[]};
}
function applyBackup(data){
  if(!data||data.app!=='NourTV'||!Array.isArray(data.playlists))return false;
  var clean=data.playlists.filter(function(pl){return pl&&pl.id&&pl.url});
  if(!clean.length){toast('النسخة الاحتياطية فاضية، ما اتغيرش حاجة');return true}
  var when=data.exportedAt?new Date(data.exportedAt).toLocaleDateString('ar-EG'):'غير معروف';
  confirmAction('استعادة نسخة '+when+' فيها '+clean.length+' سيرفر؟ هيتبدل الحالي (هنحتفظ بنسخة منه للرجوع).',function(){
    try{save('preRestoreBackup',collectBackup())}catch(e){}
    var keepPin=settings.lockPin,keepRelay=settings.relayFetch;settings=Object.assign({},settings,data.settings||{});settings.lockPin=keepPin;settings.relayFetch=keepRelay;save('settings',settings);
    var idMap={},used={};
    playlists=clean.map(function(pl,i){
      var nid=String(pl.id).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,80)||('pl'+i);
      while(used[nid])nid=nid+'_'+i;used[nid]=1;idMap[pl.id]=nid;
      return{id:nid,name:String(pl.name||'My Server'),url:String(pl.url||''),epgUrl:String(pl.epgUrl||'')};
    });
    activeId=idMap[data.activeId]||playlists[0].id;
    saveCritical('playlists',playlists);save('activePlaylist',activeId);
    if(Array.isArray(data.profiles)&&data.profiles.length){
      profiles=data.profiles.filter(function(pr){return pr&&pr.id}).map(function(pr){return{id:String(pr.id).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,80),name:String(pr.name||'User')}});
      if(!profiles.length)profiles=[{id:'default',name:'الرئيسي'}];
      activeProfile=profiles.some(function(pr){return pr.id===data.activeProfile})?data.activeProfile:profiles[0].id;
      save('profiles',profiles);save('activeProfile',activeProfile);
    }
    var arr=function(x){return Array.isArray(x)?x:[]};
    var writePer=function(profileId,perPlaylist){
      Object.keys(perPlaylist||{}).forEach(function(oldId){
        var per=perPlaylist[oldId]||{},nid=idMap[oldId];if(!nid)return;
        var suffix=nid+(profileId==='default'?'':'.'+profileId);
        save('favorites.'+suffix,arr(per.favorites));save('hidden.'+suffix,arr(per.hidden));
        save('last.'+suffix,typeof per.last==='string'?per.last:'');
        save('customGroups.'+suffix,arr(per.customGroups));save('lockedGroups.'+suffix,arr(per.lockedGroups));
      });
    };
    if(data.perProfile){
      Object.keys(data.perProfile).forEach(function(pid){
        var pp=data.perProfile[pid]||{},pk=function(k){return k+(pid==='default'?'':'.'+pid)};
        writePer(pid,pp.perPlaylist);
        save(pk('vodFavorites'),arr(pp.vodFavorites));save(pk('continueWatching'),arr(pp.continueWatching));
        save(pk('reminders'),arr(pp.reminders));save(pk('recordings'),arr(pp.recordings));
      });
    }else{
      writePer(activeProfile,data.perPlaylist);
      save(profileKey('vodFavorites'),arr(data.vodFavorites));save(profileKey('continueWatching'),arr(data.continueWatching));
      save(profileKey('reminders'),arr(data.reminders));save(profileKey('recordings'),arr(data.recordings));
    }
    resetServerState();toast('تمت استعادة النسخة الاحتياطية');loadPlaylist(true);go('home');
  });
  return true;
}
function openQr(mode){
  stopQr();
  qrMode=(mode==='backup'||mode==='restore')?mode:'server';
  qrCode=randomTopic().replace('nourtv-','');qrTopic='nourtv-'+bytesToHex(sha256Bytes('nourtv-topic:'+qrCode)).slice(0,24);qrDeadline=Date.now()+5*60*1000;screen='qr';focusZone='main';focusIndex=0;
  qrParts={};qrPartTotal=0;qrReceived=[];qrSeen={};
  qrRelayReady=false;qrShownHost='';qrPollBusy=false;
  var session=++qrSession;
  render();
  /* قبل رسم QR نتأكد من النطاق الشغال بفحص /health بمهلة قصيرة، وبعدين
     نرسم الباركود على النطاق اللي رد ونبدأ النسخة الاحتياطية والـpoll.
     لو المستخدم رجع أثناء الفحص، الجلسة بتتلغي وما بيحصلش حاجة. */
  ensureRelayHost().then(function(){
    if(session!==qrSession||screen!=='qr')return;
    qrRelayReady=true;render();
    startQrBackup(session);
    startQrPoll(session);
  });
}
function startQrBackup(session){
  var topic=qrTopic,code=qrCode;
  if(qrMode==='backup'){
    (async function(){
      try{
        var body=qrEncrypt(JSON.stringify(collectBackup()),code),parts=[];
        for(var i=0;i<body.length;i+=1800)parts.push(body.slice(i,i+1800));
        for(var j=0;j<parts.length;j++){
          if(session!==qrSession)return;
          var r=await relayFetch('/'+topic,{method:'POST',body:'NOURTV_BACKUP_PART:'+(j+1)+'/'+parts.length+':'+parts[j]},15000);
          if(!r.ok)throw new Error('send failed');
        }
        var st=$('qrStatus');if(st&&session===qrSession&&screen==='qr')st.textContent='امسح الكود ونزّل النسخة على الهاتف';
      }catch(e){var st2=$('qrStatus');if(st2&&session===qrSession&&screen==='qr')st2.textContent='تعذر تجهيز النسخة، ارجع وجرّب تاني'}
    })();
  }
}
function startQrPoll(session){
  var started=Math.floor(Date.now()/1000)-5;
  var topic=qrTopic;
  qrTimer=setInterval(async function(){
    if(session!==qrSession||screen!=='qr')return;
    var left=Math.max(0,Math.round((qrDeadline-Date.now())/1000));
    var st=$('qrStatus');if(st&&qrMode!=='backup')st.textContent=(qrReceived.length?'✅ وصل '+qrReceived[qrReceived.length-1].name+' — في انتظار سيرفر آخر من نفس الصفحة... (':'في انتظار الهاتف... (')+Math.floor(left/60)+':'+('0'+(left%60)).slice(-2)+')';
    if(left<=0){if(qrReceived.length){qrFinish()}else{stopQr();toast('الكود انتهى، افتحه تاني');go('settings')}return}
    if(qrPollBusy)return;
    qrPollBusy=true;
    var shownHost=qrShownHost;
    try{
      /* لو النطاق المعروض في QR اتحجب أثناء الحوار، relayFetchText بيبدّل
         للبديل لوحده؛ الحالة مشتركة فالموضوع نفسه، وبنحدّث QR بالنطاق
         الجديد عشان اللي يمسح بعد كده يوصل. */
      var r=await relayFetchText('/'+topic+'/json?poll=1&since='+started,{},10000);
      if(session!==qrSession||screen!=='qr')return;
      if(shownHost&&relayBase()!==shownHost)render();
      if(!r.ok)return;
      var text=r.text,lines=text.split(/\n/);
      for(var i=0;i<lines.length;i++){
        if(!lines[i].trim())continue;
        var msg=JSON.parse(lines[i]);
        var msgKey=(msg.time||'')+'|'+(msg.message||'');
        if(msg.event==='message'&&msg.message&&!qrSeen[msgKey]){
          qrSeen[msgKey]=1;
          if(qrMode==='restore'&&msg.message.indexOf('NOURTV_BACKUP_PART:')===0){
            var rest=msg.message.slice(19),slash=rest.indexOf('/'),colon=rest.indexOf(':',slash);
            var partNo=+rest.slice(0,slash);var newTotal=+rest.slice(slash+1,colon);if(partNo===1&&(qrPartTotal!==newTotal||qrParts[1])){qrParts={}}qrPartTotal=newTotal;qrParts[partNo]=rest.slice(colon+1);qrDeadline=Date.now()+5*60*1000;
            var st=$('qrStatus');if(st)st.textContent='جاري استلام النسخة '+Object.keys(qrParts).length+'/'+qrPartTotal;
            if(Object.keys(qrParts).length===qrPartTotal){
              var joined='';for(var pi=1;pi<=qrPartTotal;pi++)joined+=qrParts[pi]||'';
              try{var dec=qrDecrypt(joined,qrCode);if(dec&&applyBackup(JSON.parse(dec))){stopQr();return}toast('النسخة الاحتياطية مش صحيحة')}catch(e){toast('النسخة الاحتياطية مش صحيحة')}
            }
          }else if(qrMode==='restore'&&msg.message.indexOf('NOURTV_BACKUP:')===0){
            try{var dec2=qrDecrypt(msg.message.slice(14),qrCode);if(dec2&&applyBackup(JSON.parse(dec2))){stopQr();return}toast('النسخة الاحتياطية مش صحيحة')}catch(e){toast('النسخة الاحتياطية مش صحيحة')}
          }else if(qrMode==='server'){var dec3=qrDecrypt(msg.message,qrCode);var addedName=dec3?applyQrServer(dec3,true):false;if(addedName){var rec={name:addedName,state:'جاري اختبار السيرفر...'};qrReceived.push(rec);qrDeadline=Date.now()+5*60*1000;focusIndex=0;render();testQrServer(rec)}}
        }
      }
    }catch(e){
      if(session===qrSession&&screen==='qr'&&shownHost&&relayBase()!==shownHost)render();
    }finally{
      if(session===qrSession||screen!=='qr')qrPollBusy=false;
    }
  },3000);
}
function applyQrServer(text,stay){
  text=String(text||'').trim();if(!text)return false;
  var url='',epgUrl='',serverName='My Server';
  var named=text.split('|');
  if(named.length===2&&/^https?:\/\//i.test(named[1].trim())){serverName=named[0].trim()||serverName;text=named[1].trim()}
  if(/^https?:\/\//i.test(text)&&(/get\.php/i.test(text)||/\.m3u/i.test(text))){
    url=text.split(/\s+/)[0];
    if(/get\.php/i.test(url))epgUrl=url.replace(/get\.php/i,'xmltv.php').replace(/&type=[^&]*/i,'').replace(/&output=[^&]*/i,'');
  }else{
    var parts=text.split(/[|\n]+/).map(function(x){return x.trim()}).filter(Boolean);
    if(parts.length<3)parts=text.split(/\s+/).filter(Boolean);
    if(parts.length>=4){serverName=parts[0];parts=parts.slice(1)}
    if(parts.length<3)return false;
    var host=normalizeServerHost(parts[0]);
    var user=encodeURIComponent(parts[1]),pass=encodeURIComponent(parts[2]);
    url=host+'/get.php?username='+user+'&password='+pass+'&type=m3u_plus&output=ts';
    epgUrl=host+'/xmltv.php?username='+user+'&password='+pass;
  }
  playlists=playlists.filter(function(x){return x.id!=='server1'});
  var newXi=xtreamInfo(url),existing=null;
  for(var pi=0;pi<playlists.length;pi++){
    var px=xtreamInfo(playlists[pi].url);
    if(playlists[pi].url===url||(newXi&&px&&px.host===newXi.host&&px.user===newXi.user)){existing=playlists[pi];break}
  }
  var prevActive=playlist(),np;
  if(existing){
    np=existing;np.name=serverName||np.name;np.url=url;np.epgUrl=epgUrl||np.epgUrl;
    playlists=[np].concat(playlists.filter(function(x){return x.id!==np.id}));
  }else{
    np={id:'qr'+Date.now(),name:serverName,url:url,epgUrl:epgUrl};
    playlists.unshift(np);
    if(prevActive&&prevActive.id!==np.id){
      var prevFav=load(storeKeyFor(prevActive.id,'favorites'),[]);
      if(prevFav.length&&!load(storeKeyFor(np.id,'favorites'),[]).length)
        save(storeKeyFor(np.id,'favorites'),prevFav.map(function(k){return String(k).split('|').slice(0,2).join('|')}));
    }
  }
  activeId=np.id;resetServerState();
  saveCritical('playlists',playlists);save('activePlaylist',activeId);
  toast((existing?'اتحدّث السيرفر الموجود: ':'اتضاف السيرفر من الهاتف: ')+serverName);
  if(stay)return serverName;
  loadPlaylist(true);go('live');
  return serverName;
}

async function testQrServer(rec){
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);
  if(!xi){rec.state='قائمة M3U (هيتأكد عند التحميل)';if(screen==='qr')render();return}
  try{
    var info=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass),20000));
    applyServerAccountInfo(info);
    rec.state=info&&info.user_info&&+info.user_info.auth===1?'شغال ✅':'بيانات الدخول مرفوضة ❌';
  }catch(e){rec.state=e&&e.relayOff?'مش بيرد — الوسيط الخاص مقفول من الإعدادات ⚠️':'مش بيرد دلوقتي ⚠️'}
  if(screen==='qr')render();
}
function qrAddMore(){
  qrDeadline=Date.now()+5*60*1000;focusIndex=0;render();
  toast('ابعت السيرفر اللي بعده من نفس صفحة الموبايل، من غير مسح جديد');
}
function qrFinish(){
  var had=qrReceived.length>0;stopQr();
  if(had){loadPlaylist(true);go('live')}else go('settings');
}
var serverInfo=null,serverInfoState='',serverInfoError='',serverInfoAt=0,serverInfoAttemptAt=0,serverInfoPromise=null;
function applyServerAccountInfo(data){
  if(data&&data.user_info){
    serverInfo=data.user_info;serverInfoState='ready';serverInfoError='';serverInfoAt=Date.now();
    checkServerExpiry();
    return true;
  }
  return false;
}
async function fetchServerInfo(force){
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);
  if(!xi){serverInfo=null;serverInfoState='not-xtream';serverInfoError='';return null}
  if(serverInfoPromise)return serverInfoPromise;
  if(!force&&serverInfoState==='ready'&&Date.now()-serverInfoAt<60000)return serverInfo;
  if(!force&&Date.now()-serverInfoAttemptAt<30000)return serverInfo;
  serverInfoAttemptAt=Date.now();
  if(!serverInfo)serverInfoState='loading';
  serverInfoPromise=(async function(){
    try{
      var data=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass),20000));
      if(!applyServerAccountInfo(data)){serverInfoState='error';serverInfoError='السيرفر رد من غير بيانات حساب'}
    }catch(e){
      serverInfoState='error';
      serverInfoError=e&&e.relayOff?'الاتصال المباشر فشل والوسيط الخاص مقفول من الإعدادات':String(e&&e.message?e.message:e);
    }finally{
      serverInfoPromise=null;
      if(screen==='settings')renderSettings();
    }
    return serverInfo;
  })();
  return serverInfoPromise;
}
var vodCats=[],vodItems=[],vodCatIndex=0,vodMode='movies',vodCache={};
function vodKey(it){return it?((it.playlistId||'')+'|'+(it.vodType||'')+':'+(it.streamId||it.episodeId||it.seriesId||it.name)):''}
function vodSnapshot(it){return{playlistId:it.playlistId||(playlist()?playlist().id:''),name:it.name,logo:it.logo||'',group:it.group||'',vodType:it.vodType,streamId:it.streamId,seriesId:it.seriesId,episodeId:it.episodeId,ext:it.ext||'mp4',seriesName:it.seriesName||''}}
function vodItemFromSnapshot(snap,index){
  var it=Object.assign({},snap,{index:index||0}),pl=playlist(),xi=pl&&xtreamInfo(pl.url);if(snap.playlistId&&pl&&snap.playlistId!==pl.id)xi=null;
  if(xi&&it.vodType==='movie'&&it.streamId)it.url=xi.host+'/movie/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.streamId+'.'+(it.ext||'mp4');
  if(xi&&it.vodType==='episode'&&it.episodeId)it.url=xi.host+'/series/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.episodeId+'.'+(it.ext||'mp4');
  return it;
}
/* نفس العنوان ممكن يظهر بأكتر من streamId على السيرفر، أو بهوية قائمة
   فاضية/ممتلئة، فالمفتاح بالاسم المطبّع مش بالـ id بس: عنوان واحد في
   أكمل المشاهدة والمفضلة، وأحدث موقف هو اللي يفضل. */
function vodTitleKey(it){
  if(!it)return'';
  var pl=it.playlistId||(playlist()?playlist().id:'');
  var name=normName(it.name||'');
  if(it.vodType==='episode')name=normName(it.seriesName||'')+'|'+name;
  return pl+'|'+(it.vodType||'')+'|'+name;
}
function dedupeVodList(list,keepLatest){
  var byKey={},order=[];
  (Array.isArray(list)?list:[]).forEach(function(x,i){
    if(!x||!x.name)return;
    var k=vodTitleKey(x);
    if(!(k in byKey)){byKey[k]={entry:x,index:i};order.push(k);return}
    if(keepLatest){
      var cur=byKey[k],newT=+x.updated||0,curT=+cur.entry.updated||0;
      if(newT>curT)byKey[k]={entry:x,index:cur.index};
    }
  });
  return order.map(function(k){return byKey[k].entry});
}
function vodFavorites(){
  var raw=load(profileKey('vodFavorites'),[]),list=dedupeVodList(raw,false);
  if(list.length!==(Array.isArray(raw)?raw.length:0))save(profileKey('vodFavorites'),list);
  return list;
}
function isVodFavorite(it){var k=vodTitleKey(it);return vodFavorites().some(function(x){return vodTitleKey(x)===k})}
function toggleVodFavorite(it){
  var list=vodFavorites(),k=vodTitleKey(it),exists=list.some(function(x){return vodTitleKey(x)===k});
  if(exists)list=list.filter(function(x){return vodTitleKey(x)!==k});
  else{var snap=vodSnapshot(it);snap.updated=Date.now();list=[snap].concat(list)}
  save(profileKey('vodFavorites'),dedupeVodList(list,false).slice(0,200));toast(exists?'اتشال من مفضلة الأفلام والمسلسلات':'اتضاف لمفضلة الأفلام والمسلسلات');render();
}
function continueEntries(){
  var raw=load(profileKey('continueWatching'),[]),list=dedupeVodList(raw,true);
  if(list.length!==(Array.isArray(raw)?raw.length:0))save(profileKey('continueWatching'),list);
  return list;
}
function continueEntry(it){var k=vodTitleKey(it);return continueEntries().filter(function(x){return vodTitleKey(x)===k})[0]||null}
function saveContinue(it,seconds,duration){
  if(!it||(it.vodType!=='movie'&&it.vodType!=='episode'))return;
  var k=vodTitleKey(it);
  var list=continueEntries().filter(function(x){return vodTitleKey(x)!==k});
  if(seconds>=30&&(!duration||seconds<duration-60)){
    var entry=vodSnapshot(it);entry.seconds=Math.floor(seconds);entry.duration=Math.floor(duration||0);entry.updated=Date.now();list.unshift(entry);
  }
  save(profileKey('continueWatching'),dedupeVodList(list,true).slice(0,50));
}
function removeContinue(it){var k=vodTitleKey(it);save(profileKey('continueWatching'),continueEntries().filter(function(x){return vodTitleKey(x)!==k}))}
function formatClock(sec){sec=Math.max(0,Math.floor(sec||0));var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),ss=sec%60;return(h?h+':':'')+('0'+m).slice(-2)+':'+('0'+ss).slice(-2)}
function collectVodSearchItems(){
  var map={};
  Object.keys(vodCache).forEach(function(k){if(Array.isArray(vodCache[k]))vodCache[k].forEach(function(it){if(it&&it.vodType)map[vodKey(it)]=it})});
  vodFavorites().forEach(function(x){var it=vodItemFromSnapshot(x);map[vodKey(it)]=it});
  continueEntries().forEach(function(x){var it=vodItemFromSnapshot(x);map[vodKey(it)]=it});
  (vodIndex||[]).forEach(function(it){map[vodKey(it)]=it});
  return Object.keys(map).map(function(k){return map[k]});
}
function firstVodCat(){
  var cont=continueEntries().filter(function(x){return vodMode==='movies'?x.vodType==='movie':(x.vodType==='series'||x.vodType==='episode')});
  if(cont.length)return 0;
  return vodCats.length>2?2:0;
}
function withSpecialVodCats(cats){
  var clean=(cats||[]).filter(function(c){return String(c.category_id).indexOf('__')!==0});
  return[{category_id:'__continue',category_name:'▶ أكمل المشاهدة'},{category_id:'__favorites',category_name:'♥ المفضلة'}].concat(clean);
}
function jsonField(obj,name){
  var m=obj.match(new RegExp('"'+name+'"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"'));
  if(m){try{return JSON.parse('"'+m[1]+'"')}catch(e){return m[1]}}
  var n=obj.match(new RegExp('"'+name+'"\\s*:\\s*([0-9]+)'));
  return n?n[1]:'';
}
async function parseVodIndex(text,mode,catMap,xi){
  var out=[],re=/\{[^{}]*\}/g,m,seen=0;
  while((m=re.exec(text))&&out.length<80000){
    if(++seen%4000===0)await new Promise(function(resolve){setTimeout(resolve,0)});
    var obj=m[0],name=jsonField(obj,'name');if(!name)continue;
    var catId=jsonField(obj,'category_id'),group=catMap[catId]||'';
    if(settings.showAdult!=='on'&&isAdult({name:name,group:group}))continue;
    if(mode==='movies'){
      var sid=jsonField(obj,'stream_id');if(!sid)continue;
      var ext=jsonField(obj,'container_extension')||'mp4';
      out.push({name:name,logo:jsonField(obj,'stream_icon'),group:group,index:out.length,vodType:'movie',streamId:sid,ext:ext,
        url:xi.host+'/movie/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+sid+'.'+ext});
    }else{
      var seriesId=jsonField(obj,'series_id');if(!seriesId)continue;
      out.push({name:name,logo:jsonField(obj,'cover'),group:group,index:out.length,vodType:'series',seriesId:seriesId});
    }
  }
  return out;
}
async function loadVodIndex(){
  if(vodIndex)return vodIndex;
  if(vodIndexPromise)return vodIndexPromise;
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);
  if(!xi){return[]}
  status('جاري تجهيز البحث الشامل في الأفلام والمسلسلات...');
  vodIndexPromise=(async function(){
    var all=[];
    var modes=[['movies','get_vod_categories','get_vod_streams'],['series','get_series_categories','get_series']];
    for(var i=0;i<modes.length;i++){
      try{
        var base=xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass);
        var cats=JSON.parse(await fetchText(base+'&action='+modes[i][1],30000)),catMap={};
        (Array.isArray(cats)?cats:[]).forEach(function(c){catMap[c.category_id]=c.category_name});
        var text=await fetchText(base+'&action='+modes[i][2],120000);
        var part;
        try{part=await runWorker('js/xtream-worker.js',{kind:'vod',mode:modes[i][0],text:text,cats:catMap,host:xi.host,user:xi.user,pass:xi.pass,showAdult:settings.showAdult},120000)}
        catch(werr){part=await parseVodIndex(text,modes[i][0],catMap,xi)}
        all=all.concat(part);
      }catch(e){}
    }
    vodIndex=all.length?all:null;status(all.length?'البحث الشامل جاهز: '+all.length+' عنوان':'بحث الأفلام غير متاح من السيرفر');return all;
  })();
  try{return await vodIndexPromise}finally{vodIndexPromise=null}
}
var searchTotal=0;
function refreshSearchResults(){
  var v=normName(searchQuery.trim());
  searchResults=[];searchTotal=0;
  if(v){
    var scored=[];
    channels.forEach(function(c){
      if(channelLocked(c)||(!showHidden&&isHiddenChannel(c)))return;
      var n=normName(c.name),score=-1;
      if(n===v)score=0;else if(n.indexOf(v)===0)score=1;else if(n.indexOf(v)>=0)score=2;
      if(score>=0)scored.push({c:c,score:score});
    });
    scored.sort(function(a,b){return a.score-b.score||a.c.name.length-b.c.name.length});
    searchTotal+=scored.length;
    searchResults=scored.slice(0,15).map(function(x){return x.c});
    var vodScored=collectVodSearchItems().filter(function(c){return normName(c.name).indexOf(v)>=0});
    vodScored.sort(function(a,b){return normName(a.name).indexOf(v)-normName(b.name).indexOf(v)||a.name.length-b.name.length});
    searchTotal+=vodScored.length;
    searchResults=searchResults.concat(vodScored.slice(0,15));
    var progHits=[];
    for(var si=0;si<channels.length&&progHits.length<10;si++){
      var sc=channels[si];
      if(searchResults.indexOf(sc)>=0||channelLocked(sc)||(!showHidden&&isHiddenChannel(sc)))continue;
      var hit=programmes(sc).filter(function(pr){return normName(pr.title).indexOf(v)>=0})[0];
      if(hit){sc._searchProg=hit;progHits.push(sc)}
    }
    searchTotal+=progHits.length;
    searchResults=searchResults.concat(progHits);
  }
  var box=$('results');if(!box)return;
  if(!searchQuery.trim()){box.innerHTML='<p class="small">اكتب اسم قناة أو فيلم أو برنامج.</p>';return}
  if(!searchResults.length){box.innerHTML='<p class="small">'+(vodIndex?'لا توجد نتائج لـ «'+esc(searchQuery)+'». جرّب كلمة أقصر.':'جاري تجهيز بحث الأفلام والمسلسلات...')+'</p>';return}
  box.innerHTML=searchResults.map(function(c,i){
    var label=c.vodType?(c.vodType==='movie'?'فيلم':c.vodType==='series'?'مسلسل':'حلقة'):
      (c._searchProg&&normName(c.name).indexOf(v)<0?fmt(c._searchProg.start)+' · '+c._searchProg.title:((nowNext(c).now||{}).title||c.group||''));
    return '<div class="row '+(focusIndex===i+1?'focus':'')+'" data-result="'+i+'">'+esc(c.name)+' <span class="small">'+esc(label)+'</span></div>';
  }).join('')+(searchTotal>searchResults.length?'<p class="small">فيه نتائج أكتر ('+searchTotal+')، كمّل الكتابة عشان تضيّق البحث.</p>':'');
  Array.prototype.forEach.call(document.querySelectorAll('[data-result]'),function(e){e.onclick=function(){var it=searchResults[+e.getAttribute('data-result')];if(it&&(it.vodType==='movie'||it.vodType==='series'))openDetails(it);else if(it)play(it)}});
}
async function openDetails(item){
  detailItem=item;detailData=null;detailLoaded=false;detailReturnScreen=screen;screen='details';focusZone='main';focusIndex=0;render();
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);if(!xi){detailData={plot:'التفاصيل تحتاج سيرفر Xtream.'};detailLoaded=true;render();return}
  try{
    var base=xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass);
    var url=item.vodType==='movie'?base+'&action=get_vod_info&vod_id='+encodeURIComponent(item.streamId):base+'&action=get_series_info&series_id='+encodeURIComponent(item.seriesId);
    var data=JSON.parse(await fetchText(url,30000));
    if(detailItem!==item)return;detailData=data.info||data.movie_data||data||{};detailLoaded=true;
    if(screen==='details'&&detailItem===item)render();
  }catch(e){if(detailItem!==item)return;detailData={plot:'التفاصيل غير متاحة من السيرفر.'};detailLoaded=true;if(screen==='details')render()}
}
function activateDetail(){
  if(!detailItem)return;
  if(focusIndex===0){if(detailItem.vodType==='series'){screen='series';vodMode='series';loadEpisodes(detailItem)}else play(detailItem)}
  else if(focusIndex===1){toggleVodFavorite(detailItem);render()}
  else if(focusIndex===3){removeContinue(detailItem);play(detailItem)}
  else go(detailReturnScreen==='search'?'search':detailItem.vodType==='series'?'series':'movies');
}
var vodGen=0;
async function loadVodCategories(mode){
  var gen=++vodGen;vodMode=mode;vodItems=[];vodCatIndex=0;
  var p=playlist(),xi=p&&xtreamInfo(p.url);
  if(!xi){vodCats=[];status('الأفلام والمسلسلات تحتاج سيرفر Xtream');render();return}
  if(vodCache[mode+'Cats']){vodCats=withSpecialVodCats(vodCache[mode+'Cats']);vodCatIndex=firstVodCat();render();loadVodItems();return}
  status('جاري تحميل الفئات...');
  try{
    var action=mode==='movies'?'get_vod_categories':'get_series_categories';
    var cats=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action='+action,30000));
    if(gen!==vodGen)return;vodCats=withSpecialVodCats((Array.isArray(cats)?cats:[]).filter(function(c){return settings.showAdult==='on'||!isAdult({group:c.category_name,name:''})}));
    vodCache[mode+'Cats']=vodCats;vodCatIndex=firstVodCat();status('');render();loadVodItems();
  }catch(e){status('الفئات غير متاحة: '+e.message)}
}
async function loadVodItems(){
  var gen=++vodGen;var cat=vodCats[vodCatIndex];if(!cat){vodItems=[];render();return}
  if(cat.category_id==='__continue'||cat.category_id==='__favorites'){
    var source=(cat.category_id==='__continue'?continueEntries():vodFavorites()).filter(function(x){return !x.playlistId||(playlist()&&x.playlistId===playlist().id)});
    vodItems=source.filter(function(x){return vodMode==='movies'?x.vodType==='movie':(x.vodType==='series'||x.vodType==='episode')})
      .map(function(x,i){return vodItemFromSnapshot(x,i)});
    focusIndex=0;status(vodItems.length+' عنوان');render();return;
  }
  var key=vodMode+':'+cat.category_id;
  if(vodCache[key]){vodItems=vodCache[key];focusIndex=0;render();return}
  var p=playlist(),xi=xtreamInfo(p.url);status('جاري التحميل...');
  try{
    var action=vodMode==='movies'?'get_vod_streams':'get_series';
    var list=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action='+action+'&category_id='+encodeURIComponent(cat.category_id),60000));
    if(gen!==vodGen)return;var rawList=Array.isArray(list)?list:[];vodItems=rawList.slice(0,3000).map(function(it,i){
      if(vodMode==='movies')return{name:it.name||'Movie',logo:it.stream_icon||'',group:cat.category_name,index:i,vodType:'movie',streamId:it.stream_id,ext:it.container_extension||'mp4',url:xi.host+'/movie/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.stream_id+'.'+(it.container_extension||'mp4')};
      return{name:it.name||'Series',logo:it.cover||'',group:cat.category_name,index:i,vodType:'series',seriesId:it.series_id};
    }).filter(function(c){return settings.showAdult==='on'||!isAdult(c)});
    vodCache[key]=vodItems;focusIndex=0;status(vodItems.length+' عنوان'+(rawList.length>3000?' (أول 3000، استخدم البحث للباقي)':''));render();
  }catch(e){status('غير متاح: '+e.message)}
}
async function loadEpisodes(item){
  var gen=++vodGen;screen='series';vodMode='series';var p=playlist(),xi=xtreamInfo(p.url);status('جاري تحميل الحلقات...');focusZone='channels';render();
  try{
    var info=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action=get_series_info&series_id='+encodeURIComponent(item.seriesId),30000));
    var eps=[];
    Object.keys(info.episodes||{}).sort(function(a,b){return a-b}).forEach(function(season){
      (info.episodes[season]||[]).forEach(function(ep){
        eps.push({name:'S'+season+' E'+ep.episode_num+' '+(ep.title||''),logo:item.logo,group:item.name,index:eps.length,vodType:'episode',episodeId:ep.id,seriesId:item.seriesId,seriesName:item.name,ext:ep.container_extension||'mp4',
          url:xi.host+'/series/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+ep.id+'.'+(ep.container_extension||'mp4')});
      });
    });
    if(gen!==vodGen)return;vodItems=eps.slice(0,1000);focusIndex=0;focusZone='channels';
    for(var ei=0;ei<vodItems.length;ei++)if(continueEntry(vodItems[ei]))focusIndex=ei;
    status(vodItems.length+' حلقة'+(eps.length>1000?' (أول 1000)':''));render();
  }catch(e){status('الحلقات غير متاحة: '+e.message)}
}
function openTile(id){go(id)}
function field(label,id,value,type,extra){return '<div class="field"><label>'+label+'</label><input id="set_'+id+'" type="'+(type||'text')+'" value="'+esc(value)+'" '+(extra||'')+'></div>'}
function selectField(label,id,value,opts){return '<div class="field"><label>'+label+'</label><select id="set_'+id+'">'+opts.map(function(o){return '<option value="'+o[0]+'"'+(String(value)===String(o[0])?' selected':'')+'>'+o[1]+'</option>'}).join('')+'</select></div>'}
function renderSettings(force){
  var ae=document.activeElement;if(!force&&ae&&/INPUT|SELECT/.test(ae.tagName)&&ae.classList.contains('editing'))return;
  var p=playlist()||{name:'',url:'',epgUrl:''};
  $('main').innerHTML='<h1 class="settingsTitle">الإعدادات</h1><div class="settingsLayout"><div class="setList" id="setList"></div><div class="diag" id="diag"></div></div><div class="hiddenFields">'+
  field('Playlist name','playlistName',p.name)+field('Server link','serverHost',(xtreamInfo(p.url)||{}).host||'')+field('Username','serverUser',(xtreamInfo(p.url)||{}).user||'')+field('Password (empty = keep)','serverPass','','password')+field('Playlist link (M3U)','playlistUrl',p.url)+field('Programme guide link (XMLTV)','epgUrl',p.epgUrl)+
  '<div class="field"><label>Playlists</label><select id="playlistSelect">'+playlists.map(function(x){var xh=(xtreamInfo(x.url)||{}).host||x.url||'';return '<option value="'+esc(x.id)+'"'+(p.id===x.id?' selected':'')+'>'+esc((x.name||'قائمة')+(xh?' — '+xh.replace(/^https?:\/\//,''):''))+'</option>'}).join('')+'</select></div>'+
  selectField('وضع التشغيل','preset',settings.preset,[['fast','تشغيل سريع'],['balanced','متوازن'],['stable','ثابت'],['custom','مخصص']])+
  field('التخزين قبل التشغيل (ثواني)','bufferSeconds',settings.bufferSeconds,'number','min="1" max="15"')+
  field('التخزين بعد الانقطاع (ثواني)','resumeBufferSeconds',settings.resumeBufferSeconds,'number','min="1" max="20"')+
  field('محاولات إعادة الاتصال','retries',settings.retries,'number','min="0" max="10"')+
  field('الانتظار عند تبديل القناة (مللي ثانية)','zapDelayMs',settings.zapDelayMs,'number','min="0" max="1500" step="50"')+
  selectField('كشف التجميد','stallSeconds',settings.stallSeconds,[[0,'مقفول'],[5,'بعد 5 ث'],[8,'بعد 8 ث'],[12,'بعد 12 ث'],[20,'بعد 20 ث']])+
  selectField('عند فشل قناة باستمرار','failover',settings.failover,[['alternative','نسخة تانية ثم القناة التالية'],['next','القناة التالية'],['stop','إيقاف']])+
  selectField('الصورة','displayMode',settings.displayMode,[['smart','ذكي'],['original','الأبعاد الأصلية'],['full','ملء العرض']])+
  selectField('وضع 4K','uhdMode',settings.uhdMode,[['auto','لقنوات 4K وUHD'],['off','مقفول']])+
  selectField('البدء بـ','startScreen',settings.startScreen,[['home','الرئيسية'],['last','آخر قناة']])+
  field('شريط المعلومات يظهر (ثواني)','infobarSeconds',settings.infobarSeconds,'number','min="2" max="15"')+
  selectField('فئات من أسماء القنوات','autoCategories',settings.autoCategories,[['on','شغال'],['off','مقفول']])+selectField('إظهار قنوات +18','showAdult',settings.showAdult,[['off','مخفية'],['on','ظاهرة']])+selectField('السماح بالجلب عبر الوسيط الخاص','relayFetch',settings.relayFetch,[['','لسه ما اخترتش (هيتسأل عند الحاجة)'],['on','مفعّل'],['off','مقفول']])+
  field('PIN at start (4-8 digits, empty = off)','lockPin',settings.lockPin,'password')+
  '<div class="field"><label>Profile</label><select id="profileSelect">'+profiles.map(function(x){return '<option value="'+esc(x.id)+'"'+(activeProfile===x.id?' selected':'')+'>'+esc(x.name)+'</option>'}).join('')+'</select></div>'+
  field('New profile name','newProfileName','')+field('اسم مجموعة خاصة جديدة','newCustomGroup','')+
  field('Reload playlist every (minutes, 0 = off)','refreshMinutes',settings.refreshMinutes,'number','min="0"')+
  field('Reload guide after (hours)','guideRefreshHours',settings.guideRefreshHours,'number','min="1" max="48"')+
  selectField('الدليل يعرض لحد','guideHours',settings.guideHours,[[12,'12 ساعة'],[24,'24 ساعة'],[30,'30 ساعة'],[48,'48 ساعة']])+
  '<div class="field"><button id="checkUpdateBtn">Update</button><button id="qrAddBtn">QR</button><button id="saveSettings">Save</button><button id="editServerSave">Save edit and reload</button><button id="addPlaylist">Add playlist</button><button id="removePlaylist">Remove playlist</button><button id="reloadNow">Reload now</button><button id="showHiddenBtn">'+(showHidden?'Hide hidden':'Show hidden')+'</button><button id="unhideAll">Unhide all</button><button id="clearFavorites">Clear favorites</button><button id="checkChannels">Check channels</button><button id="backupBtn">Backup</button><button id="restoreBtn">Restore</button><button id="speedBtn">Speed test</button><button id="addProfileBtn">Add profile</button><button id="addCustomGroupBtn">Add custom group</button><button id="resetApp">Reset app</button></div></div>';
  $('saveSettings').onclick=function(){saveSettings(false)};var es=$('editServerSave');if(es)es.onclick=function(){saveSettings(false)};var qb=$('qrAddBtn');if(qb)qb.onclick=function(){openQr()};
  $('addPlaylist').onclick=function(){var np={id:'p'+Date.now(),name:'سيرفر '+(playlists.length+1),url:'',epgUrl:''};playlists.push(np);activeId=np.id;saveCritical('playlists',playlists);save('activePlaylist',activeId);resetServerState();focusIndex=3;renderSettings(true);toast('اكتب اسم السيرفر ورابطه واليوزر والباسورد، أو امسح QR من الموبايل')};
  $('removePlaylist').onclick=function(){if(!p.id)return;var delId=p.id,delName=p.name||'القائمة';confirmAction('حذف «'+delName+'» نهائيًا؟',function(){Object.keys(localStorage).forEach(function(k){if(k.indexOf('nourtv.')===0&&k.indexOf('.'+delId)>=0)try{localStorage.removeItem(k)}catch(e){}});playlists=playlists.filter(function(x){return x.id!==delId});var next=playlists.filter(function(x){return x.url})[0]||playlists[0];activeId=next?next.id:'';saveCritical('playlists',playlists);save('activePlaylist',activeId);resetServerState();toast('اتحذفت '+delName);loadPlaylist(false);renderSettings(true)})};
  var cu=$('checkUpdateBtn');if(cu)cu.onclick=function(){status('جاري فحص التحديث...');checkForUpdate().then(function(){if(latestVersion&&compareVersions(latestVersion,APP_VERSION)>0)toast('فيه تحديث '+latestVersion+' — نزّله من Apps2Samsung أو موقع البرنامج');else toast('أنت على أحدث إصدار '+APP_VERSION);if(screen==='settings')renderSettings(true)})};var cc=$('checkChannels');if(cc)cc.onclick=checkChannels;var bb=$('backupBtn');if(bb)bb.onclick=function(){openQr('backup')};var rb=$('restoreBtn');if(rb)rb.onclick=function(){openQr('restore')};var sb=$('speedBtn');if(sb)sb.onclick=speedTest;
  var ap=$('addProfileBtn');if(ap)ap.onclick=function(){var name=val('newProfileName').trim();if(!name){toast('اكتب اسم المستخدم الأول');return}var np={id:'profile'+Date.now(),name:name};profiles.push(np);activeProfile=np.id;save('profiles',profiles);save('activeProfile',activeProfile);vodCache={};buildGroups();toast('تم إنشاء مستخدم '+name);renderSettings(true)};
  var acg=$('addCustomGroupBtn');if(acg)acg.onclick=function(){var name=val('newCustomGroup').trim();if(!name){toast('اكتب اسم المجموعة الأول');return}var list=customGroups();if(!list.some(function(x){return x.name===name}))list.push({name:name,keys:[]});save(storeKey('customGroups'),list);buildGroups();toast('تم إنشاء مجموعة '+name);renderSettings(true)};
  var ps=$('profileSelect');if(ps)ps.onchange=function(){activeProfile=ps.value;save('activeProfile',activeProfile);vodCache={};buildGroups();toast('المستخدم الحالي: '+(profiles.filter(function(x){return x.id===activeProfile})[0]||{}).name);renderSettings()};
  $('reloadNow').onclick=function(){saveSettings(true);loadPlaylist(true)};
  $('showHiddenBtn').onclick=function(){if(settings.lockPin&&!showHidden){unlocked=false;lockCancel=function(){render()};showLock(function(){showHidden=true;lockCancel=null;buildGroups();render()})}else{showHidden=!showHidden;buildGroups();render()}};
  $('unhideAll').onclick=function(){confirmAction('إظهار كل القنوات المخفية؟',function(){save(storeKey('hidden'),[]);buildGroups();toast('كل القنوات المخفية ظهرت');render()})};
  $('clearFavorites').onclick=function(){var n=load(storeKey('favorites'),[]).length;if(!n){toast('المفضلة فاضية أصلًا');return}confirmAction('مسح '+n+' قناة من المفضلة؟',function(){save(storeKey('favorites'),[]);buildGroups();toast('اتمسحت المفضلة');render()})};
  $('resetApp').onclick=function(){confirmAction('إعادة ضبط Nour TV؟',function(){Object.keys(localStorage).filter(function(k){return k.indexOf('nourtv.')===0&&k.indexOf('nourtv.activ')!==0&&k.indexOf('nourtv.installCounted')!==0&&k!=='nourtv.installId'&&k!=='nourtv.identitySecret'&&k!=='nourtv.stableDeviceId'&&k!=='nourtv.knownDeviceIds'}).forEach(function(k){localStorage.removeItem(k)});location.reload()})};
  var sel=$('playlistSelect');if(sel)sel.onchange=function(){activeId=sel.value;save('activePlaylist',activeId);resetServerState();toast('القائمة الحالية: '+((playlist()||{}).name||''));loadPlaylist(false)};buildSettingsRows(p);
}

function settingValue(id){var e=$(id);if(!e)return'';if(e.tagName==='SELECT')return e.options[e.selectedIndex]?e.options[e.selectedIndex].text:'';return e.value}
function serverDiagStateText(){
  if(serverInfoState==='loading')return 'جاري جلب بيانات الحساب...';
  if(serverInfoState==='not-xtream')return 'رابط M3U — مفيش بيانات حساب';
  if(serverInfoState==='error')return 'تعذر الجلب: '+(serverInfoError||'سبب غير معروف');
  return 'لسه ما اتجلبتش';
}
function serverDiagValues(){
  var state=serverDiagStateText(),out={status:state,expiry:state,cons:state,days:state};
  if(!serverInfo)return out;
  var raw=String(serverInfo.status||'');
  var translated={'active':'شغال','expired':'منتهي','banned':'محظور','disabled':'معطّل','trial':'تجريبي'}[raw.toLowerCase()]||raw;
  out.status=+serverInfo.auth===0&&serverInfo.auth!==undefined?'بيانات الدخول مرفوضة':(translated||'غير معروف من السيرفر');
  if(serverInfo.exp_date){
    var expMs=+serverInfo.exp_date*1000;
    out.expiry=new Date(expMs).toLocaleDateString();
    var d=Math.ceil((expMs-Date.now())/86400000);
    out.days=d>0?d+' يوم':(d===0?'بينتهي النهارده':'منتهي من '+(-d)+' يوم');
  }else{out.expiry='بدون تاريخ انتهاء';out.days='بدون انتهاء'}
  out.cons=(serverInfo.active_cons==null?'غير معروف':serverInfo.active_cons)+' / '+(serverInfo.max_connections||'غير محدد');
  return out;
}
function guideDiagValue(guideCount){
  if(guideCount)return guideCount+' برنامج';
  if(epgState==='loading')return 'جاري تحميل الدليل...';
  if(epgState==='error')return 'الدليل غير متاح من السيرفر';
  return 'لا يوجد دليل لهذا السيرفر';
}
function buildSettingsRows(p){
  if(!serverInfo&&serverInfoState!=='loading')fetchServerInfo(false);
  try{updateStreamInfo()}catch(e){}
  var guideCount=0,seenLists=[];
  Object.keys(epg).forEach(function(k){if(seenLists.indexOf(epg[k])<0){seenLists.push(epg[k]);guideCount+=epg[k].length}});
  var srv=serverDiagValues();
  var stableId=tvDeviceId();
  var stored=0;try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('nourtv.')===0)stored+=(localStorage.getItem(k)||'').length})}catch(e){}
  var rows=[
    ['section','قوائم التشغيل ودليل البرامج'],['button','إضافة سيرفر بالتليفون (QR)','qrAddBtn'],
    ['select','قائمة التشغيل','playlistSelect'],['text','الاسم','set_playlistName'],['text','تعديل رابط السيرفر','set_serverHost','غير مضبوط'],['text','اسم المستخدم','set_serverUser','-'],['text','كلمة المرور (فاضية = القديمة)','set_serverPass','-'],['text','رابط القائمة M3U','set_playlistUrl','غير مضبوط'],['text','رابط دليل البرامج','set_epgUrl','الموجود في القائمة'],
    ['button','حفظ التعديل وإعادة التحميل','editServerSave'],['button','إضافة قائمة','addPlaylist'],['button','حذف القائمة دي','removePlaylist'],['select','السماح بالجلب عبر الوسيط الخاص','set_relayFetch'],
    ['text','تحديث القائمة كل (دقائق)','set_refreshMinutes'],['text','تحديث الدليل بعد (ساعات)','set_guideRefreshHours'],['select','الدليل يعرض لحد','set_guideHours'],
    ['section','التشغيل'],
    ['select','وضع التشغيل','set_preset'],['text','التخزين قبل التشغيل (ثواني)','set_bufferSeconds'],['text','التخزين بعد الانقطاع (ثواني)','set_resumeBufferSeconds'],
    ['text','محاولات إعادة الاتصال','set_retries'],['text','الانتظار عند تبديل القناة (مللي ثانية)','set_zapDelayMs'],['select','كشف التجميد','set_stallSeconds'],
    ['select','عند فشل قناة باستمرار','set_failover'],['select','الصورة','set_displayMode'],['select','وضع 4K','set_uhdMode'],
    ['select','البدء بـ','set_startScreen'],['text','شريط المعلومات يظهر (ثواني)','set_infobarSeconds'],['select','فئات من أسماء القنوات','set_autoCategories'],
    ['select','إظهار قنوات +18','set_showAdult'],['text','رمز PIN عند البدء (فاضي = إيقاف)','set_lockPin'],['section','المستخدمون والمجموعات الخاصة'],['select','المستخدم الحالي','profileSelect'],['text','اسم مستخدم جديد','set_newProfileName'],['button','إضافة مستخدم','addProfileBtn'],['text','اسم مجموعة خاصة جديدة','set_newCustomGroup'],['button','إضافة مجموعة خاصة','addCustomGroupBtn'],
    ['section','القنوات'],
    ['button',showHidden?'إخفاء القنوات المخفية':'إظهار القنوات المخفية','showHiddenBtn'],['button','إظهار كل المخفي تاني','unhideAll'],
    ['button','مسح المفضلة','clearFavorites'],['button','فحص القنوات (أول 10 في المجموعة)','checkChannels'],['button','اختبار السرعة','speedBtn'],['section','النسخ الاحتياطي والاستعادة'],['button','نسخة احتياطية على الهاتف (QR)','backupBtn'],['button','استعادة نسخة احتياطية (QR)','restoreBtn'],['button','تحديث القائمة دلوقتي','reloadNow'],['button','فحص تحديث البرنامج','checkUpdateBtn'],['button','حفظ','saveSettings'],['button','إعادة ضبط البرنامج','resetApp']
  ];
  var idx=0;
  $('setList').innerHTML=rows.map(function(r){
    if(r[0]==='section')return '<div class="setSection">'+r[1]+'</div>';
    var val=r[0]==='button'?'':settingValue(r[2]);
    if((r[2]==='set_playlistUrl'||r[2]==='set_epgUrl')&&val)val='••••••••';
    if(r[2]==='set_lockPin'&&val)val='••••';
    if(r[2]==='set_serverPass'&&xtreamInfo(p.url))val='••••••••';
    if(!val&&r[3])val=r[3];
    return '<div class="setRow" data-setidx="'+(idx++)+'" data-kind="'+r[0]+'" data-target="'+r[2]+'"><span>'+r[1]+'</span><b>'+esc(val)+'</b></div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.setRow'),function(row){row.onclick=function(){focusIndex=+row.getAttribute('data-setidx');focusSetting();activateSetting()}});
  var diagScroll=($('diag')?$('diag').scrollTop:0);
  $('diag').innerHTML='<h3>معلومات التلفزيون</h3><div class="diagHint">'+(focusZone==='diag'?'فوق وتحت للتمرير · شمال أو رجوع للخروج':'دوس يمين من الإعدادات للدخول هنا')+'</div>'+
    [['إصدار البرنامج',APP_VERSION],['القنوات',channels.length||'لسه ما اتحملتش'],['قائمة التشغيل',p&&p.name?p.name:'غير مضبوطة'],
    ['حالة السيرفر',srv.status],
    ['انتهاء السيرفر',srv.expiry],
    ['الاتصالات المستخدمة',srv.cons],
    ['الأيام المتبقية',srv.days],
    ['جودة البث',lastStreamInfo||(document.body.classList.contains('playing')?'لسه بتتحدد':'شغّل قناة عشان تظهر')],
    ['اختبار السرعة',speedResult?(speedResult+(speedResultAt?' ('+new Date(speedResultAt).toLocaleDateString()+')':'')):'لسه ما اتعملش'],
    ['آخر فشل',lastFailure||'لا يوجد'],['برامج الدليل',guideDiagValue(guideCount)],
    ['الجلب عبر الوسيط الخاص',settings.relayFetch==='on'?'مفعّل بموافقتك':settings.relayFetch==='off'?'مقفول':'لسه ما اتسألش (مقفول لحد ما توافق)'],
    ['آخر تشخيص اتصال',diagText()||'لا يوجد'],
    ['التفعيل',activated?'مفعّل':'فاضل '+activationDaysLeft()+' يوم'],
    ['رقم الجهاز',stableId||('مؤقت '+activationDeviceId()+' (رقم التلفزيون لسه ما اتقراش)')],
    ['أحدث إصدار',latestVersion||'لسه ما اتفحصش'],['انتهاء فترة الاستخدام',activated?'مفعّل':new Date(activationExpiry()).toLocaleDateString()],['المساحة المستخدمة',(stored/1048576).toFixed(1)+' MB']]
    .map(function(d){return '<div class="diagRow"><span>'+d[0]+'</span><b>'+esc(d[1])+'</b></div>'}).join('');
  $('diag').scrollTop=diagScroll;
  focusSetting();
}
function activateSetting(dir){
  var row=document.querySelectorAll('.setRow')[focusIndex];if(!row)return;
  var kind=row.getAttribute('data-kind'),target=$(row.getAttribute('data-target'));if(!target)return;
  if(kind==='button'){target.click();return}
  if(kind==='select'){if(target.options.length){target.selectedIndex=(target.selectedIndex+(dir||1)+target.options.length)%target.options.length;if(target.id==='playlistSelect'||target.id==='profileSelect'){if(target.onchange)target.onchange();renderSettings()}else{if(target.onchange)target.onchange();saveSettings(true);renderSettings(true);if(target.id==='set_showAdult')loadPlaylist(true)}}return}
  target.classList.add('editing');target.focus();
  target.onblur=function(){target.classList.remove('editing');saveSettings(true);renderSettings(true)};
}
function val(id){var e=$('set_'+id);return e?e.value:''}
function clampNum(v,def,min,max){v=+v;if(!isFinite(v))v=def;return Math.max(min,Math.min(max,v))}
function saveSettings(silent){
  var pin=val('lockPin');
  if(pin&&!/^[0-9]{4,8}$/.test(pin)){toast('الـ PIN لازم يكون من 4 لـ 8 أرقام');return}
  var p=playlist();
  if(!p){p={id:'p'+Date.now(),name:'My playlist',url:'',epgUrl:''};playlists.push(p);activeId=p.id}
  var origUrl=p.url,xiOld=xtreamInfo(origUrl),urlChanged=false;
  var host=val('serverHost').trim(),user=val('serverUser').trim(),pass=val('serverPass');
  var m3u=val('playlistUrl').trim();
  if(host||user||pass){
    if(!host||!user||(!pass&&!(xiOld&&xiOld.pass))){
      toast('كمّل رابط السيرفر واسم المستخدم وكلمة المرور، أو سيبهم فاضيين');
      return;
    }
    var newHost=normalizeServerHost(host),newPass=pass||xiOld.pass;
    if(!xiOld||xiOld.host!==newHost||xiOld.user!==user||xiOld.pass!==newPass){
      p.url=newHost+'/get.php?username='+encodeURIComponent(user)+'&password='+encodeURIComponent(newPass)+'&type=m3u_plus&output=ts';
      urlChanged=true;
      var epgField=val('epgUrl').trim();
      var oldEpg=xiOld?xiOld.host+'/xmltv.php?username='+encodeURIComponent(xiOld.user)+'&password='+encodeURIComponent(xiOld.pass):'';
      p.epgUrl=(!epgField||epgField===oldEpg||epgField===p.epgUrl&&xiOld&&epgField.indexOf(xiOld.host)===0)
        ?newHost+'/xmltv.php?username='+encodeURIComponent(user)+'&password='+encodeURIComponent(newPass):epgField;
    }else p.epgUrl=val('epgUrl').trim();
  }else if(m3u&&m3u!==origUrl){
    p.url=m3u;urlChanged=true;
    p.epgUrl=val('epgUrl').trim()||(/get\.php/i.test(m3u)?m3u.replace(/get\.php/i,'xmltv.php').replace(/&type=[^&]*/i,'').replace(/&output=[^&]*/i,''):'');
  }else p.epgUrl=val('epgUrl').trim();
  p.name=val('playlistName').trim()||p.name;
  var prevPreset=settings.preset;
  ['preset','displayMode','uhdMode','startScreen','autoCategories','failover','showAdult','relayFetch'].forEach(function(k){settings[k]=val(k)});
  settings.bufferSeconds=clampNum(val('bufferSeconds'),4,1,15);
  settings.resumeBufferSeconds=clampNum(val('resumeBufferSeconds'),6,1,20);
  settings.retries=clampNum(val('retries'),3,0,10);
  settings.zapDelayMs=clampNum(val('zapDelayMs'),350,0,1500);
  settings.stallSeconds=clampNum(val('stallSeconds'),8,0,60);
  settings.infobarSeconds=clampNum(val('infobarSeconds'),6,2,15);
  settings.refreshMinutes=clampNum(val('refreshMinutes'),0,0,1440);
  settings.guideRefreshHours=clampNum(val('guideRefreshHours'),12,1,48);
  settings.guideHours=clampNum(val('guideHours'),24,12,48);
  if(settings.lockPin&&!pin&&!silent)toast('اتلغى قفل PIN');
  settings.lockPin=pin;
  if(settings.preset!==prevPreset){
    if(settings.preset==='fast'){settings.bufferSeconds=1;settings.zapDelayMs=150}
    if(settings.preset==='stable'){settings.bufferSeconds=10;settings.resumeBufferSeconds=12}
  }
  save('settings',settings);saveCritical('playlists',playlists);save('activePlaylist',activeId);scheduleRefresh();buildGroups();
  if(urlChanged)resetServerState();
  if(!silent){toast('اتحفظت الإعدادات');loadPlaylist(true)}
}

async function checkChannels(){
  if(document.body.classList.contains('playing')){toast('وقف التشغيل الأول وبعدين افحص القنوات');return}
  var g=currentGroup(),list=(g?g.items:channels).slice(0,10);
  if(!list.length){toast('مفيش قنوات للفحص');return}
  var ok=0,fail=0;
  for(var i=0;i<list.length;i++){
    status('فحص القنوات '+(i+1)+'/'+list.length+'...');
    var controller=window.AbortController?new AbortController():null;
    var timer=controller?setTimeout(function(){controller.abort()},5000):0;
    try{
      var probe=await fetch(list[i].url,{method:'GET',mode:'no-cors',signal:controller?controller.signal:undefined});
      if(probe&&probe.body&&probe.body.cancel)try{probe.body.cancel()}catch(e){}
      if(controller)controller.abort();
      ok++;
    }catch(e){fail++}
    clearTimeout(timer);
  }
  status('نتيجة الفحص: '+ok+' بيرد، '+fail+' ما بيردش');
  toast('اتفحص '+list.length+': '+ok+' بيرد، '+fail+' فشل');
}
function showInfo(c){var nn=nowNext(c),bar=$('infobar');bar.innerHTML='<b>'+(c.index+1)+'. '+esc(c.name)+'</b><div class="small">'+esc(nn.now?fmt(nn.now.start)+' - '+fmt(nn.now.stop)+'  '+nn.now.title:c.group)+(nn.next?'<br>التالي: '+fmt(nn.next.start)+' '+esc(nn.next.title):'')+'</div>';bar.classList.remove('hidden');clearTimeout(showInfo.t);showInfo.t=setTimeout(function(){bar.classList.add('hidden')},settings.infobarSeconds*1000)}
function saveCurrentPosition(){if(currentPlaying&&(currentPlaying.vodType==='movie'||currentPlaying.vodType==='episode')&&lastPlaybackSeconds>0)saveContinue(currentPlaying,lastPlaybackSeconds,lastPlaybackDuration)}
function stopPlayer(skipSave){if(!skipSave)saveCurrentPosition();clearInterval(stallTimer);clearTimeout(zapTimer);playGeneration++;isPaused=false;document.body.classList.remove('avplayActive');try{if(window.webapis&&webapis.avplay){webapis.avplay.stop();webapis.avplay.close()}}catch(e){}var v=$('video');v.pause();v.removeAttribute('src');v.load()}
function play(c,keepFailover){
  if(!c||!c.url)return;
  if(channelLocked(c)){toast('القناة دي في مجموعة مقفولة بالـPIN، افتح المجموعة الأول');return}if(currentPlaying&&vodKey(currentPlaying)!==vodKey(c))saveCurrentPosition();
  if(!keepFailover)failoverCount=0;current=c.index;currentPlaying=c;lastPlaybackSeconds=0;lastPlaybackDuration=0;lastPositionSave=0;
  var cont=(c.vodType==='movie'||c.vodType==='episode')?continueEntry(c):null;c.resumeSeconds=cont?cont.seconds:0;
  if(!c.vodType){lastChannelKey=channelKey(c);save(storeKey('last'),lastChannelKey)}
  playbackFailed=false;document.body.classList.add('playing');showInfo(c);retryCount=0;startStream(c);
}
function startStream(c){
  stopPlayer(true);lastProgress=Date.now();isPaused=false;playedOnce=false;
  var gen=++playGeneration;
  var holder=$('avplayHolder');if(window.tizen&&!$('avplay'))holder.innerHTML='<object id="avplay" type="application/avplayer"></object>';var av=window.webapis&&webapis.avplay;
  if(av&&window.tizen){try{
    document.body.classList.add('avplayActive');av.open(c.url);av.setDisplayRect(0,0,1920,1080);
    try{av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY','PLAYER_BUFFER_SIZE_IN_SECOND',settings.bufferSeconds)}catch(e){}
    try{av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME','PLAYER_BUFFER_SIZE_IN_SECOND',settings.resumeBufferSeconds)}catch(e){}
    try{av.setDisplayMethod(settings.displayMode==='full'?'PLAYER_DISPLAY_MODE_FULL_SCREEN':settings.displayMode==='original'?'PLAYER_DISPLAY_MODE_LETTER_BOX':'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO')}catch(e){}
    try{if(settings.uhdMode!=='off')av.setStreamingProperty('SET_MODE_4K','TRUE')}catch(e){}
    av.setListener({onbufferingstart:function(){if(gen===playGeneration){status('جاري التخزين...');lastProgress=Date.now()}},onbufferingcomplete:function(){if(gen===playGeneration){status('');failoverCount=0;lastProgress=Date.now()}},oncurrentplaytime:function(ms){if(gen===playGeneration){lastProgress=Date.now();playedOnce=true;retryCount=0;playbackFailed=false;lastPlaybackSeconds=(ms||0)/1000;try{lastPlaybackDuration=(av.getDuration()||0)/1000}catch(e){}if(Date.now()-lastPositionSave>5000){lastPositionSave=Date.now();saveCurrentPosition();updateStreamInfo()}}},onerror:function(err){if(gen===playGeneration)streamFailed(c,err||'AVPlay error')},onstreamcompleted:function(){if(gen===playGeneration)streamFailed(c,'Stream ended')}});
    av.prepareAsync(function(){if(gen===playGeneration){av.play();updateStreamInfo();if(c.resumeSeconds>30)setTimeout(function(){try{av.seekTo(c.resumeSeconds*1000,function(){},function(){})}catch(e){}},700)}},function(err){if(gen===playGeneration)streamFailed(c,err)});watchStall(c,gen);return}catch(e){}}
  var v=$('video');v.src=c.url;v.onloadedmetadata=function(){lastPlaybackDuration=v.duration||0;if(v.videoWidth)lastStreamInfo=v.videoWidth+'x'+v.videoHeight;if(c.resumeSeconds>30&&v.duration&&c.resumeSeconds<v.duration-60)v.currentTime=c.resumeSeconds};var pr=v.play();if(pr&&pr.catch)pr.catch(function(err){if(gen===playGeneration)streamFailed(c,err)});v.ontimeupdate=function(){if(gen===playGeneration){lastProgress=Date.now();playedOnce=true;retryCount=0;playbackFailed=false;lastPlaybackSeconds=v.currentTime||0;lastPlaybackDuration=v.duration||0;if(Date.now()-lastPositionSave>5000){lastPositionSave=Date.now();saveCurrentPosition()}}};v.onerror=function(){if(gen===playGeneration)streamFailed(c,'HTML5 player error')};watchStall(c,gen);
}
function watchStall(c,gen){clearInterval(stallTimer);if(!settings.stallSeconds)return;stallTimer=setInterval(function(){if(gen!==playGeneration||isPaused)return;if(Date.now()-lastProgress>(settings.stallSeconds+(playedOnce?0:(settings.bufferSeconds||4)+7))*1000){clearInterval(stallTimer);streamFailed(c,'Freeze detected')}},1000)}
function streamFailed(c,reason){
  clearInterval(stallTimer);
  if(lastPlaybackSeconds>10)c.resumeSeconds=lastPlaybackSeconds;
  lastFailure=c.name+': '+String(reason&&reason.message?reason.message:reason||'Unknown error');
  if(c.vodType==='movie'||c.vodType==='episode'||c.vodType==='catchup'){
    if(String(reason)==='Stream ended'&&(c.vodType==='movie'||c.vodType==='episode'))removeContinue(c);
    if(retryCount<settings.retries&&String(reason)!=='Stream ended'){retryCount++;status('إعادة الاتصال '+retryCount+'...');var vg=playGeneration;setTimeout(function(){if(vg===playGeneration&&document.body.classList.contains('playing'))startStream(c)},800);return}
    status(lastFailure);playbackFailed=true;
    if(String(reason)==='Stream ended'&&c.vodType==='episode'){
      var nx=vodItems.filter(function(x){return x.vodType==='episode'})[vodItems.indexOf(c)+1];
      if(nx){toast('الحلقة اللي بعدها: '+nx.name);setTimeout(function(){if(document.body.classList.contains('playing'))play(nx)},1500);return}
    }
    toast(String(reason)==='Stream ended'?'خلص التشغيل':'فشل التشغيل: '+c.name+' — دوس OK للمحاولة تاني');return;
  }
  if(retryCount<settings.retries){retryCount++;status('إعادة الاتصال '+retryCount+'...');var rg=playGeneration;setTimeout(function(){if(rg===playGeneration&&document.body.classList.contains('playing'))startStream(c)},800);return}
  toast('فشلت القناة: '+c.name);failoverCount++;if(failoverCount>10){playbackFailed=true;status('مفيش قناة شغالة — دوس OK للمحاولة تاني');return}
  if(settings.failover==='stop'){playbackFailed=true;status('فشل التشغيل — دوس OK للمحاولة تاني');return}
  var base=normName(c.name);
  var alt=settings.failover==='alternative'?channels.filter(function(x){return x.index!==c.index&&normName(x.name)===base&&channelPlayable(x)})[0]:null;
  var nxt=null;if(!alt)for(var q=1;q<=channels.length;q++){var cand=channels[(c.index+q)%channels.length];if(channelPlayable(cand)){nxt=cand;break}}
  if(!alt&&!nxt){status('مفيش قناة متاحة للتبديل');return}
  play(alt||nxt,true);
}
function visibleChannels(){var hid=hiddenSet();return channels.filter(function(c){return showHidden||!isHiddenChannel(c)})}
function togglePause(){
  if(!document.body.classList.contains('playing'))return;
  if(!isPaused&&currentPlaying&&!currentPlaying.vodType&&currentPlaying.archive){livePausedAt=Date.now();livePausedChannel=currentPlaying}
  if(isPaused&&livePausedChannel&&Date.now()-livePausedAt>30000){
    var pausedChannel=livePausedChannel,pausedAt=livePausedAt;livePausedChannel=null;livePausedAt=0;isPaused=false;
    toast('بنكمّل من مكان ما وقفت');
    playCatchup(pausedChannel,{title:'إيقاف مؤقت',start:pausedAt,stop:Date.now()});
    return;
  }
  isPaused=!isPaused;lastProgress=Date.now();if(!isPaused){livePausedChannel=null;livePausedAt=0}
  try{if(window.webapis&&webapis.avplay&&window.tizen){if(isPaused)webapis.avplay.pause();else webapis.avplay.play()}}catch(e){}
  var v=$('video');if(v&&v.src){if(isPaused)v.pause();else v.play()}
  status(isPaused?'متوقف مؤقتًا':'');
}
function seekBy(delta){
  var target=Math.max(0,lastPlaybackSeconds+delta);if(lastPlaybackDuration>0)target=Math.min(target,Math.max(0,lastPlaybackDuration-5));
  try{if(window.webapis&&webapis.avplay&&window.tizen){webapis.avplay.seekTo(target*1000,function(){},function(){});lastPlaybackSeconds=target;toast(formatClock(target)+(lastPlaybackDuration?' / '+formatClock(lastPlaybackDuration):''));return}}catch(e){}
  var v=$('video');if(v&&v.src){v.currentTime=target;lastPlaybackSeconds=target;toast(formatClock(target)+(lastPlaybackDuration?' / '+formatClock(lastPlaybackDuration):''))}
}
function zap(delta){var g=(screen==='live'||screen==='favorites'||screen==='sport'||screen==='kids'||screen==='news')?currentGroup():null;var list=g&&g.items.some(function(c){return c.index===current})?g.items.filter(function(c){return showHidden||!isHiddenChannel(c)}):visibleChannels();if(!list.length)return;var pos=0;for(var i=0;i<list.length;i++)if(list[i].index===current)pos=i;var step=delta<0?-1:1,next=null;for(var n=1;n<=list.length;n++){var cand=list[(((pos+step*n)%list.length)+list.length)%list.length];if(!channelLocked(cand)){next=cand;break}}if(!next)return;clearTimeout(zapTimer);zapTimer=setTimeout(function(){play(next)},settings.zapDelayMs);current=next.index;showInfo(next)}
function toggleFavorite(c){var fav=favorites(),k=channelKey(c),was=isFavoriteChannel(c);fav.delete(legacyChannelKey(c));was?fav.delete(k):fav.add(k);saveCritical(storeKey('favorites'),Array.from(fav));buildGroups();toast(was?'اتشالت من المفضلة':'اتضافت للمفضلة');render()}
function toggleHidden(c){var hid=hiddenSet(),k=channelKey(c),was=isHiddenChannel(c);hid.delete(legacyChannelKey(c));was?hid.delete(k):hid.add(k);save(storeKey('hidden'),Array.from(hid));buildGroups();toast(was?'اتظهرت القناة':'اتخفت القناة');render()}
function focusedChannel(){
  if(screen==='movies'||screen==='series')return vodItems[focusIndex]||null;
  if(screen==='search')return searchResults[focusIndex-1]||null;
  if(screen==='guide')return channels.filter(function(c){return !channelLocked(c)&&(showHidden||!isHiddenChannel(c))})[focusIndex]||null;
  if(screen==='home'){
    if(focusIndex>=20)return homeSport[focusIndex-20]||null;
    if(focusIndex>=10)return homeLive[focusIndex-10]||null;
    return null;
  }
  var g=currentGroup();return g?g.items[focusIndex]:null;
}
function confirmAction(label,run){menuItems=[{label:label,run:run},{label:'إلغاء',run:function(){render()}}];menuIndex=1;drawMenu()}
function trackLabel(track,type){
  var extra=parseExtraInfo(track.extra_info),lang=extra.language||extra.track_lang||extra.lang||extra.Language||'';
  var codec=extra.codec||extra.Codec||'',channels=extra.channels||extra.Channels||'';
  return(type==='AUDIO'?'صوت':'ترجمة')+' '+(track.index+1)+(lang?' · '+lang:'')+(codec?' · '+codec:'')+(channels?' · '+channels+'ch':'');
}
function getPlaybackTracks(type){
  try{
    var av=window.webapis&&webapis.avplay;
    if(av&&window.tizen&&av.getTotalTrackInfo)return(av.getTotalTrackInfo()||[]).filter(function(t){return t.type===type});
  }catch(e){}
  var v=$('video'),list=[];
  if(type==='AUDIO'&&v&&v.audioTracks)for(var i=0;i<v.audioTracks.length;i++)list.push({index:i,type:type,extra_info:{language:v.audioTracks[i].language||v.audioTracks[i].label||''}});
  if(type==='TEXT'&&v&&v.textTracks)for(var j=0;j<v.textTracks.length;j++)list.push({index:j,type:type,extra_info:{language:v.textTracks[j].language||v.textTracks[j].label||''}});
  return list;
}
function selectPlaybackTrack(type,index){
  try{
    var av=window.webapis&&webapis.avplay;
    if(av&&window.tizen&&av.setSelectTrack){av.setSelectTrack(type,index);toast(index<0?'الترجمة اتقفلت':'تم اختيار '+(type==='AUDIO'?'الصوت':'الترجمة'));return}
  }catch(e){}
  var v=$('video');
  if(type==='AUDIO'&&v&&v.audioTracks)for(var i=0;i<v.audioTracks.length;i++)v.audioTracks[i].enabled=i===index;
  if(type==='TEXT'&&v&&v.textTracks)for(var j=0;j<v.textTracks.length;j++)v.textTracks[j].mode=j===index?'showing':'disabled';
  toast(index<0?'الترجمة اتقفلت':'تم الاختيار');
}
function showTrackMenu(type){
  var tracks=getPlaybackTracks(type);
  if(!tracks.length){toast(type==='AUDIO'?'لا يوجد أكتر من مسار صوت':'لا توجد ترجمة متاحة');return}
  menuItems=tracks.map(function(t){return{label:trackLabel(t,type),run:function(){selectPlaybackTrack(type,t.index)}}});
  if(type==='TEXT')menuItems.unshift({label:'إيقاف الترجمة',run:function(){selectPlaybackTrack(type,-1)}});
  menuIndex=0;drawMenu();
}
function catchupStartString(t){
  var d=new Date(t),pad=function(n){return('0'+n).slice(-2)};
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+':'+pad(d.getHours())+'-'+pad(d.getMinutes());
}
function playCatchup(c,pr){
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);
  if(!xi||!c.streamId){toast('إعادة البرامج غير متاحة للسيرفر ده');return}
  var duration=Math.max(1,Math.ceil((pr.stop-pr.start)/60000));
  var item=Object.assign({},c,{name:c.name+' · '+pr.title,vodType:'catchup',
    url:xi.host+'/timeshift/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+duration+'/'+catchupStartString(pr.start)+'/'+c.streamId+'.ts'});
  play(item);
}
function showCatchupMenu(c){
  var now=Date.now(),days=c.archiveDays||2;
  var past=programmes(c).filter(function(pr){return pr.stop<now&&pr.start>now-days*86400000}).sort(function(a,b){return b.start-a.start}).slice(0,20);
  if(!past.length){toast('لا توجد برامج سابقة متاحة في الدليل');return}
  menuItems=past.map(function(pr){return{label:new Date(pr.start).toLocaleDateString()+' '+fmt(pr.start)+' · '+pr.title,run:function(){playCatchup(c,pr)}}});
  menuIndex=0;drawMenu();
}
function addReminder(c,pr){
  var list=load(profileKey('reminders'),[]),id=channelKey(c)+'|'+pr.start;
  if(!list.some(function(x){return x.id===id}))list.push({id:id,channelKey:channelKey(c),channelName:c.name,title:pr.title,start:pr.start,notified5:false,notifiedStart:false});
  save(profileKey('reminders'),list);toast('هيتم تذكيرك قبل البرنامج بـ5 دقائق');
}
function showReminderMenu(c){
  var now=Date.now(),upcoming=programmes(c).filter(function(pr){return pr.start>now&&pr.start<now+48*3600000}).slice(0,12);
  if(!upcoming.length){toast('لا توجد برامج قادمة في الدليل');return}
  menuItems=upcoming.map(function(pr){return{label:new Date(pr.start).toLocaleDateString('ar-EG',{weekday:'short'})+' '+fmt(pr.start)+' · '+pr.title,run:function(){addReminder(c,pr)}}});
  menuIndex=0;drawMenu();
}
function checkReminders(){
  var list=load(profileKey('reminders'),[]),now=Date.now(),changed=false;
  list.forEach(function(r){
    if(!r.notified5&&r.start-now<=5*60000&&r.start>now){r.notified5=true;changed=true;toast('بعد 5 دقائق: '+r.title+' على '+r.channelName);status('تذكير: '+r.title+' · '+r.channelName)}
    if(!r.notifiedStart&&now>=r.start&&now<r.start+10*60000){r.notifiedStart=true;changed=true;toast('بدأ الآن: '+r.title+' على '+r.channelName);status('بدأ الآن: '+r.title+' · '+r.channelName)}
  });
  var kept=list.filter(function(r){return r.start>now-10*60000});
  if(changed||kept.length!==list.length)save(profileKey('reminders'),kept);
}
function moveFavorite(c,delta){
  var list=load(storeKey('favorites'),[]),i=list.indexOf(channelKey(c)),j=i+delta;
  if(i<0||j<0||j>=list.length)return;
  var tmp=list[i];list[i]=list[j];list[j]=tmp;save(storeKey('favorites'),list);buildGroups();var g0=groups[0];focusIndex=g0?Math.max(0,g0.items.indexOf(c)):j;render();
}
function moveVodFavorite(it,delta){
  var list=vodFavorites(),i=-1;list.forEach(function(x,idx){if(vodTitleKey(x)===vodTitleKey(it))i=idx});
  var j=i+delta;if(i<0||j<0||j>=list.length)return;
  var tmp=list[i];list[i]=list[j];list[j]=tmp;save(profileKey('vodFavorites'),list);loadVodItems();focusIndex=j;render();
}
function showCustomGroupMenu(c){
  var list=customGroups();
  if(!list.length){toast('اعمل مجموعة خاصة من الإعدادات الأول');return}
  menuItems=list.map(function(cg){
    var inside=(cg.keys||[]).indexOf(channelKey(c))>=0;
    return{label:(inside?'إزالة من ':'إضافة إلى ')+cg.name,run:function(){
      var all=customGroups(),target=all.filter(function(x){return x.name===cg.name})[0];if(!target)return;
      target.keys=inside?target.keys.filter(function(k){return k!==channelKey(c)}):(target.keys||[]).concat(channelKey(c));
      save(storeKey('customGroups'),all);buildGroups();toast(inside?'اتشالت من '+cg.name:'اتضافت إلى '+cg.name);render();
    }};
  });
  menuIndex=0;drawMenu();
}
function toggleGroupLock(c){
  var name=(screen==='live'||screen==='favorites')?currentGroup().name:c.group;
  var list=lockedGroups(),inside=list.indexOf(name)>=0;
  list=inside?list.filter(function(x){return x!==name}):list.concat(name);
  save(storeKey('lockedGroups'),list);if(inside)unlockedGroups[name]=true;
  toast(inside?'اتفتح قفل مجموعة '+name:'اتقفلت مجموعة '+name+' بالـPIN');
}
function recordings(){return load(profileKey('recordings'),[])}
function addRecording(c,pr){
  if(!c.archive){toast('القناة دي ما فيهاش أرشيف للتسجيل');return}
  var list=recordings(),id=channelKey(c)+'|'+pr.start;
  if(!list.some(function(x){return x.id===id}))list.unshift({id:id,channelKey:channelKey(c),channelName:c.name,title:pr.title,start:pr.start,stop:pr.stop,archive:true,notifiedReady:false});
  save(profileKey('recordings'),list.slice(0,100));toast('اتضاف التسجيل: '+pr.title);
}
function showRecordMenu(c){
  if(!c.archive){toast('القناة دي ما فيهاش أرشيف للتسجيل');return}
  var now=Date.now(),list=programmes(c).filter(function(pr){return pr.stop>now&&pr.start<now+48*3600000}).slice(0,12);
  if(!list.length){toast('لا توجد برامج متاحة للتسجيل في الدليل');return}
  menuItems=list.map(function(pr){return{label:(pr.start<=now?'● ':'')+new Date(pr.start).toLocaleDateString('ar-EG',{weekday:'short'})+' '+fmt(pr.start)+' · '+pr.title,run:function(){addRecording(c,pr)}}});
  menuIndex=0;drawMenu();
}
function playRecording(r){
  if(!r)return;
  if(Date.now()<r.stop){toast('التسجيل لسه ما خلصش');return}
  var c=channels.filter(function(x){return channelKey(x)===r.channelKey})[0];
  if(!c||!c.archive){toast('التسجيل غير متاح من السيرفر');return}
  playCatchup(c,{title:r.title,start:r.start,stop:r.stop});
}
function checkRecordings(){
  var list=recordings(),changed=false;
  list.forEach(function(r){if(!r.notifiedReady&&Date.now()>=r.stop){r.notifiedReady=true;changed=true;toast('التسجيل جاهز: '+r.title)}});
  if(changed)save(profileKey('recordings'),list);
}
function openMenu(c){
  var playing=document.body.classList.contains('playing')&&currentPlaying;
  if(playing)c=currentPlaying;
  if(!c)return;
  menuItems=[];
  if(playing){
    menuItems.push({label:'اختيار الصوت',run:function(){showTrackMenu('AUDIO')}});
    menuItems.push({label:'اختيار الترجمة',run:function(){showTrackMenu('TEXT')}});
    menuItems.push({label:'جودة البث: '+(updateStreamInfo()||'غير متاحة'),run:function(){toast(updateStreamInfo()||'جودة البث غير متاحة')}});
  }
  if(playing&&c.vodType==='episode'){
    var eps=vodItems.filter(function(x){return x.vodType==='episode'}),ei=eps.indexOf(c);
    if(ei>=0&&ei<eps.length-1)menuItems.push({label:'الحلقة اللي بعدها',run:function(){play(eps[ei+1])}});
    if(ei>0)menuItems.push({label:'الحلقة اللي قبلها',run:function(){play(eps[ei-1])}});
  }
  if(playing&&c.vodType==='catchup'){
    var liveCh=channels.filter(function(x){return channelKey(x)===c.channelKey})[0];
    if(liveCh)menuItems.push({label:'عودة للبث المباشر',run:function(){play(liveCh)}});
  }
  if(c.vodType){
    if(c.vodType==='movie'||c.vodType==='series')menuItems.push({label:'التفاصيل',run:function(){openDetails(c)}});
    menuItems.push({label:isVodFavorite(c)?'إزالة من مفضلة الأفلام والمسلسلات':'إضافة لمفضلة الأفلام والمسلسلات',run:function(){toggleVodFavorite(c)}});
    if(isVodFavorite(c)){var vf=vodFavorites(),vi=-1;vf.forEach(function(x,idx){if(vodTitleKey(x)===vodTitleKey(c))vi=idx});if(vi>0)menuItems.push({label:'تحريك المفضلة لفوق',run:function(){moveVodFavorite(c,-1)}});if(vi>=0&&vi<vf.length-1)menuItems.push({label:'تحريك المفضلة لتحت',run:function(){moveVodFavorite(c,1)}})}
    if(!playing)menuItems.push({label:c.vodType==='series'?'فتح الحلقات':'تشغيل',run:function(){if(c.vodType==='series'){screen='series';vodMode='series';loadEpisodes(c)}else play(c)}});
  }else{
    menuItems.push({label:isFavoriteChannel(c)?'إزالة من المفضلة':'إضافة للمفضلة',run:function(){toggleFavorite(c)}});
    if(!playing)menuItems.push({label:isHiddenChannel(c)?'إظهار القناة':'إخفاء القناة',run:function(){toggleHidden(c)}});
    if(c.archive)menuItems.push({label:'إعادة البرامج Catch-up',run:function(){showCatchupMenu(c)}});
    if(isFavoriteChannel(c)){var fl=load(storeKey('favorites'),[]),fi=fl.indexOf(channelKey(c));if(fi<0)fi=fl.indexOf(legacyChannelKey(c));if(fi>0)menuItems.push({label:'تحريك المفضلة لفوق',run:function(){moveFavorite(c,-1)}});if(fi>=0&&fi<fl.length-1)menuItems.push({label:'تحريك المفضلة لتحت',run:function(){moveFavorite(c,1)}})}
    menuItems.push({label:'المجموعات الخاصة',run:function(){showCustomGroupMenu(c)}});
    var lockTarget=(screen==='live'||screen==='favorites')?currentGroup().name:c.group;menuItems.push({label:(lockedGroups().indexOf(lockTarget)>=0?'فتح قفل مجموعة ':'قفل مجموعة ')+displayGroupName(lockTarget),run:function(){toggleGroupLock(c)}});
    menuItems.push({label:'تسجيل برنامج DVR',run:function(){showRecordMenu(c)}});
    menuItems.push({label:'تذكير ببرنامج',run:function(){showReminderMenu(c)}});
  }
  menuIndex=0;drawMenu();
}
function drawMenu(){var start=Math.max(0,Math.min(menuIndex-4,Math.max(0,menuItems.length-9)));$('menu').innerHTML=menuItems.slice(start,start+9).map(function(m,j){var i=start+j;return '<div class="menuItem '+(i===menuIndex?'focus':'')+'" data-menuidx="'+i+'">'+esc(m.label)+'</div>'}).join('')+(menuItems.length>9?'<div class="menuItem small">'+(menuIndex+1)+'/'+menuItems.length+'</div>':'');$('menu').classList.remove('hidden');Array.prototype.forEach.call(document.querySelectorAll('[data-menuidx]'),function(el){el.onclick=function(){menuIndex=+el.getAttribute('data-menuidx');var chosen=menuItems[menuIndex];if(!relayPromptResolve||menuIndex!==0)$('menu').classList.add('hidden');if(chosen)chosen.run()}})}
var lockExpected='';
function showLock(done,expected,title,text){
  lockExpected=expected||settings.lockPin;
  var titleEl=$('lockTitle'),textEl=$('lockText');
  if(titleEl)titleEl.textContent=title||'Nour TV';
  if(textEl)textEl.textContent=text||'اكتب الـ PIN';
  $('pinMsg').textContent='';
  $('lock').classList.remove('hidden');pinTyped='';drawPin();showLock.done=done;
}
function drawPin(){var total=lockExpected==='ACTIVATION'?8:Math.max(4,(lockExpected||'').length);$('pinDots').textContent='●'.repeat(pinTyped.length)+'○'.repeat(Math.max(0,total-pinTyped.length))}
function pinKey(d){pinTyped+=d;drawPin();if(lockExpected==='ACTIVATION'&&ACTIVATION_SERVER_URL&&pinTyped.length>=8){
    var codeToCheck=pinTyped;pinTyped='';
    activationServerPost('/activate',{deviceId:activationDeviceId(),aliasIds:activationAliasIds(activationDeviceId()),identitySecret:identitySecret(),code:codeToCheck}).then(function(st){
      applyActivationStatus(st);
      if(st.activated){unlocked=true;$('lock').classList.add('hidden');if(showLock.done)showLock.done()}
    }).catch(function(err){$('pinMsg').textContent=err&&err.status===403?'كود التفعيل غلط':err&&err.status===429?'محاولات كتير، استنى شوية وجرّب تاني':'سيرفر التفعيل مش متاح، اتأكد من النت وجرّب تاني';drawPin()});
    return;
  }
  var pinOk=lockExpected!=='ACTIVATION'&&pinTyped===lockExpected;if(pinOk){unlocked=true;$('lock').classList.add('hidden');if(showLock.done)showLock.done()}else if(lockExpected&&pinTyped.length>=(lockExpected==='ACTIVATION'?8:lockExpected.length)){$('pinMsg').textContent=lockExpected==='ACTIVATION'?'كود التفعيل غلط':'PIN غلط';pinTyped='';setTimeout(drawPin,500)}}

function settingEls(){return document.querySelectorAll('.setRow')}
function focusSetting(){var els=settingEls();Array.prototype.forEach.call(els,function(e){e.classList.remove('focus')});var d=$('diag');if(d)d.classList.toggle('diagFocus',focusZone==='diag');if(focusZone==='diag')return;var el=els[focusIndex];if(el){el.classList.add('focus');el.scrollIntoView({block:'center'})}}
function enterDiag(){var d=$('diag');if(!d)return;focusZone='diag';focusSetting();toast('لوحة المعلومات: فوق وتحت للتمرير، شمال أو رجوع للخروج')}
function exitDiag(){focusZone='main';focusSetting()}
function scrollDiag(px){var d=$('diag');if(d)d.scrollTop=Math.max(0,Math.min(d.scrollHeight-d.clientHeight,d.scrollTop+px))}
function moveSetting(delta){var els=settingEls();if(!els.length)return;focusIndex=(focusIndex+delta+els.length)%els.length;focusSetting()}
function onRemoteKey(e){
  var code=window.NourRemote?NourRemote.normalize(e):e.keyCode;var kd=$('keyDiag');if(kd)kd.textContent='v'+APP_VERSION;
  if(code===447||code===448||code===449){
    try{var ac=window.tizen&&tizen.tvaudiocontrol;if(ac){if(code===447)ac.setVolumeUp();else if(code===448)ac.setVolumeDown();else ac.setMute(!ac.isMute())}}catch(err){}
    return;
  }
  if(code===10182){e.preventDefault();try{tizen.application.getCurrentApplication().exit()}catch(err){}return}
  if(!unlocked){if(code>=48&&code<=57)pinKey(String(code-48));else if(code===37||code===405||code===8){pinTyped=pinTyped.slice(0,-1);drawPin();var pm=$('pinMsg');if(pm&&lockExpected==='ACTIVATION')pm.textContent=pinTyped.length+' من 8 أرقام (الأصفر أو شمال للمسح)'}else if(code===10009||code===27){if(lockCancel){var cancel=lockCancel;lockCancel=null;unlocked=true;$('lock').classList.add('hidden');cancel()}else{try{tizen.application.getCurrentApplication().exit()}catch(err){}}}return}
  if(!$('menu').classList.contains('hidden')){e.preventDefault();if(code===38)menuIndex=(menuIndex-1+menuItems.length)%menuItems.length;else if(code===40)menuIndex=(menuIndex+1)%menuItems.length;else if(code===13){var chosen=menuItems[menuIndex];if(!relayPromptResolve)$('menu').classList.add('hidden');else if(menuIndex!==0)$('menu').classList.add('hidden');chosen.run();return}else if(code===10009||code===27){$('menu').classList.add('hidden');if(relayPromptResolve)settleRelayConsent(false);return}drawMenu();return}
  var active=document.activeElement,editing=active&&/INPUT|SELECT/.test(active.tagName);
  if(editing){if(code===13||code===10009||code===27){e.preventDefault();active.blur();if(screen==='settings')focusSetting();else{if(screen==='search')focusIndex=searchResults.length?1:0;render()}}return}
  if(screen==='qr'){
    if(code===38||code===37){e.preventDefault();if(qrReceived.length){focusIndex=0;render()}return}
    if(code===40||code===39){e.preventDefault();if(qrReceived.length){focusIndex=1;render()}return}
    if(code===13){e.preventDefault();if(qrReceived.length){if(focusIndex===1)qrFinish();else qrAddMore()}return}
    if(code===10009||code===27){e.preventDefault();qrFinish();return}
    return;
  }
  if(code===458){e.preventDefault();go('guide');return}
  if(code===10073){e.preventDefault();go('live');return}
  if(code===18||code===406){e.preventDefault();go('settings');return}
  if(code===10221){e.preventDefault();showTrackMenu('TEXT');return}
  if(code===10135){e.preventDefault();openMenu(focusedChannel());return}
  if(code===10190){e.preventDefault();zap(-1);return}
  if(screen==='recordings'&&code===405&&focusZone!=='sidebar'){e.preventDefault();var rd=recordings()[focusIndex];if(rd)confirmAction('حذف تسجيل «'+rd.title+'»؟',function(){save(profileKey('recordings'),recordings().filter(function(x){return x.id!==rd.id}));focusIndex=0;render()});return}
  if(code===413){e.preventDefault();stopPlayer();document.body.classList.remove('playing');render();return}
  if(code===415||code===10252){e.preventDefault();if(document.body.classList.contains('playing')){if(isPaused)togglePause()}else{var c0=focusedChannel();if(c0)play(c0)}return}
  if(code===19){e.preventDefault();if(!isPaused)togglePause();return}
  if(code===417){e.preventDefault();if(document.body.classList.contains('playing')&&currentPlaying&&currentPlaying.vodType)seekBy(30);else if(document.body.classList.contains('playing'))zap(1);return}
  if(code===412){e.preventDefault();if(document.body.classList.contains('playing')&&currentPlaying&&currentPlaying.vodType)seekBy(-30);else if(document.body.classList.contains('playing'))zap(-1);return}
  if((code===427||code===428)&&!document.body.classList.contains('playing')){
    e.preventDefault();var pageDelta=code===427?10:-10;
    if(focusZone==='channels'){var plen=(screen==='movies'||screen==='series')?vodItems.length:(currentGroup()?currentGroup().items.length:0);if(plen)focusIndex=Math.max(0,Math.min(plen-1,focusIndex+pageDelta));status((focusIndex+1)+'/'+plen)}
    else if(screen==='guide'){var glen=channels.length;if(glen)focusIndex=Math.max(0,Math.min(glen-1,focusIndex+pageDelta))}
    else if(screen==='search'){var rlen=document.querySelectorAll('#results .row').length;focusIndex=Math.max(0,Math.min(rlen,focusIndex+pageDelta))}
    else if(screen==='settings'&&focusZone==='diag'){scrollDiag(pageDelta>0?600:-600)}
    else if(screen==='details'){var dp=document.querySelector('.detailsPlot');if(dp)dp.scrollTop=Math.max(0,dp.scrollTop+(pageDelta>0?240:-240))}
    else code=(code===427?38:40);
    if(code===427||code===428){render();return}
  }
  if(code===403){if(document.body.classList.contains('playing'))confirmAction('إعادة تحميل القائمة أثناء المشاهدة؟',function(){loadPlaylist(true)});else{toast('جاري تحديث القائمة');loadPlaylist(true)}return}
  if(code===404){go('favorites');return}
  if(code===405||code===457){openMenu(focusedChannel());return}
  if(code===427){zap(1);return}
  if(code===428){zap(-1);return}
  if(code>=48&&code<=57&&focusZone!=='sidebar'&&['home','live','favorites','sport','kids','news','guide'].indexOf(screen)>=0){digitBuffer+=String(code-48);toast('قناة '+digitBuffer);clearTimeout(digitTimer);digitTimer=setTimeout(function(){var n=+digitBuffer-1;digitBuffer='';var c=channels[n];if(c&&(showHidden||!isHiddenChannel(c)))play(c);else if(c)toast('القناة مخفية')},1200);return}
  if(document.body.classList.contains('playing')&&(code===38||code===40||code===37||code===39||code===13)){
    e.preventDefault();
    if(currentPlaying&&currentPlaying.vodType&&(code===37||code===39))seekBy(code===39?30:-30);
    else if(code===38&&!(currentPlaying&&currentPlaying.vodType))zap(1);
    else if(code===40&&!(currentPlaying&&currentPlaying.vodType))zap(-1);
    else if(code===13){if(playbackFailed&&currentPlaying)play(currentPlaying);else if(digitBuffer){clearTimeout(digitTimer);var dn=+digitBuffer-1;digitBuffer='';if(channels[dn])play(channels[dn])}else togglePause()}
    else if(currentPlaying)showInfo(currentPlaying);
    return;
  }
  if(code===10009||code===27){e.preventDefault();
    if(document.body.classList.contains('playing')){var watched=currentPlaying;stopPlayer();document.body.classList.remove('playing');
      if(watched&&!watched.vodType){var cg=currentGroup();if(cg){var wi=cg.items.indexOf(watched);if(wi>=0)focusIndex=wi}}
      render()}
    else if(screen==='settings'&&focusZone==='diag'){exitDiag()}
    else if(screen==='details'&&focusZone!=='sidebar'){go(detailReturnScreen==='search'?'search':detailItem&&detailItem.vodType==='series'?'series':'movies')}
    else if(focusZone!=='sidebar'){focusZone='sidebar';render()}
    else if(screen!=='home'){screen='home';navIndex=0;render()}
    else confirmAction('الخروج من Nour TV؟',function(){try{tizen.application.getCurrentApplication().exit()}catch(err){}});
    return}
  if(screen==='details'&&focusZone!=='sidebar'){
    var btnCount=continueEntry(detailItem)&&detailItem.vodType!=='series'?4:3;
    if(code===38||code===37){e.preventDefault();focusIndex=(focusIndex+btnCount-1)%btnCount;render()}
    else if(code===40||code===39){e.preventDefault();focusIndex=(focusIndex+1)%btnCount;render()}
    else if(code===13){e.preventDefault();activateDetail()}
    else if(code===10009||code===27){e.preventDefault();go(detailReturnScreen==='search'?'search':detailItem&&detailItem.vodType==='series'?'series':'movies')}
    return;
  }
  if(screen==='recordings'&&focusZone!=='sidebar'){
    var recList=recordings();
    if(code===38||code===40){e.preventDefault();if(recList.length)focusIndex=(focusIndex+(code===38?-1:1)+recList.length)%recList.length;render()}
    else if(code===13){e.preventDefault();playRecording(recList[focusIndex])}
    else if(code===10009||code===27){e.preventDefault();focusZone='sidebar';render()}
    return;
  }
  if(screen==='settings'&&focusZone==='diag'){
    e.preventDefault();
    if(code===38)scrollDiag(-150);
    else if(code===40)scrollDiag(150);
    else if(code===37||code===10009||code===27)exitDiag();
    return;
  }
  if(screen==='settings'&&focusZone!=='sidebar'){
    if(code===38){e.preventDefault();moveSetting(-1)}
    else if(code===40){e.preventDefault();moveSetting(1)}
    else if(code===37){e.preventDefault();var srow=document.querySelectorAll('.setRow')[focusIndex];if(srow&&srow.getAttribute('data-kind')==='select')activateSetting(-1);else{focusZone='sidebar';render()}}
    else if(code===39){e.preventDefault();var srow2=document.querySelectorAll('.setRow')[focusIndex];if(srow2&&srow2.getAttribute('data-kind')==='select')activateSetting(1);else enterDiag()}
    else if(code===13){e.preventDefault();activateSetting()}
    return;
  }
  if(code===38||code===40){
    e.preventDefault();var delta=code===38?-1:1;
    if(focusZone==='sidebar'){navIndex=(navIndex+delta+nav.length)%nav.length}
    else if(screen==='home'&&playlist()){
      if(focusIndex===6||focusIndex===7)focusIndex=delta>0?0:focusIndex;
      else if(focusIndex<6)focusIndex=delta>0?(homeLive.length?10:homeSport.length?20:focusIndex):6;
      else if(focusIndex<20)focusIndex=delta>0?(homeSport.length?20+Math.min(focusIndex-10,homeSport.length-1):focusIndex):Math.min(focusIndex-10,5);
      else focusIndex=delta>0?focusIndex:(homeLive.length?10+Math.min(focusIndex-20,homeLive.length-1):Math.min(focusIndex-20,5));
    }
    else if(focusZone==='groups'&&(screen==='movies'||screen==='series')){if(vodCats.length){vodCatIndex=(vodCatIndex+delta+vodCats.length)%vodCats.length;loadVodItems()}}
    else if(focusZone==='groups'){var prevGroup=groupIndex,prevScreen=screen;groupIndex=(groupIndex+delta+groups.length)%groups.length;focusIndex=0;screen=groupScreen(groups[groupIndex].name);ensureGroupUnlocked(groupIndex,function(){render()},prevGroup,prevScreen);return}
    else if(focusZone==='channels'){var len=(screen==='movies'||screen==='series')?vodItems.length:(currentGroup()?currentGroup().items.length:0);if(len){focusIndex=Math.max(0,Math.min(len-1,focusIndex+delta));status((focusIndex+1)+'/'+len)}}
    else if(screen==='guide'){var gl=channels.filter(function(c){return !channelLocked(c)&&(showHidden||!isHiddenChannel(c))}).length;if(gl)focusIndex=Math.max(0,Math.min(gl-1,focusIndex+delta))}
    else if(screen==='search'){var rl=document.querySelectorAll('#results .row').length;focusIndex=Math.max(0,Math.min(rl,focusIndex+delta))}
    render();return;
  }
  if(code===37){
    e.preventDefault();
    if(focusZone==='channels')focusZone='groups';
    else if(focusZone==='groups')focusZone='sidebar';
    else if(screen==='guide'&&focusZone==='main'){guideOffset=Math.max(-24,guideOffset-1);toast(guideOffset===0?'دلوقتي':'الدليل '+(guideOffset>0?'+':'')+guideOffset+' ساعة')}
    else if(focusZone==='main'&&screen==='home'&&playlist()&&focusIndex===7)focusIndex=6;
    else if(focusZone==='main'&&screen==='home'&&playlist()&&((focusIndex>0&&focusIndex<6)||(focusIndex>10&&focusIndex<10+homeLive.length)||(focusIndex>20&&focusIndex<20+homeSport.length)))focusIndex--;
    else if(focusZone==='main')focusZone='sidebar';
    render();return;
  }
  if(code===39){
    e.preventDefault();
    if(focusZone==='sidebar'){focusZone=(screen==='live'||screen==='favorites'||screen==='sport'||screen==='kids'||screen==='news'||screen==='movies'||screen==='series')?'groups':'main';if(screen==='settings')setTimeout(focusSetting,50)}
    else if(focusZone==='groups')focusZone='channels';
    else if(screen==='guide'&&focusZone==='main'){guideOffset=Math.min(48,guideOffset+1);toast(guideOffset===0?'دلوقتي':'الدليل +'+guideOffset+' ساعة')}
    else if(focusZone==='main'&&screen==='home'&&playlist()&&focusIndex===6)focusIndex=7;
    else if(focusZone==='main'&&screen==='home'&&playlist()&&(focusIndex<5||(focusIndex>=10&&focusIndex<9+homeLive.length)||(focusIndex>=20&&focusIndex<19+homeSport.length)))focusIndex++;
    render();return;
  }
  if(code===13){
    e.preventDefault();
    if(focusZone==='sidebar')go(nav[navIndex][0]);
    else if(!playlist())go('settings');
    else if(focusZone==='groups'){focusZone='channels';focusIndex=0;render()}
    else if(focusedChannel()&&(focusedChannel().vodType==='movie'||focusedChannel().vodType==='series'))openDetails(focusedChannel());
    else if(screen==='home'&&focusIndex===6)go('search');
    else if(screen==='home'&&focusIndex===7)openQr();
    else if(screen==='home'&&focusIndex>=10){var hc=focusedChannel();if(hc)play(hc)}
    else if(screen==='home')openTile(['live','sport','kids','news','guide','favorites'][focusIndex]);
    else if(screen==='search'&&focusIndex===0){var q=$('q');if(q)q.focus()}
    else{var c=focusedChannel();if(c)play(c)}
  }
}
document.addEventListener('keydown',onRemoteKey,true);document.body.setAttribute('tabindex','0');document.body.focus();
function registerRemoteKeys(){if(window.NourRemote)NourRemote.register()}
registerRemoteKeys();window.addEventListener('load',registerRemoteKeys);
var refreshTimer=0;function scheduleRefresh(){clearInterval(refreshTimer);refreshTimer=0;if(settings.refreshMinutes>0)refreshTimer=setInterval(function(){if(!document.body.classList.contains('playing'))loadPlaylist(true)},Math.max(1,settings.refreshMinutes)*60000)}scheduleRefresh();
setInterval(function(){checkReminders();checkRecordings()},30000);checkReminders();checkRecordings();
startDeviceIdentity();setTimeout(checkActivationServer,3000);setTimeout(checkActivationServer,20000);setTimeout(checkActivationServer,60000);setTimeout(checkForUpdate,5000);setTimeout(countInstallOnce,8000);setInterval(checkForUpdate,6*3600000);setInterval(checkActivationServer,600000);
buildGroups();
function showActivationLock(after){
  unlocked=false;
  showLock(function(){
    activated=true;save('activated',true);toast('تم تفعيل Nour TV');
    if(after)after();
  },'ACTIVATION','انتهت فترة الاستخدام','نزّل النسخة الجديدة وفعّل البرنامج بكود التفعيل'+(activationDeviceId()?' · رقم الجهاز: '+activationDeviceId():''));
}
setInterval(function(){
  if(activationExpired()&&$('lock').classList.contains('hidden')){
    if(document.body.classList.contains('playing'))stopPlayer();
    document.body.classList.remove('playing');
    showActivationLock(function(){render()});
  }
},60000);
if(activationExpired())showActivationLock(function(){loadPlaylist(false);render()});
else if(settings.lockPin&&!unlocked)showLock(function(){loadPlaylist(false)});else loadPlaylist(false);
render();
