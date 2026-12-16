/* Background Xtream JSON mapper so huge live/VOD lists do not freeze the TV UI. */
var ADULT=/adult|xxx|\+18|18\+|porn|erotic|للكبار|اباحي|إباحي/i;
function enc(s){return encodeURIComponent(s)}
self.onmessage=function(e){
  try{
    var d=e.data,list=JSON.parse(d.text),out=[],cats=d.cats||{},i,it,name,group;
    if(!Array.isArray(list))throw new Error('not an array');
    if(d.kind==='live'){
      for(i=0;i<list.length&&out.length<20000;i++){
        it=list[i];name=it.name||'Channel';group=cats[it.category_id]||'Live TV';
        if(d.showAdult!=='on'&&ADULT.test(group+' '+name))continue;
        out.push({name:name,logo:it.stream_icon||'',id:it.epg_channel_id||'',group:group,index:out.length,streamId:it.stream_id,archive:+it.tv_archive===1,archiveDays:+it.tv_archive_duration||0,key:name+'|'+group,
          url:d.host+'/live/'+enc(d.user)+'/'+enc(d.pass)+'/'+it.stream_id+'.ts'});
      }
    }else{
      for(i=0;i<list.length&&out.length<80000;i++){
        it=list[i];name=it.name;if(!name)continue;group=cats[it.category_id]||'';
        if(d.showAdult!=='on'&&ADULT.test(group+' '+name))continue;
        if(d.mode==='movies'){
          if(!it.stream_id)continue;var ext=it.container_extension||'mp4';
          out.push({name:name,logo:it.stream_icon||'',group:group,index:out.length,vodType:'movie',streamId:String(it.stream_id),ext:ext,url:d.host+'/movie/'+enc(d.user)+'/'+enc(d.pass)+'/'+it.stream_id+'.'+ext});
        }else{
          if(!it.series_id)continue;
          out.push({name:name,logo:it.cover||'',group:group,index:out.length,vodType:'series',seriesId:String(it.series_id)});
        }
      }
    }
    self.postMessage({ok:true,result:out});
  }catch(err){self.postMessage({ok:false,error:String(err&&err.message||err)})}
};
