'use strict';
var APP_VERSION='1.13.11';
/* Nour TV - original IPTV player for Samsung Tizen and browsers. */
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function load(k,d){try{var v=localStorage.getItem('nourtv.'+k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){try{localStorage.setItem('nourtv.'+k,JSON.stringify(v))}catch(e){}}
var settings=Object.assign({preset:'balanced',bufferSeconds:4,resumeBufferSeconds:6,retries:3,zapDelayMs:350,stallSeconds:8,failover:'alternative',displayMode:'smart',uhdMode:'auto',startScreen:'home',infobarSeconds:6,autoCategories:'on',lockPin:'',refreshMinutes:0,guideRefreshHours:12,guideHours:24,showAdult:'off'},load('settings',{}));
var ACTIVATION_SERVER_URL='https://nourtv-activation.amedeo2072.workers.dev';
var TRIAL_DAYS=30;
var activationStart=load('activationStart',0);
if(!activationStart){activationStart=Date.now();save('activationStart',activationStart)}
var activated=load('activated',false)===true;
function activationNow(){
  var last=load('activationLastSeen',0),now=Math.max(Date.now(),last||0);
  if(now!==last)save('activationLastSeen',now);
  return now;
}
function activationExpiry(){return activationStart+TRIAL_DAYS*86400000}
function activationDaysLeft(){return Math.max(0,Math.ceil((activationExpiry()-activationNow())/86400000))}
function activationExpired(){return !activated&&activationNow()>=activationExpiry()}
function activationDeviceId(){
  var id=tvDeviceId();
  if(id)return id;
  id=load('installId','');
  if(!id){id='install-'+Date.now()+'-'+Math.random().toString(36).slice(2);save('installId',id)}
  return id;
}
async function activationServerPost(path,body){
  var r=await fetch(ACTIVATION_SERVER_URL+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  var data=await r.json().catch(function(){return{}});
  if(!r.ok){var err=new Error(data.error||'activation server error');err.status=r.status;throw err}
  return data;
}
async function checkActivationServer(){
  if(!ACTIVATION_SERVER_URL)return;
  try{
    var st=await activationServerPost('/status',{deviceId:activationDeviceId()});
    if(st.activated){activated=true;save('activated',true)}
    else if(st.trialExpiry){activationStart=st.trialExpiry-TRIAL_DAYS*86400000;save('activationStart',activationStart);activated=false;save('activated',false)}
    if(activationExpired()&&$('lock').classList.contains('hidden'))showActivationLock(function(){render()});
  }catch(e){}
}
var UPDATE_URL='https://bright-wolf-83.litepage.site',latestVersion='';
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
    latestVersion=m[1];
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

function tvDeviceId(){
  try{if(window.webapis&&webapis.productinfo&&webapis.productinfo.getDuid){var duid=webapis.productinfo.getDuid();if(duid)return String(duid)}}catch(e){}
  try{if(window.webapis&&webapis.network&&webapis.network.getMac){var mac=webapis.network.getMac();if(mac)return String(mac)}}catch(e){}
  return '';
}
var playlists=load('playlists',[]),activeId=load('activePlaylist',''),channels=[],groups=[],epg={},epgByName={},screen='home',focusIndex=0,groupIndex=0,current=-1,lastChannelKey='',showHidden=false,digitBuffer='',digitTimer=0,zapTimer=0,retryCount=0,stallTimer=0,lastProgress=0,menuItems=[],menuIndex=0,pinTyped='',unlocked=!settings.lockPin,settingsUnlocked=false,playGeneration=0,isPaused=false,failoverCount=0,startedLastChannel=false;
var profiles=load('profiles',[{id:'default',name:'Ahmed'}]),activeProfile=load('activeProfile','default');
if(!profiles.some(function(x){return x.id===activeProfile}))activeProfile='default';
function profileKey(base){return activeProfile==='default'?base:base+'.'+activeProfile}
function playlist(){for(var i=0;i<playlists.length;i++)if(playlists[i].id===activeId)return playlists[i];return playlists[0]||null}
function storeKey(suffix){var p=playlist();return suffix+'.'+(p?p.id:'none')+(activeProfile==='default'?'':'.'+activeProfile)}
function favorites(){return new Set(load(storeKey('favorites'),[]))}
function hiddenSet(){return new Set(load(storeKey('hidden'),[]))}
function channelKey(c){return c.key||(c.key=c.name+'|'+c.group+'|'+(c.streamId||c.url||c.id||''))}
function legacyChannelKey(c){return c.name+'|'+c.group}
function customGroups(){return load(storeKey('customGroups'),[])}
function lockedGroups(){return load(storeKey('lockedGroups'),[])}
var unlockedGroups={},lockCancel=null;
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
async function parseGuideAsync(text){return await runWorker('js/epg-worker.js',{text:text,guideHours:settings.guideHours},30000)}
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
function sortChannels(){
  channels=channels.map(function(c,i){return{c:c,i:i}}).sort(function(a,b){
    var pa=groupPriority(a.c.group+' '+a.c.name),pb=groupPriority(b.c.group+' '+b.c.name);
    if(pa!==pb)return pa-pb;
    var ga=String(a.c.group||''),gb=String(b.c.group||'');
    if(ga!==gb)return ga<gb?-1:1;
    return a.i-b.i;
  }).map(function(x,i){x.c.index=i;return x.c});
}
function buildGroups(){
  var map={},hid=hiddenSet(),byKey={},all=[],sport=[],kids=[],news=[];
  channels.forEach(function(c){
    byKey[channelKey(c)]=c;var legacy=legacyChannelKey(c);if(!byKey[legacy])byKey[legacy]=c;
    if(!showHidden&&hid.has(channelKey(c)))return;
    all.push(c);
    var g=settings.autoCategories==='on'&&(!c.group||c.group==='All channels')?categoryOf(c.name):c.group;
    (map[g]=map[g]||[]).push(c);
    if(isSportChannel(c))sport.push(c);
    if(/kids|cartoon|disney|nick|أطفال|اطفال/i.test(c.group+' '+c.name))kids.push(c);
    if(/news|أخبار|اخبار|bbc|cnn|sky news|aljazeera|الجزيرة|العربية/i.test(c.group+' '+c.name))news.push(c);
  });
  var favItems=load(storeKey('favorites'),[]).map(function(k){return byKey[k]}).filter(function(c){return c&&(showHidden||!hid.has(channelKey(c)))});
  groups=[{name:'Favorites',items:favItems},{name:'All channels',items:all},{name:'Sport',items:sport},{name:'Kids',items:kids},{name:'News',items:news}];
  customGroups().forEach(function(cg){groups.push({name:'★ '+cg.name,customName:cg.name,items:(cg.keys||[]).map(function(k){return byKey[k]}).filter(function(c){return c&&(showHidden||!hid.has(channelKey(c)))})})});
  Object.keys(map).sort().forEach(function(g){
    if(/^(sport|kids|news)$/i.test(g))return;
    groups.push({name:g,items:map[g]});
  });
}
function groupScreen(name){
  if(name==='Favorites')return'favorites';
  if(name==='Sport')return'sport';
  if(name==='Kids')return'kids';
  if(name==='News')return'news';
  return'live';
}
async function fetchText(url,timeoutMs){
  var controller=window.AbortController?new AbortController():null;
  var timer=controller?setTimeout(function(){controller.abort()},timeoutMs||30000):0;
  try{
    var r=await fetch(url,controller?{signal:controller.signal}:undefined);if(!r.ok)throw new Error('HTTP '+r.status);
    if(/\.gz($|\?)/i.test(url)){
      if(window.DecompressionStream&&r.body&&r.body.pipeThrough){
        var stream=r.body.pipeThrough(new DecompressionStream('gzip'));return await new Response(stream).text();
      }
      if(window.pako&&pako.inflate){
        var buf=await r.arrayBuffer();
        return pako.inflate(new Uint8Array(buf),{to:'string'});
      }
      throw new Error('Gzip guide is not supported on this TV');
    }
    return await r.text();
  }finally{clearTimeout(timer)}
}

function isAdult(c){return /adult|xxx|\+18|18\+|porn|erotic|للكبار|اباحي|إباحي/i.test((c.group||'')+' '+(c.name||''))}
function xtreamInfo(url){
  var m=String(url||'').match(/^(https?:\/\/[^\/]+)\/get\.php\?(.+)$/i);if(!m)return null;
  var q={};m[2].split('&').forEach(function(kv){var i=kv.indexOf('=');if(i>0)q[kv.slice(0,i)]=decodeURIComponent(kv.slice(i+1))});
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
    speedResult=mbps.toFixed(1)+' Mbps';status('سرعة الاتصال بالسيرفر: '+speedResult);toast('سرعة السيرفر '+speedResult);
  }catch(e){
    speedResult='تعذر القياس';status('تعذر قياس السرعة من القناة دي');toast('تعذر قياس السرعة');
  }finally{clearTimeout(timer);if(screen==='settings')renderSettings()}
}
async function loadXtreamLive(info){
  var base=info.host+'/player_api.php?username='+encodeURIComponent(info.user)+'&password='+encodeURIComponent(info.pass);
  status('Loading live channels...');
  var results=await Promise.all([
    fetchText(base,30000).then(function(t){return JSON.parse(t)}).catch(function(){return null}),
    fetchText(base+'&action=get_live_categories',30000).then(function(t){return JSON.parse(t)}).catch(function(){return []}),
    fetchText(base+'&action=get_live_streams',60000).then(function(t){return JSON.parse(t)})
  ]);
  var accountInfo=results[0];
  if(accountInfo&&accountInfo.user_info){serverInfo=accountInfo.user_info;checkServerExpiry()}
  var cats={};
  (Array.isArray(results[1])?results[1]:[]).forEach(function(c){cats[c.category_id]=c.category_name});
  var streams=results[2];
  if(!Array.isArray(streams)||!streams.length)throw new Error('No live channels');
  var out=[];
  for(var i=0;i<streams.length&&out.length<20000;i++){
    var st=streams[i],name=st.name||'Channel',group=cats[st.category_id]||'Live TV';
    if(settings.showAdult!=='on'&&isAdult({name:name,group:group}))continue;
    out.push({name:name,logo:st.stream_icon||'',id:st.epg_channel_id||'',group:group,index:out.length,streamId:st.stream_id,archive:+st.tv_archive===1,archiveDays:+st.tv_archive_duration||0,key:name+'|'+group,
      url:info.host+'/live/'+encodeURIComponent(info.user)+'/'+encodeURIComponent(info.pass)+'/'+st.stream_id+'.ts'});
  }
  return out;
}
function cacheChannels(){
  try{
    var compact={at:Date.now(),adult:settings.showAdult,items:channels.map(function(c){return[c.name,c.logo||'',c.id||'',c.group,c.url,c.streamId||'',c.archive?1:0,c.archiveDays||0]})};
    var text=JSON.stringify(compact);
    if(text.length<4500000)localStorage.setItem('nourtv.'+storeKey('cache'),text);
  }catch(e){}
}
function cachedChannels(){
  var cached=load(storeKey('cache'),null);
  if(!cached||Date.now()-cached.at>=6*3600*1000||(cached.adult&&cached.adult!==settings.showAdult))return null;
  cachedChannels.age=Date.now()-cached.at;
  if(Array.isArray(cached.items))return cached.items.map(function(a,i){return{name:a[0],logo:a[1],id:a[2],group:a[3],url:a[4],streamId:a[5],archive:!!a[6],archiveDays:a[7]||0,index:i,key:a[0]+'|'+a[3]}});
  if(Array.isArray(cached.channels))return cached.channels;
  return null;
}
var playlistLoading=false;
async function loadPlaylist(force){
  if(playlistLoading)return;playlistLoading=true;
  try{await loadPlaylistInner(force)}finally{playlistLoading=false}
}
var playlistRefreshScheduled=false;
async function loadPlaylistInner(force){
  var p=playlist();if(!p){channels=[];buildGroups();render();return}
  status('Loading playlist...');
  try{
    var fromCache=false;
    if(!force){
      var cached=cachedChannels();
      if(cached&&cached.length){channels=cached;fromCache=true;status(channels.length+' channels')}
    }
    if(!fromCache){
      var xi=xtreamInfo(p.url),loaded=false;
      if(xi){try{channels=await loadXtreamLive(xi);loaded=true}catch(e){status('Loading playlist...')}}
      if(!loaded){
        var parsed=await parseM3UAsync(await fetchText(p.url,60000));channels=parsed.channels;
        if(settings.showAdult!=='on')channels=channels.filter(function(c){return !isAdult(c)});
        channels.forEach(function(c,i){c.index=i;c.key=c.name+'|'+c.group});
        if(!p.epgUrl&&parsed.epgUrl)p.epgUrl=parsed.epgUrl;
      }
      save('playlists',playlists);cacheChannels();status(channels.length+' channels')
    }
    buildGroups();render();
    setTimeout(function(){loadGuide(force)},fromCache?2500:1200);
    if(fromCache&&cachedChannels.age>3600000&&!playlistRefreshScheduled){
      playlistRefreshScheduled=true;
      setTimeout(function(){playlistRefreshScheduled=false;if(!document.body.classList.contains('playing'))loadPlaylist(true)},4000);
    }
    if(settings.startScreen==='last'&&!startedLastChannel){startedLastChannel=true;var last=load(storeKey('last'),'');var c=channels.filter(function(x){return channelKey(x)===last})[0];if(c)play(c)}
  }catch(e){status('Playlist error');toast('Could not load playlist: '+e.message);render()}
}
function xmltvDate(s){var m=String(s||'').match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);if(!m)return 0;var d=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);if(m[7]){var sign=m[7][0]==='+'?1:-1;d-=sign*((+m[7].slice(1,3))*60+(+m[7].slice(3)))*60000}return d}
async function loadGuide(force){
  var p=playlist();if(!p||!p.epgUrl)return;
  var cached=load(storeKey('epgCache'),null);
  if(cached&&!force&&Date.now()-cached.at<settings.guideRefreshHours*3600*1000){epg=cached.epg||{};if(cached.names)Object.keys(cached.names).forEach(function(id){if(epg[id])epg['name:'+cached.names[id].toLowerCase()]=epg[id]});indexEpg();render();return}
  try{status('Loading TV guide...');
    var text=await fetchText(p.epgUrl,60000),out;if(text.length>25000000){status(channels.length+' channels (guide too large)');return}
    try{out=await parseGuideAsync(text)}catch(workerError){
      var doc=new DOMParser().parseFromString(text,'text/xml'),names={},now=Date.now(),until=now+settings.guideHours*3600*1000;out={};
      Array.prototype.forEach.call(doc.querySelectorAll('channel'),function(ch){var dn=ch.querySelector('display-name');names[ch.getAttribute('id')]=dn?dn.textContent.trim():ch.getAttribute('id')});
      Array.prototype.forEach.call(doc.querySelectorAll('programme'),function(pr){var start=xmltvDate(pr.getAttribute('start')),stop=xmltvDate(pr.getAttribute('stop'));if(stop<now-48*3600000||start>until)return;var id=pr.getAttribute('channel'),title=pr.querySelector('title');var item={start:start,stop:stop,title:title?title.textContent.trim():''};(out[id]=out[id]||[]).push(item);var nm=names[id];if(nm)(out['name:'+nm.toLowerCase()]=out['name:'+nm.toLowerCase()]||[]).push(item)});
    }
    epg=out;var idOnly={},namesOnly={};Object.keys(out).forEach(function(k){if(k.indexOf('name:')!==0)idOnly[k]=out[k]});channels.forEach(function(c){if(c.id)namesOnly[c.id]=c.name});var total=0;Object.keys(idOnly).forEach(function(k){total+=idOnly[k].length});if(total<=20000)save(storeKey('epgCache'),{at:Date.now(),epg:idOnly,names:namesOnly});indexEpg();status(channels.length+' channels');render();
  }catch(e){status('Guide unavailable: '+e.message)}
}
function indexEpg(){epgByName={};Object.keys(epg).forEach(function(k){epg[k].sort(function(a,b){return a.start-b.start});if(k.indexOf('name:')===0)epgByName[k.slice(5)]=epg[k]})}
function programmes(c){return epg[c.id]||epgByName[c.name.toLowerCase()]||[]}
function nowNext(c){var now=Date.now(),list=programmes(c),cur=null,next=null;for(var i=0;i<list.length;i++){if(list[i].start<=now&&list[i].stop>now)cur=list[i];else if(list[i].start>now){next=list[i];break}}return{now:cur,next:next}}
function fmt(t){return new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}

var navIndex=0,focusZone='sidebar',searchResults=[],searchQuery='',qrTopic='',qrCode='',qrTimer=0,qrDeadline=0,qrMode='server',qrParts={},qrPartTotal=0,currentPlaying=null,lastFailure='',lastStreamInfo='',speedResult='',expiryAlertedFor='',lastPlaybackSeconds=0,lastPlaybackDuration=0,lastPositionSave=0,vodIndex=null,vodIndexPromise=null,detailItem=null,detailData=null,detailReturnScreen='movies',livePausedAt=0,livePausedChannel=null,homeSport=[],homeLive=[];
var nav=[['home','Home','■'],['live','Live TV','▶'],['sport','Sport','●'],['movies','Movies','▣'],['series','Series','▤'],['guide','TV Guide','▦'],['favorites','Favorites','♥'],['recordings','Recordings','●'],['settings','Settings','✳']];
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
var virtualCache={};
function isSportChannel(c){return /sport|رياض|football|soccer|tennis|racing|bein|alkass|al-kass|ssc|dazn|eurosport|premier|laliga|serie a|bundesliga|champions/i.test(c.group+' '+c.name)}
function virtualGroup(name,test){
  var key=name+':'+channels.length;
  if(!virtualCache[key])virtualCache={}; 
  if(!virtualCache[key])virtualCache[key]={name:name,items:channels.filter(test)};
  return virtualCache[key];
}
function currentGroup(){
  var named={favorites:'Favorites',sport:'Sport',kids:'Kids',news:'News'}[screen];
  if(named){var i=groupByName(named);if(i>=0)return groups[i]}
  return groups[groupIndex]||groups[1]||{name:'Channels',items:[]};
}
function go(s){if(s!=='qr')stopQr();if(s==='settings'&&settings.lockPin&&!settingsUnlocked){unlocked=false;lockCancel=function(){render()};showLock(function(){settingsUnlocked=true;lockCancel=null;go('settings')});return}screen=s;focusIndex=0;
  if(s==='live')groupIndex=1;
  else if(s==='favorites')groupIndex=0;
  else if(s==='sport'||s==='kids'||s==='news'){var si=groupByName(s.charAt(0).toUpperCase()+s.slice(1));groupIndex=si>=0?si:1}
focusZone=(s==='live'||s==='favorites'||s==='sport'||s==='kids'||s==='news')?'channels':(s==='movies'||s==='series')?'groups':'main';if(s==='movies'||s==='series')loadVodCategories(s);for(var i=0;i<nav.length;i++)if(nav[i][0]===s)navIndex=i;if(document.body.classList.contains('playing'))stopPlayer();document.body.classList.remove('playing');render();if(s==='settings')setTimeout(focusSetting,50)}
function card(c,i){var nn=nowNext(c);return '<div class="card '+(i===focusIndex?'focus':'')+'" data-ch="'+c.index+'">'+(c.logo?'<img src="'+esc(c.logo)+'" onerror="this.style.display=\'none\'">':'')+'<b>'+esc(c.name)+'</b><div class="small">'+esc(nn.now?nn.now.title:c.group)+'</div></div>'}
function bindCards(){Array.prototype.forEach.call(document.querySelectorAll('[data-ch]'),function(e){e.onclick=function(){play(channels[+e.getAttribute('data-ch')])}})}
function render(){
  renderNav();var m=$('main');
  if(screen==='qr'){
    var qrUrl='https://bold-dog-47.litepage.site/'+(qrMode==='server'?'':'?mode='+qrMode);var pairCode=qrCode;var pairShown=pairCode.replace(/(.{4})(.{4})(.{4})/,'$1-$2-$3');
    var qrTitle=qrMode==='backup'?'نسخة احتياطية على الهاتف':qrMode==='restore'?'استعادة نسخة احتياطية':'إضافة سيرفر من الهاتف';
    var qrBody=qrMode==='backup'?'<ol><li>امسح الكود بكاميرا الهاتف</li><li>نزّل ملف النسخة الاحتياطية واحفظه في مكان خاص</li></ol><p>النسخة فيها بيانات السيرفرات، ما تشاركش الكود أو الملف مع حد.</p>':
      qrMode==='restore'?'<ol><li>امسح الكود بكاميرا الهاتف</li><li>اختار ملف النسخة الاحتياطية أو الصق نصها</li><li>دوس إرسال الاستعادة إلى التلفزيون</li></ol>':
      '<ol><li>امسح الكود بكاميرا الهاتف</li><li>املأ خانات السيرفر واسم المستخدم وكلمة المرور</li></ol><p>أو الصق رابط M3U كامل في خانة السيرفر وسيب الباقي فاضي.</p><p>وبعدين دوس «إرسال إلى التلفزيون»، والتلفزيون هيضيف السيرفر لوحده.</p>';
    m.innerHTML='<div class="qrLayout"><div class="qrCard"><img class="qrImg" src="https://api.qrserver.com/v1/create-qr-code/?size=520x520&margin=16&data='+encodeURIComponent(qrUrl)+'" alt="QR"></div>'+
    '<div class="qrText"><h1>'+qrTitle+'</h1>'+qrBody+
    '<p class="small" id="qrStatus">في انتظار الهاتف...</p><p class="small">اكتب كود الربط ده في الهاتف:</p><h1>'+esc(pairShown)+'</h1></div></div>';
    return;
  }
  if(!playlist()&&screen!=='settings'){m.innerHTML='<div class="welcome"><div class="welcomeIcon">▶</div><h1>Welcome</h1><p>Add an M3U playlist link in Settings to start watching.</p><button id="openSettingsBtn" class="'+(focusZone!=='sidebar'?'btnFocus':'')+'" >Open Settings</button><div class="welcomeHint">Press ENTER or the blue D key</div></div>';var b=$('openSettingsBtn');if(b)b.onclick=function(){go('settings')};return}
  if(screen==='home'){
    var fav=groups[0]?groups[0].items:[],allGroup=groups[1]?groups[1].items:channels;
    var sportGroup=groups[groupByName('Sport')],kidsGroup=groups[groupByName('Kids')],newsGroup=groups[groupByName('News')];
    var live=(fav.length?fav:allGroup).slice(0,6),sport=(sportGroup?sportGroup.items:[]).slice(0,6);
    homeLive=live;homeSport=sport;
    var heroC=live[0],heroNN=heroC?nowNext(heroC):null;
    var heroTitle=heroNN&&heroNN.now?heroNN.now.title:(channels.length?'Live TV has all your channels.':'Loading the programme guide');
    var heroSub=heroC?heroC.name+' · '+channels.length+' channels':'Live TV has all your channels.';
    function homeCards(list,empty,base){return list.length?'<div class="cards">'+list.map(function(c,ci){var nn=nowNext(c);return '<div class="card '+(focusZone==='main'&&focusIndex===base+ci?'focus':'')+'" data-ch="'+c.index+'">'+(c.logo?'<img src="'+esc(c.logo)+'" onerror="this.style.display=\'none\'">':'<div class="cardPlay">▶</div>')+'<b>'+esc(c.name)+'</b><div class="small">'+esc(nn.now?nn.now.title:c.group)+'</div></div>'}).join('')+'</div>':'<p class="small">'+empty+'</p>'}
    m.innerHTML='<div class="homePills"><div class="searchPill '+(focusZone==='main'&&focusIndex===6?'focus':'')+'" id="homeSearch">⌕&nbsp; Search channels and programmes</div><div class="searchPill qrPill '+(focusZone==='main'&&focusIndex===7?'focus':'')+'" id="homeQr">▦&nbsp; إضافة سيرفر بالتليفون (QR)</div></div>'+
    '<div class="tiles">'+[['live','Live TV','▭',allGroup.length],['sport','Sport','⚽',sportGroup?sportGroup.items.length:0],['kids','Kids','☺',kidsGroup?kidsGroup.items.length:0],['news','News','▤',newsGroup?newsGroup.items.length:0],['guide','TV Guide','▦',''],['favorites','Favorites','♥',fav.length]].map(function(t,i){return '<div class="tile tile'+i+' '+(focusZone==='main'&&i===focusIndex?'focus':'')+'" data-tile="'+t[0]+'"><span>'+t[2]+'</span><label>'+t[1]+(t[3]!==''?' · '+t[3]:'')+'</label></div>'}).join('')+'</div>'+
    '<h2>Live now</h2>'+homeCards(live,'Loading the programme guide',10)+
    '<h2>Sport today</h2>'+homeCards(sport,'Loading the programme guide',20);
    Array.prototype.forEach.call(document.querySelectorAll('[data-tile]'),function(e){e.onclick=function(){openTile(e.getAttribute('data-tile'))}});
    var hs=$('homeSearch');if(hs)hs.onclick=function(){go('search')};var hq=$('homeQr');if(hq)hq.onclick=openQr;bindCards();
  }else if(screen==='live'||screen==='favorites'||screen==='sport'||screen==='kids'||screen==='news'){
    var g=currentGroup();var gi=groups.indexOf(g);if(gi>=0)groupIndex=gi;
    var start=Math.max(0,Math.min(focusIndex-4,Math.max(0,g.items.length-10))),view=g.items.slice(start,start+10);
    var gStart=Math.max(0,Math.min(groupIndex-5,Math.max(0,groups.length-12)));m.innerHTML='<div class="pageHead"><h1>'+esc(g.name)+'</h1><span>'+g.items.length+' قناة</span></div><div class="layout"><div class="list groupsList">'+groups.slice(gStart,gStart+12).map(function(x,j){var i=gStart+j;return '<div class="row '+(i===groupIndex?'active':'')+(focusZone==='groups'&&i===groupIndex?' focus':'')+'" data-group="'+i+'">'+esc(x.name)+' <span class="count">'+x.items.length+'</span></div>'}).join('')+'</div><div class="list channelsList">'+(view.length?view.map(function(c,i){var nn=nowNext(c);return '<div class="row '+((focusZone==='channels'&&(start+i)===focusIndex)?'focus':'')+'" data-ch="'+c.index+'">'+(c.logo?'<img src="'+esc(c.logo)+'" onerror="this.style.display=\'none\'">':'<span class="chNum">'+(c.index+1)+'</span>')+'<span class="chName">'+esc(c.name)+'</span> <span class="small">'+esc(nn.now?nn.now.title:'')+'</span></div>'}).join(''):'<p class="small">لا توجد قنوات هنا بعد.</p>')+'</div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-group]'),function(e){e.onclick=function(){var gi=+e.getAttribute('data-group');ensureGroupUnlocked(gi,function(){groupIndex=gi;focusIndex=0;screen=groupScreen(groups[gi].name);focusZone='channels';render()},groupIndex)}});bindCards();
  }else if(screen==='movies'||screen==='series'){
    var vStart=Math.max(0,Math.min(focusIndex-4,Math.max(0,vodItems.length-10))),vView=vodItems.slice(vStart,vStart+10);
    var vcStart=Math.max(0,Math.min(vodCatIndex-5,Math.max(0,vodCats.length-12)));
    m.innerHTML='<div class="pageHead"><h1>'+(screen==='movies'?'Movies':'Series')+'</h1><span>'+vodItems.length+' عنوان</span></div><div class="layout"><div class="list groupsList">'+
    (vodCats.length?vodCats.slice(vcStart,vcStart+12).map(function(c,j){var i=vcStart+j;return '<div class="row '+(i===vodCatIndex?'active':'')+(focusZone==='groups'&&i===vodCatIndex?' focus':'')+'" data-vodcat="'+i+'">'+esc(c.category_name)+'</div>'}).join(''):'<p class="small">لا توجد فئات. الأفلام والمسلسلات تحتاج سيرفر Xtream مضاف بالـQR.</p>')+
    '</div><div class="list channelsList">'+(vView.length?vView.map(function(c,i){var cont=continueEntry(c);return '<div class="row '+((focusZone==='channels'&&(vStart+i)===focusIndex)?'focus':'')+'" data-vod="'+(vStart+i)+'">'+(c.logo?'<img src="'+esc(c.logo)+'" onerror="this.style.display=\'none\'">':'<span class="chNum">'+(vStart+i+1)+'</span>')+'<span class="chName">'+esc(c.name)+'</span>'+(isVodFavorite(c)?' <span class="small">♥</span>':'')+(cont?' <span class="small">أكمل من '+formatClock(cont.seconds)+'</span>':'')+'</div>'}).join(''):'<p class="small">اختر فئة من الشمال.</p>')+'</div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-vodcat]'),function(e){e.onclick=function(){vodCatIndex=+e.getAttribute('data-vodcat');loadVodItems()}});
    Array.prototype.forEach.call(document.querySelectorAll('[data-vod]'),function(e){e.onclick=function(){var it=vodItems[+e.getAttribute('data-vod')];if(it&&(it.vodType==='movie'||it.vodType==='series'))openDetails(it);else if(it)play(it)}});
  }else if(screen==='details'&&detailItem){
    var info=detailData||{},poster=info.movie_image||info.cover||info.cover_big||detailItem.logo||'';
    var meta=[info.releaseDate||info.releasedate||info.year,info.genre,info.rating?('★ '+info.rating):'',info.duration||info.episode_run_time].filter(Boolean).join(' · ');
    var plot=info.plot||info.description||'';
    var people=[info.cast?('الممثلون: '+info.cast):'',info.director?('المخرج: '+info.director):''].filter(Boolean).join('<br>');
    m.innerHTML='<div class="detailsLayout"><div class="detailsPoster">'+(poster?'<img src="'+esc(poster)+'" onerror="this.style.display=\'none\'">':'<div class="cardPlay">▣</div>')+'</div><div class="detailsBody"><h1>'+esc(detailItem.name)+'</h1>'+
    (meta?'<p class="detailsMeta">'+esc(meta)+'</p>':'')+(plot?'<p class="detailsPlot">'+esc(plot)+'</p>':'<p class="detailsPlot">جاري تحميل التفاصيل...</p>')+(people?'<p class="small">'+people+'</p>':'')+
    '<div class="detailsButtons"><button data-detail="0" class="'+(focusIndex===0?'btnFocus':'')+'">'+(detailItem.vodType==='series'?'عرض الحلقات':'تشغيل')+'</button><button data-detail="1" class="'+(focusIndex===1?'btnFocus':'')+'">'+(isVodFavorite(detailItem)?'إزالة من المفضلة':'إضافة للمفضلة')+'</button><button data-detail="2" class="'+(focusIndex===2?'btnFocus':'')+'">رجوع</button></div></div></div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-detail]'),function(e){e.onclick=function(){focusIndex=+e.getAttribute('data-detail');activateDetail()}});
  }else if(screen==='recordings'){
    var recs=recordings();
    m.innerHTML='<div class="pageHead"><h1>Recordings</h1><span>'+recs.length+' تسجيل</span></div><div class="list">'+
    (recs.length?recs.map(function(r,i){var ready=Date.now()>=r.stop&&r.archive;return '<div class="row '+(focusZone==='main'&&i===focusIndex?'focus':'')+'" data-rec="'+i+'"><span class="chName">'+esc(r.title)+'</span> <span class="small">'+esc(r.channelName)+' · '+new Date(r.start).toLocaleString()+' · '+(ready?'جاهز':Date.now()<r.stop?'بيتسجل / مجدول':'غير متاح من السيرفر')+'</span></div>'}).join(''):'<p class="small">لا توجد تسجيلات. افتح قائمة قناة فيها أرشيف واختار تسجيل البرنامج.</p>')+'</div>';
    Array.prototype.forEach.call(document.querySelectorAll('[data-rec]'),function(e){e.onclick=function(){focusIndex=+e.getAttribute('data-rec');playRecording(recordings()[focusIndex])}});
  }else if(screen==='guide'){
    var now=Date.now(),winStart=Math.floor(now/1800000)*1800000-1800000,winEnd=winStart+7200000;
    var times='';for(var ti=0;ti<5;ti++){var tt=winStart+ti*1800000;times+='<span style="left:'+(ti*25)+'%">'+fmt(tt)+'</span>'}
    var hasGuide=Object.keys(epg).length>0;
    var gStart2=Math.max(0,Math.min(focusIndex-4,Math.max(0,channels.length-9)));var rows=channels.slice(gStart2,gStart2+9).map(function(c,ci){ci=ci+gStart2;
      var blocks=programmes(c).filter(function(pr){return pr.stop>winStart&&pr.start<winEnd}).map(function(pr){
        var left=Math.max(0,(pr.start-winStart)/(winEnd-winStart)*100),width=Math.min(100-left,(pr.stop-pr.start)/(winEnd-winStart)*100);
        return '<div class="gBlock" style="left:'+left+'%;width:'+width+'%">'+esc(pr.title)+'</div>'}).join('');
      return '<div class="gRow '+(focusZone==='main'&&ci===focusIndex?'focus':'')+'" data-ch="'+c.index+'"><div class="gName">'+esc(c.name)+'</div><div class="gTrack">'+blocks+'</div></div>'}).join('');
    m.innerHTML='<div class="guideHead"><span>'+new Date().toLocaleDateString([],{weekday:'long',day:'numeric',month:'short'})+'</span><div class="gTimes">'+times+'</div></div>'+
    (hasGuide?'<div class="gGrid"><div class="nowLine" style="left:calc(300px + (100% - 300px) * '+((now-winStart)/(winEnd-winStart))+')"></div>'+rows+'</div>':'<div class="guideEmpty">The programme guide is not loaded yet</div><div class="gGrid emptyGrid"><div class="nowLine" style="left:calc(300px + (100% - 300px) * '+((now-winStart)/(winEnd-winStart))+')"></div></div>');
    bindCards();
  }else if(screen==='search'){
    m.innerHTML='<div class="pageHead"><h1>Search</h1><span>بحث شامل في القنوات والبرامج وكل الأفلام والمسلسلات</span></div><input id="q" class="searchInput '+(focusIndex===0?'setting-focus':'')+'" placeholder="Search channels, programmes, movies and series" autocomplete="off" value="'+esc(searchQuery)+'"><div id="results" class="list"></div>';
    var q=$('q');q.oninput=function(){searchQuery=q.value;refreshSearchResults();if(searchQuery.trim().length>=2&&!vodIndex)loadVodIndex().then(refreshSearchResults)};refreshSearchResults();
  }else if(screen==='settings'){renderSettings()}
}

function randomTopic(){var chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',out='';var buf=new Uint32Array(12);if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(buf);else for(var k=0;k<12;k++)buf[k]=Math.floor(Math.random()*4294967296);for(var i=0;i<12;i++)out+=chars[buf[i]%chars.length];return 'nourtv-'+out}
function stopQr(){if(qrTimer){clearInterval(qrTimer);qrTimer=0}}
function collectBackup(){
  var per={};
  playlists.forEach(function(pl){var suffix=pl.id+(activeProfile==='default'?'':'.'+activeProfile);per[pl.id]={favorites:load('favorites.'+suffix,[]),hidden:load('hidden.'+suffix,[]),last:load('last.'+suffix,''),customGroups:load('customGroups.'+suffix,[]),lockedGroups:load('lockedGroups.'+suffix,[])}});
  var backupSettings=Object.assign({},settings);delete backupSettings.lockPin;
  return{app:'NourTV',version:2,exportedAt:new Date().toISOString(),settings:backupSettings,playlists:playlists,activeId:activeId,perPlaylist:per,
    profiles:profiles,activeProfile:activeProfile,
    vodFavorites:load(profileKey('vodFavorites'),[]),continueWatching:load(profileKey('continueWatching'),[]),reminders:load(profileKey('reminders'),[]),recordings:load(profileKey('recordings'),[])};
}
function applyBackup(data){
  if(!data||data.app!=='NourTV'||!Array.isArray(data.playlists))return false;
  var keepPin=settings.lockPin;settings=Object.assign(settings,data.settings||{});if(!(data.settings&&data.settings.lockPin))settings.lockPin=keepPin;save('settings',settings);
  playlists=data.playlists.filter(function(pl){return pl&&pl.id}).map(function(pl){return{id:String(pl.id).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,80)||('pl'+Date.now()),name:String(pl.name||'My Server'),url:String(pl.url||''),epgUrl:String(pl.epgUrl||'')}});
  activeId=playlists.some(function(pl){return pl.id===data.activeId})?data.activeId:(playlists[0]?playlists[0].id:'');
  save('playlists',playlists);save('activePlaylist',activeId);
  if(Array.isArray(data.profiles)&&data.profiles.length){profiles=data.profiles.filter(function(pr){return pr&&pr.id}).map(function(pr){return{id:String(pr.id).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,80),name:String(pr.name||'User')}});if(!profiles.length)profiles=[{id:'default',name:'Ahmed'}];activeProfile=profiles.some(function(pr){return pr.id===data.activeProfile})?data.activeProfile:profiles[0].id;save('profiles',profiles);save('activeProfile',activeProfile)}
  Object.keys(data.perPlaylist||{}).forEach(function(id){var per=data.perPlaylist[id]||{},suffix=id+(activeProfile==='default'?'':'.'+activeProfile);save('favorites.'+suffix,per.favorites||[]);save('hidden.'+suffix,per.hidden||[]);save('last.'+suffix,per.last||'');save('customGroups.'+suffix,per.customGroups||[]);save('lockedGroups.'+suffix,per.lockedGroups||[])});
  save(profileKey('vodFavorites'),data.vodFavorites||[]);save(profileKey('continueWatching'),data.continueWatching||[]);save(profileKey('reminders'),data.reminders||[]);save(profileKey('recordings'),data.recordings||[]);
  vodCache={};buildGroups();toast('تمت استعادة النسخة الاحتياطية');loadPlaylist(true);go('home');
  return true;
}
function openQr(mode){
  qrMode=mode||'server';
  qrCode=randomTopic().replace('nourtv-','');qrTopic='nourtv-'+bytesToHex(sha256Bytes('nourtv-topic:'+qrCode)).slice(0,24);qrDeadline=Date.now()+5*60*1000;screen='qr';focusZone='main';focusIndex=0;render();
  qrParts={};qrPartTotal=0;
  if(qrMode==='backup'){
    (async function(){
      try{
        var body=qrEncrypt(JSON.stringify(collectBackup()),qrCode),parts=[];
        for(var i=0;i<body.length;i+=1800)parts.push(body.slice(i,i+1800));
        for(var j=0;j<parts.length;j++){
          var r=await fetch('https://ntfy.sh/'+qrTopic,{method:'POST',body:'NOURTV_BACKUP_PART:'+(j+1)+'/'+parts.length+':'+parts[j]});
          if(!r.ok)throw new Error('send failed');
        }
        var st=$('qrStatus');if(st)st.textContent='امسح الكود ونزّل النسخة على الهاتف';
      }catch(e){var st2=$('qrStatus');if(st2)st2.textContent='تعذر تجهيز النسخة، ارجع وجرّب تاني'}
    })();
  }
  var started=Math.floor(Date.now()/1000)-5;
  stopQr();
  qrTimer=setInterval(async function(){
    if(screen!=='qr'){stopQr();return}
    var left=Math.max(0,Math.round((qrDeadline-Date.now())/1000));
    var st=$('qrStatus');if(st)st.textContent='في انتظار الهاتف... ('+Math.floor(left/60)+':'+('0'+(left%60)).slice(-2)+')';
    if(left<=0){stopQr();toast('QR expired, open it again');go('settings');return}
    try{
      var r=await fetch('https://ntfy.sh/'+qrTopic+'/json?poll=1&since='+started);
      if(!r.ok)return;
      var text=await r.text(),lines=text.split(/\n/);
      for(var i=0;i<lines.length;i++){
        if(!lines[i].trim())continue;
        var msg=JSON.parse(lines[i]);
        if(msg.event==='message'&&msg.message){
          if(qrMode==='restore'&&msg.message.indexOf('NOURTV_BACKUP_PART:')===0){
            var rest=msg.message.slice(19),slash=rest.indexOf('/'),colon=rest.indexOf(':',slash);
            var partNo=+rest.slice(0,slash);qrPartTotal=+rest.slice(slash+1,colon);qrParts[partNo]=rest.slice(colon+1);
            var st=$('qrStatus');if(st)st.textContent='جاري استلام النسخة '+Object.keys(qrParts).length+'/'+qrPartTotal;
            if(Object.keys(qrParts).length===qrPartTotal){
              var joined='';for(var pi=1;pi<=qrPartTotal;pi++)joined+=qrParts[pi]||'';
              try{var dec=qrDecrypt(joined,qrCode);if(dec&&applyBackup(JSON.parse(dec))){stopQr();return}toast('النسخة الاحتياطية مش صحيحة')}catch(e){toast('النسخة الاحتياطية مش صحيحة')}
            }
          }else if(qrMode==='restore'&&msg.message.indexOf('NOURTV_BACKUP:')===0){
            try{var dec2=qrDecrypt(msg.message.slice(14),qrCode);if(dec2&&applyBackup(JSON.parse(dec2))){stopQr();return}toast('النسخة الاحتياطية مش صحيحة')}catch(e){toast('النسخة الاحتياطية مش صحيحة')}
          }else if(qrMode==='server'){var dec3=qrDecrypt(msg.message,qrCode);if(dec3&&applyQrServer(dec3)){stopQr();return}}
        }
      }
    }catch(e){}
  },3000);
}
function applyQrServer(text){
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
    var host=parts[0].replace(/\/+$/,'');if(!/^https?:\/\//i.test(host))host='http://'+host;
    var user=encodeURIComponent(parts[1]),pass=encodeURIComponent(parts[2]);
    url=host+'/get.php?username='+user+'&password='+pass+'&type=m3u_plus&output=ts';
    epgUrl=host+'/xmltv.php?username='+user+'&password='+pass;
  }
  var np={id:'qr'+Date.now(),name:serverName,url:url,epgUrl:epgUrl};
  playlists=playlists.filter(function(x){return x.id!=='server1'});playlists.unshift(np);activeId=np.id;
  save('playlists',playlists);save('activePlaylist',activeId);
  toast('Server added from phone');loadPlaylist(true);go('live');
  return true;
}

var serverInfo=null;var vodCats=[],vodItems=[],vodCatIndex=0,vodMode='movies',vodCache={};
function vodKey(it){return it?(it.vodType||'')+':'+(it.streamId||it.episodeId||it.seriesId||it.name):''}
function vodSnapshot(it){return{name:it.name,logo:it.logo||'',group:it.group||'',vodType:it.vodType,streamId:it.streamId,seriesId:it.seriesId,episodeId:it.episodeId,ext:it.ext||'mp4',seriesName:it.seriesName||''}}
function vodItemFromSnapshot(snap,index){
  var it=Object.assign({},snap,{index:index||0}),pl=playlist(),xi=pl&&xtreamInfo(pl.url);
  if(xi&&it.vodType==='movie'&&it.streamId)it.url=xi.host+'/movie/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.streamId+'.'+(it.ext||'mp4');
  if(xi&&it.vodType==='episode'&&it.episodeId)it.url=xi.host+'/series/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.episodeId+'.'+(it.ext||'mp4');
  return it;
}
function vodFavorites(){return load(profileKey('vodFavorites'),[])}
function isVodFavorite(it){var k=vodKey(it);return vodFavorites().some(function(x){return vodKey(x)===k})}
function toggleVodFavorite(it){
  var list=vodFavorites(),k=vodKey(it),exists=list.some(function(x){return vodKey(x)===k});
  list=exists?list.filter(function(x){return vodKey(x)!==k}):[vodSnapshot(it)].concat(list);
  save(profileKey('vodFavorites'),list.slice(0,200));toast(exists?'اتشال من مفضلة الأفلام والمسلسلات':'اتضاف لمفضلة الأفلام والمسلسلات');render();
}
function continueEntries(){return load(profileKey('continueWatching'),[])}
function continueEntry(it){var k=vodKey(it);return continueEntries().filter(function(x){return vodKey(x)===k})[0]||null}
function saveContinue(it,seconds,duration){
  if(!it||(it.vodType!=='movie'&&it.vodType!=='episode'))return;
  var list=continueEntries().filter(function(x){return vodKey(x)!==vodKey(it)});
  if(seconds>=30&&(!duration||seconds<duration-60)){
    var entry=vodSnapshot(it);entry.seconds=Math.floor(seconds);entry.duration=Math.floor(duration||0);entry.updated=Date.now();list.unshift(entry);
  }
  save(profileKey('continueWatching'),list.slice(0,50));
}
function removeContinue(it){save(profileKey('continueWatching'),continueEntries().filter(function(x){return vodKey(x)!==vodKey(it)}))}
function formatClock(sec){sec=Math.max(0,Math.floor(sec||0));var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),ss=sec%60;return(h?h+':':'')+('0'+m).slice(-2)+':'+('0'+ss).slice(-2)}
function collectVodSearchItems(){
  var map={};
  Object.keys(vodCache).forEach(function(k){if(Array.isArray(vodCache[k]))vodCache[k].forEach(function(it){if(it&&it.vodType)map[vodKey(it)]=it})});
  vodFavorites().forEach(function(x){var it=vodItemFromSnapshot(x);map[vodKey(it)]=it});
  continueEntries().forEach(function(x){var it=vodItemFromSnapshot(x);map[vodKey(it)]=it});
  (vodIndex||[]).forEach(function(it){map[vodKey(it)]=it});
  return Object.keys(map).map(function(k){return map[k]});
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
  if(!xi){vodIndex=[];return vodIndex}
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
        all=all.concat(await parseVodIndex(text,modes[i][0],catMap,xi));
      }catch(e){}
    }
    vodIndex=all;status('البحث الشامل جاهز: '+all.length+' عنوان');return all;
  })();
  try{return await vodIndexPromise}finally{vodIndexPromise=null}
}
function refreshSearchResults(){
  var v=searchQuery.trim().toLowerCase();
  searchResults=v?channels.filter(function(c){return c.name.toLowerCase().indexOf(v)>=0}).slice(0,6):[];
  if(v)searchResults=searchResults.concat(collectVodSearchItems().filter(function(c){return c.name.toLowerCase().indexOf(v)>=0}).slice(0,12));
  if(v&&searchResults.length<12){for(var si=0;si<channels.length&&searchResults.length<12;si++){var sc=channels[si];if(searchResults.indexOf(sc)<0&&programmes(sc).some(function(pr){return pr.title.toLowerCase().indexOf(v)>=0}))searchResults.push(sc)}}
  var box=$('results');if(!box)return;
  box.innerHTML=searchResults.map(function(c,i){var label=c.vodType?(c.vodType==='movie'?'فيلم':c.vodType==='series'?'مسلسل':'حلقة'):((nowNext(c).now||{}).title||c.group||'');return '<div class="row '+(focusIndex===i+1?'focus':'')+'" data-result="'+i+'">'+esc(c.name)+' <span class="small">'+esc(label)+'</span></div>'}).join('');
  Array.prototype.forEach.call(document.querySelectorAll('[data-result]'),function(e){e.onclick=function(){var it=searchResults[+e.getAttribute('data-result')];if(it&&(it.vodType==='movie'||it.vodType==='series'))openDetails(it);else if(it)play(it)}});
}
async function openDetails(item){
  detailItem=item;detailData=null;detailReturnScreen=screen;screen='details';focusZone='main';focusIndex=0;render();
  var pl=playlist(),xi=pl&&xtreamInfo(pl.url);if(!xi)return;
  try{
    var base=xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass);
    var url=item.vodType==='movie'?base+'&action=get_vod_info&vod_id='+encodeURIComponent(item.streamId):base+'&action=get_series_info&series_id='+encodeURIComponent(item.seriesId);
    var data=JSON.parse(await fetchText(url,30000));
    detailData=data.info||data.movie_data||data||{};
    if(screen==='details'&&detailItem===item)render();
  }catch(e){detailData={plot:'التفاصيل غير متاحة من السيرفر.'};if(screen==='details')render()}
}
function activateDetail(){
  if(!detailItem)return;
  if(focusIndex===0){if(detailItem.vodType==='series'){screen='series';vodMode='series';loadEpisodes(detailItem)}else play(detailItem)}
  else if(focusIndex===1){toggleVodFavorite(detailItem);render()}
  else go(detailReturnScreen==='search'?'search':detailItem.vodType==='series'?'series':'movies');
}
async function loadVodCategories(mode){
  vodMode=mode;vodItems=[];vodCatIndex=0;
  var p=playlist(),xi=p&&xtreamInfo(p.url);
  if(!xi){vodCats=[];status('Movies/Series need an Xtream server');render();return}
  if(vodCache[mode+'Cats']){vodCats=withSpecialVodCats(vodCache[mode+'Cats']);render();loadVodItems();return}
  status('Loading categories...');
  try{
    var action=mode==='movies'?'get_vod_categories':'get_series_categories';
    var cats=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action='+action,30000));
    vodCats=withSpecialVodCats((Array.isArray(cats)?cats:[]).filter(function(c){return settings.showAdult==='on'||!isAdult({group:c.category_name,name:''})}));
    vodCache[mode+'Cats']=vodCats;status('');render();loadVodItems();
  }catch(e){status('Categories unavailable: '+e.message)}
}
async function loadVodItems(){
  var cat=vodCats[vodCatIndex];if(!cat){vodItems=[];render();return}
  if(cat.category_id==='__continue'||cat.category_id==='__favorites'){
    var source=cat.category_id==='__continue'?continueEntries():vodFavorites();
    vodItems=source.filter(function(x){return vodMode==='movies'?x.vodType==='movie':(x.vodType==='series'||x.vodType==='episode')})
      .map(function(x,i){return vodItemFromSnapshot(x,i)});
    focusIndex=0;status(vodItems.length+' عنوان');render();return;
  }
  var key=vodMode+':'+cat.category_id;
  if(vodCache[key]){vodItems=vodCache[key];focusIndex=0;render();return}
  var p=playlist(),xi=xtreamInfo(p.url);status('Loading...');
  try{
    var action=vodMode==='movies'?'get_vod_streams':'get_series';
    var list=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action='+action+'&category_id='+encodeURIComponent(cat.category_id),60000));
    vodItems=(Array.isArray(list)?list:[]).slice(0,3000).map(function(it,i){
      if(vodMode==='movies')return{name:it.name||'Movie',logo:it.stream_icon||'',group:cat.category_name,index:i,vodType:'movie',streamId:it.stream_id,ext:it.container_extension||'mp4',url:xi.host+'/movie/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+it.stream_id+'.'+(it.container_extension||'mp4')};
      return{name:it.name||'Series',logo:it.cover||'',group:cat.category_name,index:i,vodType:'series',seriesId:it.series_id};
    }).filter(function(c){return settings.showAdult==='on'||!isAdult(c)});
    vodCache[key]=vodItems;focusIndex=0;status(vodItems.length+' titles');render();
  }catch(e){status('Unavailable: '+e.message)}
}
async function loadEpisodes(item){
  screen='series';vodMode='series';var p=playlist(),xi=xtreamInfo(p.url);status('Loading episodes...');
  try{
    var info=JSON.parse(await fetchText(xi.host+'/player_api.php?username='+encodeURIComponent(xi.user)+'&password='+encodeURIComponent(xi.pass)+'&action=get_series_info&series_id='+encodeURIComponent(item.seriesId),30000));
    var eps=[];
    Object.keys(info.episodes||{}).sort(function(a,b){return a-b}).forEach(function(season){
      (info.episodes[season]||[]).forEach(function(ep){
        eps.push({name:'S'+season+' E'+ep.episode_num+' '+(ep.title||''),logo:item.logo,group:item.name,index:eps.length,vodType:'episode',episodeId:ep.id,seriesId:item.seriesId,seriesName:item.name,ext:ep.container_extension||'mp4',
          url:xi.host+'/series/'+encodeURIComponent(xi.user)+'/'+encodeURIComponent(xi.pass)+'/'+ep.id+'.'+(ep.container_extension||'mp4')});
      });
    });
    vodItems=eps.slice(0,500);focusIndex=0;focusZone='channels';status(vodItems.length+' episodes');render();
  }catch(e){status('Episodes unavailable: '+e.message)}
}
function openTile(id){go(id)}
function field(label,id,value,type,extra){return '<div class="field"><label>'+label+'</label><input id="set_'+id+'" type="'+(type||'text')+'" value="'+esc(value)+'" '+(extra||'')+'></div>'}
function selectField(label,id,value,opts){return '<div class="field"><label>'+label+'</label><select id="set_'+id+'">'+opts.map(function(o){return '<option value="'+o[0]+'"'+(String(value)===String(o[0])?' selected':'')+'>'+o[1]+'</option>'}).join('')+'</select></div>'}
function renderSettings(){
  var p=playlist()||{name:'',url:'',epgUrl:''};
  $('main').innerHTML='<h1 class="settingsTitle">Settings</h1><div class="settingsLayout"><div class="setList" id="setList"></div><div class="diag" id="diag"></div></div><p class="setHint">OK opens the keyboard: a new M3U link replaces the hidden one, an empty field keeps it.</p><div class="hiddenFields">'+
  field('Playlist name','playlistName',p.name)+field('Playlist link (M3U)','playlistUrl',p.url)+field('Programme guide link (XMLTV)','epgUrl',p.epgUrl)+
  '<div class="field"><label>Playlists</label><select id="playlistSelect">'+playlists.map(function(x){return '<option value="'+esc(x.id)+'"'+(p.id===x.id?' selected':'')+'>'+esc(x.name||x.url)+'</option>'}).join('')+'</select></div>'+
  selectField('Playback profile','preset',settings.preset,[['fast','Fast start'],['balanced','Balanced'],['stable','Stable'],['custom','Custom']])+
  field('Buffer before playback (seconds)','bufferSeconds',settings.bufferSeconds,'number','min="1" max="15"')+
  field('Buffer after a dropout (seconds)','resumeBufferSeconds',settings.resumeBufferSeconds,'number','min="1" max="20"')+
  field('Reconnect attempts','retries',settings.retries,'number','min="0" max="10"')+
  field('Wait while zapping (ms)','zapDelayMs',settings.zapDelayMs,'number','min="0" max="1500" step="50"')+
  selectField('Freeze detection','stallSeconds',settings.stallSeconds,[[0,'Off'],[5,'After 5 s'],[8,'After 8 s'],[12,'After 12 s'],[20,'After 20 s']])+
  selectField('When a channel keeps failing','failover',settings.failover,[['alternative','Try another version, then next channel'],['next','Next channel'],['stop','Stop']])+
  selectField('Picture','displayMode',settings.displayMode,[['smart','Smart'],['original','Original proportions'],['full','Full width']])+
  selectField('4K mode','uhdMode',settings.uhdMode,[['auto','For 4K and UHD channels'],['off','Off']])+
  selectField('Start with','startScreen',settings.startScreen,[['home','Home'],['last','The last channel']])+
  field('Info bar shows for (seconds)','infobarSeconds',settings.infobarSeconds,'number','min="2" max="15"')+
  selectField('Categories from channel names','autoCategories',settings.autoCategories,[['on','On'],['off','Off']])+selectField('Show +18 channels','showAdult',settings.showAdult,[['off','Hidden'],['on','Shown']])+
  field('PIN at start (4-8 digits, empty = off)','lockPin',settings.lockPin,'password')+
  '<div class="field"><label>Profile</label><select id="profileSelect">'+profiles.map(function(x){return '<option value="'+esc(x.id)+'"'+(activeProfile===x.id?' selected':'')+'>'+esc(x.name)+'</option>'}).join('')+'</select></div>'+
  field('New profile name','newProfileName','')+field('New custom group name','newCustomGroup','')+
  field('Reload playlist every (minutes, 0 = off)','refreshMinutes',settings.refreshMinutes,'number','min="0"')+
  field('Reload guide after (hours)','guideRefreshHours',settings.guideRefreshHours,'number','min="1" max="48"')+
  selectField('Guide looks ahead','guideHours',settings.guideHours,[[12,'12 hours'],[24,'24 hours'],[30,'30 hours'],[48,'48 hours']])+
  '<div class="field"><button id="qrAddBtn">QR</button><button id="saveSettings">Save</button><button id="addPlaylist">Add playlist</button><button id="removePlaylist">Remove playlist</button><button id="reloadNow">Reload now</button><button id="showHiddenBtn">'+(showHidden?'Hide hidden':'Show hidden')+'</button><button id="unhideAll">Unhide all</button><button id="clearFavorites">Clear favorites</button><button id="checkChannels">Check channels</button><button id="backupBtn">Backup</button><button id="restoreBtn">Restore</button><button id="speedBtn">Speed test</button><button id="addProfileBtn">Add profile</button><button id="addCustomGroupBtn">Add custom group</button><button id="resetApp">Reset app</button></div></div>';
  $('saveSettings').onclick=saveSettings;var qb=$('qrAddBtn');if(qb)qb.onclick=openQr;
  $('addPlaylist').onclick=function(){var np={id:'p'+Date.now(),name:'Playlist '+(playlists.length+1),url:'',epgUrl:''};playlists.push(np);activeId=np.id;save('playlists',playlists);save('activePlaylist',activeId);channels=[];buildGroups();render()};
  $('removePlaylist').onclick=function(){if(!p.id)return;confirmAction('Remove this playlist?',function(){['cache','epgCache','favorites','hidden','last'].forEach(function(k){try{localStorage.removeItem('nourtv.'+k+'.'+p.id)}catch(e){}});playlists=playlists.filter(function(x){return x.id!==p.id});activeId=playlists[0]?playlists[0].id:'';save('playlists',playlists);save('activePlaylist',activeId);loadPlaylist(true)})};
  var cc=$('checkChannels');if(cc)cc.onclick=checkChannels;var bb=$('backupBtn');if(bb)bb.onclick=function(){openQr('backup')};var rb=$('restoreBtn');if(rb)rb.onclick=function(){openQr('restore')};var sb=$('speedBtn');if(sb)sb.onclick=speedTest;
  var ap=$('addProfileBtn');if(ap)ap.onclick=function(){var name=val('newProfileName').trim();if(!name){toast('اكتب اسم المستخدم الأول');return}var np={id:'profile'+Date.now(),name:name};profiles.push(np);activeProfile=np.id;save('profiles',profiles);save('activeProfile',activeProfile);vodCache={};buildGroups();toast('تم إنشاء مستخدم '+name);renderSettings()};
  var acg=$('addCustomGroupBtn');if(acg)acg.onclick=function(){var name=val('newCustomGroup').trim();if(!name){toast('اكتب اسم المجموعة الأول');return}var list=customGroups();if(!list.some(function(x){return x.name===name}))list.push({name:name,keys:[]});save(storeKey('customGroups'),list);buildGroups();toast('تم إنشاء مجموعة '+name);renderSettings()};
  var ps=$('profileSelect');if(ps)ps.onchange=function(){activeProfile=ps.value;save('activeProfile',activeProfile);vodCache={};buildGroups();toast('المستخدم الحالي: '+(profiles.filter(function(x){return x.id===activeProfile})[0]||{}).name);renderSettings()};
  $('reloadNow').onclick=function(){saveSettings(true);loadPlaylist(true)};
  $('showHiddenBtn').onclick=function(){if(settings.lockPin&&!showHidden){unlocked=false;lockCancel=function(){render()};showLock(function(){showHidden=true;lockCancel=null;buildGroups();render()})}else{showHidden=!showHidden;buildGroups();render()}};
  $('unhideAll').onclick=function(){save(storeKey('hidden'),[]);buildGroups();toast('All hidden channels are shown');render()};
  $('clearFavorites').onclick=function(){save(storeKey('favorites'),[]);buildGroups();toast('Favorites cleared');render()};
  $('resetApp').onclick=function(){confirmAction('Reset Nour TV?',function(){Object.keys(localStorage).filter(function(k){return k.indexOf('nourtv.')===0&&k.indexOf('nourtv.activ')!==0&&k.indexOf('nourtv.installCounted')!==0&&k!=='nourtv.installId'}).forEach(function(k){localStorage.removeItem(k)});location.reload()})};
  var sel=$('playlistSelect');if(sel)sel.onchange=function(){activeId=sel.value;save('activePlaylist',activeId);loadPlaylist(false)};buildSettingsRows(p);
}

function settingValue(id){var e=$(id);if(!e)return'';if(e.tagName==='SELECT')return e.options[e.selectedIndex]?e.options[e.selectedIndex].text:'';return e.value}
function buildSettingsRows(p){
  var guideCount=0;Object.keys(epg).forEach(function(k){if(k.indexOf('name:')!==0)guideCount+=epg[k].length});
  var stored=0;try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('nourtv.')===0)stored+=(localStorage.getItem(k)||'').length})}catch(e){}
  var rows=[
    ['section','PLAYLISTS AND PROGRAMME GUIDE'],['button','إضافة سيرفر بالتليفون (QR)','qrAddBtn'],
    ['select','Playlist','playlistSelect'],['text','Name','set_playlistName'],['text','Playlist link','set_playlistUrl','Not set'],['text','Programme guide link','set_epgUrl','The one named in the playlist'],
    ['button','Add a playlist','addPlaylist'],['button','Remove this playlist','removePlaylist'],
    ['text','Reload the playlist every (minutes)','set_refreshMinutes'],['text','Reload the guide after (hours)','set_guideRefreshHours'],['select','Guide looks ahead','set_guideHours'],
    ['section','PLAYBACK'],
    ['select','Playback profile','set_preset'],['text','Buffer before playback (seconds)','set_bufferSeconds'],['text','Buffer after a dropout (seconds)','set_resumeBufferSeconds'],
    ['text','Reconnect attempts','set_retries'],['text','Wait while zapping (ms)','set_zapDelayMs'],['select','Freeze detection','set_stallSeconds'],
    ['select','When a channel keeps failing','set_failover'],['select','Picture','set_displayMode'],['select','4K mode','set_uhdMode'],
    ['select','Start with','set_startScreen'],['text','Info bar shows for (seconds)','set_infobarSeconds'],['select','Categories from channel names','set_autoCategories'],
    ['select','Show +18 channels','set_showAdult'],['text','PIN at start (empty = off)','set_lockPin'],['section','USERS AND CUSTOM GROUPS'],['select','Current user','profileSelect'],['text','New user name','set_newProfileName'],['button','Add user','addProfileBtn'],['text','New custom group name','set_newCustomGroup'],['button','Add custom group','addCustomGroupBtn'],
    ['section','CHANNELS'],
    ['button',showHidden?'Hide hidden channels':'Show hidden channels','showHiddenBtn'],['button','Show all hidden ones again','unhideAll'],
    ['button','Clear favorites','clearFavorites'],['button','Check channels (first 50 of group)','checkChannels'],['button','Speed test','speedBtn'],['section','BACKUP AND RESTORE'],['button','نسخة احتياطية على الهاتف (QR)','backupBtn'],['button','استعادة نسخة احتياطية (QR)','restoreBtn'],['button','Reload now','reloadNow'],['button','Save','saveSettings'],['button','Reset app','resetApp']
  ];
  var idx=0;
  $('setList').innerHTML=rows.map(function(r){
    if(r[0]==='section')return '<div class="setSection">'+r[1]+'</div>';
    var val=r[0]==='button'?'':settingValue(r[2]);
    if((r[2]==='set_playlistUrl'||r[2]==='set_epgUrl')&&val)val='••••••••';
    if(r[2]==='set_lockPin'&&val)val='••••';
    if(!val&&r[3])val=r[3];
    return '<div class="setRow" data-setidx="'+(idx++)+'" data-kind="'+r[0]+'" data-target="'+r[2]+'"><span>'+r[1]+'</span><b>'+esc(val)+'</b></div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.setRow'),function(row){row.onclick=function(){focusIndex=+row.getAttribute('data-setidx');focusSetting();activateSetting()}});
  $('diag').innerHTML='<h3>Measured on this TV</h3>'+
    [['App version',APP_VERSION],['Channels',channels.length||'-'],['Playlist',p&&p.name?p.name:'-'],
    ['Server status',serverInfo?(serverInfo.status||'-'):'-'],
    ['Server expires',serverInfo&&serverInfo.exp_date?new Date(+serverInfo.exp_date*1000).toLocaleDateString():'-'],
    ['Connections used',serverInfo?((serverInfo.active_cons||0)+' / '+(serverInfo.max_connections||'-')):'-'],
    ['Days left',serverInfo&&serverInfo.exp_date?Math.max(0,Math.ceil((+serverInfo.exp_date*1000-Date.now())/86400000)):'-'],['Stream quality',lastStreamInfo||'-'],['Speed test',speedResult||'-'],['Last failure',lastFailure||'-'],['Guide programmes kept',guideCount||'-'],['Activation',activated?'مفعّل':'فاضل '+activationDaysLeft()+' يوم'],['Device ID',tvDeviceId()||'-'],['Latest version',latestVersion||'-'],['Usage expires',activated?'-':new Date(activationExpiry()).toLocaleDateString()],['Stored on the TV',(stored/1048576).toFixed(1)+' MB']]
    .map(function(d){return '<div class="diagRow"><span>'+d[0]+'</span><b>'+esc(d[1])+'</b></div>'}).join('');
  focusSetting();
}
function activateSetting(){
  var row=document.querySelectorAll('.setRow')[focusIndex];if(!row)return;
  var kind=row.getAttribute('data-kind'),target=$(row.getAttribute('data-target'));if(!target)return;
  if(kind==='button'){target.click();return}
  if(kind==='select'){if(target.options.length){target.selectedIndex=(target.selectedIndex+1)%target.options.length;if(target.id==='playlistSelect'||target.id==='profileSelect'){if(target.onchange)target.onchange();renderSettings()}else{if(target.onchange)target.onchange();saveSettings(true);renderSettings();if(target.id==='set_showAdult')loadPlaylist(true)}}return}
  target.classList.add('editing');target.focus();
  target.onblur=function(){target.classList.remove('editing');saveSettings(true);renderSettings()};
}
function val(id){var e=$('set_'+id);return e?e.value:''}
function saveSettings(silent){
  var p=playlist();
  if(!p){p={id:'p'+Date.now(),name:'My playlist',url:'',epgUrl:''};playlists.push(p);activeId=p.id}
  p.name=val('playlistName')||p.name;if(val('playlistUrl'))p.url=val('playlistUrl').trim();p.epgUrl=val('epgUrl').trim();
  ['preset','displayMode','uhdMode','startScreen','autoCategories','failover','showAdult'].forEach(function(k){settings[k]=val(k)});
  ['bufferSeconds','resumeBufferSeconds','retries','zapDelayMs','stallSeconds','infobarSeconds','refreshMinutes','guideRefreshHours','guideHours'].forEach(function(k){settings[k]=+val(k)});
  var pin=val('lockPin');if(pin&&!/^[0-9]{4,8}$/.test(pin)){toast('PIN must be 4 to 8 digits');return}settings.lockPin=pin;
  if(settings.preset==='fast'){settings.bufferSeconds=1;settings.zapDelayMs=150}
  if(settings.preset==='stable'){settings.bufferSeconds=10;settings.resumeBufferSeconds=12}
  save('settings',settings);save('playlists',playlists);save('activePlaylist',activeId);buildGroups();
  if(!silent){toast('Settings saved');loadPlaylist(true)}
}

async function checkChannels(){
  var g=currentGroup(),list=(g?g.items:channels).slice(0,50);
  if(!list.length){toast('No channels to check');return}
  var ok=0,fail=0;
  for(var i=0;i<list.length;i++){
    status('Checking channels '+(i+1)+'/'+list.length+'...');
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
  status('Channel check: '+ok+' responding, '+fail+' not responding');
  toast('Checked '+list.length+': '+ok+' responding, '+fail+' failed');
}
function showInfo(c){var nn=nowNext(c),bar=$('infobar');bar.innerHTML='<b>'+(c.index+1)+'. '+esc(c.name)+'</b><div class="small">'+esc(nn.now?fmt(nn.now.start)+' - '+fmt(nn.now.stop)+'  '+nn.now.title:c.group)+(nn.next?'<br>Next: '+fmt(nn.next.start)+' '+esc(nn.next.title):'')+'</div>';bar.classList.remove('hidden');clearTimeout(showInfo.t);showInfo.t=setTimeout(function(){bar.classList.add('hidden')},settings.infobarSeconds*1000)}
function saveCurrentPosition(){if(currentPlaying&&(currentPlaying.vodType==='movie'||currentPlaying.vodType==='episode')&&lastPlaybackSeconds>0)saveContinue(currentPlaying,lastPlaybackSeconds,lastPlaybackDuration)}
function stopPlayer(skipSave){if(!skipSave)saveCurrentPosition();clearInterval(stallTimer);clearTimeout(zapTimer);playGeneration++;isPaused=false;document.body.classList.remove('avplayActive');try{if(window.webapis&&webapis.avplay){webapis.avplay.stop();webapis.avplay.close()}}catch(e){}var v=$('video');v.pause();v.removeAttribute('src');v.load()}
function play(c,keepFailover){
  if(!c||!c.url)return;if(currentPlaying&&vodKey(currentPlaying)!==vodKey(c))saveCurrentPosition();
  if(!keepFailover)failoverCount=0;current=c.index;currentPlaying=c;lastPlaybackSeconds=0;lastPlaybackDuration=0;lastPositionSave=0;
  var cont=(c.vodType==='movie'||c.vodType==='episode')?continueEntry(c):null;c.resumeSeconds=cont?cont.seconds:0;
  if(!c.vodType){lastChannelKey=channelKey(c);save(storeKey('last'),lastChannelKey)}
  document.body.classList.add('playing');showInfo(c);retryCount=0;startStream(c);
}
function startStream(c){
  stopPlayer(true);lastProgress=Date.now();isPaused=false;
  var gen=++playGeneration;
  var holder=$('avplayHolder');if(window.tizen&&!$('avplay'))holder.innerHTML='<object id="avplay" type="application/avplayer"></object>';var av=window.webapis&&webapis.avplay;
  if(av&&window.tizen){try{
    document.body.classList.add('avplayActive');av.open(c.url);av.setDisplayRect(0,0,1920,1080);
    try{av.setBufferingParam('PLAYER_BUFFER_FOR_PLAY','PLAYER_BUFFER_SIZE_IN_SECOND',settings.bufferSeconds)}catch(e){}
    try{av.setBufferingParam('PLAYER_BUFFER_FOR_RESUME','PLAYER_BUFFER_SIZE_IN_SECOND',settings.resumeBufferSeconds)}catch(e){}
    try{av.setDisplayMethod(settings.displayMode==='full'?'PLAYER_DISPLAY_MODE_FULL_SCREEN':settings.displayMode==='original'?'PLAYER_DISPLAY_MODE_LETTER_BOX':'PLAYER_DISPLAY_MODE_AUTO_ASPECT_RATIO')}catch(e){}
    try{if(settings.uhdMode!=='off')av.setStreamingProperty('SET_MODE_4K','TRUE')}catch(e){}
    av.setListener({onbufferingstart:function(){if(gen===playGeneration)status('Buffering...')},onbufferingcomplete:function(){if(gen===playGeneration){status('');failoverCount=0;lastProgress=Date.now()}},oncurrentplaytime:function(ms){if(gen===playGeneration){lastProgress=Date.now();lastPlaybackSeconds=(ms||0)/1000;try{lastPlaybackDuration=(av.getDuration()||0)/1000}catch(e){}if(Date.now()-lastPositionSave>5000){lastPositionSave=Date.now();saveCurrentPosition()}}},onerror:function(err){if(gen===playGeneration)streamFailed(c,err||'AVPlay error')},onstreamcompleted:function(){if(gen===playGeneration)streamFailed(c,'Stream ended')}});
    av.prepareAsync(function(){if(gen===playGeneration){av.play();updateStreamInfo();if(c.resumeSeconds>30)setTimeout(function(){try{av.seekTo(c.resumeSeconds*1000,function(){},function(){})}catch(e){}},700)}},function(err){if(gen===playGeneration)streamFailed(c,err)});watchStall(c,gen);return}catch(e){}}
  var v=$('video');v.src=c.url;v.onloadedmetadata=function(){lastPlaybackDuration=v.duration||0;if(c.resumeSeconds>30&&v.duration&&c.resumeSeconds<v.duration-60)v.currentTime=c.resumeSeconds};var pr=v.play();if(pr&&pr.catch)pr.catch(function(err){if(gen===playGeneration)streamFailed(c,err)});v.ontimeupdate=function(){if(gen===playGeneration){lastProgress=Date.now();lastPlaybackSeconds=v.currentTime||0;lastPlaybackDuration=v.duration||0;if(Date.now()-lastPositionSave>5000){lastPositionSave=Date.now();saveCurrentPosition()}}};v.onerror=function(){if(gen===playGeneration)streamFailed(c,'HTML5 player error')};watchStall(c,gen);
}
function watchStall(c,gen){clearInterval(stallTimer);if(!settings.stallSeconds)return;stallTimer=setInterval(function(){if(gen!==playGeneration||isPaused)return;if(Date.now()-lastProgress>settings.stallSeconds*1000){clearInterval(stallTimer);streamFailed(c,'Freeze detected')}},1000)}
function streamFailed(c,reason){
  lastFailure=c.name+': '+String(reason&&reason.message?reason.message:reason||'Unknown error');
  if(c.vodType==='movie'||c.vodType==='episode'||c.vodType==='catchup'){
    if(String(reason)==='Stream ended'&&(c.vodType==='movie'||c.vodType==='episode'))removeContinue(c);
    if(retryCount<settings.retries&&String(reason)!=='Stream ended'){retryCount++;status('Reconnecting '+retryCount+'...');var vg=playGeneration;setTimeout(function(){if(vg===playGeneration&&document.body.classList.contains('playing'))startStream(c)},800);return}
    status(lastFailure);toast(String(reason)==='Stream ended'?'خلص التشغيل':'فشل التشغيل: '+c.name);return;
  }
  if(retryCount<settings.retries){retryCount++;status('Reconnecting '+retryCount+'...');var rg=playGeneration;setTimeout(function(){if(rg===playGeneration&&document.body.classList.contains('playing'))startStream(c)},800);return}
  toast('Channel failed: '+c.name);failoverCount++;if(failoverCount>10){status('No working channel found');return}
  if(settings.failover==='stop')return;
  var base=c.name.replace(/\b(HD|SD|FHD|UHD|4K)\b/gi,'').trim().toLowerCase();
  var alt=settings.failover==='alternative'?channels.filter(function(x){return x.index!==c.index&&x.name.replace(/\b(HD|SD|FHD|UHD|4K)\b/gi,'').trim().toLowerCase()===base})[0]:null;
  play(alt||channels[(c.index+1)%channels.length],true);
}
function visibleChannels(){var hid=hiddenSet();return channels.filter(function(c){return showHidden||!hid.has(channelKey(c))})}
function togglePause(){
  if(!document.body.classList.contains('playing'))return;
  if(!isPaused&&currentPlaying&&!currentPlaying.vodType&&currentPlaying.archive){livePausedAt=Date.now();livePausedChannel=currentPlaying}
  if(isPaused&&livePausedChannel&&Date.now()-livePausedAt>30000){
    var pausedChannel=livePausedChannel,pausedAt=livePausedAt;livePausedChannel=null;livePausedAt=0;isPaused=false;
    toast('بنكمّل من مكان ما وقفت');
    playCatchup(pausedChannel,{title:'إيقاف مؤقت',start:pausedAt,stop:pausedAt+2*3600000});
    return;
  }
  isPaused=!isPaused;lastProgress=Date.now();if(!isPaused){livePausedChannel=null;livePausedAt=0}
  try{if(window.webapis&&webapis.avplay&&window.tizen){if(isPaused)webapis.avplay.pause();else webapis.avplay.play()}}catch(e){}
  var v=$('video');if(v&&v.src){if(isPaused)v.pause();else v.play()}
  status(isPaused?'Paused':'');
}
function seekBy(delta){
  var target=Math.max(0,lastPlaybackSeconds+delta);
  try{if(window.webapis&&webapis.avplay&&window.tizen){webapis.avplay.seekTo(target*1000,function(){},function(){});lastPlaybackSeconds=target;toast(formatClock(target));return}}catch(e){}
  var v=$('video');if(v&&v.src){v.currentTime=target;lastPlaybackSeconds=target;toast(formatClock(target))}
}
function zap(delta){var list=visibleChannels();if(!list.length)return;var pos=0;for(var i=0;i<list.length;i++)if(list[i].index===current)pos=i;var next=list[(pos+delta+list.length)%list.length];clearTimeout(zapTimer);zapTimer=setTimeout(function(){play(next)},settings.zapDelayMs);current=next.index;showInfo(next)}
function toggleFavorite(c){var fav=favorites(),k=channelKey(c);fav.has(k)?fav.delete(k):fav.add(k);save(storeKey('favorites'),Array.from(fav));buildGroups();toast(fav.has(k)?'Added to favorites':'Removed from favorites');render()}
function toggleHidden(c){var hid=hiddenSet(),k=channelKey(c);hid.has(k)?hid.delete(k):hid.add(k);save(storeKey('hidden'),Array.from(hid));buildGroups();toast(hid.has(k)?'Hidden':'Shown');render()}
function focusedChannel(){
  if(screen==='movies'||screen==='series')return vodItems[focusIndex]||null;
  if(screen==='search')return searchResults[focusIndex-1]||null;
  if(screen==='guide')return channels[focusIndex]||null;
  if(screen==='home'){
    if(focusIndex>=20)return homeSport[focusIndex-20]||null;
    if(focusIndex>=10)return homeLive[focusIndex-10]||null;
    return null;
  }
  var g=currentGroup();return g?g.items[focusIndex]:null;
}
function confirmAction(label,run){menuItems=[{label:label,run:run},{label:'Cancel',run:function(){render()}}];menuIndex=1;drawMenu()}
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
  menuItems=upcoming.map(function(pr){return{label:fmt(pr.start)+' · '+pr.title,run:function(){addReminder(c,pr)}}});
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
  var tmp=list[i];list[i]=list[j];list[j]=tmp;save(storeKey('favorites'),list);buildGroups();focusIndex=j;render();
}
function moveVodFavorite(it,delta){
  var list=vodFavorites(),i=-1;list.forEach(function(x,idx){if(vodKey(x)===vodKey(it))i=idx});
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
  menuItems=list.map(function(pr){return{label:(pr.start<=now?'● ':'')+fmt(pr.start)+' · '+pr.title,run:function(){addRecording(c,pr)}}});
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
  if(c.vodType){
    if(c.vodType==='movie'||c.vodType==='series')menuItems.push({label:'التفاصيل',run:function(){openDetails(c)}});
    menuItems.push({label:isVodFavorite(c)?'إزالة من مفضلة الأفلام والمسلسلات':'إضافة لمفضلة الأفلام والمسلسلات',run:function(){toggleVodFavorite(c)}});
    if(isVodFavorite(c)){menuItems.push({label:'تحريك المفضلة لفوق',run:function(){moveVodFavorite(c,-1)}});menuItems.push({label:'تحريك المفضلة لتحت',run:function(){moveVodFavorite(c,1)}})}
    if(!playing)menuItems.push({label:c.vodType==='series'?'فتح الحلقات':'تشغيل',run:function(){if(c.vodType==='series'){screen='series';vodMode='series';loadEpisodes(c)}else play(c)}});
  }else{
    menuItems.push({label:favorites().has(channelKey(c))?'Remove from favorites':'Add to favorites',run:function(){toggleFavorite(c)}});
    if(!playing)menuItems.push({label:hiddenSet().has(channelKey(c))?'Unhide channel':'Hide channel',run:function(){toggleHidden(c)}});
    if(c.archive)menuItems.push({label:'إعادة البرامج Catch-up',run:function(){showCatchupMenu(c)}});
    if(favorites().has(channelKey(c))){menuItems.push({label:'تحريك المفضلة لفوق',run:function(){moveFavorite(c,-1)}});menuItems.push({label:'تحريك المفضلة لتحت',run:function(){moveFavorite(c,1)}})}
    menuItems.push({label:'المجموعات الخاصة',run:function(){showCustomGroupMenu(c)}});
    menuItems.push({label:lockedGroups().indexOf(currentGroup().name)>=0?'فتح قفل المجموعة':'قفل المجموعة بالـPIN',run:function(){toggleGroupLock(c)}});
    menuItems.push({label:'تسجيل برنامج DVR',run:function(){showRecordMenu(c)}});
    menuItems.push({label:'تذكير ببرنامج',run:function(){showReminderMenu(c)}});
  }
  menuIndex=0;drawMenu();
}
function drawMenu(){$('menu').innerHTML=menuItems.map(function(m,i){return '<div class="menuItem '+(i===menuIndex?'focus':'')+'">'+esc(m.label)+'</div>'}).join('');$('menu').classList.remove('hidden')}
var lockExpected='';
function showLock(done,expected,title,text){
  lockExpected=expected||settings.lockPin;
  var titleEl=$('lockTitle'),textEl=$('lockText');
  if(titleEl)titleEl.textContent=title||'Nour TV';
  if(textEl)textEl.textContent=text||'Enter the PIN';
  $('pinMsg').textContent='';
  $('lock').classList.remove('hidden');pinTyped='';drawPin();showLock.done=done;
}
function drawPin(){$('pinDots').textContent='●'.repeat(pinTyped.length)+'○'.repeat(Math.max(0,4-pinTyped.length))}
function pinKey(d){pinTyped+=d;drawPin();if(lockExpected==='ACTIVATION'&&ACTIVATION_SERVER_URL&&pinTyped.length>=8){
    var codeToCheck=pinTyped;pinTyped='';
    activationServerPost('/activate',{deviceId:activationDeviceId(),code:codeToCheck}).then(function(st){
      if(st.activated){unlocked=true;$('lock').classList.add('hidden');if(showLock.done)showLock.done()}
    }).catch(function(err){$('pinMsg').textContent=err&&err.status===403?'كود التفعيل غلط':err&&err.status===429?'محاولات كتير، استنى شوية وجرّب تاني':'سيرفر التفعيل مش متاح، اتأكد من النت وجرّب تاني';drawPin()});
    return;
  }
  var pinOk=lockExpected!=='ACTIVATION'&&pinTyped===lockExpected;if(pinOk){unlocked=true;$('lock').classList.add('hidden');if(showLock.done)showLock.done()}else if(lockExpected&&pinTyped.length>=(lockExpected==='ACTIVATION'?8:lockExpected.length)){$('pinMsg').textContent=lockExpected==='ACTIVATION'?'كود التفعيل غلط':'Wrong PIN';pinTyped='';setTimeout(drawPin,500)}}

function settingEls(){return document.querySelectorAll('.setRow')}
function focusSetting(){var els=settingEls();Array.prototype.forEach.call(els,function(e){e.classList.remove('focus')});var el=els[focusIndex];if(el){el.classList.add('focus');el.scrollIntoView({block:'center'})}}
function moveSetting(delta){var els=settingEls();if(!els.length)return;focusIndex=(focusIndex+delta+els.length)%els.length;focusSetting()}
function onRemoteKey(e){
  var code=window.NourRemote?NourRemote.normalize(e):e.keyCode;var kd=$('keyDiag');if(kd)kd.textContent='v'+APP_VERSION;
  if(code===447||code===448||code===449){
    try{var ac=window.tizen&&tizen.tvaudiocontrol;if(ac){if(code===447)ac.setVolumeUp();else if(code===448)ac.setVolumeDown();else ac.setMute(!ac.isMute())}}catch(err){}
    return;
  }
  if(code===10182){e.preventDefault();try{tizen.application.getCurrentApplication().exit()}catch(err){}return}
  if(!unlocked){if(code>=48&&code<=57)pinKey(String(code-48));else if(code===10009||code===27){if(lockCancel){var cancel=lockCancel;lockCancel=null;unlocked=true;$('lock').classList.add('hidden');cancel()}else{try{tizen.application.getCurrentApplication().exit()}catch(err){}}}return}
  if(!$('menu').classList.contains('hidden')){e.preventDefault();if(code===38)menuIndex=(menuIndex-1+menuItems.length)%menuItems.length;else if(code===40)menuIndex=(menuIndex+1)%menuItems.length;else if(code===13){$('menu').classList.add('hidden');menuItems[menuIndex].run();return}else if(code===10009||code===27){$('menu').classList.add('hidden');return}drawMenu();return}
  var active=document.activeElement,editing=active&&/INPUT|SELECT/.test(active.tagName);
  if(editing){if(code===13||code===10009||code===27){e.preventDefault();active.blur();if(screen==='settings')focusSetting();else{if(screen==='search')focusIndex=searchResults.length?1:0;render()}}return}
  if(code===458){e.preventDefault();go('guide');return}
  if(code===10073){e.preventDefault();go('live');return}
  if(code===18||code===406){e.preventDefault();go('settings');return}
  if(code===10221){e.preventDefault();showTrackMenu('TEXT');return}
  if(code===10135){e.preventDefault();openMenu(focusedChannel());return}
  if(code===10190){e.preventDefault();zap(-1);return}
  if(code===413){e.preventDefault();stopPlayer();document.body.classList.remove('playing');render();return}
  if(code===415||code===10252){e.preventDefault();if(document.body.classList.contains('playing')){if(isPaused)togglePause()}else{var c0=focusedChannel();if(c0)play(c0)}return}
  if(code===19){e.preventDefault();if(!isPaused)togglePause();return}
  if(code===417){e.preventDefault();if(currentPlaying&&currentPlaying.vodType)seekBy(30);else zap(1);return}
  if(code===412){e.preventDefault();if(currentPlaying&&currentPlaying.vodType)seekBy(-30);else zap(-1);return}
  if((code===427||code===428)&&!document.body.classList.contains('playing'))code=(code===427?38:40);
  if(code===403){loadPlaylist(true);return}
  if(code===404){go('favorites');return}
  if(code===405||code===457){openMenu(focusedChannel());return}
  if(code===427){zap(1);return}
  if(code===428){zap(-1);return}
  if(code>=48&&code<=57&&focusZone!=='sidebar'&&screen!=='settings'&&screen!=='search'){digitBuffer+=String(code-48);toast('Channel '+digitBuffer);clearTimeout(digitTimer);digitTimer=setTimeout(function(){var n=+digitBuffer-1;digitBuffer='';var c=channels[n];if(c&&(showHidden||!hiddenSet().has(channelKey(c))))play(c);else if(c)toast('Channel is hidden')},1200);return}
  if(document.body.classList.contains('playing')&&(code===38||code===40||code===37||code===39||code===13)){
    e.preventDefault();
    if(currentPlaying&&currentPlaying.vodType&&(code===37||code===39))seekBy(code===39?30:-30);
    else if(code===38&&!(currentPlaying&&currentPlaying.vodType))zap(1);
    else if(code===40&&!(currentPlaying&&currentPlaying.vodType))zap(-1);
    else if(code===13)togglePause();
    else if(currentPlaying)showInfo(currentPlaying);
    return;
  }
  if(code===10009||code===27){e.preventDefault();if(document.body.classList.contains('playing')){stopPlayer();document.body.classList.remove('playing');render()}else if(focusZone!=='sidebar'){focusZone='sidebar';render()}else if(screen!=='home'){screen='home';navIndex=0;render()}else{try{tizen.application.getCurrentApplication().exit()}catch(err){}}return}
  if(screen==='details'&&focusZone!=='sidebar'){
    if(code===38){e.preventDefault();focusIndex=(focusIndex+2)%3;render()}
    else if(code===40){e.preventDefault();focusIndex=(focusIndex+1)%3;render()}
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
  if(screen==='settings'&&focusZone!=='sidebar'){
    if(code===38){e.preventDefault();moveSetting(-1)}
    else if(code===40){e.preventDefault();moveSetting(1)}
    else if(code===37){e.preventDefault();focusZone='sidebar';render()}
    else if(code===13){e.preventDefault();activateSetting()}
    return;
  }
  if(code===38||code===40){
    e.preventDefault();var delta=code===38?-1:1;
    if(focusZone==='sidebar'){navIndex=(navIndex+delta+nav.length)%nav.length}
    else if(screen==='home'&&playlist()){if(focusIndex===6||focusIndex===7)focusIndex=delta>0?0:focusIndex;else if(focusIndex<6)focusIndex=delta>0?10:6;else if(focusIndex<20)focusIndex=delta>0?20+(focusIndex-10):focusIndex-10;else focusIndex=delta>0?focusIndex:10+(focusIndex-20)}
    else if(focusZone==='groups'&&(screen==='movies'||screen==='series')){if(vodCats.length){vodCatIndex=(vodCatIndex+delta+vodCats.length)%vodCats.length;loadVodItems()}}
    else if(focusZone==='groups'){var prevGroup=groupIndex,prevScreen=screen;groupIndex=(groupIndex+delta+groups.length)%groups.length;focusIndex=0;screen=groupScreen(groups[groupIndex].name);ensureGroupUnlocked(groupIndex,function(){render()},prevGroup,prevScreen);return}
    else if(focusZone==='channels'){var len=(screen==='movies'||screen==='series')?vodItems.length:(currentGroup()?currentGroup().items.length:0);if(len)focusIndex=(focusIndex+delta+len)%len}
    else if(screen==='guide'){var gl=channels.length;if(gl)focusIndex=(focusIndex+delta+gl)%gl}
    else if(screen==='search'){var rl=document.querySelectorAll('#results .row').length;focusIndex=Math.max(0,Math.min(rl,focusIndex+delta))}
    render();return;
  }
  if(code===37){
    e.preventDefault();
    if(focusZone==='channels')focusZone='groups';
    else if(focusZone==='groups')focusZone='sidebar';
    else if(focusZone==='main'&&screen==='home'&&playlist()&&focusIndex===7)focusIndex=6;
    else if(focusZone==='main'&&screen==='home'&&playlist()&&((focusIndex>0&&focusIndex<6)||(focusIndex>10&&focusIndex<16)||(focusIndex>20&&focusIndex<26)))focusIndex--;
    else if(focusZone==='main')focusZone='sidebar';
    render();return;
  }
  if(code===39){
    e.preventDefault();
    if(focusZone==='sidebar'){focusZone=(screen==='live'||screen==='favorites'||screen==='sport'||screen==='movies'||screen==='series')?'groups':'main';if(screen==='settings')setTimeout(focusSetting,50)}
    else if(focusZone==='groups')focusZone='channels';
    else if(focusZone==='main'&&screen==='home'&&playlist()&&focusIndex===6)focusIndex=7;
    else if(focusZone==='main'&&screen==='home'&&playlist()&&(focusIndex<5||(focusIndex>=10&&focusIndex<15)||(focusIndex>=20&&focusIndex<25)))focusIndex++;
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
if(settings.refreshMinutes>0)setInterval(function(){loadPlaylist(true)},settings.refreshMinutes*60000);
setInterval(function(){checkReminders();checkRecordings()},30000);checkReminders();checkRecordings();
setTimeout(checkActivationServer,3000);setTimeout(checkForUpdate,5000);setTimeout(countInstallOnce,8000);setInterval(checkForUpdate,6*3600000);
buildGroups();
function showActivationLock(after){
  unlocked=false;
  showLock(function(){
    activated=true;save('activated',true);toast('تم تفعيل Nour TV');
    if(after)after();
  },'ACTIVATION','انتهت فترة الاستخدام','نزّل النسخة الجديدة وفعّل البرنامج بكود التفعيل'+(tvDeviceId()?' · رقم الجهاز: '+tvDeviceId():''));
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
