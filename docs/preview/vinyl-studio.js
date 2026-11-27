(() => {
  'use strict';
  const root = document.getElementById('vinyl-studio');
  const $ = selector => root.querySelector(selector);
  const $$ = selector => [...root.querySelectorAll(selector)];
  const key = 'dsh-vinyl-design-preview:v1';
  const defaults = { theme: 'light', playing: true, style: 'vinyl', speed: '45', enabled: true, lyrics: true, arm: true, size: 110, index: 1, cover: '', disc: '', leftRatio: .30, midRatio: .39, position: null };
  const tracks = [
    { name: "Isn't She Lovely", artist: 'Stevie Wonder', duration: 394, art: 'lovely', caption: 'SONGS\nIN THE KEY', lyric: "Isn't she lovely", translation: '她如此可爱' },
    { name: 'We Are the World', artist: 'USA for Africa · 1985', duration: 427, art: 'world', caption: 'WE ARE\nTHE WORLD', lyric: 'The greatest gift of all', translation: '这是最珍贵的礼物' },
    { name: 'I Just Called to Say I Love You', artist: 'Stevie Wonder', duration: 261, art: 'sun', caption: 'STEVIE\nWONDER', lyric: 'I just called to say I love you', translation: '只想告诉你，我爱你' },
    { name: 'Superstition', artist: 'Stevie Wonder', duration: 240, art: 'green', caption: 'TALKING\nBOOK', lyric: 'Very superstitious', translation: '所有那些迷信' },
    { name: 'Sir Duke', artist: 'Stevie Wonder', duration: 233, art: 'sun', caption: 'STEVIE\nWONDER', lyric: 'Music is a world within itself', translation: '音乐，自成一个世界' },
    { name: "Blowin’ in the Wind", artist: 'Bob Dylan', duration: 369, art: 'cream', caption: 'THE FREE\nWHEELIN’', lyric: 'The answer is blowin’ in the wind', translation: '答案在风中飘荡' },
    { name: 'What a Wonderful World', artist: 'Louis Armstrong', duration: 140, art: 'blue', caption: 'WHAT A\nWORLD', lyric: 'What a wonderful world', translation: '多么美好的世界' },
    { name: 'Here Comes the Sun', artist: 'The Beatles', duration: 185, art: 'green', caption: 'ABBEY\nROAD', lyric: 'Here comes the sun', translation: '阳光就要来了' },
    { name: 'Dream a Little Dream of Me', artist: 'Ella Fitzgerald', duration: 188, art: 'blue', caption: 'DREAM\nA LITTLE', lyric: 'Dream a little dream of me', translation: '愿我轻轻走进你的梦' },
    { name: 'Imagine', artist: 'John Lennon', duration: 183, art: 'cream', caption: 'IMAGINE', lyric: 'You may say I’m a dreamer', translation: '也许你会说，我是个梦想家' }
  ];
  const queue = Array.from({length: 30}, (_, i) => ({ ...tracks[i % tracks.length] }));
  const builtinStyles = [ {name:'墨玉金环',src:'../../styles/noir.png'}, {name:'奶油纹路',src:'../../styles/cream.png'}, {name:'霓虹刻纹',src:'../../styles/neon.png'} ];
  const builtinCovers = ['aurora','sunset','abyss','sakura','graphite','lime'].map((name,i)=>({name:['极光','落日','深海','樱雾','石墨','青柠'][i],src:`../../covers/${name}.png`}));
  let state;
  try { state = {...defaults,...JSON.parse(localStorage.getItem(key) || '{}')}; } catch {state={...defaults};}
  state.index = Number.isInteger(state.index) ? Math.max(0,Math.min(29,state.index)) : 1;
  state.size = Math.max(48,Math.min(640,Number(state.size)||110));
  if (!['vinyl','silver','neon','custom'].includes(state.style)) state.style='vinyl';
  if (!['33','45','78'].includes(state.speed)) state.speed='45';
  const userStyles = [], userCovers = [];
  const speedSeconds = {'33':2.4,'45':1.7,'78':1.1};
  let elapsed = 42, toastTimer, lyricTimer, uploadKind = 'cover';
  const formatTime = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`;
  function save(){try{localStorage.setItem(key,JSON.stringify(state));}catch{toast('图片仅保留在当前预览，其他设置仍可操作');}}
  function toast(message){const element=document.getElementById('toast');element.textContent=message;element.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>element.classList.remove('show'),2400);}
  function svg(name){return `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;}
  function artContents(track){return track.caption.split('\n').join('<br>');}
  function renderQueue(){
    const list=$('#queue-list'),scroll=list.scrollLeft;list.replaceChildren();
    queue.forEach((track,index)=>{
      const card=document.createElement('button');card.type='button';card.className=`vp-qcard${index===state.index?' on':''}`;card.setAttribute('aria-label',`${index+1}. ${track.name}，${track.artist}`);card.setAttribute('aria-current',index===state.index?'true':'false');card.dataset.index=String(index);
      card.innerHTML=`<span class="vp-qcover art-${track.art}" aria-hidden="true">${artContents(track)}</span><span class="vp-qtext"><span class="vp-qname">${track.name}</span><span class="vp-qartist">${track.artist.split(' · ')[0]}</span></span>${index===state.index?'<span class="queue-playing" aria-hidden="true"><i></i><i></i><i></i></span>':`<span class="vp-qdur">${formatTime(track.duration)}</span>`}`;
      card.title=track.name;card.addEventListener('click',()=>select(index));list.append(card);
    });
    $('#queue-position').textContent=`${String(state.index+1).padStart(2,'0')} / 30`;
    list.scrollLeft=scroll;
    $('.edition').textContent=`STEREO / ${String(state.index+1).padStart(2,'0')}`;
  }
  function setLyric(){const track=queue[state.index],lines=$('.lyric-lines');lines.classList.remove('entering');lines.classList.add('changing');clearTimeout(lyricTimer);lyricTimer=setTimeout(()=>{$('#lyric-text').textContent=track.lyric;$('#lyric-translation').textContent=track.translation;lines.classList.remove('changing');lines.style.transition='none';lines.classList.add('entering');void lines.offsetHeight;lines.style.transition='';requestAnimationFrame(()=>lines.classList.remove('entering'));},160);}
  function select(index){state.index=(index+queue.length)%queue.length;elapsed=0;render();save();setLyric();const active=$('.vp-qcard.on');active?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'});}
  function setBackground(element,image){element.style.backgroundImage=image?`url(${JSON.stringify(image)})`:'';}
  function renderCover(){
    const track=queue[state.index], label=$('.vp-label'), image=label.querySelector('img'), artwork=label.querySelector('.record-label-art');
    if(state.cover){image.src=state.cover;image.hidden=false;artwork.hidden=true;}
    else{image.removeAttribute('src');image.hidden=true;artwork.hidden=false;artwork.className=`record-label-art art-${track.art}`;artwork.innerHTML=`<small>${track.artist==='USA for Africa · 1985'?'UNITED ARTISTS':'SIDE A · STEREO'}</small><strong>${artContents(track)}</strong><span>33⅓ / 45 RPM</span>`;}
    setBackground($('.mini-label'),state.cover);
  }
  function renderGalleries(){
    for(const [id,items,kind] of [['style-gallery',[...builtinStyles,...userStyles],'styles'],['cover-gallery',[...builtinCovers,...userCovers],'covers']]){
      const gallery=$(`#${id}`),scroll=gallery.scrollLeft;gallery.replaceChildren();
      items.forEach(item=>{const button=document.createElement('button');button.type='button';button.className=`library-tile ${kind==='styles'?'disc-tile':''}`;button.title=item.name;button.setAttribute('aria-label',`${kind==='styles'?'选择样式':'选择封面'}：${item.name}`);button.setAttribute('aria-pressed',String((kind==='styles'?state.disc:state.cover)===item.src));const img=document.createElement('img');img.alt='';img.src=item.src;button.append(img);button.addEventListener('click',()=>{if(kind==='styles'){state.disc=item.src;state.style='custom';}else state.cover=item.src;render();save();});gallery.append(button);});
      $(`#${kind==='styles'?'styles':'covers'}-count`).textContent=String(items.length);
      gallery.scrollLeft=scroll;
    }
  }
  function render(){
    document.documentElement.dataset.theme=state.theme;
    const theme=$('#theme-toggle');theme.innerHTML=svg(state.theme==='dark'?'sun':'moon')+`<span>${state.theme==='dark'?'亮色':'暗色'}</span>`;theme.setAttribute('aria-label',`切换到${state.theme==='dark'?'亮色':'暗色'}主题`);
    root.classList.toggle('is-paused',!state.playing);root.classList.toggle('lyrics-hidden',!state.lyrics);root.classList.toggle('no-arm',!state.arm);
    const stage=$('#main-stage');stage.className=`vp-stage style-${state.style}${state.disc?' has-disc':''}`;
    $('.vp-disc').classList.toggle('spin',state.playing);$('.vp-disc').style.animationDuration=`${speedSeconds[state.speed]}s`;
    setBackground($('.vp-disc'),state.disc);
    setBackground($('.mini-disc'),state.disc);
    $('.vp-title').textContent=queue[state.index].name;$('.vp-title').title=queue[state.index].name;$('.vp-artist').textContent=queue[state.index].artist;
    $$('.play-button').forEach(b=>{b.innerHTML=svg(state.playing?'pause':'play');b.setAttribute('aria-label',state.playing?'暂停':'播放');});
    $('.play-text').innerHTML=svg(state.playing?'pause':'play')+`<span>${state.playing?'暂停播放':'开始播放'}</span>`;
    $$('[data-style]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.style===state.style)));
    $$('[data-speed]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.speed===state.speed)));
    $('#speed-slider').value=String(['33','45','78'].indexOf(state.speed));$('#speed-slider').setAttribute('aria-valuetext',`${state.speed==='33'?'33又三分之一':state.speed}转每分钟`);$('#speed-output').innerHTML=`${state.speed==='33'?'33⅓':state.speed} <small>RPM</small>`;
    for(const [id,property] of [['enabled-toggle','enabled'],['lyrics-toggle','lyrics'],['arm-toggle','arm']]) $(`#${id}`).checked=state[property];
    $('#size-slider').value=String(state.size);$('#size-slider').style.setProperty('--range-percent',`${(state.size-48)/592*100}%`);$('#size-output').innerHTML=`${state.size} <small>px</small>`;
    const widget=$('#floating-widget');widget.hidden=!state.enabled;widget.className=`floating-widget style-${state.style}`;widget.style.setProperty('--spin-duration',`${speedSeconds[state.speed]}s`);const availableHeight=$('#floating-bounds').clientHeight;const previewSize=Math.max(40,Math.min(state.size,availableHeight-3,116));widget.style.width=`${previewSize}px`;widget.style.height=`${previewSize}px`;widget.title=`悬浮尺寸 ${state.size}px · 此处按比例缩略显示`;
    if(state.position){widget.style.left=`${Math.min(state.position.x,Math.max(0,$('#floating-bounds').clientWidth-previewSize))}px`;widget.style.top=`${Math.min(state.position.y,Math.max(0,availableHeight-previewSize))}px`;widget.style.right='auto';widget.style.bottom='auto';}else{widget.style.left='';widget.style.top='';widget.style.right='0';widget.style.bottom='3px';}
    renderCover();renderQueue();renderGalleries();updateTime();
  }
  function updateTime(){$('#playback-time').innerHTML=`${formatTime(elapsed)} <span>/ ${formatTime(queue[state.index].duration)}</span>`;}
  $$('[data-action]').forEach(button=>button.addEventListener('click',()=>{if(button.dataset.action==='play'){state.playing=!state.playing;render();save();}else select(state.index+(button.dataset.action==='prev'?-1:1));}));
  $$('[data-speed]').forEach(button=>button.addEventListener('click',()=>{state.speed=button.dataset.speed;render();save();}));
  $('#speed-slider').addEventListener('input',event=>{state.speed=['33','45','78'][Number(event.currentTarget.value)];render();save();});
  $$('[data-style]').forEach(button=>button.addEventListener('click',()=>{state.style=button.dataset.style;if(state.style!=='custom')state.disc='';render();save();}));
  for(const [id,property] of [['enabled-toggle','enabled'],['lyrics-toggle','lyrics'],['arm-toggle','arm']]) $(`#${id}`).addEventListener('change',event=>{state[property]=event.currentTarget.checked;render();save();});
  $('#size-slider').addEventListener('input',event=>{state.size=Number(event.currentTarget.value);render();save();});
  $('#theme-toggle').addEventListener('click',()=>{state.theme=state.theme==='light'?'dark':'light';render();save();});
  $('#clear-disc').addEventListener('click',()=>{state.disc='';if(state.style==='custom')state.style='vinyl';render();save();toast('已恢复碟面纹理');});
  $('#default-cover').addEventListener('click',()=>{state.cover='';render();save();toast('已恢复当前曲目的默认封面');});
  $('#reset-position').addEventListener('click',()=>{state.position=null;render();save();toast('悬浮唱片已回到右下角');});
  $('#reset-all').addEventListener('click',()=>{const theme=state.theme;state={...defaults,theme};elapsed=42;applyColumns();render();setLyric();save();toast('已恢复默认设置');});
  $$('[data-gallery]').forEach(b=>b.addEventListener('click',()=>$('#cover-gallery').scrollBy({left:b.dataset.gallery==='next'?160:-160,behavior:'smooth'})));
  $$('[data-queue]').forEach(b=>b.addEventListener('click',()=>$('#queue-list').scrollBy({left:b.dataset.queue==='next'?450:-450,behavior:'smooth'})));
  $('#queue-list').addEventListener('wheel',event=>{if(Math.abs(event.deltaY)>Math.abs(event.deltaX)){event.preventDefault();$('#queue-list').scrollLeft+=event.deltaY;}},{passive:false});
  const imagePicker=document.getElementById('image-picker'),folderPicker=document.getElementById('folder-picker');
  $$('[data-upload]').forEach(b=>b.addEventListener('click',()=>{uploadKind=b.dataset.upload;imagePicker.multiple=uploadKind==='styles';imagePicker.value='';imagePicker.click();}));
  $$('[data-folder]').forEach(b=>b.addEventListener('click',()=>{uploadKind=b.dataset.folder;folderPicker.value='';folderPicker.click();}));
  async function imageData(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('图片读取失败'));reader.onload=()=>{const image=new Image();image.onerror=()=>reject(new Error('图片无法解码'));image.onload=()=>{const canvas=document.createElement('canvas');canvas.width=canvas.height=384;const ctx=canvas.getContext('2d');const ratio=Math.max(384/image.width,384/image.height);ctx.drawImage(image,(384-image.width*ratio)/2,(384-image.height*ratio)/2,image.width*ratio,image.height*ratio);resolve(canvas.toDataURL('image/jpeg',.82));};image.src=reader.result;};reader.readAsDataURL(file);});}
  async function importImages(files,isFolder){
    const images=[...files].filter(f=>f.type.startsWith('image/'));if(!images.length){toast('请选择图片文件');return;}
    const collection=uploadKind==='styles'?userStyles:userCovers,builtins=uploadKind==='styles'?builtinStyles:builtinCovers;
    const limit=uploadKind==='disc'?1:uploadKind==='cover'?Math.min(1,Math.max(0,100-userCovers.length-builtinCovers.length)):Math.max(0,100-collection.length-builtins.length);let imported=0;
    try{for(const file of images.slice(0,limit)){const src=await imageData(file);if(uploadKind==='disc'){state.disc=src;state.style='custom';}else if(uploadKind==='cover'){state.cover=src;userCovers.push({name:file.name,src});}else collection.push({name:file.name,src});imported++;}
      if(isFolder){const name=images[0].webkitRelativePath.split('/')[0]||'本地文件夹';$(`#${uploadKind==='styles'?'style':'cover'}-folder-name`).textContent=name;}
      render();save();toast(imported?`已导入 ${imported} 张图片`:'图片库已达到100张上限');
    }catch(error){toast(error.message);}
  }
  imagePicker.addEventListener('change',()=>importImages(imagePicker.files,false));folderPicker.addEventListener('change',()=>importImages(folderPicker.files,true));
  const columns=$('.vp-cols');
  function applyColumns(){const usable=columns.clientWidth-28,minLeft=240,minMid=280,minRight=280;const leftMax=Math.max(minLeft,Math.min(440,usable-minMid-minRight));const left=Math.max(minLeft,Math.min(leftMax,usable*state.leftRatio));const midMax=Math.max(minMid,Math.min(520,usable-left-minRight));const mid=Math.max(minMid,Math.min(midMax,usable*state.midRatio));columns.style.setProperty('--left-width',`${left}px`);columns.style.setProperty('--mid-width',`${mid}px`);}
  $$('.vp-split').forEach(handle=>{
    handle.addEventListener('pointerdown',event=>{event.preventDefault();handle.setPointerCapture(event.pointerId);handle.classList.add('is-dragging');const start=event.clientX,usable=columns.clientWidth-28,left=$('.vp-left').getBoundingClientRect().width,mid=$('.vp-colA').getBoundingClientRect().width;
      const move=e=>{const delta=e.clientX-start;if(handle.dataset.split==='left')state.leftRatio=Math.max(250,Math.min(440,usable-mid-280,left+delta))/usable;else state.midRatio=Math.max(310,Math.min(520,usable-left-280,mid+delta))/usable;applyColumns();};
      const stop=()=>{handle.classList.remove('is-dragging');handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',stop);handle.removeEventListener('pointercancel',stop);save();};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',stop);handle.addEventListener('pointercancel',stop);
    });
    handle.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const property=handle.dataset.split==='left'?'leftRatio':'midRatio';state[property]=Math.max(.2,Math.min(.44,state[property]+(event.key==='ArrowLeft'?-.01:.01)));applyColumns();save();});
  });
  let moved=false;
  $('#floating-widget').addEventListener('pointerdown',event=>{if(event.button!==0)return;const element=event.currentTarget,bounds=$('#floating-bounds'),box=element.getBoundingClientRect(),parent=bounds.getBoundingClientRect();const startX=event.clientX,startY=event.clientY,initialX=box.left-parent.left,initialY=box.top-parent.top;let dragging=false;moved=false;element.setPointerCapture(event.pointerId);
    const move=e=>{if(Math.hypot(e.clientX-startX,e.clientY-startY)>4)dragging=true;if(!dragging)return;moved=true;state.position={x:Math.max(0,Math.min(bounds.clientWidth-box.width,initialX+e.clientX-startX)),y:Math.max(0,Math.min(bounds.clientHeight-box.height,initialY+e.clientY-startY))};element.style.left=`${state.position.x}px`;element.style.top=`${state.position.y}px`;element.style.right=element.style.bottom='auto';};
    const stop=()=>{element.removeEventListener('pointermove',move);element.removeEventListener('pointerup',stop);element.removeEventListener('pointercancel',stop);save();};element.addEventListener('pointermove',move);element.addEventListener('pointerup',stop);element.addEventListener('pointercancel',stop);
  });
  $('#floating-widget').addEventListener('click',()=>{if(moved){moved=false;return;}state.playing=!state.playing;render();save();});
  $('#floating-widget').addEventListener('wheel',event=>{event.preventDefault();state.size=Math.max(48,Math.min(640,state.size+(event.deltaY<0?8:-8)));render();save();},{passive:false});
  $('#floating-widget').addEventListener('contextmenu',event=>{event.preventDefault();$('#size-slider').focus();toast('可在右侧调整悬浮唱片设置');});
  new ResizeObserver(()=>{applyColumns();const box=$('.turntable-space');$('#main-stage').style.setProperty('--disc-size',`${Math.max(120,Math.min(box.clientWidth-16,box.clientHeight-12,320))}px`);const widget=$('#floating-widget'),height=$('#floating-bounds').clientHeight;const size=Math.max(40,Math.min(state.size,height-3,116));widget.style.width=widget.style.height=`${size}px`;}).observe(root);
  new ResizeObserver(()=>{const box=$('.turntable-space');$('#main-stage').style.setProperty('--disc-size',`${Math.max(120,Math.min(box.clientWidth-16,box.clientHeight-12,320))}px`);}).observe($('.turntable-space'));
  render();applyColumns();setLyric();
  setInterval(()=>{if(!state.playing)return;elapsed++;if(elapsed>=queue[state.index].duration)select(state.index+1);else updateTime();},1000);
})();
