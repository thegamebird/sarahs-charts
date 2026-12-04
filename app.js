const $=id=>document.getElementById(id);let chart=null,page=1,grid=null,marks=new Set(),history=[],mode='mark',zoom=1,cal=null,busy=0,epoch=0,noticeTimer,writeQueue=Promise.resolve();
const key=(x,y)=>`${x},${y}`;const base=()=>`/api/charts/${chart.id}/pages/${page}`;
const api=window.chartAPI;
function post(url,data){return api(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})}
function notify(s){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,4500)}
function view(id){for(let s of ['login','library','editor'])$(s).hidden=s!==id;$('logout').hidden=id==='login'}
async function library(){epoch++;chart=null;try{let list=await api('/api/charts');view('library');$('cards').replaceChildren();for(let item of list){let card=document.createElement('article');card.className='chartcard';let img=document.createElement('img');img.className='cover';window.chartImage(item.id,1,900).then(u=>img.src=u).catch(()=>{});img.alt=item.title;img.loading='lazy';img.onclick=()=>openChart(item);let body=document.createElement('div');body.className='cardbody';let title=document.createElement('button');title.className='cardtitle';title.textContent=item.title;title.onclick=()=>openChart(item);let meta=document.createElement('p');meta.className='meta';meta.textContent=`${item.pages} ${item.pages===1?'page':'pages'}`;let actions=document.createElement('div');actions.className='actions';for(let [label,fn] of [['Rename',async()=>{let t=prompt('Chart name',item.title);if(t?.trim()){await post(`/api/charts/${item.id}/rename`,{title:t});library()}}],['Delete',async()=>{if(confirm(`Delete ${item.title} and its progress?`)){await post(`/api/charts/${item.id}/delete`,{});library()}}]]){let b=document.createElement('button');b.textContent=label;b.onclick=()=>fn().catch(e=>notify(e.message));actions.append(b)}body.append(title,meta,actions);card.append(img,body);$('cards').append(card)}}catch(e){view('login');if(e.message!=='Please sign in.')notify(e.message)}}
$('loginform').onsubmit=async e=>{e.preventDefault();try{await post('/api/login',{});library()}catch(e){notify(e.message)}};
$('logout').onclick=async()=>{await writeQueue;await post('/api/logout',{});epoch++;chart=null;view('login')};
$('file').onchange=async e=>{let f=e.target.files[0];if(!f)return;try{notify('Importing PDF…');let item=await api('/api/charts?title='+encodeURIComponent(f.name.replace(/\.pdf$/i,'')),{method:'POST',headers:{'Content-Type':'application/pdf'},body:f});await library();notify('Chart added. Open it to set the stitch grid.')}catch(e){notify(e.message)}finally{e.target.value=''}};
async function openChart(item){chart=item;page=1;view('editor');$('charttitle').textContent=item.title;$('original').removeAttribute('href');window.chartPDF(item.id).then(u=>{if(chart?.id===item.id)$('original').href=u}).catch(e=>notify(e.message));await loadPage()}
async function loadPage(){let id=++epoch;await writeQueue;if(id!==epoch)return;grid=null;marks=new Set();history=[];cal=null;zoom=1;updateMode('mark');$('instruction').hidden=true;$('progress').textContent='Loading…';$('pagecounter').textContent=`${page}/${chart.pages}`;$('prev').disabled=page===1;$('next').disabled=page===chart.pages;let img=$('chartimage');let url=base();$('sheet').style.visibility='hidden';try{let state=await api(url+'/state');if(id!==epoch)return;grid=state.grid;marks=new Set(state.marks.map(a=>key(...a)));await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Cannot load PDF page'));window.chartImage(chart.id,page,4200).then(u=>img.src=u).catch(reject)});if(id!==epoch)return;let c=$('overlay');c.width=img.naturalWidth;c.height=img.naturalHeight;$('sheet').style.visibility='visible';setZoom(1,false);$('viewport').scrollTo(0,0);draw();if(!grid){$('instruction').textContent='New page: tap Grid to set up the stitch squares.';$('instruction').hidden=false}}catch(e){notify(e.message)}}
function setZoom(z,anchor=true){let v=$('viewport'),s=$('sheet'),old=s.getBoundingClientRect(),vr=v.getBoundingClientRect();let cx=(vr.left+v.clientWidth/2-old.left)/Math.max(old.width,1),cy=(vr.top+v.clientHeight/2-old.top)/Math.max(old.height,1);zoom=Math.max(1,Math.min(24,z));s.style.width=Math.round((v.clientWidth-2)*zoom)+'px';$('zoomlabel').textContent=Math.round(zoom*100)+'%';if(anchor){let now=s.getBoundingClientRect();v.scrollLeft+=now.left+cx*now.width-(vr.left+v.clientWidth/2);v.scrollTop+=now.top+cy*now.height-(vr.top+v.clientHeight/2)}}
function updateMode(m){mode=m;$('markmode').classList.toggle('active',m==='mark');$('panmode').classList.toggle('active',m==='pan');$('hint').textContent=m==='mark'?'Tap to mark · Hold 1 second and paint · Pinch to zoom · Drag to move.':'Drag to move · Pinch to zoom.'}
function draw(){let c=$('overlay'),ctx=c.getContext('2d');ctx.clearRect(0,0,c.width,c.height);if(grid){let w=grid.w*c.width/grid.cols,h=grid.h*c.height/grid.rows;ctx.fillStyle='rgba(65, 155, 99, 0.56)';for(let k of marks){let [x,y]=k.split(',').map(Number);ctx.fillRect(grid.x*c.width+x*w,grid.y*c.height+y*h,w,h)}}$('progress').textContent=`${marks.size.toLocaleString()} squares marked on this page`;$('undo').disabled=!history.length;$('calibrate').disabled=marks.size>0;}
// Touch gestures: a tap marks, one finger drags, two fingers zoom around their midpoint.
const viewport=$('viewport'),sheet=$('sheet');
viewport.style.touchAction='none';sheet.style.touchAction='none';
function tapAt(clientX,clientY){let rect=sheet.getBoundingClientRect(),x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height;if(x<0||x>1||y<0||y>1)return;if(cal){calibrationTap(x,y);return}if(mode!=='mark')return;if(!grid){notify('Set the grid first.');return}let col=Math.floor((x-grid.x)/grid.w*grid.cols),row=Math.floor((y-grid.y)/grid.h*grid.rows);if(col>=0&&row>=0&&col<grid.cols&&row<grid.rows){let done=!marks.has(key(col,row));history.push({col,row,done:!done});saveMark(col,row,done)}}
let fingers=new Map(),gesture=null,hadMultiple=false,holdTimer=null,stroke=null;
function cellAt(x,y){if(!grid)return null;let r=sheet.getBoundingClientRect();return [(x-r.left)/r.width,(y-r.top)/r.height].map((v,i)=>Math.floor((v-(i?grid.y:grid.x))/(i?grid.h:grid.w)*(i?grid.rows:grid.cols)))}
function paintAt(x,y){let c=cellAt(x,y);if(!c||!stroke)return;let prev=stroke.last||c;stroke.last=c;let dx=c[0]-prev[0],dy=c[1]-prev[1],n=Math.max(Math.abs(dx),Math.abs(dy),1);let canvas=$('overlay'),ctx=canvas.getContext('2d'),w=grid.w*canvas.width/grid.cols,h=grid.h*canvas.height/grid.rows;ctx.fillStyle='rgba(65,155,99,0.56)';for(let i=0;i<=n;i++){let col=Math.round(prev[0]+dx*i/n),row=Math.round(prev[1]+dy*i/n);if(col<0||row<0||col>=grid.cols||row>=grid.rows)continue;let k=key(col,row);if(!marks.has(k)){marks.add(k);stroke.cells.push({col,row,done:true});ctx.fillRect(grid.x*canvas.width+col*w,grid.y*canvas.height+row*h,w,h)}}$('progress').textContent=`${marks.size.toLocaleString()} squares marked on this page`}
function finishStroke(){if(!stroke)return;let cells=stroke.cells;stroke=null;$('hint').textContent='Tap to mark · Hold 1 second and paint · Pinch to zoom · Drag to move.';if(cells.length){history.push({batch:cells.map(c=>({...c,done:false}))});saveBatch(cells)}else draw()}
function rebase(){clearTimeout(holdTimer);let pts=[...fingers.values()];if(pts.length>=2){finishStroke();let [a,b]=pts,mx=(a.x+b.x)/2,my=(a.y+b.y)/2,r=sheet.getBoundingClientRect();gesture={type:'pinch',distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),zoom,fx:(mx-r.left)/r.width,fy:(my-r.top)/r.height};hadMultiple=true}else if(pts.length===1){let p=pts[0];gesture={type:'single',x:p.x,y:p.y,left:viewport.scrollLeft,top:viewport.scrollTop,moved:hadMultiple};let g=gesture;if(!hadMultiple&&mode==='mark'&&grid&&!cal){holdTimer=setTimeout(()=>{if(gesture!==g||g.moved||fingers.size!==1||!chart||mode!=='mark'||cal)return;let pos=[...fingers.values()][0],c=cellAt(pos.x,pos.y);if(!c||c[0]<0||c[1]<0||c[0]>=grid.cols||c[1]>=grid.rows)return;g.type='paint';stroke={cells:[],last:null};$('hint').textContent='Painting stitches — lift finger to finish';paintAt(pos.x,pos.y)},1000)}}else gesture=null}
viewport.addEventListener('contextmenu',e=>e.preventDefault());viewport.style.webkitTouchCallout='none';viewport.style.userSelect='none';
viewport.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;if(sheet.style.visibility==='hidden')return;if(!fingers.size)hadMultiple=false;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});viewport.setPointerCapture(e.pointerId);rebase();e.preventDefault()});
viewport.addEventListener('pointermove',e=>{if(!fingers.has(e.pointerId)||!gesture)return;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});let g=gesture;if(g.type==='paint'){paintAt(e.clientX,e.clientY);return}if(g.type==='pinch'){let [a,b]=[...fingers.values()],mx=(a.x+b.x)/2,my=(a.y+b.y)/2;setZoom(g.zoom*Math.hypot(a.x-b.x,a.y-b.y)/g.distance,false);let r=sheet.getBoundingClientRect();viewport.scrollLeft+=r.left+g.fx*r.width-mx;viewport.scrollTop+=r.top+g.fy*r.height-my}else{let dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.hypot(dx,dy)>7){g.moved=true;clearTimeout(holdTimer)}if(g.moved){viewport.scrollLeft=g.left-dx;viewport.scrollTop=g.top-dy}}});
function endPointer(e,cancel=false){if(!fingers.has(e.pointerId))return;clearTimeout(holdTimer);let g=gesture,shouldTap=!cancel&&!hadMultiple&&fingers.size===1&&g?.type==='single'&&!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<=7;if(g?.type==='paint'){if(!cancel)paintAt(e.clientX,e.clientY);finishStroke()}fingers.delete(e.pointerId);if(cancel)hadMultiple=true;rebase();if(shouldTap)tapAt(e.clientX,e.clientY)}
viewport.addEventListener('pointerup',e=>endPointer(e));viewport.addEventListener('pointercancel',e=>endPointer(e,true));viewport.addEventListener('lostpointercapture',e=>endPointer(e,true));
// Suppress Safari's own page zoom while gesturing over the chart.
for(let name of ['gesturestart','gesturechange','gestureend'])viewport.addEventListener(name,e=>e.preventDefault(),{passive:false});
function saveMark(col,row,done){let k=key(col,row),url=base(),id=epoch;done?marks.add(k):marks.delete(k);draw();busy++;$('sync').textContent='Saving…';writeQueue=writeQueue.then(()=>post(url+'/mark',{col,row,done})).catch(async e=>{notify('Could not save: '+e.message);if(id===epoch){try{let s=await api(url+'/state');marks=new Set(s.marks.map(a=>key(...a)));history=[];draw()}catch{}}}).finally(()=>{busy--;if(!busy)$('sync').textContent='Saved / sync ready'});}
function saveBatch(cells){let url=base(),id=epoch;for(let {col,row,done} of cells){done?marks.add(key(col,row)):marks.delete(key(col,row))}draw();busy++;$('sync').textContent='Saving…';writeQueue=writeQueue.then(()=>post(url+'/batch',{cells})).catch(async e=>{notify('Could not save: '+e.message);if(id===epoch){try{let s=await api(url+'/state');marks=new Set(s.marks.map(a=>key(...a)));history=[];draw()}catch{}}}).finally(()=>{busy--;if(!busy)$('sync').textContent='Saved / sync ready'});}
$('undo').onclick=()=>{let a=history.pop();if(a?.batch)saveBatch(a.batch);else if(a)saveMark(a.col,a.row,a.done)};$('markmode').onclick=()=>updateMode('mark');$('panmode').onclick=()=>updateMode('pan');$('minus').onclick=()=>setZoom(zoom/1.4);$('plus').onclick=()=>setZoom(zoom*1.4);$('fit').onclick=()=>setZoom(1);$('back').onclick=async()=>{await writeQueue;library()};$('prev').onclick=()=>{if(page>1){page--;loadPage()}};$('next').onclick=()=>{if(page<chart.pages){page++;loadPage()}};
$('calibrate').onclick=()=>{$('cols').value=grid?.cols||'';$('rows').value=grid?.rows||'';$('griddialog').showModal()};$('griddialog').onclose=()=>{if($('griddialog').returnValue!=='start')return;cal={cols:Number($('cols').value),rows:Number($('rows').value),first:null};$('instruction').hidden=false;$('instruction').textContent='Step 1: tap the top-left OUTER corner of the grid.'};
async function calibrationTap(x,y){if(!cal.first){cal.first={x,y};$('instruction').textContent='Step 2: scroll to the opposite corner and tap the bottom-right OUTER grid corner.';return}let g={x:cal.first.x,y:cal.first.y,w:x-cal.first.x,h:y-cal.first.y,cols:cal.cols,rows:cal.rows};if(g.w<=0||g.h<=0){notify('Choose a corner below and to the right.');return}try{await post(base()+'/grid',g);grid=g;cal=null;$('instruction').hidden=true;draw();notify('Grid saved. You can now mark stitches.')}catch(e){notify(e.message)}}
async function refresh(){if(!chart||busy||cal||stroke)return;let id=epoch;try{let s=await api(base()+'/state');if(id!==epoch||busy||stroke)return;let next=new Set(s.marks.map(a=>key(...a)));if(next.size!==marks.size||[...next].some(k=>!marks.has(k))||JSON.stringify(s.grid)!==JSON.stringify(grid)){grid=s.grid;marks=next;draw()}$('sync').textContent='Synced'}catch{$('sync').textContent='Not connected'}}setInterval(refresh,5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});window.addEventListener('resize',()=>{if(chart)setZoom(zoom,false)});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});library();

/* Sarah's Charts v1.3 — Full Screen */
(() => {
  const b = document.createElement('button');
  b.textContent = '⛶ Full Screen';
  document.querySelector('.toolbar').append(b);
  const s = document.createElement('style');
  s.textContent = `
    body.chart-fullscreen #viewport {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      border-radius: 0;
      z-index: 9990;
    }
    body.chart-fullscreen {
      overflow: hidden;
    }
    body.chart-fullscreen #fullscreenBtn {
      position: fixed;
      top: max(8px, env(safe-area-inset-top));
      right: 8px;
      z-index: 9999;
      opacity: 0.85;
    }
  `;
  document.head.append(s);
  b.id = 'fullscreenBtn';
  b.onclick = () => {
    const full = document.body.classList.toggle(
      'chart-fullscreen'
    );
    b.textContent = full ? '⛶' : '⛶ Full Screen';
    b.setAttribute('aria-label',
      full ? 'Exit full screen' : 'Full screen');
    setZoom(zoom, false);
  };
})();

