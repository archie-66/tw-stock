/* 更新後跳出「新功能」說明。每次改版就在 NEWS 最上面加一筆（id 要是新的）。 */
(function(){
const NEWS=[
 {id:"2026-12-02",zh:["新功能「回測」：在模擬頁切到「回測」，或在個股頁按「回測這檔」","用近 2 年的真實股價，試試買進持有、定期定額、均線交叉、逢低買逢高賣，看結果跟 0050 比起來如何","會扣手續費和稅、把股利算進去，股票分割也會自動換算"],
  en:["New: Backtest. Switch to \"Backtest\" on the Practice page, or tap \"Backtest this\" on a stock page","Try buy & hold, monthly investing, MA crossover or buy-the-dip on 2 years of real prices and compare with 0050","Fees, tax and dividends are included, and stock splits are adjusted"]},
 {id:"2026-11-19d",zh:["新的開啟畫面：依外觀風格換動畫（K 棒、手裏劍、咒力球），進度條跟著真的載入走","每次打開會給一則新手小知識；網路不穩時可以重試或先進去看"],
  en:["New start screen: animation matches your look (candles, shuriken, cursed orb) and the bar follows real loading","A beginner tip each time you open the app; retry or continue if the connection is slow"]},
 {id:"2026-11-19c",zh:["外觀新增「咒術」風格：深夜紫配色、咒力光點，點畫面會有漣漪（設定 → 外觀）"],
  en:["New \"Jujutsu\" look: midnight purple, glowing particles and tap ripples (Settings → Appearance)"]},
 {id:"2026-11-19b",zh:["可以用 Google 帳號登入了（在設定最上面）","登入後，自選股、模擬交易和測驗進度會存在雲端，換手機或 iPad 也還在"],
  en:["You can now sign in with Google (top of Settings)","Signed in, your watchlist, paper trades and quiz progress follow you to every device"]},
 {id:"2026-11-19",zh:["點個股會打開詳細頁：K 線圖、公司簡介、近三天走勢和新聞","在 K 線圖上點一下或左右滑，可以看每一天的開高低收","學習頁新增「看懂 K 線」8 堂圖解小課"],
  en:["Tap a stock to open its page: candlestick chart, company info, last 3 days and news","Tap or slide on the chart to see each day's open, high, low and close","New on the Learn page: \"Reading candlesticks\", 8 short picture lessons"]},
 {id:"2026-11-18",zh:["上櫃股票加進來了：搜尋、自選股、模擬都找得到，旁邊會標「上櫃」","模擬交易更像真的：下單後等收盤才成交，可以下限價單","新的外觀「忍者」：設定 → 外觀，大盤卡片上有旋轉的手裏劍","小測驗擴充到 10 級、173 題，後面的情境題會一步一步教你解","資料太舊或有新版本時，上方會跳出提醒"],
  en:["OTC (TPEx) stocks added: search, watchlist and paper trading all include them","Paper trading is more realistic: orders fill at the close, and limit orders are supported","New Ninja theme: Settings → Appearance, with a spinning shuriken","The quiz now has 10 levels and 173 questions, with step-by-step scenario solutions","You'll see a notice when data is old or a new version is available"]}
];
const $=id=>document.getElementById(id);
const get=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:v}catch(e){return d}};
const set=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const latest=NEWS[0].id;
function render(items){
  $("wnList").innerHTML=items.map(n=>`<div class="wn-ver">${n.id.replace(/-/g,"/")}</div><ul>${(EN?n.en:n.zh).map(x=>`<li>${x}</li>`).join("")}</ul>`).join("");
}
window.showWhatsNew=function(all){
  const seen=get("tw_news_seen","");
  const items=all?NEWS.slice(0,3):NEWS.filter(n=>!seen||n.id>seen).slice(0,3);
  if(!items.length)return false;
  render(items);window.whatsNewOpen=true;
  $("wnSheet").classList.add("show");$("wnBack").classList.add("show");return true;
};
function close(){
  set("tw_news_seen",latest);window.whatsNewOpen=false;
  $("wnSheet").classList.remove("show");$("wnBack").classList.remove("show");
  if(window.afterWhatsNew){const f=window.afterWhatsNew;window.afterWhatsNew=null;setTimeout(f,400)}
}
$("wnOk").onclick=close;$("wnBack").onclick=close;
$("wnHelp").onclick=()=>{if(window.openSet)openSet(false);setTimeout(()=>showWhatsNew(true),300)};
// 舊使用者（之前就用過）更新後才跳；第一次用的人不跳，直接記成最新版
const used=!!window.RETURNING;
const seen=get("tw_news_seen","");
if(seen===latest){}
else if(!seen&&!used)set("tw_news_seen",latest);
else setTimeout(()=>showWhatsNew(false),1200);
})();
