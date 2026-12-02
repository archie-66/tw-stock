/* 回測：用過去約 2 年的收盤價，看「如果當初這樣做」結果會怎樣。
   成交規則：訊號出現的「隔天」用收盤價成交；扣手續費 0.1425%（整張最低 20 元、零股最低 1 元）和證交稅（股票 0.3%、ETF 0.1%）；
   可選擇把股利算進去（除權息當天依「除權息前收盤價 ÷ 參考價」把持股換算回去，等於股利再投入）。 */
(function(){
const $=id=>document.getElementById(id);
const money=n=>Math.round(n).toLocaleString("zh-TW");
const pct=(v,d=1)=>{const s=(v*100).toFixed(d);return (+s>0?"+":"")+(+s===0?(0).toFixed(d):s)+"%"};
const FEE=0.001425;
const isETF=c=>/^00/.test(c);
let dates=null,exAll=null;const shardCache={};
const shard=c=>[...c].reduce((a,ch)=>a+ch.charCodeAt(0),0)%40;
async function J(u){const r=await fetch(u+"?t="+Math.floor(Date.now()/36e5));if(!r.ok)throw new Error(r.status);return r.json()}
async function series(code){
  if(!dates)dates=await J("bt/dates.json");
  const k=shard(code);if(!shardCache[k])shardCache[k]=await J(`bt/${String(k).padStart(2,"0")}.json`);
  return shardCache[k][code]||null;
}
async function exOf(code){if(!exAll){try{exAll=await J("bt/ex.json")}catch(e){exAll={}}}return exAll[code]||[]}

const ST={code:"0050",per:"250",strat:"hold",cap:100000,dca:5000,ma:"5-20",div:true};
const PER={"60":[60,"3 個月","3 months"],"125":[125,"6 個月","6 months"],"250":[250,"1 年","1 year"],"all":[9999,"全部","All"]};
const STRATS={
  hold:{zh:"買進持有",en:"Buy & hold",dz:"第一天就全部買進，一路抱到最後，中間都不賣。",de:"Buy everything on day one and hold to the end."},
  dca:{zh:"定期定額",en:"Monthly investing",dz:"每個月第一個交易日固定投入一筆錢，用零股買，不管漲跌。",de:"Invest a fixed amount on the first trading day of each month, using odd lots."},
  ma:{zh:"均線交叉",en:"MA crossover",dz:"短天期均線往上穿過長天期均線（黃金交叉）就全部買進；往下穿過（死亡交叉）就全部賣出。",de:"Buy all when the short moving average crosses above the long one; sell all when it crosses below."},
  dip:{zh:"逢低買、逢高賣",en:"Buy dips, sell rips",dz:"股價比 20 日均線低 5% 以上就買進；比 20 日均線高 5% 以上就賣出。",de:"Buy when the price is 5%+ below its 20-day average; sell when it is 5%+ above."}
};
const name=c=>{const s=window.D&&D.stocks.find(x=>x[0]===c);return s?s[1]:c};
const P2=v=>+(+v).toFixed(2);
const dfmt=d=>`${d.slice(0,4)}/${d.slice(4,6)}/${d.slice(6)}`;

function fee(amt,sh){return amt<=0?0:Math.max(sh%1000===0&&sh>0?20:1,Math.round(amt*FEE))}
function tax(amt,code){return Math.round(amt*(isETF(code)?0.001:0.003))}

/* 核心：跑一次策略 */
function run(code,px,dt,ex,opt){
  // px: 收盤價（可能有 null，前面補）；dt: 日期
  const n=px.length,ma=w=>px.map((_,i)=>{if(i<w-1)return null;let s=0;for(let k=i-w+1;k<=i;k++)s+=px[k];return s/w});
  let cash=opt.strat==="dca"?0:opt.cap,sh=0,invested=opt.strat==="dca"?0:opt.cap,fees=0,taxes=0,divs=0;
  const eq=[],trades=[];let pending=null,lastBuyCost=0;
  const exMap={};if(opt.div)ex.forEach(e=>{exMap[e[0]]=e[1]/e[2]});
  const [sa,la]=(opt.ma||"5-20").split("-").map(Number),S1=ma(sa),L1=ma(la),M20=ma(20);
  const buyAll=(i,why)=>{const p=px[i];let q=Math.floor(cash/(p*(1+FEE)));if(q<=0)return;let amt=q*p,f=fee(amt,q);while(amt+f>cash&&q>0){q--;amt=q*p;f=fee(amt,q)}if(q<=0)return;
    cash-=amt+f;sh+=q;fees+=f;lastBuyCost=amt+f;trades.push({i,side:"buy",q,p,f,why})};
  const sellAll=(i,why)=>{if(sh<1e-9)return;const q=sh,p=px[i],amt=q*p,f=fee(amt,Math.floor(q)),tx=tax(amt,code);
    cash+=amt-f-tx;fees+=f;taxes+=tx;trades.push({i,side:"sell",q:Math.floor(q),p,f,tx,why,pl:amt-f-tx-lastBuyCost});sh=0;lastBuyCost=0};
  let lastMonth="";
  for(let i=0;i<n;i++){
    // 除權息：持股依比例換算（等於股利再投入）
    if(sh>0&&exMap[dt[i]]){const r=exMap[dt[i]],add=sh*(r-1);divs+=add*px[i];sh*=r}
    // 執行昨天的訊號（隔天收盤成交）
    if(pending){pending.side==="buy"?buyAll(i,pending.why):sellAll(i,pending.why);pending=null}
    if(opt.strat==="hold"&&i===0)buyAll(0,"start");
    if(opt.strat==="dca"){const m=dt[i].slice(0,6);if(m!==lastMonth){lastMonth=m;cash+=opt.dca;invested+=opt.dca;buyAll(i,"dca")}}
    if(opt.strat==="ma"&&i>0&&S1[i]!=null&&L1[i]!=null&&S1[i-1]!=null&&L1[i-1]!=null){
      if(S1[i-1]<=L1[i-1]&&S1[i]>L1[i]&&sh<1e-9)pending={side:"buy",why:"gold"};
      else if(S1[i-1]>=L1[i-1]&&S1[i]<L1[i]&&sh>1e-9)pending={side:"sell",why:"death"};
    }
    if(opt.strat==="dip"&&M20[i]!=null){
      if(sh<1e-9&&px[i]<=M20[i]*0.95)pending={side:"buy",why:"dip"};
      else if(sh>1e-9&&px[i]>=M20[i]*1.05)pending={side:"sell",why:"rip"};
    }
    eq.push(cash+sh*px[i]);
  }
  // 最後一天的持股算市值（還沒賣），另外估一下如果賣掉要付的錢
  const last=px[n-1],held=Math.floor(sh),exitCost=held>0?fee(held*last,held)+tax(held*last,code):0;
  const final=eq[n-1];
  let peak=-1,mdd=0,mddI=0;eq.forEach((v,i)=>{if(v>peak)peak=v;const d=peak>0?(v-peak)/peak:0;if(d<mdd){mdd=d;mddI=i}});
  const sells=trades.filter(t=>t.side==="sell"),wins=sells.filter(t=>t.pl>0).length;
  return {eq,trades,final,invested,fees,taxes,divs,mdd,mddI,sh:held,exitCost,wins,sells:sells.length,ret:invested>0?(final-invested)/invested:0};
}

/* 價格整理：取期間、補 null，並把股票分割、減資造成的跳空換算掉 */
function cut(arr,per,code){
  let s=Math.max(0,arr.length-per);while(s<arr.length&&arr[s]==null)s++;
  const raw=[],dt=[];let last=null;
  for(let i=s;i<arr.length;i++){const v=arr[i]!=null?arr[i]:last;if(v==null)continue;last=v;raw.push(v);dt.push(dates[i])}
  // 一天跳超過漲跌幅（例如 0050 在 2025/6 一拆四）不是真的漲跌，往前換算成現在的單位；除權息那天另外處理
  const ex=new Set(((exAll||{})[code]||[]).map(e=>e[0])),px=raw.slice();let F=1,splits=0;
  for(let i=raw.length-1;i>0;i--){const r=raw[i]/raw[i-1];if(!ex.has(dt[i])&&(r<0.88||r>1.12)){F*=r;splits++}px[i-1]=+(raw[i-1]*F).toFixed(4)}
  return {px,dt,firstAvail:s,splits};
}

/* 畫圖：資產曲線（策略 vs 0050）＋價格與買賣點 */
function lineChart(svg,lines,dt,marks){
  const W=340,H=170,P={l:4,r:4,t:10,b:6},all=lines.flatMap(l=>l.v).filter(v=>v!=null);
  if(!all.length){svg.innerHTML="";return}
  let lo=Math.min(...all),hi=Math.max(...all);const pad=(hi-lo)*.08||hi*.02||1;lo-=pad;hi+=pad;
  const n=dt.length,X=i=>P.l+(W-P.l-P.r)*(n<2?0.5:i/(n-1)),Y=v=>P.t+(H-P.t-P.b)*(1-(v-lo)/(hi-lo));
  let g=[0.25,0.5,0.75].map(f=>`<line x1="0" x2="${W}" y1="${P.t+(H-P.t-P.b)*f}" y2="${P.t+(H-P.t-P.b)*f}" stroke="var(--line)" stroke-dasharray="3 4"/>`).join("");
  lines.forEach((l,k)=>{const pts=l.v.map((v,i)=>v==null?null:`${X(i).toFixed(1)},${Y(v).toFixed(1)}`).filter(Boolean).join(" ");
    if(l.fill)g+=`<polygon points="${X(0)},${H} ${pts} ${X(n-1)},${H}" fill="${l.c}" opacity=".10"/>`;
    g+=`<polyline ${l.dash?"":`class="btl" pathLength="1"`} style="--d:${k*0.25}s" points="${pts}" fill="none" stroke="${l.c}" stroke-width="${l.w||2}" stroke-linejoin="round" stroke-linecap="round" ${l.dash?`stroke-dasharray="${l.dash}"`:""}/>`});
  (marks||[]).forEach(m=>{const x=X(m.i),y=Y(m.v),up=m.side==="buy";
    g+=`<path d="M${x-5},${up?y+13:y-13} L${x+5},${up?y+13:y-13} L${x},${up?y+5:y-5}Z" fill="${up?"var(--up)":"var(--down)"}" opacity=".9"/>`});
  svg.innerHTML=g;
}

function seg(id,val,on){document.querySelectorAll(`#${id} button`).forEach(b=>{b.classList.toggle("on",b.dataset.v===val);b.onclick=()=>{document.querySelectorAll(`#${id} button`).forEach(x=>x.classList.toggle("on",x===b));on(b.dataset.v)}})}

function renderStrats(){
  $("btStrats").innerHTML=Object.entries(STRATS).map(([k,s])=>`<button class="bst${ST.strat===k?" on":""}" data-k="${k}"><b>${EN?s.en:s.zh}</b><span>${EN?s.de:s.dz}</span></button>`).join("");
  $("btStrats").querySelectorAll("button").forEach(b=>b.onclick=()=>{ST.strat=b.dataset.k;renderStrats();opts()});
}
function opts(){
  $("btCapRow").hidden=ST.strat==="dca";$("btDcaRow").hidden=ST.strat!=="dca";$("btMaRow").hidden=ST.strat!=="ma";
}
function showPick(){
  const s=window.D&&D.stocks.find(x=>x[0]===ST.code);
  $("btPicked").innerHTML=`<b>${name(ST.code)}</b> <span class="sub">${ST.code}${s&&s[8]==="o"?" · "+t("上櫃","OTC"):""}</span>`;
}
function suggest(q){
  q=q.trim().toLowerCase();if(!q||!window.D){$("btSug").innerHTML="";return}
  const r=D.stocks.filter(s=>s[0].toLowerCase().includes(q)||s[1].toLowerCase().includes(q)).sort((a,b)=>(b[0].toLowerCase()===q)-(a[0].toLowerCase()===q)||(b[0].toLowerCase().startsWith(q))-(a[0].toLowerCase().startsWith(q))||b[2]-a[2]).slice(0,6);
  $("btSug").innerHTML=r.map(s=>`<button type="button" data-c="${s[0]}"><b>${s[1]}</b> <span class="sub">${s[0]}</span><span style="margin-left:auto">${s[4]}</span></button>`).join("")||`<div class="sub" style="padding:8px">${t("找不到","No match")}</div>`;
  $("btSug").querySelectorAll("button").forEach(b=>b.onclick=()=>{ST.code=b.dataset.c;$("btSearch").value="";$("btSug").innerHTML="";showPick()});
}

async function go(){
  const btn=$("btGo");btn.disabled=true;btn.textContent=t("計算中…","Running…");
  $("btRes").hidden=false;$("btOut").innerHTML=`<div class="kload">${t("正在讀取歷史股價…","Loading price history…")}</div>`;
  try{
    const [a,b,ex,exB]=await Promise.all([series(ST.code),series("0050"),exOf(ST.code),exOf("0050")]);
    if(!a||a.filter(v=>v!=null).length<20){$("btOut").innerHTML=`<p class="hint">${t("這檔股票的歷史資料太少（可能是新上市），沒辦法回測。","Not enough history for this stock (maybe newly listed).")}</p>`;return}
    const per=PER[ST.per][0],A=cut(a,per,ST.code);
    const optA={strat:ST.strat,cap:ST.cap,dca:ST.dca,ma:ST.ma,div:ST.div};
    const r=run(ST.code,A.px,A.dt,ex,optA);
    // 對照組：同期間、同樣的錢，用 0050 買進持有（定期定額就用 0050 定期定額）
    let rb=null;
    if(b){const bi=b.map((v,i)=>i>=A.firstAvail?v:null),B=cut(bi,9999,"0050");if(B.px.length>5)rb=run("0050",B.px,B.dt,exB,{strat:ST.strat==="dca"?"dca":"hold",cap:ST.cap,dca:ST.dca,div:ST.div})}
    render(r,rb,A);
  }catch(e){console.error(e);$("btOut").innerHTML=`<p class="hint">${t("回測資料還在準備中，晚一點再試試。","Backtest data is still being prepared. Please try again later.")}</p>`}
  finally{btn.disabled=false;btn.textContent=t("開始回測","Run backtest")}
}

function render(r,rb,A){
  const S=STRATS[ST.strat],nm=name(ST.code),days=A.dt.length,first=A.dt[0],last=A.dt[days-1];
  const yrs=(new Date(dfmt(last))-new Date(dfmt(first)))/(365.25*864e5);
  const ann=ST.strat!=="dca"&&yrs>0.4&&r.final>0?Math.pow(r.final/r.invested,1/yrs)-1:null;
  const pxChg=A.px[days-1]/A.px[0]-1;
  const beat=rb?r.ret-rb.ret:null;
  const same=ST.code==="0050"&&(ST.strat==="hold"||ST.strat==="dca");
  const vs=rb?(same?"":t(`同期 0050 ${ST.strat==="dca"?"定期定額":"買進持有"}：<b class="${cls(rb.ret)}">${pct(rb.ret)}</b>`,`0050 ${ST.strat==="dca"?"monthly":"buy & hold"}: <b class="${cls(rb.ret)}">${pct(rb.ret)}</b>`)):"";
  // 白話說明
  let story=t(`這段期間（${dfmt(first)}～${dfmt(last)}，${days} 個交易日），${nm} 的股價從 ${P2(A.px[0])} 元${pxChg>=0?"漲":"跌"}到 ${P2(A.px[days-1])} 元（${pct(pxChg)}）。`,
              `From ${dfmt(first)} to ${dfmt(last)} (${days} trading days), ${nm} went from NT$${P2(A.px[0])} to NT$${P2(A.px[days-1])} (${pct(pxChg)}).`);
  if(A.splits)story+=t(`（這段期間有股票分割或減資，前面的股價已經換算成現在的單位。）`,` (A stock split or capital change happened in this period, so earlier prices are converted to today's units.)`);
  if(ST.strat==="hold")story+=t(`一開始全部買進、抱到最後，`,` Buying on day one and holding, `);
  if(ST.strat==="dca")story+=t(`每個月投入 ${money(ST.dca)} 元，總共投入 ${money(r.invested)} 元，`,` Investing NT$${money(ST.dca)} a month (NT$${money(r.invested)} in total), `);
  if(ST.strat==="ma"||ST.strat==="dip")story+=r.trades.length?t(`策略一共買 ${r.trades.filter(x=>x.side==="buy").length} 次、賣 ${r.sells} 次${r.sells?`，賣出的 ${r.sells} 次裡有 ${r.wins} 次賺錢`:""}，`,` The strategy bought ${r.trades.filter(x=>x.side==="buy").length} times and sold ${r.sells} times${r.sells?` (${r.wins} of the sells made money)`:""}, `):t(`這段期間訊號一次都沒出現，所以一直拿著現金，`,` No signal appeared, so it stayed in cash, `);
  story+=t(`最後的資產是 <b>${money(r.final)}</b> 元（<b class="${cls(r.ret)}">${pct(r.ret)}</b>）。`,`ending at <b>NT$${money(r.final)}</b> (<b class="${cls(r.ret)}">${pct(r.ret)}</b>).`);
  if(rb&&!same)story+=beat>=0?t(` 比同期把錢放 0050 多了 ${(beat*100).toFixed(1)} 個百分點。`,` That beat 0050 by ${(beat*100).toFixed(1)} points.`):t(` 比同期把錢放 0050 少了 ${(-beat*100).toFixed(1)} 個百分點。`,` That trailed 0050 by ${(-beat*100).toFixed(1)} points.`);
  if(r.mdd<-0.15)story+=t(` 中間最慘的時候，資產從高點跌掉 ${(-r.mdd*100).toFixed(0)}%（${dfmt(A.dt[r.mddI])}），要抱得住其實不容易。`,` At its worst, the account fell ${(-r.mdd*100).toFixed(0)}% from its peak (${dfmt(A.dt[r.mddI])}), which is hard to sit through.`);
  if((ST.strat==="ma"||ST.strat==="dip")&&r.fees+r.taxes>r.invested*0.02)story+=t(` 買賣次數多，光手續費和稅就花了 ${money(r.fees+r.taxes)} 元。`,` Frequent trading cost NT$${money(r.fees+r.taxes)} in fees and tax.`);
  const marks=r.trades.filter(x=>x.why!=="dca").map(x=>({i:x.i,v:A.px[x.i],side:x.side}));
  // 對照組曲線（日期對齊）
  let bLine=null;if(rb){const off=rb.eq.length-A.dt.length;bLine=A.dt.map((_,i)=>rb.eq[i+off]!=null?rb.eq[i+off]:null)}
  const inv=ST.strat==="dca"?A.dt.map((_,i)=>{let s=0,m="";for(let k=0;k<=i;k++){const mm=A.dt[k].slice(0,6);if(mm!==m){m=mm;s+=ST.dca}}return s}):null;
  const trs=r.trades.filter(x=>x.why!=="dca").slice(-12).reverse();
  $("btOut").innerHTML=`
    <div class="bthead"><div class="sub">${EN?S.en:S.zh} · ${nm} · ${t(PER[ST.per][1],PER[ST.per][2])}</div>
      <div class="big ${cls(r.ret)}" style="font-size:34px">${pct(r.ret)}</div>
      <div class="sub">${t("最後資產","Final value")} <b>${money(r.final)}</b> ${t("元","")}${vs?` · ${vs}`:""}</div></div>
    <div class="grid3">
      <div class="stat"><div class="k">${ST.strat==="dca"?t("總投入","Invested"):t("起始資金","Starting cash")}</div><div class="v">${money(r.invested)}</div></div>
      <div class="stat"><div class="k">${t("年化報酬","Annualized")}</div><div class="v ${ann!=null?cls(ann):""}">${ann!=null?pct(ann):"—"}</div></div>
      <div class="stat"><div class="k">${t("最大跌幅","Max drawdown")}</div><div class="v down">${(r.mdd*100).toFixed(1)}%</div></div>
      <div class="stat"><div class="k">${t("交易次數","Trades")}</div><div class="v">${r.trades.length}</div></div>
      <div class="stat"><div class="k">${t("手續費＋稅","Fees + tax")}</div><div class="v">${money(r.fees+r.taxes)}</div></div>
      <div class="stat"><div class="k">${t("股利（再投入）","Dividends (reinvested)")}</div><div class="v">${ST.div?money(r.divs):t("沒算","Off")}</div></div>
    </div>
    <h3 class="bth">${t("資產變化","Account value")}</h3>
    <div class="btleg"><span><i style="background:var(--accent)"></i>${t("這個策略","This strategy")}</span>${bLine&&!same?`<span><i style="background:var(--mute)"></i>0050 ${ST.strat==="dca"?t("定期定額","monthly"):t("買進持有","buy & hold")}</span>`:""}${inv?`<span><i style="background:var(--line);height:2px"></i>${t("投入本金","Money put in")}</span>`:""}</div>
    <svg id="btEq" class="btsvg" viewBox="0 0 340 170" preserveAspectRatio="none"></svg>
    <div class="axis"><span>${dfmt(first)}</span><span>${dfmt(last)}</span></div>
    ${marks.length?`<h3 class="bth">${t("股價和買賣點","Price and trades")}</h3><div class="btleg"><span><b class="up">▲</b> ${t("買進","Buy")}</span><span><b class="down">▼</b> ${t("賣出","Sell")}</span></div><svg id="btPx" class="btsvg" viewBox="0 0 340 170" preserveAspectRatio="none"></svg>`:""}
    <div class="tip" style="margin-top:12px">${story}</div>
    ${r.sh>0&&ST.strat!=="hold"&&ST.strat!=="dca"?`<p class="sub">${t(`最後還持有 ${money(r.sh)} 股沒賣，上面的資產是用最後一天收盤價算的市值（真的賣掉還要付約 ${money(r.exitCost)} 元手續費和稅）。`,`Still holding ${money(r.sh)} shares at the end, valued at the last close (selling would cost about NT$${money(r.exitCost)} in fees and tax).`)}</p>`:""}
    ${trs.length?`<details class="btlog"><summary>${t("交易明細","Trade list")}（${r.trades.filter(x=>x.why!=="dca").length}）</summary>${trs.map(x=>`<div class="btrow"><span>${dfmt(A.dt[x.i])}</span><b class="${x.side==="buy"?"up":"down"}">${x.side==="buy"?t("買","Buy"):t("賣","Sell")}</b><span>${money(x.q)} ${t("股","sh")} @ ${P2(x.p)}</span>${x.pl!=null?`<span class="${cls(x.pl)}">${x.pl>0?"+":""}${money(x.pl)}</span>`:"<span></span>"}</div>`).join("")}</details>`:""}
    <details class="btlog"><summary>${t("回測的限制，一定要看","Limits of backtesting")}</summary><ul class="btlim">
      <li>${t("過去賺錢的方法，未來不一定有用。回測只是幫你理解策略的「個性」。","What worked in the past may not work in the future. A backtest shows a strategy's behavior, not a promise.")}</li>
      <li>${t("假設訊號出現的隔天用收盤價成交，真實交易可能買不到這個價格。","Assumes trades fill at the next day's close; real fills can differ.")}</li>
      <li>${t("已扣手續費和證交稅；股利假設直接再投入，沒有扣二代健保補充保費。","Includes fees and transaction tax. Dividends are assumed reinvested, without the health-insurance surcharge.")}</li>
      <li>${t("股票分割、減資造成的價格跳空已自動換算，不會被當成大跌或大漲。","Price jumps from splits or capital changes are adjusted, not counted as real moves.")}</li>
      <li>${t("只有大約最近 2 年的資料，期間太短的結果參考就好。","Only about 2 years of data, so short-period results are rough.")}</li>
    </ul></details>
    <div class="row2" style="margin-top:10px"><button class="btn ghost" id="btSim">${t("去模擬交易練習這檔","Practice this stock")}</button></div>`;
  lineChart($("btEq"),[...(inv?[{v:inv,c:"var(--line)",w:1.5,dash:"4 4"}]:[]),...(bLine&&!same?[{v:bLine,c:"var(--mute)",w:1.6,dash:"5 4"}]:[]),{v:r.eq,c:"var(--accent)",w:2.4,fill:true}],A.dt);
  if(marks.length)lineChart($("btPx"),[{v:A.px,c:"var(--ink)",w:1.6}],A.dt,marks);
  $("btSim").onclick=()=>{setMode("sim");window.simPick&&simPick(ST.code,"buy")};
  const c=$("btRes"),pg=c.closest(".page");pg.scrollBy({top:c.getBoundingClientRect().top-70,behavior:"smooth"});
}

/* 模擬／回測 切換 */
function setMode(m){
  document.querySelectorAll("#simMode button").forEach(b=>b.classList.toggle("on",b.dataset.v===m));
  document.querySelectorAll(".simv").forEach(e=>e.hidden=m!=="sim");
  document.querySelectorAll(".btv").forEach(e=>e.hidden=m!=="bt");
  try{sessionStorage.setItem("tw_simmode",m)}catch(e){}
}
window.btOpen=function(code){
  if(code)ST.code=code;showPick();setMode("bt");
  if(window.goPage)goPage(4);
  setTimeout(()=>{const c=$("btCard"),pg=c.closest(".page");pg.scrollBy({top:c.getBoundingClientRect().top-70,behavior:"smooth"})},450);
};
document.querySelectorAll("#simMode button").forEach(b=>b.onclick=()=>setMode(b.dataset.v));
seg("btPer",ST.per,v=>ST.per=v);
seg("btCap",String(ST.cap),v=>ST.cap=+v);
seg("btDca",String(ST.dca),v=>ST.dca=+v);
seg("btMa",ST.ma,v=>ST.ma=v);
$("btDiv").checked=ST.div;$("btDiv").onchange=e=>ST.div=e.target.checked;
let sgT;$("btSearch").oninput=e=>{clearTimeout(sgT);sgT=setTimeout(()=>suggest(e.target.value),120)};
$("btSearch").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();const b=$("btSug").querySelector("button");if(b)b.click()}};
$("btGo").onclick=go;
renderStrats();opts();
let m="sim";try{m=sessionStorage.getItem("tw_simmode")||"sim"}catch(e){}
setMode(m);
const wait=setInterval(()=>{if(window.D){clearInterval(wait);showPick()}},300);
})();
