/* Background XMLTV parser. Regex based because DOMParser is unavailable in some TV workers. */
function decode(s){return String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&').trim()}
function attr(tag,name){var m=tag.match(new RegExp(name+'="([^"]*)"','i'));return m?decode(m[1]):''}
function xmltvDate(s){var m=String(s||'').match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})\s*([+-]\d{4})?/);if(!m)return 0;var d=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6]);if(m[7]){var sign=m[7][0]==='+'?1:-1;d-=sign*((+m[7].slice(1,3))*60+(+m[7].slice(3)))*60000}return d}
self.onmessage=function(e){
  try{
    var text=String(e.data.text||''),guideHours=+e.data.guideHours||24,names={},out={},now=Date.now(),until=now+guideHours*3600*1000,m;
    var idSet={},nameSet={},useFilter=false;
    (e.data.ids||[]).forEach(function(x){idSet[x]=1;useFilter=true});
    (e.data.names||[]).forEach(function(x){nameSet[x]=1;useFilter=true});
    var total=0;var chRe=/<channel\b([^>]*)>([\s\S]*?)<\/channel>/gi;
    while((m=chRe.exec(text))){var id=attr(m[1],'id');var dn=m[2].match(/<display-name[^>]*>([\s\S]*?)<\/display-name>/i);if(id)names[id]=dn?decode(dn[1]):id}
    var prRe=/<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
    while((m=prRe.exec(text))){
      var cid=attr(m[1],'channel');
      if(useFilter&&!idSet[cid]){var nmf=names[cid];if(!nmf||!nameSet[nmf.toLowerCase()])continue}
      var start=xmltvDate(attr(m[1],'start')),stop=xmltvDate(attr(m[1],'stop'));
      if(stop<now-48*3600000||start>until||total>=60000)continue;total++;
      var tm=m[2].match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      var item={start:start,stop:stop,title:tm?decode(tm[1]):''};
      (out[cid]=out[cid]||[]).push(item);
      var nm=names[cid];if(nm)(out['name:'+nm.toLowerCase()]=out['name:'+nm.toLowerCase()]||[]).push(item);
    }
    var keptNames={};Object.keys(out).forEach(function(k){if(k.indexOf('name:')!==0&&names[k])keptNames[k]=names[k]});
    self.postMessage({ok:true,result:{epg:out,names:keptNames}});
  }catch(err){self.postMessage({ok:false,error:String(err&&err.message||err)})}
};
