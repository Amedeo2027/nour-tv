/* Nour TV remote module: Samsung AA59-00741A and standard Tizen remotes. */
(function(){
  var KEY_NAMES={ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40,Left:37,Up:38,Right:39,Down:40,Enter:13,Return:13,XF86Back:10009,XF86Exit:10182,XF86Red:403,XF86Green:404,XF86Yellow:405,XF86Blue:406,XF86RaiseChannel:427,XF86LowerChannel:428,XF86Info:457,XF86SimpleMenu:10135,XF86PreviousChannel:10190,XF86AudioPlay:415,XF86AudioPause:19,XF86AudioStop:413,XF86AudioRewind:412,XF86AudioNext:417,XF86AudioRaiseVolume:447,XF86AudioLowerVolume:448,XF86AudioMute:449};
  var REGISTER=['ColorF0Red','ColorF1Green','ColorF2Yellow','ColorF3Blue','ChannelUp','ChannelDown','Info','ChannelList','PreviousChannel','Guide','Tools','Menu','Exit','MediaPlay','MediaPause','MediaStop','MediaRewind','MediaFastForward','MediaPlayPause','Teletext','Caption','PictureSize','E-Manual','0','1','2','3','4','5','6','7','8','9'];
  function normalize(e){var code=e.keyCode||e.which||0;if(!code&&e.key&&KEY_NAMES[e.key])code=KEY_NAMES[e.key];return code}
  function register(){try{if(!window.tizen||!tizen.tvinputdevice)return;var names=REGISTER.slice();try{var supported=tizen.tvinputdevice.getSupportedKeys();if(supported)supported.forEach(function(k){if(k&&k.name&&!/volume|mute/i.test(k.name))names.push(k.name)})}catch(e){}names.forEach(function(k){try{tizen.tvinputdevice.registerKey(k)}catch(e){}})}catch(e){}}
  window.NourRemote={normalize:normalize,register:register};
})();
