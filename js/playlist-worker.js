/* Background M3U parser so large playlists do not freeze the TV UI. */
function attr(line,name){var m=line.match(new RegExp(name+'="([^"]*)"','i'));return m?m[1]:''}
self.onmessage=function(e){
  try{
    var lines=String(e.data||'').split(/\r?\n/),out=[],epgUrl='',meta=null;
    for(var i=0;i<lines.length;i++){var line=lines[i].trim();
      if(line.indexOf('#EXTM3U')===0){epgUrl=attr(line,'url-tvg')||attr(line,'x-tvg-url')}
      else if(line.indexOf('#EXTINF')===0){var comma=line.indexOf(',',line.lastIndexOf('"'));if(comma<0)comma=line.indexOf(',');meta={name:comma>=0?line.slice(comma+1).trim():'Channel',logo:attr(line,'tvg-logo'),id:attr(line,'tvg-id'),group:attr(line,'group-title')||'All channels'}}
      else if(line&&line[0]!=='#'&&meta){if(!/\/(movie|series)\//i.test(line)&&out.length<20000){meta.url=line;meta.index=out.length;out.push(meta)}meta=null}
    }
    self.postMessage({ok:true,result:{channels:out,epgUrl:epgUrl.split(',')[0]}});
  }catch(err){self.postMessage({ok:false,error:String(err&&err.message||err)})}
};
