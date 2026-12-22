(() => {
  const CHESS_ASSIST_JS = `if(window.__mopsxChessAssist){try{if(window.__mopsxChessEnsure)window.__mopsxChessEnsure();}catch(_){}}else{window.__mopsxChessAssist=true;
const PVAL={p:100,n:320,b:330,r:500,q:900,k:20000};
const PST_P=[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,27,27,10,5,5,0,0,0,24,24,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-22,-22,10,10,5,0,0,0,0,0,0,0,0];
const PST_N=[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50];
const PST_B=[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20];
const PST_Q=[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20];
const isW=(c)=>c>='A'&&c<='Z';
const colOf=(c)=>c?(isW(c)?'w':'b'):'';
const sqName=(r,c)=>String.fromCharCode(97+c)+(8-r);
const evalBoard=(b)=>{let s=0;for(let i=0;i<64;i++){const c=b[i];if(!c)continue;const l=c.toLowerCase(),w=isW(c);const pi=w?i:((7-(i>>3))*8+(i&7));let pv=0;if(l==='p')pv=PST_P[pi];else if(l==='n')pv=PST_N[pi];else if(l==='b')pv=PST_B[pi];else if(l==='q')pv=PST_Q[pi];const v=(PVAL[l]||0)+pv;s+=w?v:-v;}return s;};
const findKing=(b,side)=>{const k=side==='w'?'K':'k';return b.indexOf(k);};
const attacked=(b,sq,bySide)=>{const r=sq>>3,c=sq&7,enemyW=bySide==='w';
const pr=enemyW?r+1:r-1;
if(pr>=0&&pr<8){const p=enemyW?'P':'p';if(c>0&&b[pr*8+c-1]===p)return true;if(c<7&&b[pr*8+c+1]===p)return true;}
const kn=enemyW?'N':'n',kk=enemyW?'K':'k',kb=enemyW?'B':'b',kr=enemyW?'R':'r',kq=enemyW?'Q':'q';
const nd=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
for(const [dr,dc] of nd){const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8&&b[nr*8+nc]===kn)return true;}
for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8&&b[nr*8+nc]===kk)return true;}
for(const [dr,dc] of [[1,1],[1,-1],[-1,1],[-1,-1]]){let nr=r+dr,nc=c+dc;while(nr>=0&&nr<8&&nc>=0&&nc<8){const pc=b[nr*8+nc];if(pc){if(pc===kb||pc===kq)return true;break;}nr+=dr;nc+=dc;}}
for(const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]){let nr=r+dr,nc=c+dc;while(nr>=0&&nr<8&&nc>=0&&nc<8){const pc=b[nr*8+nc];if(pc){if(pc===kr||pc===kq)return true;break;}nr+=dr;nc+=dc;}}
return false;};
const genMoves=(b,side)=>{const res=[],w=side==='w',opp=w?'b':'w';
for(let i=0;i<64;i++){const pc=b[i];if(!pc||colOf(pc)!==side)continue;
const r=i>>3,c=i&7,l=pc.toLowerCase();
const add=(to,prom)=>{const nb=b.slice();nb[to]=prom||(pc);nb[i]='';const ks=findKing(nb,side);if(ks>=0&&!attacked(nb,ks,opp)){const cap=b[to];const score=(cap?(PVAL[cap.toLowerCase()]||0)*10-(PVAL[l]||0):0)+(prom?900:0);res.push({f:i,t:to,p:prom||'',b:nb,sc:score});}};
if(l==='p'){const dir=w?-1:1,nr=r+dir;if(nr>=0&&nr<8){const prom=(nr===0||nr===7)?(w?'Q':'q'):'';
if(!b[nr*8+c]){add(nr*8+c,prom);if((w&&r===6)||(!w&&r===1)){const nr2=r+2*dir;if(!b[nr2*8+c])add(nr2*8+c,'');}}
for(const dc of [-1,1]){const nc=c+dc;if(nc>=0&&nc<8){const tg=b[nr*8+nc];if(tg&&colOf(tg)===opp)add(nr*8+nc,prom);}}}
}else if(l==='n'){for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8){const tg=b[nr*8+nc];if(!tg||colOf(tg)===opp)add(nr*8+nc,'');}}
}else if(l==='k'){for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8){const tg=b[nr*8+nc];if(!tg||colOf(tg)===opp)add(nr*8+nc,'');}}
}else{const dirs=l==='b'?[[1,1],[1,-1],[-1,1],[-1,-1]]:(l==='r'?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]]);
for(const [dr,dc] of dirs){let nr=r+dr,nc=c+dc;while(nr>=0&&nr<8&&nc>=0&&nc<8){const tg=b[nr*8+nc];if(!tg){add(nr*8+nc,'');}else{if(colOf(tg)===opp)add(nr*8+nc,'');break;}nr+=dr;nc+=dc;}}}}
res.sort((a,x)=>x.sc-a.sc);return res;};
const negamax=(b,depth,alpha,beta,side,ply)=>{const ms=genMoves(b,side);const opp=side==='w'?'b':'w';
if(!ms.length){const ks=findKing(b,side);return ks>=0&&attacked(b,ks,opp)?-(90000-ply):0;}
if(depth<=0){return (side==='w'?1:-1)*evalBoard(b);}
let best=-99999;for(const m of ms){const v=-negamax(m.b,depth-1,-beta,-alpha,opp,ply+1);if(v>best)best=v;if(v>alpha)alpha=v;if(alpha>=beta)break;}return best;};
const analyzeLocal=(b,side)=>{const ms=genMoves(b,side);const opp=side==='w'?'b':'w';const scored=[];
for(const m of ms){const v=-negamax(m.b,2,-99999,99999,opp,1);const wp=side==='w'?v:-v;scored.push({from:sqName(m.f>>3,m.f&7),to:sqName(m.t>>3,m.t&7),f:m.f,t:m.t,piece:b[m.f],cp:wp,uci:sqName(m.f>>3,m.f&7)+sqName(m.t>>3,m.t&7)+(m.p?m.p.toLowerCase():'')});}
scored.sort((a,x)=>side==='w'?(x.cp-a.cp):(a.cp-x.cp));return scored.slice(0,3);};
const toFen=(b,side)=>{let out='';for(let r=0;r<8;r++){let em=0;for(let c=0;c<8;c++){const pc=b[r*8+c];if(!pc)em++;else{if(em){out+=em;em=0;}out+=pc;}}if(em)out+=em;if(r<7)out+='/';}return out+' '+side+' - - 0 1';};
const readDomBoard=()=>{
  let best=null,bestArea=0;
  document.querySelectorAll('wc-chess-board, chess-board').forEach(cc=>{
    const r=cc.getBoundingClientRect();
    if(r.width<=120||r.height<=120)return;
    const area=r.width*r.height;
    if(area<bestArea)return;
    const flipped=cc.classList.contains('flipped');const b=Array(64).fill('');let count=0,lastCol='';
    const hi=new Set([...cc.querySelectorAll('.highlight')].map(el=>{const m=el.className.match(/square-(\\d)(\\d)/);return m?((8-Number(m[2]))*8+(Number(m[1])-1)):-1;}).filter(x=>x>=0));
    cc.querySelectorAll('.piece').forEach(el=>{const pm=el.className.match(/\\b([wb][pnbrqk])\\b/);const sm=el.className.match(/\\bsquare-(\\d)(\\d)\\b/);if(!pm||!sm)return;
    const rank=Number(sm[2]),file=Number(sm[1]);if(rank<1||rank>8||file<1||file>8)return;
    const idx=(8-rank)*8+(file-1);const ch=pm[1][0]==='w'?pm[1][1].toUpperCase():pm[1][1].toLowerCase();b[idx]=ch;count++;if(hi.has(idx))lastCol=pm[1][0];});
    if(count>1){bestArea=area;best={board:b,rect:r,flipped,lastMoved:lastCol,pieceCount:count,site:'Chess.com'};}
  });
  if(best)return best;
  document.querySelectorAll('cg-board').forEach(lc=>{
    const r=lc.getBoundingClientRect();
    if(r.width<=120||r.height<=120)return;
    const area=r.width*r.height;
    if(area<bestArea)return;
    const wrap=lc.closest('.cg-wrap');const flipped=!!(wrap&&wrap.classList.contains('orientation-black'));const b=Array(64).fill('');const sq=r.width/8;let count=0,lastCol='';
    const mapT={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
    const hi=new Set([...lc.querySelectorAll('square.last-move')].map(el=>{const st=(el.style.transform||'').match(/translate\\(([-\\d.]+)px,\\s*([-\\d.]+)px\\)/);if(!st)return -1;const cv=Math.round(parseFloat(st[1])/sq),rv=Math.round(parseFloat(st[2])/sq);const col=flipped?(7-cv):cv,row=flipped?(7-rv):rv;return(row>=0&&row<8&&col>=0&&col<8)?(row*8+col):-1;}).filter(x=>x>=0));
    lc.querySelectorAll('piece').forEach(el=>{const cls=el.className||'';const isWh=/\\bwhite\\b/.test(cls),isBl=/\\bblack\\b/.test(cls);if(!isWh&&!isBl)return;
    const tk=Object.keys(mapT).find(k=>cls.includes(k));if(!tk)return;const st=(el.style.transform||'').match(/translate\\(([-\\d.]+)px,\\s*([-\\d.]+)px\\)/);if(!st)return;
    const cv=Math.round(parseFloat(st[1])/sq),rv=Math.round(parseFloat(st[2])/sq);const col=flipped?(7-cv):cv,row=flipped?(7-rv):rv;
    if(row<0||row>7||col<0||col>7)return;const idx=row*8+col;b[idx]=isWh?mapT[tk].toUpperCase():mapT[tk];count++;if(hi.has(idx))lastCol=isWh?'w':'b';});
    if(count>1){bestArea=area;best={board:b,rect:r,flipped,lastMoved:lastCol,pieceCount:count,site:'Lichess'};}
  });
  return best;};
const mountChess=()=>{
if(document.getElementById('mopsx-chess-hud')){try{if(window.__mopsxChessEnsure)window.__mopsxChessEnsure();}catch(_){}return;}
const root=document.documentElement||document.body;
if(!root)return;
const PGLYPH={P:'♙',N:'♘',B:'♗',R:'♖',Q:'♕',K:'♔',p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
const hud=document.createElement('div');
hud.id='mopsx-chess-hud';
hud.style.cssText='position:fixed;top:64px;right:18px;z-index:2147483644;width:258px;border-radius:12px;overflow:hidden;background:rgba(16,20,30,0.84);backdrop-filter:blur(22px) saturate(1.4);border:1px solid rgba(255,255,255,0.16);color:#f1f3f5;font:500 12px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;box-shadow:0 14px 36px rgba(0,0,0,0.46),inset 0 1px 0 rgba(255,255,255,0.14);user-select:none;';
hud.innerHTML='<div style="height:2px;width:100%;background:linear-gradient(90deg,#3b82f6,#10b981)"></div>'
+'<div id="mx-ch-drag" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;cursor:move;border-bottom:1px solid rgba(255,255,255,0.09);background:rgba(255,255,255,0.03)">'
+'<div style="display:flex;align-items:center;gap:7px;min-width:0">'
+'<span id="mx-ch-dot" style="width:7px;height:7px;border-radius:50%;background:#6b7280;flex-shrink:0"></span>'
+'<strong style="font-size:12.5px;font-weight:600;color:#f3f4f6">Chess</strong>'
+'<span id="mx-ch-site" style="padding:1px 5px;border-radius:4px;background:#2a2e37;font-size:10px;font-weight:500;color:#9ca3af;display:none"></span>'
+'<span id="mx-ch-mini-eval" style="padding:1px 5px;border-radius:4px;background:#2a2e37;color:#e5e7eb;font:600 10.5px ui-monospace,Consolas,monospace;display:none">+0.00</span>'
+'</div>'
+'<div style="display:flex;gap:4px;flex-shrink:0">'
+'<button id="mx-ch-arrbtn" title="Показать / скрыть стрелку" style="width:22px;height:22px;display:grid;place-items:center;border-radius:4px;border:1px solid #3a404d;background:#2a2f3a;color:#93c5fd;font:600 12px inherit;cursor:pointer">↗</button>'
+'<button id="mx-ch-min" title="Свернуть / развернуть" style="width:22px;height:22px;display:grid;place-items:center;border-radius:4px;border:1px solid #343944;background:transparent;color:#9ca3af;font:600 12px inherit;cursor:pointer">—</button>'
+'</div></div>'
+'<div id="mx-ch-body" style="padding:9px 11px 10px;display:flex;flex-direction:column;gap:8px">'
+'<div style="display:flex;align-items:center;gap:8px">'
+'<div style="flex:1;height:6px;border-radius:3px;background:#2c313b;overflow:hidden">'
+'<div id="mx-ch-bar" style="height:100%;width:50%;background:#e5e7eb;transition:width 180ms ease"></div></div>'
+'<span id="mx-ch-eval" style="min-width:48px;text-align:right;padding:1px 6px;border-radius:4px;background:#262a33;border:1px solid #343944;color:#e5e7eb;font:600 11px ui-monospace,Consolas,monospace">+0.00</span>'
+'</div>'
+'<div id="mx-ch-moves" style="display:flex;flex-direction:column;gap:4px"></div>'
+'<div id="mx-ch-empty" style="padding:9px;border-radius:5px;background:#22252c;border:1px solid #2e323c;text-align:center;font-size:11px;color:#9ca3af;line-height:1.35">Откройте партию на chess.com или lichess.org</div>'
+'<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:6px;border-top:1px solid #2b2f38">'
+'<button id="mx-ch-turn" style="padding:3px 8px;border-radius:4px;border:1px solid #343944;background:#262a33;color:#e5e7eb;font:500 10.8px inherit;cursor:pointer">Ход: Белые</button>'
+'<span id="mx-ch-status" style="font-size:10.5px;font-weight:500;color:#9ca3af">Ожидание</span>'
+'</div></div>';
root.appendChild(hud);
const ov=document.createElementNS('http://www.w3.org/2000/svg','svg');
ov.id='mopsx-chess-arrow-layer';
ov.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483640;';
ov.innerHTML='<defs>'
+'<marker id="mx-arr-head" markerWidth="4" markerHeight="4" refX="2.6" refY="2" orient="auto"><polygon points="0 0.2, 3.8 2, 0 3.8" fill="#3b82f6"/></marker>'
+'<marker id="mx-arr-head-alt" markerWidth="4" markerHeight="4" refX="2.6" refY="2" orient="auto"><polygon points="0 0.2, 3.8 2, 0 3.8" fill="#10b981"/></marker>'
+'</defs>'
+'<rect id="mx-sq-from" rx="3" fill="rgba(59,130,246,0.18)" stroke="rgba(59,130,246,0.72)" stroke-width="1.5" visibility="hidden"/>'
+'<rect id="mx-sq-to" rx="3" fill="rgba(16,185,129,0.2)" stroke="rgba(16,185,129,0.75)" stroke-width="1.5" visibility="hidden"/>'
+'<line id="mx-best-line" stroke="#3b82f6" stroke-width="5.5" stroke-linecap="round" stroke-opacity="0.88" marker-end="url(#mx-arr-head)" visibility="hidden"/>';
root.appendChild(ov);
let showArrow=true,manualTurn='',lastKey='',collapsed=false,dragSt=null,curTopMoves=[],curInfo=null,selectedIdx=0,lastUrl=location.href,lastPieceCount=0,hadBoard=false;
const ensureAttached=()=>{
  const host=document.documentElement||document.body;
  if(!host)return;
  document.querySelectorAll('#mopsx-chess-hud').forEach(el=>{if(el!==hud)el.remove();});
  document.querySelectorAll('#mopsx-chess-arrow-layer').forEach(el=>{if(el!==ov)el.remove();});
  if(!hud.isConnected)host.appendChild(hud);
  if(!ov.isConnected)host.appendChild(ov);
};
const dragBar=hud.querySelector('#mx-ch-drag');
const onMove=(e)=>{if(!dragSt)return;hud.style.right='auto';hud.style.left=Math.max(6,Math.min(window.innerWidth-hud.offsetWidth-6,e.clientX-dragSt.dx))+'px';hud.style.top=Math.max(6,Math.min(window.innerHeight-40,e.clientY-dragSt.dy))+'px';};
const onUp=()=>{dragSt=null;};
dragBar.addEventListener('mousedown',e=>{if(e.target.tagName==='BUTTON')return;const r=hud.getBoundingClientRect();dragSt={dx:e.clientX-r.left,dy:e.clientY-r.top};});
window.addEventListener('mousemove',onMove);
window.addEventListener('mouseup',onUp);
const syncCollapse=()=>{
  hud.querySelector('#mx-ch-body').style.display=collapsed?'none':'flex';
  hud.querySelector('#mx-ch-min').textContent=collapsed?'+':'—';
  hud.querySelector('#mx-ch-mini-eval').style.display=(collapsed&&curTopMoves.length)?'inline-block':'none';
  hud.style.width=collapsed?'188px':'256px';
};
hud.querySelector('#mx-ch-min').onclick=()=>{collapsed=!collapsed;syncCollapse();};
hud.querySelector('#mx-ch-arrbtn').onclick=()=>{showArrow=!showArrow;const ab=hud.querySelector('#mx-ch-arrbtn');ab.style.opacity=showArrow?'1':'0.45';ab.style.borderColor=showArrow?'#3a404d':'#2b2f38';drawArrow(curTopMoves[selectedIdx]||curTopMoves[0],curInfo,selectedIdx>0);};
hud.querySelector('#mx-ch-turn').onclick=()=>{manualTurn=(manualTurn==='w'?'b':'w');lastKey='';tick();};
const sqCenter=(idx,info)=>{const r=idx>>3,c=idx&7;const rv=info.flipped?(7-r):r,cv=info.flipped?(7-c):c;const sq=info.rect.width/8;return{x:info.rect.left+cv*sq+sq/2,y:info.rect.top+rv*sq+sq/2,left:info.rect.left+cv*sq,top:info.rect.top+rv*sq,sq};};
const drawArrow=(mv,info,isAlt=false)=>{
  const sf=ov.querySelector('#mx-sq-from'),st=ov.querySelector('#mx-sq-to'),ln=ov.querySelector('#mx-best-line');
  if(!showArrow||!mv||!info){sf.setAttribute('visibility','hidden');st.setAttribute('visibility','hidden');ln.setAttribute('visibility','hidden');return;}
  const a=sqCenter(mv.f,info),b=sqCenter(mv.t,info);
  const pad=2.5;
  const col=isAlt?'#10b981':'#3b82f6';
  sf.setAttribute('x',a.left+pad);sf.setAttribute('y',a.top+pad);sf.setAttribute('width',a.sq-pad*2);sf.setAttribute('height',a.sq-pad*2);sf.setAttribute('visibility','visible');
  sf.setAttribute('stroke',isAlt?'rgba(16,185,129,0.75)':'rgba(59,130,246,0.72)');
  sf.setAttribute('fill',isAlt?'rgba(16,185,129,0.18)':'rgba(59,130,246,0.18)');
  st.setAttribute('x',b.left+pad);st.setAttribute('y',b.top+pad);st.setAttribute('width',b.sq-pad*2);st.setAttribute('height',b.sq-pad*2);st.setAttribute('visibility','visible');
  ln.setAttribute('stroke',col);
  ln.setAttribute('marker-end',isAlt?'url(#mx-arr-head-alt)':'url(#mx-arr-head)');
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,trim=a.sq*0.24;
  ln.setAttribute('x1',a.x);ln.setAttribute('y1',a.y);ln.setAttribute('x2',b.x-dx/len*trim);ln.setAttribute('y2',b.y-dy/len*trim);ln.setAttribute('visibility','visible');
};
const fmtCp=(cp)=>Math.abs(cp)>80000?(cp>0?'+M':'-M'):((cp>=0?'+':'')+(cp/100).toFixed(2));
const evalPct=(cp)=>{if(Math.abs(cp)>80000)return cp>0?98:2;const s=50+50*Math.tanh(cp/420);return Math.max(4,Math.min(96,s));};
const uciToIdx=(s)=>(8-Number(s[1]))*8+(s.charCodeAt(0)-97);
const setDot=(mode)=>{
  const d=hud.querySelector('#mx-ch-dot');
  if(mode==='sf'){d.style.background='#22c55e';}
  else if(mode==='local'){d.style.background='#3b82f6';}
  else{d.style.background='#6b7280';}
};
const paintEval=(cp)=>{
  const ev=hud.querySelector('#mx-ch-eval'),mev=hud.querySelector('#mx-ch-mini-eval'),bar=hud.querySelector('#mx-ch-bar');
  const txt=fmtCp(cp);
  ev.textContent=txt;mev.textContent=txt;
  bar.style.width=evalPct(cp).toFixed(1)+'%';
  if(cp>=60){ev.style.color='#86efac';ev.style.background='#1c2d23';ev.style.borderColor='#2c4c38';mev.style.color='#86efac';mev.style.background='#1c2d23';}
  else if(cp<=-60){ev.style.color='#fca5a5';ev.style.background='#2d1e22';ev.style.borderColor='#4f2d34';mev.style.color='#fca5a5';mev.style.background='#2d1e22';}
  else{ev.style.color='#e5e7eb';ev.style.background='#262a33';ev.style.borderColor='#343944';mev.style.color='#e5e7eb';mev.style.background='#262a33';}
};
const renderMoves=(moves,info,tag,mode)=>{
  curTopMoves=moves;curInfo=info;
  if(selectedIdx>=moves.length)selectedIdx=0;
  const box=hud.querySelector('#mx-ch-moves'),emp=hud.querySelector('#mx-ch-empty'),st=hud.querySelector('#mx-ch-status'),siteEl=hud.querySelector('#mx-ch-site');
  box.innerHTML='';
  if(!moves.length){emp.style.display='block';siteEl.style.display='none';st.textContent='Ожидание';setDot('wait');hud.querySelector('#mx-ch-eval').textContent='—';hud.querySelector('#mx-ch-mini-eval').style.display='none';drawArrow(null,null);return;}
  emp.style.display='none';
  if(info&&info.site){siteEl.textContent=info.site;siteEl.style.display='inline-block';}
  st.textContent=tag;
  st.style.color=mode==='sf'?'#86efac':'#93c5fd';
  setDot(mode);
  paintEval(moves[0].cp);
  if(collapsed)hud.querySelector('#mx-ch-mini-eval').style.display='inline-block';
  moves.forEach((m,i)=>{
    const act=i===selectedIdx;
    const gl=PGLYPH[m.piece||info.board[m.f]||'']||'•';
    const b=document.createElement('button');
    b.type='button';
    b.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;border-radius:5px;border:1px solid '+(act?(i===0?'#3b82f6':'#10b981'):'#2d313b')+';background:'+(act?(i===0?'rgba(59,130,246,0.14)':'rgba(16,185,129,0.12)'):'#22252c')+';color:#f3f4f6;font:500 11.5px inherit;cursor:pointer;';
    b.innerHTML='<span style="display:flex;align-items:center;gap:7px;min-width:0">'
    +'<span style="width:16px;height:16px;display:grid;place-items:center;border-radius:3px;background:#2d323d;color:#d1d5db;font-size:10px;font-weight:600">'+(i+1)+'</span>'
    +'<span style="font-size:13.5px;line-height:1">'+gl+'</span>'
    +'<span>'+m.from+' <span style="color:#6b7280">→</span> '+m.to+'</span>'
    +'</span>'
    +'<span style="font:600 11px ui-monospace,Consolas,monospace;color:'+(m.cp>=60?'#86efac':(m.cp<=-60?'#fca5a5':'#d1d5db'))+'">'+fmtCp(m.cp)+'</span>';
    b.onmouseenter=()=>{drawArrow(m,info,i>0);};
    b.onmouseleave=()=>{drawArrow(curTopMoves[selectedIdx]||curTopMoves[0],curInfo,selectedIdx>0);};
    b.onclick=()=>{selectedIdx=i;renderMoves(curTopMoves,curInfo,tag,mode);};
    box.appendChild(b);
  });
  drawArrow(moves[selectedIdx]||moves[0],info,selectedIdx>0);
};
const tick=async()=>{
  try{
    ensureAttached();
    if(location.href!==lastUrl){lastUrl=location.href;lastKey='';manualTurn='';selectedIdx=0;curTopMoves=[];curInfo=null;lastPieceCount=0;hadBoard=false;}
    const info=readDomBoard();
    if(!info){lastKey='';manualTurn='';selectedIdx=0;curTopMoves=[];curInfo=null;lastPieceCount=0;hadBoard=false;renderMoves([],null,'Ожидание','wait');return;}
    if(!hadBoard||info.pieceCount>lastPieceCount+2){manualTurn='';lastKey='';selectedIdx=0;}
    hadBoard=true;lastPieceCount=info.pieceCount;
    const side=manualTurn||(info.lastMoved==='w'?'b':(info.lastMoved==='b'?'w':'w'));
    hud.querySelector('#mx-ch-turn').textContent='Ход: '+(side==='w'?'Белые':'Чёрные');
    const fen=toFen(info.board,side);const k=fen+'|'+info.flipped+'|'+Math.round(info.rect.left)+'|'+Math.round(info.rect.top)+'|'+Math.round(info.rect.width);
    if(k===lastKey){if(curTopMoves[0])drawArrow(curTopMoves[selectedIdx]||curTopMoves[0],info,selectedIdx>0);return;}
    lastKey=k;selectedIdx=0;
    const local=analyzeLocal(info.board,side);
    renderMoves(local,info,'Локально','local');
    try{const ac=new AbortController();setTimeout(()=>ac.abort(),1800);const resp=await fetch('https://chess-api.com/v1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({fen,depth:12}),signal:ac.signal});
    if(resp.ok){const d=await resp.json();if(d&&d.from&&d.to&&k===lastKey){const sfMv={from:d.from,to:d.to,f:uciToIdx(d.from),t:uciToIdx(d.to),piece:info.board[uciToIdx(d.from)],cp:d.mate?(d.mate>0?90000:-90000):Math.round((d.eval||0)*100),uci:d.from+d.to};
    const rest=local.filter(x=>x.from+x.to!==sfMv.from+sfMv.to).slice(0,2);renderMoves([sfMv,...rest],info,'Stockfish 12','sf');}}}catch{}
  }catch(_){}
};
const onScroll=()=>{if(curTopMoves[0])drawArrow(curTopMoves[selectedIdx]||curTopMoves[0],readDomBoard(),selectedIdx>0);};
const onResize=()=>{if(curTopMoves[0])drawArrow(curTopMoves[selectedIdx]||curTopMoves[0],readDomBoard(),selectedIdx>0);};
const onNav=()=>{lastUrl='';lastKey='';manualTurn='';selectedIdx=0;curTopMoves=[];ensureAttached();tick();};
const iv=setInterval(tick,550);window.addEventListener('scroll',onScroll,true);window.addEventListener('resize',onResize);window.addEventListener('popstate',onNav);window.addEventListener('hashchange',onNav);tick();
window.__mopsxChessEnsure=()=>{ensureAttached();tick();};
window.__mopsxChessToggle=()=>{ensureAttached();const hide=hud.style.display!=='none';hud.style.display=hide?'none':'';ov.style.display=hide?'none':'';if(!hide)tick();};
window.__mopsxPluginCleanup=window.__mopsxPluginCleanup||{};
window.__mopsxPluginCleanup['cat-chess-assist']=()=>{clearInterval(iv);window.removeEventListener('scroll',onScroll,true);window.removeEventListener('resize',onResize);window.removeEventListener('popstate',onNav);window.removeEventListener('hashchange',onNav);window.removeEventListener('mousemove',onMove);window.removeEventListener('mouseup',onUp);hud.remove();ov.remove();window.__mopsxChessEnsure=null;window.__mopsxChessAssist=false;};
};
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',mountChess,{once:true});}else{mountChess();}
}`;

  window.MOPSX_PLUGIN_CATALOG = [
    {
      id: "cat-ai-assist",
      name: "ИИ-Ассистент",
      category: "Инструменты",
      recommended: true,
      colorA: "#8b5cf6",
      colorB: "#38bdf8",
      desc: "Быстрая кнопка ИИ рядом с поиском: ChatGPT, Gemini, DeepSeek, Claude и Perplexity с готовыми запросами для текущей страницы.",
      matches: "*",
      css: "",
      js: ""
    },
    {
      id: "cat-chess-assist",
      name: "Chess Ассистент",
      category: "Помощники",
      recommended: true,
      colorA: "#059669",
      colorB: "#22d3ee",
      desc: "Анализ позиции, топ-3 хода, оценка в реальном времени и стрелка лучшего хода поверх доски.",
      matches: "chess.com, lichess.org",
      css: "",
      js: CHESS_ASSIST_JS
    },
    {
      id: "cat-hide-cookies",
      name: "Cookie-Щит",
      category: "Приватность",
      recommended: true,
      colorA: "#16a34a",
      colorB: "#10b981",
      desc: "Скрывает всплывающие баннеры cookie и окна GDPR-согласия.",
      matches: "*",
      css: "[id*='cookie' i],[class*='cookie-banner' i],[class*='cookie-consent' i],[class*='gdpr' i],#onetrust-banner-sdk,.cc-window,.fc-consent-root{display:none!important;}",
      js: ""
    },
    {
      id: "cat-pip-video",
      name: "Картинка в картинке+",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#6366f1",
      colorB: "#8b5cf6",
      desc: "Добавляет плавающую кнопку PiP поверх видеоплееров на любых сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxPipInit){window.__mopsxPipInit=true;const btn=document.createElement('button');btn.id='mopsx-pip-btn';btn.textContent='PiP';btn.style.cssText='position:fixed;right:18px;bottom:72px;z-index:2147483641;height:32px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(16,20,34,0.72);backdrop-filter:blur(12px);color:#fff;font:600 11.5px system-ui,sans-serif;cursor:pointer;display:none;box-shadow:0 8px 22px rgba(0,0,0,0.4)';btn.onclick=async()=>{const v=[...document.querySelectorAll('video')].find(x=>x.readyState>0&&x.offsetWidth>120);if(!v)return;try{if(document.pictureInPictureElement)await document.exitPictureInPicture();else await v.requestPictureInPicture();}catch{}};document.documentElement.appendChild(btn);setInterval(()=>{const hasV=[...document.querySelectorAll('video')].some(x=>x.readyState>0&&x.offsetWidth>160);btn.style.display=hasV?'inline-flex':'none';btn.style.alignItems='center';},1600);}"
    },
    {
      id: "cat-vid-speed",
      name: "Турбо-скорость видео [ / ]",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#f43f5e",
      colorB: "#fb923c",
      desc: "Клавиши ] и [ меняют скорость видео до 4x, а \\ сбрасывает в 1x.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxVidSpd){window.__mopsxVidSpd=1;const show=(t)=>{let o=document.getElementById('mopsx-spd-osd');if(!o){o=document.createElement('div');o.id='mopsx-spd-osd';o.style.cssText='position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 12px;border-radius:10px;background:rgba(15,18,30,0.82);color:#fff;font:700 13px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.2);transition:opacity 200ms';document.documentElement.appendChild(o);}o.textContent=t;o.style.opacity='1';clearTimeout(o._t);o._t=setTimeout(()=>{o.style.opacity='0';},1100);};window.addEventListener('keydown',e=>{if(['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;if(e.key===']'||e.key==='['||e.key==='\\\\'){const d=e.key===']'?0.25:(e.key==='['?-0.25:0);window.__mopsxVidSpd=e.key==='\\\\'?1:Math.min(4,Math.max(0.25,window.__mopsxVidSpd+d));document.querySelectorAll('video').forEach(v=>{v.playbackRate=window.__mopsxVidSpd;});show('Скорость: '+window.__mopsxVidSpd.toFixed(2)+'x');}});}"
    },
    {
      id: "cat-audio-boost",
      name: "Усилитель звука до 600%",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#0284c7",
      colorB: "#38bdf8",
      desc: "Кнопка с ползунком 0–600% в панели: усиливает тихий звук видео, стримов и музыки с лимитером против хрипа. Горячие клавиши Alt+↑ / ↓.",
      matches: "*",
      css: "",
      js: `(function(){
if(typeof window.__mopsxGainSet==='function'){return;}
window.__mopsxGainPct=typeof window.__mopsxGainPct==='number'?window.__mopsxGainPct:100;
const getCtx=()=>{
  if(!window.__mopsxGainCtx){
    try{window.__mopsxGainCtx=new (window.AudioContext||window.webkitAudioContext)();}catch(_){}
  }
  const c=window.__mopsxGainCtx;
  if(c&&c.state==='suspended')c.resume().catch(()=>{});
  return c;
};
const ensureLim=(c)=>{
  if(window.__mopsxGainLim&&window.__mopsxGainLim.context===c)return window.__mopsxGainLim;
  const lim=c.createDynamicsCompressor();
  lim.threshold.value=-3;
  lim.knee.value=6;
  lim.ratio.value=12;
  lim.attack.value=0.003;
  lim.release.value=0.15;
  lim.connect(c.destination);
  window.__mopsxGainLim=lim;
  return lim;
};
const wired=window.__mopsxGainWired=window.__mopsxGainWired||new WeakSet();
const nodes=window.__mopsxGainNodes=window.__mopsxGainNodes||new Set();
const applyToEl=(m)=>{
  if(!m||!m.tagName)return;
  const c=getCtx();
  if(!c)return;
  const lim=ensureLim(c);
  if(!wired.has(m)){
    try{
      const src=c.createMediaElementSource(m);
      const g=c.createGain();
      g.gain.value=(window.__mopsxGainPct||100)/100;
      src.connect(g);
      g.connect(lim);
      m.__mxGain=g;
      wired.add(m);
      nodes.add(g);
    }catch(_){}
  }
  if(m.__mxGain){
    const target=Math.max(0,Math.min(6,(window.__mopsxGainPct||100)/100));
    try{m.__mxGain.gain.setTargetAtTime(target,c.currentTime,0.015);}catch(_){m.__mxGain.gain.value=target;}
  }
};
const scan=(attach)=>{
  document.querySelectorAll('video,audio').forEach(m=>{
    if(attach||wired.has(m))applyToEl(m);
  });
};
const showOsd=(pct)=>{
  let o=document.getElementById('mopsx-gain-osd');
  if(!o){
    o=document.createElement('div');
    o.id='mopsx-gain-osd';
    o.style.cssText='position:fixed;top:24px;right:24px;z-index:2147483644;padding:6px 13px;border-radius:10px;background:rgba(15,18,30,0.9);color:#f8fafc;font:600 12.5px system-ui,sans-serif;border:1px solid rgba(56,189,248,0.38);pointer-events:none;transition:opacity 180ms';
    (document.documentElement||document.body).appendChild(o);
  }
  o.textContent='Громкость: '+Math.round(pct)+'%';
  o.style.opacity='1';
  clearTimeout(o._t);
  o._t=setTimeout(()=>{o.style.opacity='0';},1200);
};
const setPct=(pct,osd)=>{
  const next=Math.max(0,Math.min(600,Math.round(Number(pct)||0)));
  window.__mopsxGainPct=next;
  window.__mopsxGainVal=next/100;
  if(next!==100||nodes.size>0)scan(true);
  if(osd)showOsd(next);
  return next;
};
window.__mopsxGainSet=setPct;
window.__mopsxGainGet=()=>Math.round(window.__mopsxGainPct||100);
const onPlay=(e)=>{
  if(window.__mopsxGainPct!==100||nodes.size>0)applyToEl(e.target);
};
const onKey=(e)=>{
  if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
  if(['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable)return;
  e.preventDefault();
  setPct((window.__mopsxGainPct||100)+(e.key==='ArrowUp'?25:-25),true);
};
document.addEventListener('play',onPlay,true);
window.addEventListener('keydown',onKey);
const obs=new MutationObserver(()=>{if(window.__mopsxGainPct!==100)scan(true);});
if(document.documentElement)obs.observe(document.documentElement,{childList:true,subtree:true});
const iv=setInterval(()=>{if(window.__mopsxGainPct!==100)scan(true);},1800);
window.__mopsxPluginCleanup=window.__mopsxPluginCleanup||{};
window.__mopsxPluginCleanup['cat-audio-boost']=()=>{
  clearInterval(iv);
  obs.disconnect();
  document.removeEventListener('play',onPlay,true);
  window.removeEventListener('keydown',onKey);
  setPct(100,false);
  const o=document.getElementById('mopsx-gain-osd');
  if(o)o.remove();
  window.__mopsxGainSet=null;
  window.__mopsxGainGet=null;
};
})();`
    },
    {
      id: "cat-code-copy",
      name: "Копировать код в 1 клик",
      category: "Удобство",
      recommended: true,
      colorA: "#0d9488",
      colorB: "#06b6d4",
      desc: "Добавляет кнопку Copy на блоки <pre> на документациях, GitHub и форумах.",
      matches: "*",
      css: "pre{position:relative!important;}",
      js: "if(!window.__mopsxPreCopy){window.__mopsxPreCopy=true;const add=()=>{document.querySelectorAll('pre').forEach(p=>{if(p.dataset.mxCp)return;p.dataset.mxCp='1';const b=document.createElement('button');b.textContent='Copy';b.style.cssText='position:absolute;top:7px;right:7px;z-index:5;padding:3px 8px;border-radius:7px;border:1px solid rgba(255,255,255,0.22);background:rgba(15,23,42,0.72);color:#e2e8f0;font:600 10.5px system-ui,sans-serif;cursor:pointer';b.onclick=(e)=>{e.stopPropagation();navigator.clipboard?.writeText(p.innerText);b.textContent='OK!';setTimeout(()=>b.textContent='Copy',1200);};p.appendChild(b);});};add();setInterval(add,2200);}"
    },
    {
      id: "cat-yt-ambient",
      name: "YouTube: Чистый кинозал",
      category: "YouTube и Видео",
      recommended: true,
      colorA: "#e11d48",
      colorB: "#be123c",
      desc: "Убирает отвлекающие мерч-полки и скругляет углы видеоплеера на YouTube.",
      matches: "youtube.com, youtu.be",
      css: "ytd-merch-shelf-renderer,ytd-enforcement-message-view-model,#clarify-box{display:none!important;}#movie_player video,.html5-video-player{border-radius:14px!important;}",
      js: ""
    },
    {
      id: "cat-yt-shorts-hide",
      name: "YouTube: Скрыть Shorts",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#dc2626",
      colorB: "#f97316",
      desc: "Скрывает ленты Shorts на главной и в боковом меню YouTube.",
      matches: "youtube.com",
      css: "ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],ytd-guide-entry-renderer a[title='Shorts'],ytd-mini-guide-entry-renderer[aria-label='Shorts']{display:none!important;}",
      js: ""
    },
    {
      id: "cat-yt-frame-shot",
      name: "YouTube: Скриншот кадра",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#be123c",
      colorB: "#fb7185",
      desc: "Кнопка Alt+S сохраняет текущий кадр видео в PNG без элементов интерфейса плеера.",
      matches: "youtube.com, youtu.be",
      css: "",
      js: "if(!window.__mopsxFrameShot){window.__mopsxFrameShot=true;window.addEventListener('keydown',e=>{if(!e.altKey||e.code!=='KeyS')return;const v=[...document.querySelectorAll('video')].find(x=>x.videoWidth>0);if(!v)return;e.preventDefault();try{const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);const a=document.createElement('a');a.download='mopsx-frame-'+Date.now()+'.png';a.href=c.toDataURL('image/png');a.click();}catch{}});}"
    },
    {
      id: "cat-media-loop",
      name: "Повтор видео отрезка A–B",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#8b5cf6",
      colorB: "#ec4899",
      desc: "Alt+[ ставит точку A, Alt+] ставит точку B для зацикливания отрезка видео, Alt+\\ сбрасывает.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLoopAB){window.__mopsxLoopAB=true;let a=null,b=null;window.addEventListener('keydown',e=>{if(!e.altKey)return;const v=[...document.querySelectorAll('video')].find(x=>x.readyState>0);if(!v)return;if(e.key==='['){a=v.currentTime;}else if(e.key===']'){b=v.currentTime;}else if(e.key==='\\\\'){a=null;b=null;}});setInterval(()=>{if(a===null||b===null||b<=a)return;const v=[...document.querySelectorAll('video')].find(x=>!x.paused);if(v&&v.currentTime>=b)v.currentTime=a;},180);}"
    },
    {
      id: "cat-auto-pause-tab",
      name: "Авто-пауза фонового видео",
      category: "YouTube и Видео",
      recommended: false,
      colorA: "#7c3aed",
      colorB: "#6366f1",
      desc: "Ставит воспроизводимое видео на паузу при переключении вкладки и возвращает при возврате.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxAutoPause){window.__mopsxAutoPause=true;const pausedSet=new WeakSet();document.addEventListener('visibilitychange',()=>{document.querySelectorAll('video').forEach(v=>{if(document.hidden){if(!v.paused&&!v.ended){pausedSet.add(v);v.pause();}}else if(pausedSet.has(v)){pausedSet.delete(v);v.play().catch(()=>{});}});});}"
    },
    {
      id: "cat-link-preview",
      name: "Превью домена при наведении",
      category: "Приватность",
      recommended: true,
      colorA: "#db2777",
      colorB: "#8b5cf6",
      desc: "Показывает реальный адрес ссылки внизу экрана до нажатия для защиты от подмены.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLinkPrev){window.__mopsxLinkPrev=true;const p=document.createElement('div');p.style.cssText='position:fixed;left:14px;bottom:14px;z-index:2147483645;padding:4px 10px;border-radius:8px;background:rgba(12,16,28,0.88);color:#e2e8f0;font:600 11px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.16);pointer-events:none;opacity:0;transition:opacity 120ms';document.documentElement.appendChild(p);document.addEventListener('mouseover',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||!a.href){p.style.opacity='0';return;}try{const u=new URL(a.href);if(u.protocol.startsWith('http')){p.textContent=u.hostname+u.pathname.slice(0,28);p.style.opacity='1';}else p.style.opacity='0';}catch{p.style.opacity='0';}},true);}"
    },
    {
      id: "cat-stop-autoplay",
      name: "Стоп-Автоплей",
      category: "Приватность",
      recommended: false,
      colorA: "#ef4444",
      colorB: "#b91c1c",
      desc: "Останавливает беззвучное автовоспроизведение роликов на новостных сайтах.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxNoAutoPlay){window.__mopsxNoAutoPlay=true;setInterval(()=>{document.querySelectorAll('video').forEach(v=>{if(!v.dataset.mxPlay && !v.paused && v.muted){v.pause();}});},900);window.addEventListener('click',e=>{const v=e.target&&e.target.closest?e.target.closest('video'):null;if(v)v.dataset.mxPlay='1';},true);}"
    },
    {
      id: "cat-referrer-clean",
      name: "Очистка UTM-хвостов в ссылках",
      category: "Приватность",
      recommended: false,
      colorA: "#059669",
      colorB: "#14b8a6",
      desc: "Удаляет параметры отслеживания (utm_*, fbclid, yclid, gclid) при наведении на ссылки.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLinkScrub){window.__mopsxLinkScrub=true;const bad=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','fbclid','gclid','yclid','_openstat'];document.addEventListener('mouseover',e=>{const a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||!a.href||!a.href.includes('?'))return;try{const u=new URL(a.href);let ch=false;bad.forEach(k=>{if(u.searchParams.has(k)){u.searchParams.delete(k);ch=true;}});if(ch)a.href=u.toString();}catch{}},true);}"
    },
    {
      id: "cat-hide-chats",
      name: "Скрыть виджеты чатов",
      category: "Приватность",
      recommended: false,
      colorA: "#9333ea",
      colorB: "#c084fc",
      desc: "Прячет навязчивые всплывающие пузыри онлайн-консультантов в углу страниц.",
      matches: "*",
      css: "#jivo-iframe-container,.jivo-btn,.intercom-lightweight-app,.intercom-launcher,#hubspot-messages-iframe-container,.crisp-client,#carrotquest-messenger-collapsed-container{display:none!important;}",
      js: ""
    },
    {
      id: "cat-blur-spoilers",
      name: "Быстрый блюр экрана (Alt+B)",
      category: "Приватность",
      recommended: false,
      colorA: "#0f766e",
      colorB: "#0284c7",
      desc: "Клавиша Alt+B мгновенно размывает картинки и видео на странице и снимает блюр обратно.",
      matches: "*",
      css: "html.mx-blur-media img,html.mx-blur-media video{filter:blur(22px)!important;transition:filter 120ms!important;}",
      js: "if(!window.__mopsxBlurMed){window.__mopsxBlurMed=true;window.addEventListener('keydown',e=>{if(e.altKey&&e.code==='KeyB'){e.preventDefault();document.documentElement.classList.toggle('mx-blur-media');}});}"
    },
    {
      id: "cat-color-picker",
      name: "Пипетка цветов (Alt+P)",
      category: "Помощники",
      recommended: true,
      colorA: "#f43f5e",
      colorB: "#8b5cf6",
      desc: "Клавиша Alt+P запускает системную пипетку цвета и сразу копирует #HEX в буфер.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxPickClr){window.__mopsxPickClr=true;window.addEventListener('keydown',async e=>{if(!e.altKey||e.code!=='KeyP'||!window.EyeDropper)return;e.preventDefault();try{const r=await new EyeDropper().open();if(r&&r.sRGBHex){await navigator.clipboard?.writeText(r.sRGBHex);const t=document.createElement('div');t.textContent='Скопировано: '+r.sRGBHex;t.style.cssText='position:fixed;bottom:20px;right:20px;z-index:2147483645;padding:7px 12px;border-radius:10px;background:rgba(15,18,30,0.9);color:#fff;font:600 12px system-ui;border:1px solid rgba(255,255,255,0.2)';document.documentElement.appendChild(t);setTimeout(()=>t.remove(),1600);}}catch{}});}"
    },
    {
      id: "cat-word-counter",
      name: "Счётчик слов при выделении",
      category: "Помощники",
      recommended: false,
      colorA: "#0ea5e9",
      colorB: "#22d3ee",
      desc: "При выделении фрагмента текста показывает количество слов, символов и время чтения.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxWordCnt){window.__mopsxWordCnt=true;const pill=document.createElement('div');pill.style.cssText='position:fixed;bottom:16px;right:18px;z-index:2147483644;padding:5px 10px;border-radius:9px;background:rgba(12,16,28,0.86);color:#e2e8f0;font:600 11px system-ui,sans-serif;border:1px solid rgba(255,255,255,0.16);pointer-events:none;opacity:0;transition:opacity 120ms';document.documentElement.appendChild(pill);document.addEventListener('selectionchange',()=>{const s=(window.getSelection()?.toString()||'').trim();if(s.length<8){pill.style.opacity='0';return;}const w=s.split(/\\s+/).filter(Boolean).length;const sec=Math.max(1,Math.round(w/3.2));pill.textContent=w+' слов · '+s.length+' симв · ~'+sec+'с';pill.style.opacity='1';});}"
    },
    {
      id: "cat-pomodoro",
      name: "Фокус-таймер 25 минут",
      category: "Помощники",
      recommended: false,
      colorA: "#ef4444",
      colorB: "#f59e0b",
      desc: "Компактный таймер в углу (Alt+F — показать/скрыть, клик — старт/пауза) со звуковым сигналом.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxPomo){window.__mopsxPomo=true;let left=1500,on=false,vis=false;const el=document.createElement('div');el.style.cssText='position:fixed;bottom:18px;left:18px;z-index:2147483643;padding:6px 12px;border-radius:999px;background:rgba(15,20,34,0.88);color:#fff;font:700 12.5px monospace;border:1px solid rgba(248,113,113,0.45);cursor:pointer;display:none;box-shadow:0 8px 24px rgba(0,0,0,0.4)';const draw=()=>{const m=String(Math.floor(left/60)).padStart(2,'0'),s=String(left%60).padStart(2,'0');el.textContent=(on?'▶ ':'⏸ ')+m+':'+s;};draw();el.onclick=()=>{if(left<=0)left=1500;on=!on;draw();};el.ondblclick=()=>{on=false;left=1500;draw();};document.documentElement.appendChild(el);window.addEventListener('keydown',e=>{if(e.altKey&&e.code==='KeyF'){e.preventDefault();vis=!vis;el.style.display=vis?'block':'none';}});setInterval(()=>{if(!on)return;if(left>0){left--;draw();}else{on=false;draw();}},1000);}"
    },
    {
      id: "cat-focus-read",
      name: "Дзен-режим чтения",
      category: "Удобство",
      recommended: true,
      colorA: "#d97706",
      colorB: "#fbbf24",
      desc: "Центрирует колонки статей на Wikipedia и Habr и увеличивает межстрочный интервал.",
      matches: "wikipedia.org, habr.com",
      css: "body{line-height:1.7!important;}#content,.tm-article-presenter{max-width:960px!important;margin-left:auto!important;margin-right:auto!important;}",
      js: ""
    },
    {
      id: "cat-word-highlight",
      name: "Подсветка совпадений слова",
      category: "Удобство",
      recommended: false,
      colorA: "#eab308",
      colorB: "#f97316",
      desc: "Выдели любое слово мышью — все его копии на странице аккуратно подсветятся.",
      matches: "*",
      css: "::highlight(mopsx-word-hi){background-color:rgba(250,204,21,0.42);color:inherit;}",
      js: "if(!window.__mopsxHiInit && window.CSS && CSS.highlights){window.__mopsxHiInit=true;document.addEventListener('mouseup',()=>{const q=(window.getSelection()?.toString()||'').trim();if(q.length<3||q.length>40||/\\s/.test(q)){CSS.highlights.delete('mopsx-word-hi');return;}const low=q.toLowerCase();const ranges=[];const w=document.createTreeWalker(document.body||document.documentElement,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode())&&ranges.length<80){const t=n.nodeValue;if(!t||t.length<low.length)continue;const lt=t.toLowerCase();let i=0;while((i=lt.indexOf(low,i))!==-1&&ranges.length<80){const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+low.length);ranges.push(r);i+=low.length;}}if(ranges.length>1)CSS.highlights.set('mopsx-word-hi',new Highlight(...ranges));else CSS.highlights.delete('mopsx-word-hi');});}"
    },
    {
      id: "cat-form-draft",
      name: "Автосохранение черновиков",
      category: "Удобство",
      recommended: false,
      colorA: "#2563eb",
      colorB: "#38bdf8",
      desc: "Сохраняет набранный текст в полях textarea на случай случайной перезагрузки вкладки.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxDraftInit){window.__mopsxDraftInit=true;const key=(el)=>'mx_dr:'+location.pathname+':'+(el.id||el.name||el.placeholder||'ta');document.querySelectorAll('textarea').forEach(el=>{try{const v=sessionStorage.getItem(key(el));if(v&&!el.value)el.value=v;}catch{}});document.addEventListener('input',e=>{const el=e.target;if(el&&el.tagName==='TEXTAREA'){try{sessionStorage.setItem(key(el),el.value);}catch{}}});}"
    },
    {
      id: "cat-img-lightbox",
      name: "Просмотр фото (Alt+Клик)",
      category: "Удобство",
      recommended: false,
      colorA: "#06b6d4",
      colorB: "#6366f1",
      desc: "Alt + клик по любой картинке открывает её во весь экран на тёмном фоне без перехода по ссылке.",
      matches: "*",
      css: "",
      js: "if(!window.__mopsxLb){window.__mopsxLb=true;document.addEventListener('click',e=>{if(!e.altKey)return;const im=e.target&&e.target.closest?e.target.closest('img'):null;if(!im||!im.src)return;e.preventDefault();e.stopPropagation();const ov=document.createElement('div');ov.style.cssText='position:fixed;inset:0;z-index:2147483646;background:rgba(5,8,16,0.9);backdrop-filter:blur(8px);display:grid;place-items:center;cursor:zoom-out';const pic=document.createElement('img');pic.src=im.currentSrc||im.src;pic.style.cssText='max-width:92vw;max-height:92vh;border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,0.6)';ov.appendChild(pic);ov.onclick=()=>ov.remove();document.documentElement.appendChild(ov);},true);}"
    },
    {
      id: "cat-clean-print",
      name: "Чистый вид для печати и PDF",
      category: "Удобство",
      recommended: false,
      colorA: "#475569",
      colorB: "#64748b",
      desc: "При печати (Ctrl+P) скрывает верхние шапки, футеры, боковые панели и лишние баннеры.",
      matches: "*",
      css: "@media print{header,footer,nav,aside,[class*='sidebar' i],[class*='banner' i],[id*='comments' i]{display:none!important;}main,article{width:100%!important;max-width:none!important;margin:0!important;}}",
      js: ""
    },
    {
      id: "cat-unlock-scroll",
      name: "Разблокировка скролла",
      category: "Удобство",
      recommended: false,
      colorA: "#0891b2",
      colorB: "#3b82f6",
      desc: "Возвращает прокрутку страницы, если сайт заблокировал скролл модальным окном.",
      matches: "*",
      css: "html,body{overflow:auto!important;overflow-y:auto!important;}",
      js: ""
    },
    {
      id: "cat-sleek-scroll",
      name: "Тонкий скроллбар",
      category: "Оформление",
      recommended: false,
      colorA: "#6366f1",
      colorB: "#38bdf8",
      desc: "Тонкая полупрозрачная полоса прокрутки вместо громоздкой стандартной.",
      matches: "*",
      css: "::-webkit-scrollbar{width:7px;height:7px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:rgba(124,140,255,0.42);border-radius:99px}::-webkit-scrollbar-thumb:hover{background:rgba(124,140,255,0.75)}",
      js: ""
    },
    {
      id: "cat-warm-night",
      name: "Ночной тёплый фильтр",
      category: "Оформление",
      recommended: false,
      colorA: "#ea580c",
      colorB: "#f59e0b",
      desc: "Мягко смягчает резкий синий спектр экрана вечером для снижения нагрузки на глаза.",
      matches: "*",
      css: "html{filter:sepia(0.16) brightness(0.95) contrast(0.98)!important;}",
      js: ""
    },
    {
      id: "cat-input-glow",
      name: "Подсветка полей ввода",
      category: "Оформление",
      recommended: false,
      colorA: "#4f46e5",
      colorB: "#06b6d4",
      desc: "Добавляет аккуратное неоновое свечение рамке активного поля ввода или поиска.",
      matches: "*",
      css: "input:not([type='checkbox']):not([type='radio']):focus,textarea:focus{outline:none!important;box-shadow:0 0 0 2px rgba(99,102,241,0.55),0 0 14px rgba(56,189,248,0.28)!important;transition:box-shadow 140ms ease!important;}",
      js: ""
    },
    {
      id: "cat-cinema-dim",
      name: "Ночное затемнение картинок",
      category: "Оформление",
      recommended: false,
      colorA: "#334155",
      colorB: "#6366f1",
      desc: "Приглушает слишком яркие изображения на страницах до 82% яркости, а при наведении возвращает 100%.",
      matches: "*",
      css: "img{filter:brightness(0.82)!important;transition:filter 160ms ease!important;}img:hover{filter:brightness(1)!important;}",
      js: ""
    },
    {
      id: "cat-custom-font",
      name: "Ровный шрифт для чтения",
      category: "Оформление",
      recommended: false,
      colorA: "#1d4ed8",
      colorB: "#38bdf8",
      desc: "Выравнивает рендеринг шрифтов и межстрочный интервал в длинных статьях.",
      matches: "wikipedia.org, habr.com, medium.com",
      css: "article,p,li{font-family:system-ui,-apple-system,'Segoe UI',sans-serif!important;-webkit-font-smoothing:antialiased!important;letter-spacing:-0.005em!important;}",
      js: ""
    },
    {
      id: "cat-calculator",
      name: "Калькулятор",
      category: "Инструменты",
      recommended: true,
      colorA: "#3b82f6",
      colorB: "#22d3ee",
      desc: "Добавляет кнопку калькулятора слева от иконки расширений — быстрые вычисления без ухода со страницы.",
      matches: "*",
      css: "",
      js: ""
    },
    {
      id: "cat-currency",
      name: "Конвертер валют",
      category: "Инструменты",
      recommended: true,
      colorA: "#10b981",
      colorB: "#34d399",
      desc: "Добавляет отдельную кнопку конвертера валют слева от расширений (USD, EUR, RUB, UAH, KZT, BYN и др., с живыми курсами).",
      matches: "*",
      css: "",
      js: ""
    }
  ];

  window.mopsxPlugIconSvg = function mopsxPlugIconSvg(pl) {
    const id = (pl && pl.id) || "";
    if (id.includes("ai-assist") || id.includes("ai-")) {
      return `<svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.3a2 2 0 0 0 1.2 1.2L20.5 11.4l-5.4 1.9a2 2 0 0 0-1.2 1.2L12 19.9l-1.9-5.4a2 2 0 0 0-1.2-1.2L3.5 11.4l5.4-1.9a2 2 0 0 0 1.2-1.2L12 3z" fill="currentColor" fill-opacity="0.22"/><path d="M19 4v3M17.5 5.5h3"/></svg>`;
    }
    if (id.includes("calculator") || id.includes("calc")) {
      return `<svg viewBox="0 0 24 24"><rect x="4" y="2.5" width="16" height="19" rx="3" fill="currentColor" fill-opacity="0.18"/><rect x="7" y="5.5" width="10" height="4" rx="1" fill="currentColor" fill-opacity="0.34"/><path d="M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01M16 16.5h.01" stroke-width="2.4"/></svg>`;
    }
    if (id.includes("currency") || id.includes("fx")) {
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16"/><path d="M12 6.8v10.4M14.8 9.2c-.6-.9-1.6-1.4-2.8-1.4-1.7 0-2.8.8-2.8 2s1 1.7 2.8 2.1c1.8.4 2.9.9 2.9 2.2 0 1.3-1.2 2.1-2.9 2.1-1.3 0-2.4-.5-3-1.5"/></svg>`;
    }
    if (id.includes("chess")) {
      return `<svg viewBox="0 0 24 24"><path d="M8.5 19h7v2h-7z" fill="currentColor" fill-opacity="0.35"/><path d="M7 19l1.2-3.5c-1.8-.8-2.7-2.6-2.4-4.7.3-2.5 2.4-5.2 6.2-6.8l.8-1.5 2.2 1.2c2.1.5 3.6 2 3.8 4.1.2 1.6-.6 3.1-2 3.8l-1.5-.8c-.5 1.3-.3 2.8.7 4.7L17 19H7z" fill="currentColor" fill-opacity="0.24"/><circle cx="11.5" cy="7.8" r="0.9" fill="currentColor" stroke="none"/></svg>`;
    }
    if (id.includes("cookie")) {
      return `<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5" fill="currentColor" fill-opacity="0.18"/><circle cx="8.5" cy="11.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="11.5" cy="16.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="13.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="9.5" cy="7.5" r="1" fill="currentColor" stroke="none"/></svg>`;
    }
    if (id.includes("pip")) {
      return `<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="15" rx="3" fill="currentColor" fill-opacity="0.12"/><rect x="11.5" y="10.5" width="8.5" height="6" rx="1.6" fill="currentColor" fill-opacity="0.45"/><path d="M6 8l4 4m0-3v3H7"/></svg>`;
    }
    if (id.includes("speed") || id.includes("vid")) {
      return `<svg viewBox="0 0 24 24"><path d="M4.5 16.5a8.5 8.5 0 1 1 15 0" fill="currentColor" fill-opacity="0.16"/><path d="M12 13l4.2-4.2"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/><path d="M7 18.5h10"/></svg>`;
    }
    if (id.includes("audio")) {
      return `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.28"/><path d="M14.8 9.2a4 4 0 0 1 0 5.6"/><path d="M18 6.4a8 8 0 0 1 0 11.2"/></svg>`;
    }
    if (id.includes("shorts")) {
      return `<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="3" fill="currentColor" fill-opacity="0.16"/><polygon points="10.5 9.5 15 12 10.5 14.5 10.5 9.5" fill="currentColor"/><line x1="4" y1="4" x2="20" y2="20"/></svg>`;
    }
    if (id.includes("frame-shot")) {
      return `<svg viewBox="0 0 24 24"><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H8l1.6-2h4.8L16 6h1.5A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-9z" fill="currentColor" fill-opacity="0.18"/><circle cx="12" cy="13" r="3.4" fill="currentColor" fill-opacity="0.28"/></svg>`;
    }
    if (id.includes("loop")) {
      return `<svg viewBox="0 0 24 24"><polyline points="17 2 21 6 17 10"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><polyline points="7 22 3 18 7 14"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>`;
    }
    if (id.includes("auto-pause")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3" fill="currentColor" fill-opacity="0.16"/><line x1="10" y1="9" x2="10" y2="15" stroke-width="2.4"/><line x1="14" y1="9" x2="14" y2="15" stroke-width="2.4"/></svg>`;
    }
    if (id.includes("yt")) {
      return `<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="4" fill="currentColor" fill-opacity="0.22"/><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"/></svg>`;
    }
    if (id.includes("link")) {
      return `<svg viewBox="0 0 24 24"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" fill="currentColor" fill-opacity="0.16"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.35"/></svg>`;
    }
    if (id.includes("autoplay")) {
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.16"/><line x1="10" y1="9" x2="10" y2="15"/><line x1="14" y1="9" x2="14" y2="15"/><line x1="5" y1="5" x2="19" y2="19"/></svg>`;
    }
    if (id.includes("referrer") || id.includes("clean")) {
      return `<svg viewBox="0 0 24 24"><path d="M10 13a4.5 4.5 0 0 0 6.5.5l2.5-2.5a4.5 4.5 0 0 0-6.4-6.4L11 6.2"/><path d="M14 11a4.5 4.5 0 0 0-6.5-.5L5 13a4.5 4.5 0 0 0 6.4 6.4l1.5-1.5"/><path d="M17 17l4 4m0-4l-4 4"/></svg>`;
    }
    if (id.includes("chat")) {
      return `<svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8A2.5 2.5 0 0 1 17.5 16H9l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8z" fill="currentColor" fill-opacity="0.16"/><line x1="4" y1="4" x2="20" y2="20"/></svg>`;
    }
    if (id.includes("blur")) {
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.15"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" fill-opacity="0.28"/><line x1="4" y1="4" x2="20" y2="20"/></svg>`;
    }
    if (id.includes("color-picker")) {
      return `<svg viewBox="0 0 24 24"><path d="M19.5 4.5a2.8 2.8 0 0 0-4 0l-2 2-1.5-1.5-1.5 1.5 1.5 1.5L5.5 14.5 4 20l5.5-1.5L16 12l1.5 1.5 1.5-1.5-1.5-1.5 2-2a2.8 2.8 0 0 0 0-4z" fill="currentColor" fill-opacity="0.24"/></svg>`;
    }
    if (id.includes("word-counter")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.16"/><path d="M7 9h4M7 13h10M7 17h7"/></svg>`;
    }
    if (id.includes("pomodoro")) {
      return `<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8" fill="currentColor" fill-opacity="0.18"/><polyline points="12 9 12 13 15 15"/><line x1="9.5" y1="2.5" x2="14.5" y2="2.5"/></svg>`;
    }
    if (id.includes("copy")) {
      return `<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5" fill="currentColor" fill-opacity="0.24"/><path d="M5.5 15.5h-1A2 2 0 0 1 2.5 13.5v-9a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><polyline points="12 14.5 14 16.5 18 12.5"/></svg>`;
    }
    if (id.includes("read") || id.includes("font")) {
      return `<svg viewBox="0 0 24 24"><path d="M2 4h6.5a3.5 3.5 0 0 1 3.5 3.5V20a2.5 2.5 0 0 0-2.5-2.5H2z" fill="currentColor" fill-opacity="0.2"/><path d="M22 4h-6.5A3.5 3.5 0 0 0 12 7.5V20a2.5 2.5 0 0 1 2.5-2.5H22z" fill="currentColor" fill-opacity="0.12"/><line x1="5" y1="9" x2="9" y2="9"/><line x1="15" y1="9" x2="19" y2="9"/></svg>`;
    }
    if (id.includes("highlight")) {
      return `<svg viewBox="0 0 24 24"><path d="M14.5 3.5l6 6L9 21H3v-6L14.5 3.5z" fill="currentColor" fill-opacity="0.24"/><path d="M11.5 6.5l6 6"/><line x1="3" y1="21" x2="21" y2="21"/></svg>`;
    }
    if (id.includes("draft")) {
      return `<svg viewBox="0 0 24 24"><path d="M14 2.5H6.5A2.5 2.5 0 0 0 4 5v14a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 20 19V8.5z" fill="currentColor" fill-opacity="0.18"/><polyline points="14 2.5 14 8.5 20 8.5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
    }
    if (id.includes("lightbox")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.16"/><polyline points="15 8 18 8 18 11"/><polyline points="9 16 6 16 6 13"/></svg>`;
    }
    if (id.includes("print")) {
      return `<svg viewBox="0 0 24 24"><polyline points="6 9 6 3 18 3 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" fill="currentColor" fill-opacity="0.16"/><rect x="6" y="14" width="12" height="7" rx="1" fill="currentColor" fill-opacity="0.24"/></svg>`;
    }
    if (id.includes("unlock")) {
      return `<svg viewBox="0 0 24 24"><rect x="4.5" y="11" width="15" height="10" rx="2.5" fill="currentColor" fill-opacity="0.22"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.7"/><polyline points="12 14 12 18"/></svg>`;
    }
    if (id.includes("scroll")) {
      return `<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="5" fill="currentColor" fill-opacity="0.15"/><rect x="10.2" y="6.5" width="3.6" height="6" rx="1.8" fill="currentColor"/><polyline points="9.5 16.5 12 19 14.5 16.5"/></svg>`;
    }
    if (id.includes("night") || id.includes("warm") || id.includes("dark")) {
      return `<svg viewBox="0 0 24 24"><path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.8 6.8 0 0 0 10 10z" fill="currentColor" fill-opacity="0.26"/><path d="M17.5 4.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor" stroke="none"/></svg>`;
    }
    if (id.includes("input")) {
      return `<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="3.5" fill="currentColor" fill-opacity="0.18"/><line x1="8" y1="9.5" x2="8" y2="14.5" stroke-width="2.2"/><line x1="11" y1="12" x2="17" y2="12"/></svg>`;
    }
    if (id.includes("cinema") || id.includes("dim")) {
      return `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.16"/><circle cx="8.5" cy="9.5" r="1.7" fill="currentColor"/><path d="M4 17l5-5 3.5 3.5 3-3L20 17"/></svg>`;
    }
    if (id.includes("zoom")) {
      return `<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" fill="currentColor" fill-opacity="0.18"/><line x1="21" y1="21" x2="16.5" y2="16.5"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" fill="currentColor" fill-opacity="0.22"/></svg>`;
  };
})();
