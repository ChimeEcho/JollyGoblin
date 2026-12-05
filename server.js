import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const publicDir=path.join(__dirname,'public');
const config=JSON.parse(await fs.readFile(path.join(__dirname,'data','config.json'),'utf8'));

const assets=config.assets.map(asset=>({
  ...asset,price:asset.base,history:Array.from({length:60},(_,i)=>{
    const wave=Math.sin((i+asset.seed)/5)*asset.base*.012;
    const noise=Math.cos((i+asset.seed)*1.7)*asset.base*.004;
    return +(asset.base+wave+noise).toFixed(2);
  })
}));

const players=new Map();

function newPlayer(name,id=crypto.randomUUID()){
  return {id,name:name.slice(0,18)||'Goblin',cash:config.startingCash,holdings:{},trades:0,createdAt:Date.now()};
}

function netWorth(player){
  return player.cash+Object.entries(player.holdings).reduce((total,[symbol,quantity])=>{
    const asset=assets.find(a=>a.symbol===symbol);return total+(asset?.price||0)*quantity;
  },0);
}

function leaderboard(){return [...players.values()].map(p=>({...p,netWorth:netWorth(p)})).sort((a,b)=>b.netWorth-a.netWorth).slice(0,10);}

function publicState(playerId){
  return {market:{assets:assets.map(a=>({...a,history:[...a.history]}))},player:playerId?(()=>{const p=players.get(playerId);return p?{...p,netWorth:netWorth(p)}:null;})():null,leaderboard:leaderboard()};
}

function json(res,status,payload){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(payload));}

function serveStatic(req,res){
  const parsed=new URL(req.url,'http://localhost');let requested=parsed.pathname==='/'?'index.html':parsed.pathname.slice(1);
  const file=path.resolve(publicDir,requested);if(!file.startsWith(publicDir))return json(res,403,{error:'Forbidden'});
  fs.readFile(file).then(body=>{const ext=path.extname(file);const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json'};res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream'});res.end(body);}).catch(()=>json(res,404,{error:'Not found'}));
}

async function body(req){let data='';for await(const chunk of req)data+=chunk;return data?JSON.parse(data):{};}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/'||url.pathname.startsWith('/public')||/\.(html|css|js)$/.test(url.pathname))return serveStatic(req,res);
  if(url.pathname==='favicon.ico')return json(res,204,{});

  if(req.method==='GET'&&url.pathname==='/api/state')return json(res,200,publicState(url.searchParams.get('playerId')));
  if(req.method==='POST'&&url.pathname==='/api/join'){
    try{const input=await body(req);let player=players.get(input.playerId);if(!player){player=newPlayer(input.name);players.set(player.id,player);}else{player.name=input.name.slice(0,18)||player.name;}return json(res,200,{player:{...player,netWorth:netWorth(player)}});}catch(e){return json(res,400,{error:e.message});}
  }
  if(req.method==='POST'&&url.pathname==='/api/trade'){
    try{const input=await body(req);const player=players.get(input.playerId);if(!player)return json(res,404,{error:'Player not found'});const asset=assets.find(a=>a.symbol===String(input.symbol).toUpperCase());const quantity=Math.floor(Number(input.quantity));if(!asset||quantity<1)return json(res,400,{error:'Invalid asset or quantity'});const cost=asset.price*quantity;
      if(input.side==='buy'){if(player.cash<cost)return json(res,400,{error:'Insufficient funds'});player.cash-=cost;player.holdings[asset.symbol]=(player.holdings[asset.symbol]||0)+quantity;}
      else if(input.side==='sell'){if((player.holdings[asset.symbol]||0)<quantity)return json(res,400,{error:'Insufficient shares'});player.cash+=cost;player.holdings[asset.symbol]-=quantity;}
      else return json(res,400,{error:'Invalid side'});player.trades++;return json(res,200,{player:{...player,netWorth:netWorth(player)}});
    }catch(e){return json(res,400,{error:e.message});}
  }
  json(res,404,{error:'Not found'});
});

setInterval(()=>{
  for(const asset of assets){const trend=(Math.random()-.48)*asset.volatility*asset.price;const next=Math.max(1,asset.price+trend);asset.price=+next.toFixed(2);asset.history.push(asset.price);if(asset.history.length>120)asset.history.shift();}
},config.marketIntervalMs);

const port=Number(process.env.PORT)||3000;server.listen(port,()=>console.log(`JollyGoblin Exchange listening on http://localhost:${port}`));
