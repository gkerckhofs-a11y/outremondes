// Le décor reste statique. Les textes du registre sont insérés par textContent.
export const style = /* css */ `
:host{display:block;isolation:isolate;position:relative;min-height:100svh;color-scheme:dark;--gold:#efd098;--fine:#dbbd813f;--cream:#fff5da;--soft:#bfcbdb;--dark:#071321;--sky:#92d3e2;--serif:"Cormorant Garamond",Georgia,serif;--pad:clamp(22px,4vw,86px)}
*{box-sizing:border-box}:host{margin:0;color:var(--cream);background:#040d1a;font:17px/1.46 "Source Sans 3",Arial,sans-serif}
:host:before{content:"";position:fixed;inset:0;background:linear-gradient(110deg,#06142530,#00102140 65%,#051020a8),url(/art/atlas-ciel.webp) center/cover;pointer-events:none;z-index:-3}
button,input{font:inherit;color:inherit}button{background:none;border:none;padding:0;cursor:pointer;touch-action:manipulation;transition:color .18s,background .18s}button:hover{color:white}button:focus-visible,input:focus-visible{outline:2px solid var(--sky);outline-offset:3px}
svg{vertical-align:middle;flex-shrink:0}button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round}
h1,h2,p{margin:0}h1,h2{font-family:var(--serif);font-weight:600;line-height:1.04}h1{font-size:clamp(56px,6.1vw,100px);letter-spacing:-.036em}h2{font-size:clamp(32px,3.8vw,60px)}
[hidden]{display:none!important}.thin,.cap{font:12px/1.35 "Source Sans 3",sans-serif;letter-spacing:.195em;text-transform:uppercase;color:var(--gold)}.thin{color:var(--soft);letter-spacing:.12em}
#scene{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y}
:host{--header-size:82px}
header{min-height:var(--header-size);padding:0 var(--pad);border-bottom:1px solid var(--fine);display:flex;align-items:center;justify-content:space-between;gap:15px;background:#050f1cd9;position:relative;z-index:5}
.brand{display:flex;align-items:center;gap:12px}
.brand svg{width:46px;height:46px}
.signature{display:grid;gap:2px;color:var(--cream);text-transform:uppercase;white-space:nowrap;line-height:1;text-align:center}
.signature span{font:600 11px/1 "Source Sans 3",sans-serif;letter-spacing:.24em;color:var(--gold)}
.signature b{font:500 24px/1 var(--serif);letter-spacing:.1em}
#atlas-nav{display:flex;align-self:stretch;gap:clamp(16px,1.9vw,36px);overflow-x:auto;scrollbar-color:#ae9568 #071625;scrollbar-width:thin}
#atlas-nav a{position:relative;display:flex;justify-content:center;align-items:center;gap:7px;min-height:44px;white-space:nowrap;color:var(--soft);font-size:clamp(16px,1.2vw,18px)}
#atlas-nav a svg{fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;width:20px;height:20px}
#atlas-nav a:hover,#atlas-nav a:focus-visible,#atlas-nav a[aria-current]{color:var(--gold)}
#atlas-nav a:focus-visible{outline-offset:-2px}
#atlas-nav a[aria-current]:after{content:'';position:absolute;bottom:0;left:0;right:0;height:2px;background:var(--gold);box-shadow:0 0 15px #f4c37599}
.tools{display:flex;align-items:center;gap:12px}.btn,.circle{display:inline-flex;align-items:center;justify-content:center;gap:10px;border:1px solid #d6ba815e;border-radius:4px;padding:10px 17px;color:var(--gold);background:#0e1e2bcb;line-height:1.25;min-height:44px;font-size:16px}
.circle{width:44px;height:44px;padding:0;border-radius:50%}.btn:hover,.circle:hover{background:#1b3245;border-color:var(--gold)}
.filled{background:linear-gradient(115deg,#ecc889,#ffebbe 55%,#dab16c);color:#152030;border-color:#ffeec9;box-shadow:inset 0 0 0 3px #1a1b2620;font-weight:600}.filled:hover{color:#152030;background:#ffe8b6}
#viewport{min-height:calc(100svh - var(--header-size));position:relative;display:flex;flex-direction:column;isolation:isolate;overflow:hidden}
#crumbs{padding:0 var(--pad);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:18px;min-height:62px;position:relative;z-index:3;color:var(--soft);font-size:15px}
#shortcuts{display:flex;align-items:center;gap:inherit}
#crumbs button,#crumbs a{min-height:42px;display:inline-flex;align-items:center;gap:6px}
#portal svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.5}
#trail{display:flex;align-items:center;gap:12px;margin-inline:auto;flex-wrap:wrap;row-gap:0}
#trail button:hover,#trail .here{color:var(--gold)}
#trail i{color:#ad9877;font-style:normal;font-size:19px}
#classique{padding:6px 12px;font-size:15px;margin-left:auto}
#mapName{font-size:clamp(36px,3.8vw,60px);letter-spacing:-.02em}
#main{position:relative;flex:1;display:grid;grid-template-columns:58% 42%;min-height:510px}
#stage{grid-column:1;position:relative;min-height:515px;display:flex;isolation:isolate;align-items:end;justify-content:center}
#stage:before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 42% 42%,#30577647,transparent 71%);z-index:-1}
#rotate{position:absolute;bottom:15px;color:#c7d7e5;display:flex;align-items:center;gap:8px;pointer-events:none;font-size:14px;letter-spacing:.04em}
#rotate svg{width:20px;stroke:var(--gold);fill:none}
#story{display:flex;justify-content:center;flex-direction:column;align-self:center;position:relative;padding:16px var(--pad) 28px 1.5vw;max-width:680px;background:radial-gradient(ellipse,#061222e8 0%,transparent 77%)}
#story .kicker{display:flex;align-items:center;gap:13px}
.kicker:before{content:'';width:36px;height:1px;background:currentColor}
#story h1{margin-top:5px;text-shadow:0 3px 30px #040405}
#bio{color:var(--gold);font:clamp(21px,1.9vw,30px)/1.2 var(--serif);margin-bottom:18px}
#picture{position:relative;width:100%;overflow:hidden;display:block;border:1px solid #c9ab727a;height:clamp(135px,20vh,252px);border-radius:3px;background:#132239}
#picture img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .65s}#picture:hover img{transform:scale(1.055)}
#picture .circle{position:absolute;right:9px;bottom:9px;width:32px;height:32px;min-height:32px;background:#061221da}
#description{margin:16px 0;color:#e0e6ea;font-size:clamp(16px,1.14vw,20px);line-height:1.5;text-wrap:pretty}
#more{display:flex;gap:12px;flex-wrap:wrap}
#res{background:#141f2b;border-left:2px solid var(--gold);padding:11px 16px;color:#dfebec;font-size:16px;position:relative;margin:0 0 17px}#res span{display:block;margin-bottom:5px}
#rail{background:linear-gradient(180deg,#07122277,#070e1ae6);position:relative;padding:14px var(--pad) 15px;border-top:1px solid var(--fine);box-shadow:0 -16px 50px #01081730}
#railTop{display:flex;align-items:center;justify-content:space-between;gap:15px}#railTop button{display:inline-flex;align-items:center;gap:9px;color:var(--gold);font-size:16px}#railTop .thin{font-size:11px}
#railInner{display:flex;gap:13px;align-items:center}#ribbon{display:flex;flex:1;gap:5px;align-items:center;overflow-x:auto;scrollbar-width:none;min-width:0}#ribbon::-webkit-scrollbar{display:none}
.chip{display:flex;align-items:center;justify-content:center;flex-direction:column;min-width:84px;flex:1;padding:6px 6px 4px;gap:4px;position:relative;font-size:15px;line-height:1.25;color:#cad3da}
.chip.sel{color:var(--gold)}.chip.sel:before{position:absolute;content:'';width:47px;height:47px;border:1px solid #edcd88;top:7px;border-radius:50%;box-shadow:0 0 18px #eeac4826}
.chip canvas{display:block;width:52px;height:52px;transition:transform .2s}.chip:not(.sel):hover canvas{transform:scale(1.16)}
#mapTitle{padding:8px var(--pad) 0;text-align:center;position:relative;pointer-events:none}#mapTitle p{margin:8px auto 0;color:var(--soft);font-size:16px}
#main.map{display:flex;flex-direction:column;min-height:0}#main.map #stage{width:100%;flex:1;min-height:440px}
#markers{position:absolute;inset:0;pointer-events:none}
.node{position:absolute;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;pointer-events:auto;font:clamp(15px,1.5vw,25px)/1.05 var(--serif);width:54px;height:52px}
.node span{position:absolute;white-space:nowrap;top:calc(50% + var(--offset));text-shadow:0 0 7px black,0 1px 5px #020713,0 1px 2px #020713;color:#f8eed3;background:#06121eb3;border-radius:5px;padding:2px 6px}
.node:hover span,.node:focus span,.node.chosen span{color:#ffe0a2;background:#20354f}.node:hover:before{content:"";width:85%;height:87%;border:1px solid #f1ce8a;border-radius:100%}
#mapBar{position:relative;text-align:center;margin:10px auto 24px;display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
#mapBar .btn{font-size:15px;padding-inline:14px}
dialog{background:#081525;color:inherit;border:1px solid #b69f716e;border-radius:6px;width:min(560px,92vw);max-height:87svh;padding:22px;box-shadow:0 20px 100px #000a}
dialog::backdrop{background:#030918d9;backdrop-filter:blur(8px)}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px}
#query{background:#0d2236;border:1px solid #90abbb7a;border-radius:3px;width:100%;padding:12px 14px;margin:20px 0 10px}
#results{height:49svh;overflow:auto;scrollbar-color:#bb9b69 #091425}
#results button{display:flex;width:100%;justify-content:space-between;align-items:center;padding:11px 10px;border-bottom:1px solid #9fa4a625;text-align:left;gap:14px}
#results small{color:var(--soft);font-size:14px}#results button:hover{background:#172a3d}#results p{margin:20px 0}
#photo{width:min(920px,94vw);padding:10px 14px 14px}#photo img{display:block;width:100%;object-fit:contain;max-height:70svh;margin-top:10px}
#about p{margin-top:15px;color:#dce7ef}#about a{color:var(--gold)}
@media(min-width:761px) and (max-height:800px){:host{--header-size:66px}#crumbs{min-height:48px}}
@media(max-width:1360px){#toolsText{display:none}#search{padding:10px;width:44px;border-radius:50%}}
@media(max-width:1240px){#atlas-nav{gap:15px}#atlas-nav a{font-size:16px}}
@media(max-width:1180px){
  :host{--header-size:105px}
  header{display:grid;grid-template-columns:1fr auto;grid-template-rows:60px auto;gap:0}
  .brand{justify-self:start}
  #atlas-nav{grid-row:2;grid-column:1/-1;justify-content:space-evenly}
}
@media(max-width:1050px){#story{padding-left:0}#main{grid-template-columns:54% 46%}#stage{min-height:460px}#more{gap:8px}.btn{font-size:15px;padding-inline:12px}}
@media(max-width:760px){
:host{display:block;isolation:isolate;position:relative;min-height:100svh;--pad:19px}
.brand{gap:8px}.brand svg{width:36px;height:36px}
.signature b{font-size:19px}.signature span{font-size:10px;letter-spacing:.18em}
#search,.tools .circle{width:40px;height:40px;min-height:40px}.tools{gap:7px}
#atlas-nav{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:0}
#atlas-nav a{font-size:15px}
#crumbs{display:flex;gap:12px;font-size:14px;min-height:48px;flex-wrap:wrap;row-gap:0;padding-block:2px}
#crumbs a{gap:3px}
#crumbs #classique{padding:7px;min-height:36px;font-size:14px}
#trail:not(:empty){order:1;flex-basis:100%;justify-content:center;gap:7px}
#trail .thin{display:none}
#main{display:flex;flex-direction:column;min-height:0}
#stage{min-height:0;height:min(86vw,440px);width:100%}
#rotate{bottom:0;font-size:13px}#story{padding:18px var(--pad) 24px;width:100%;max-width:600px}
#story h1{margin-top:5px;font-size:clamp(39px,12.7vw,52px)}#bio{font-size:22px;margin-bottom:14px}
#picture{height:clamp(130px,38vw,230px)}#description{margin:14px 0}#rail{padding:12px 12px 15px;order:2}
#railTop{padding-inline:6px}#railTop .thin{font-size:10px}.chip{min-width:74px}#railInner{gap:3px}
#railInner .circle{height:36px;min-height:36px;width:36px;flex-shrink:0}
#more .btn{flex-grow:1}#mapTitle h2{font-size:36px}#main.map #stage{min-height:390px;height:53svh}#mapTitle p{font-size:14px}
#main.map{flex:1}#mapBar{margin:14px auto 22px;gap:8px;padding:0 10px}.node{font-family:"Source Sans 3";font-size:14px;min-width:42px;width:42px;height:44px}.node span{padding:2px 4px}


#mobileMoves{display:flex!important;position:absolute;right:var(--pad);top:42px;gap:8px}
}
@media(max-width:700px){
  header.signed-in + #viewport{min-height:calc(100svh - 150px)}
  #atlas-nav{grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:row;border-top:1px solid var(--fine)}
  #atlas-nav a{white-space:normal;text-align:center;line-height:1.15}
  #atlas-nav a:nth-child(n+4){border-top:1px solid #dbbd8126}
}
@media(max-width:435px){
  :host{--pad:14px}
  #atlas-nav a svg{display:none}
  #atlas-nav a{font-size:clamp(14px,4vw,16px)}
}
@media(max-width:348px){.brand{gap:5px}.signature b{font-size:18px}.tools{gap:5px}#crumbs{gap:8px}}
@media(min-width:761px) and (max-height:800px){#story{padding-block:6px 20px}#story h1{font-size:60px}#bio{margin-bottom:12px;font-size:22px}#picture{height:142px}#description{margin:12px 0;font-size:16px}#stage,#main{min-height:420px}#rail{padding-block:8px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
#pause{pointer-events:auto;width:36px;height:36px;border-radius:50%;border:1px solid #c6ad774f;display:grid;place-items:center}
#pause:hover{background:#e2c78822}#rotate{bottom:4px}#rotate #pause svg{width:17px}
@media(max-width:760px){#rotate{bottom:-5px}#story{padding-top:23px}#mobileMoves{top:46px}.chip{min-width:calc((100% - 10px)/3)}}
@media(max-width:369px){#mobileMoves{gap:4px}#mobileMoves .circle{width:37px;min-height:37px;height:37px}#story h1{font-size:36px}}

a {color:var(--gold);text-decoration:none}
a:focus-visible {outline:2px solid var(--sky);outline-offset:3px}
a:hover {color:white}
#links {display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px}
#links #sheet{background:linear-gradient(#ffe8b7,#c99f61);border-radius:5px;color:#102030;padding:9px 16px;text-decoration:none;font-weight:bold}
#links a,#untraced a,#untraced button {text-decoration:underline;text-underline-offset:4px;padding-block:6px;font-size:16px}
#crest {display:flex;align-items:center;gap:10px;font-size:16px;color:var(--gold);margin-bottom:14px}
#crest img,#crest .monogram {width:46px;height:54px;object-fit:contain;flex-shrink:0}
#crest span {display:grid;gap:4px;line-height:1.25;overflow-wrap:anywhere}
#crest strong {font:600 21px/1.15 var(--serif)}
#crest small {color:#f4e9d4;font-size:15px}
.monogram {display:grid;place-items:center;background:#142b45;color:#ffe1a3;border:1px solid #cfa75c;border-radius:50%;font-style:normal}
.crest-icon {position:absolute;width:24px;height:28px;object-fit:contain;filter:drop-shadow(0 1px 3px #010817);pointer-events:none}
.node .crest-icon {left:calc(50% + var(--offset) - 8px);bottom:50%}
.chip {position:relative}
.chip .crest-icon {top:3px;left:calc(50% + 10px);width:19px;height:23px;font-size:12px}
#untraced {padding:0 12px 20px;text-align:center}
#untraced button {margin:0 10px}
#story h1 {overflow-wrap:anywhere}
#main.map #markers .node {font-size:clamp(16px,1.4vw,25px)}
#fallback{max-width:660px;margin:4rem auto;padding:2rem}
#fallback a {text-decoration:underline}
#stage:has(#scene:focus-visible) {outline:1px solid var(--gold);outline-offset:-4px}
#light {margin-top:20px}
@media(max-width:760px){#main.map #markers .node{font-size:14px}#story h1{padding-right:98px}#story{padding-top:25px}#mobileMoves{top:46px}}
#travel-panel{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px var(--pad);background:linear-gradient(115deg,#18364f,#0c2137);border-block:1px solid #d3b06b4d;color:#eef6ff}
#travel-panel strong{font:600 clamp(21px,1.8vw,28px)/1.1 var(--serif);color:var(--gold)}
#travel-panel p{margin-top:4px;line-height:1.3}
#travel-panel .legend{color:#c6d6df;white-space:nowrap;font-size:15px}
#route-office{flex-shrink:0}
#route-preview{display:grid;gap:9px;padding:14px 16px;margin-bottom:16px;background:linear-gradient(115deg,#193449f5,#0b2031ed);border:1px solid #e8ca825e;border-left:3px solid #e8ca82;border-radius:4px;overflow-wrap:anywhere;line-height:1.3}
#route-preview strong{font-weight:600;color:var(--gold)}
#route-preview p{font-size:16px;color:#e5f0f7}
#route-preview ul{display:grid;gap:7px;list-style:none;padding:0;margin:0}
#route-preview li{display:flex;gap:6px 12px;flex-wrap:wrap;justify-content:space-between;align-items:baseline;color:#e5f0f7}
#route-preview li+li{border-top:1px solid var(--fine);padding-top:7px}
#route-preview b{font-weight:600;color:#fff4d8;white-space:nowrap}
#route-offer{justify-self:start}
.node.departure span,.chip.departure{background:#123a49;color:#c5f6ff;outline:1px solid #79ddf0;outline-offset:1px}
.chip.departure{outline-offset:-2px;border-radius:6px}
.node.departure span::before,.chip.departure span::before{content:"✦ ";color:#aff7ff}
.node.unserved span::before,.chip.unserved span::before{content:"– ";color:#f4c38f}
#travel-panel .departure{color:#c5f6ff}
#travel-panel .legend:before{content:"– ";color:#f4c38f}
@media(max-width:760px){
  #travel-panel{display:grid;grid-template-columns:1fr auto;gap:5px 8px;padding-block:9px;font-size:14px}
  #travel-panel strong{font-size:19px}
  #travel-panel .legend{font-size:14px;grid-column:1}
  #route-office{grid-column:2;grid-row:1 / span 2;padding-inline:8px;max-width:118px;text-align:center;font-size:14px}
  #route-preview{padding:10px 12px}
  #route-offer{justify-self:stretch}
}

/* Commandes du voyage dans la projection privée */
#travel-panel{align-items:center;flex-wrap:wrap}
.travel-caption{min-width:0;flex:1}
.travel-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.travel-actions .btn{font-size:14px;padding:7px 12px}
.travel-form{display:grid;gap:8px;align-items:start}
.travel-form button:disabled{opacity:.55;cursor:wait}
.travel-route{display:grid;gap:8px;border-top:1px solid var(--fine);padding-top:12px}
.travel-account{display:grid;gap:4px;font-size:14px}
.travel-account select{width:100%;min-height:44px;background:#0b1c2a;color:#fff4d8;border:1px solid #d6ba815e;border-radius:4px;padding:6px}
.travel-meta,.travel-clock{color:#c6d6df;font-size:14px!important}
.travel-progress{display:block;width:min(360px,100%);height:9px;accent-color:#83d9ec;margin-top:8px}
.travel-dialog{max-width:min(620px,96vw);width:100%;max-height:88dvh;overflow:auto}
.travel-dialog h2{font-size:clamp(25px,3vw,37px)}
.travel-tickets,.travel-ticket{display:grid;gap:9px}
.travel-ticket{border:1px solid var(--fine);padding:12px;border-radius:5px;margin-block:8px}
.travel-ticket h3{margin:0;color:var(--gold)}
.travel-consent{display:block;font-size:15px;line-height:1.4}
@media(max-width:760px){#travel-panel{display:flex;flex-direction:column;align-items:stretch}.travel-actions{justify-content:flex-start}.travel-actions .btn{flex:1}.travel-dialog{padding:14px}}

.travel-cinema{position:fixed;inset:0;z-index:500;display:grid;align-content:center;justify-items:center;gap:12px;padding:24px;text-align:center;color:#fff4d8;background:radial-gradient(ellipse at center,#1c5073,#071728 45%,#02060d 80%);animation:travel-cinematic 4.5s ease both}
.travel-cinema strong{font:600 clamp(24px,5vw,46px) var(--serif)}
.travel-portal{width:min(43vw,250px);aspect-ratio:1;border:8px double #c2eafd;border-radius:50%;box-shadow:0 0 42px #78d6eb,inset 0 0 55px #a0e9fa;background:radial-gradient(circle,#fff 0%,#8fe6fb 8%,#2678a6 28%,#051f40 52%,#9ee3ed 75%,transparent 77%);animation:travel-portal 3.3s ease-in both}
@keyframes travel-portal{0%{transform:scale(.3);opacity:.2}35%{transform:scale(.85);opacity:1}90%{transform:scale(1.7);opacity:.75}100%{transform:scale(3);opacity:0}}
@keyframes travel-cinematic{0%{opacity:0}12%,77%{opacity:1}100%{opacity:0}}
@media(prefers-reduced-motion:reduce){.travel-cinema,.travel-portal{animation:none}}

`
export const decor = /* html */ `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="i-mondes" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M4.6 9C-6 19 9 16 15 13S28 3 19 6"/></symbol>
<symbol id="i-voyages" viewBox="0 0 24 24"><path d="M3 11 21 3 13 21l-2-8-8-2Zm8 2L21 3"/></symbol>
<symbol id="i-expeditions" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="m17 7-3 7-7 3 3-7Z"/></symbol>
<symbol id="i-decouvertes" viewBox="0 0 24 24"><path d="M10 3c1 9 1 9 9 10-8 1-8 1-9 9-1-8-1-8-9-9 8-1 8-1 9-10ZM18 2v6m-3-3h6"/></symbol>
<symbol id="i-astrolabe" viewBox="0 0 24 24"><circle cx="12" cy="11" r="8.6"/><ellipse cx="12" cy="11" rx="4" ry="10" transform="rotate(42 12 11)"/><path d="M4 5L20 17M12 20V22M7 22H17"/></symbol>
<symbol id="i-carte" viewBox="0 0 24 24"><path d="M6 6L17 4 20 13 10 20 4 14 6 6M6 6L20 13M10 20L17 4"/><g fill="#071325"><circle cx="6" cy="6" r="2"/><circle cx="17" cy="4" r="2"/><circle cx="20" cy="13" r="2"/><circle cx="10" cy="20" r="2"/><circle cx="4" cy="14" r="2"/></g></symbol>
<symbol id="i-next" viewBox="0 0 24 24"><path d="M8 5L15 12 8 19"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="M16 5L9 12 16 19"/></symbol>
<symbol id="i-close" viewBox="0 0 24 24"><path d="M5 5L19 19M19 5L5 19"/></symbol>
<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 11H12V17M10 17H14M12 7V7.5"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="M15 15L21 21"/></symbol>
<symbol id="i-open" viewBox="0 0 24 24"><path d="M4 10V4H10 M14 4H20V10 M20 14V20H14 M10 20H4V14"/></symbol>
<symbol id="i-spin" viewBox="0 0 24 24"><path d="M6 8a7 7 0 1 1 0 8M9 10C3 10 1 11 1 13S5 16 12 16 23 14 23 13 23 11 21 11M6 7L10 10 6 13" stroke-width="1.4"/></symbol>
</defs></svg>
<header>
<a class="brand" id="home"><svg viewBox="0 0 64 64" aria-hidden="true"><use href="/icon.svg#rose"/></svg><span class="signature"><span>Les Complaintes</span> <b>d’Outreciel</b></span></a>
<nav id="atlas-nav" aria-label="Dans cette rubrique impériale"></nav>
<div class="tools"><button id="search" class="btn" aria-label="Rechercher un monde ou un système"><svg><use href="#i-search"/></svg><span id="toolsText">Rechercher</span></button><button id="help" class="circle" aria-label="Guide de l’Observatoire"><svg><use href="#i-info"/></svg></button></div>
</header>
<section id="viewport">
<nav id="crumbs" aria-label="Votre position">
<span id="shortcuts"><a id="portal"><svg aria-hidden="true"><use href="#i-back"/></svg>Accueil</a></span>
<span id="trail"></span>
<a id="classique" class="btn" href="/atlas?vue=classique">Atlas classique</a>
</nav>
<aside id="travel-panel" aria-label="Préparer un voyage" hidden></aside>
<div id="main">
<div id="mapTitle" hidden><h1 id="mapName" tabindex="-1"></h1><p id="subtitle"></p></div>
<div id="stage"><canvas id="scene" aria-label="Vue en trois dimensions"></canvas><div id="markers"></div>
<div id="rotate"><svg viewBox="0 0 24 24"><use href="#i-spin"/></svg>Glisser pour faire pivoter<button id="pause" aria-label="Suspendre la rotation" title="Suspendre la rotation"><svg viewBox="0 0 24 24"><path d="M8 6V18M16 6V18" stroke-width="2.5"/></svg></button></div>
</div>
<article id="story"><div class="kicker cap" id="kicker"></div>
<h1 id="title" tabindex="-1" aria-live="polite"></h1><p id="bio"></p>
<section id="route-preview" aria-label="Itinéraire du voyage" aria-live="polite" hidden></section>
<div id="mobileMoves" style="display:none"><button class="circle prev" aria-label="Monde précédent"><svg><use href="#i-back"/></svg></button><button class="circle next" aria-label="Monde suivant"><svg><use href="#i-next"/></svg></button></div>
<a id="crest" hidden></a><button id="picture" aria-label="Agrandir le paysage"><img alt="" id="surface"><span class="circle"><svg><use href="#i-open"/></svg></span></button>
<p id="description"></p><div id="res" hidden><span class="cap">Ressources répertoriées</span><p></p></div>
<div id="more"><button class="btn filled" id="up"><svg><use href="#i-carte"/></svg>Vue du système</button><button class="btn" id="resources" aria-expanded="false">Ressources</button></div>
<nav id="links" aria-label="Autour de ce monde"><a id="sheet">Découvrir</a><a id="journey">Préparer un voyage</a><a id="palace">Salle de guerre</a></nav>
</article>
<div id="mapBar" hidden></div><section id="untraced" hidden></section></div>
<footer id="rail"><div id="railTop"><button id="systemName"></button><span class="thin" id="count"></span></div>
<div id="railInner"><button class="circle prev" aria-label="Monde précédent"><svg><use href="#i-back"/></svg></button><nav id="ribbon" aria-label="Mondes du système"></nav><button class="circle next" aria-label="Monde suivant"><svg><use href="#i-next"/></svg></button></div></footer>
</section>
<dialog id="finder"><div class="row"><h2>Destination</h2><button class="circle close" aria-label="Fermer"><svg><use href="#i-close"/></svg></button></div>
<input id="query" type="search" placeholder="Nom d’un monde ou d’un système…" aria-label="Rechercher un monde ou un système"><div id="results"></div></dialog>
<dialog id="photo"><div class="row"><h2></h2><button class="circle close" aria-label="Fermer"><svg><use href="#i-close"/></svg></button></div><img alt=""></dialog>
<dialog id="about"><div class="row">
<div class="cap">Observatoire impérial</div>
<button class="circle close" aria-label="Fermer"><svg><use href="#i-close"/></svg></button></div>
<h2>Lire les étoiles</h2>
<p>Choisissez un système, puis un monde. Faites glisser le globe pour le tourner. Les flèches du clavier et les médaillons permettent de passer d’une planète à l’autre.</p>
<p>Le regard franchit les distances sans visa ni dépense. Pour déplacer votre personnage, adressez-vous aux Passeurs. Les tracés entre les systèmes indiquent les Portes du Ciel.</p>
<p>Les globes évoquent les paysages décrits par les Explorateurs. Les dimensions et les distances sont symboliques.</p>
<button id="light" class="btn" aria-pressed="false">Activer le mode léger</button>
<p><a href="/atlas?vue=classique">Ouvrir l’Atlas classique</a> · <a href="/atlas/reseau">Portes du Ciel</a></p>
</dialog>`
