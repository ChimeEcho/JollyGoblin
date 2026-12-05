const state = {
  playerId: localStorage.getItem('jg-player-id'), player:null, market:null, selected:null,
  hovered:null
};

const $ = (id) => document.getElementById(id);
const money = (n) => '$' + Number(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});

async function api(path, options={}) {
  const response = await fetch(path, {headers:{'Content-Type':'application/json'}, ...options});
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

async function join() {
  const name = $('playerName').value.trim() || 'Goblin';
  const result = await api('/api/join',{method:'POST',body:JSON.stringify({name,playerId:state.playerId})});
  state.playerId = result.player.id; localStorage.setItem('jg-player-id',state.playerId); state.player=result.player;
  await refresh();
}

async function refresh() {
  const result = await api('/api/state' + (state.playerId ? `?playerId=${encodeURIComponent(state.playerId)}` : ''));
  state.market=result.market; state.player=result.player; render(result);
}

function render(result) {
  if (!state.selected) state.selected=state.market.assets[0]?.symbol;
  const assets=result.market.assets;
  const selected=assets.find(a=>a.symbol===state.selected)||assets[0];
  renderTickers(assets);
  if (selected) {
    $('assetName').textContent=`${selected.symbol} · ${selected.name}`;
    $('assetSector').textContent=selected.sector;
    $('assetPrice').textContent=money(selected.price);
    const change=selected.history.length>1 ? (selected.price/selected.history[0]-1)*100 : 0;
    $('assetChange').textContent=`${change>=0?'▲':'▼'} ${change.toFixed(2)}%`;
    $('assetChange').className=change>=0?'positive':'negative';
    $('estimate').textContent=money(selected.price*Number($('quantity').value||0));
  }
  if (state.player) {
    $('cash').textContent=money(state.player.cash); $('netWorth').textContent=money(state.player.netWorth);
    $('holdings').innerHTML=Object.entries(state.player.holdings).filter(([,q])=>q>0).map(([s,q])=>`<div class="holding"><span>${s}</span><b>${q} shares</b></div>`).join('')||'<div class="holding"><span>No positions</span></div>';
  }
  renderLeaderboard(result.leaderboard);
  drawChart(selected);
}

function renderTickers(assets) {
  $('tickerList').innerHTML=assets.map(a=>{
    const change=a.history.length>1?(a.price/a.history.at(-2)-1)*100:0;
    return `<div class="ticker ${a.symbol===state.selected?'active':''}" data-symbol="${a.symbol}"><div><strong>${a.symbol}</strong><br><small>${a.name}</small></div><div><strong>${money(a.price)}</strong><br><small class="${change>=0?'positive':'negative'}">${change>=0?'▲':'▼'} ${Math.abs(change).toFixed(2)}%</small></div></div>`;
  }).join('');
  document.queryAll?.('[x]');
  document.querySelectorAll('.ticker').forEach(el=>el.onclick=()=>{state.selected=el.dataset.symbol;refresh();});
}

function renderLeaderboard(rows) {
  $('leaderboard').innerHTML=rows.map((p,i)=>`<div class="leader"><span class="rank">${String(i+1).padStart(2,'0')}</span><span>${p.name}<small>${p.trades} trades</small></span><strong>${money(p.netWorth)}</strong></div>`).join('');
}

function drawChart(asset) {
  const canvas=$('marketChart'), rect=canvas.getBoundingClientRect();
  const dpr=window.devicePixelRatio||1; canvas.width=rect.width*dpr; canvas.height=rect.height*dpr;
  const ctx=canvas.getContext('2d'); ctx.scale(dpr,dpr);
  const w=rect.width,h=rect.height, left=48,right=12,top=12,bottom=30;
  const data=asset?.history||[]; ctx.clearRect(0,0,w,h);
  ctx.font='11px Segoe UI';ctx.fillStyle='#8090a7';ctx.strokeStyle='#263a57';ctx.lineWidth=1;
  const high=Math.max(...data,1),low=Math.min(...data,0),range=high-low||1;
  for(let i=0;i<5;i++){const y=top+i*(h-top-bottom)/4;ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(w-right,y);ctx.stroke();const val=high-i*range/4;ctx.fillText(val.toFixed(0),8,y+4);}
  if(data.length<2)return;
  const x=i=>left+i*(w-left-right)/Math.max(data.length-1,1), y=v=>top+(high-v)/range*(h-top-bottom);
  ctx.beginPath();data.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)));ctx.strokeStyle=asset.color||'#d8ae62';ctx.lineWidth=2;ctx.stroke();
  ctx.lineTo(x(data.length-1),h-bottom);ctx.lineTo(x(0),h-bottom);ctx.closePath();ctx.fillStyle=(asset.color||'#d8ae62')+'22';ctx.fill();
  const sma=$('smaToggle').checked?20:0;if(sma>1&&data.length>sma){ctx.beginPath();ctx.strokeStyle='#67e8f9';for(let i=sma-1;i<data.length;i++){const avg=data.slice(i-sma+1,i+1).reduce((a,b)=>a+b,0)/sma;i===sma-1?ctx.moveTo(x(i),y(avg)):ctx.lineTo(x(i),y(avg));}ctx.stroke();}
  ctx.fillStyle='#8090a7';['-60m','-45m','-30m','-15m','NOW'].forEach((t,i)=>ctx.fillText(t,left+i*(w-left-right)/4,h-8));
}

async function trade(side) {
  if(!state.playerId)return $('nameDialog').showModal();
  try {const result=await api('/api/trade',{method:'POST',body:JSON.stringify({playerId:state.playerId,symbol:state.selected,side,quantity:Number($('quantity').value||1)})});state.player=result.player;await refresh();}catch(e){alert(e.message);}
}

$('buyBtn').onclick=()=>trade('buy'); $('sellBtn').onclick=()=>trade('sell'); $('quantity').oninput=refresh; $('refreshBtn').onclick=refresh;
$('smaToggle').onchange=refresh;$('bollingerToggle').onchange=refresh;$('volumeToggle').onchange=refresh;
$('joinBtn').onclick=(e)=>{e.preventDefault();$('nameDialog').close();join();};
setInterval(()=>{$('clock').textContent=new Date().toLocaleTimeString([], {hour12:false});},1000);

if(!state.playerId){document.querySelector('#nameDialog').showModal();}else{refresh();}
setInterval(refresh,3000);window.onresize=()=>refresh();
