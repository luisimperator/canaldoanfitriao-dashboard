import { PERGUNTAS } from "@/lib/diagnostico";
import { PIXEL_PADRAO } from "@/lib/imersao-lp";

// Formulário público "Diagnóstico da sua operação de temporada":
// link.canaldoanfitriao.com.br/diagnostico. Página única (HTML + JS puro), uma
// pergunta por tela, salva a cada passo em /diagnostico/salvar. Pixel da Meta
// do CdA (PageView ao abrir, Lead ao enviar); UTMs e fbclid vão pra ficha.
// Texto neutro: nada de nome de produto (Gusta, 03/12).

export const dynamic = "force-dynamic";

const TITULO = "Diagnóstico da sua operação de temporada";
const ABERTURA = "São só 5 vagas. Leva 2 minutos. Se a sua operação tiver o perfil, a gente te chama no WhatsApp pra marcar.";
const FIM_PERFIL = "Recebemos! Sua operação tem o perfil. A gente te chama no WhatsApp pra marcar o diagnóstico.";
const FIM_SEM = "Recebemos! A equipe te chama no WhatsApp.";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function html(): string {
  const pixel = process.env.DIAGNOSTICO_META_PIXEL_ID?.trim() || process.env.IMERSAO_META_PIXEL_ID?.trim() || PIXEL_PADRAO;
  const dados = JSON.stringify({ perguntas: PERGUNTAS, fimPerfil: FIM_PERFIL, fimSem: FIM_SEM }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(TITULO)} · Canal do Anfitrião</title>
<meta name="description" content="${esc(ABERTURA)}">
<meta name="robots" content="noindex, nofollow">
<meta property="og:title" content="${esc(TITULO)}">
<meta property="og:description" content="${esc(ABERTURA)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#151b27">
<link rel="icon" href="/marca/cda-icone.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Poppins:wght@600;700&family=Raleway:wght@400;500;600;700&family=Barlow:wght@500;600;700&display=swap" rel="stylesheet">
<style>
/* Estilo visual dos decks do /deck (paleta e tipografia do deck-alfaiate: creme,
   azul-marinho e dourado, títulos em Cormorant). Texto continua neutro. */
:root{--bg:#f5f0e8;--card:#fffdf9;--ink:#1a1f2b;--ink2:#3e4250;--muted:#665f53;--line:#e7dfd1;--line2:#d6cbb6;--ouro:#a8823f;--ouro2:#7d5f27;--ouro-cl:#e3cf9f;--creme:#f5f0e8;--dark:#151b27;--dark2:#0c1018;--grad:linear-gradient(100deg,#c9a45c,#8c6a2c);--sombra:0 14px 34px rgba(40,30,10,.08);--sombra-ouro:0 12px 28px rgba(140,106,44,.28);--serif:"Cormorant Garamond",Georgia,serif;--titulo:Poppins,Raleway,system-ui,sans-serif;--corpo:Raleway,system-ui,-apple-system,"Segoe UI",sans-serif;--label:Barlow,Raleway,system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{font-family:var(--corpo);color:var(--ink);-webkit-font-smoothing:antialiased;line-height:1.5;background:radial-gradient(700px 480px at 100% -10%,rgba(201,164,92,.16),transparent 60%),radial-gradient(600px 420px at -10% 110%,rgba(31,42,60,.07),transparent 60%),var(--bg);background-attachment:fixed;transition:background-color .3s}
body.escuro{color:var(--creme);background:radial-gradient(620px 460px at 100% 0%,rgba(201,164,92,.22),transparent 60%),radial-gradient(560px 420px at 0% 100%,rgba(0,0,0,.45),transparent 60%),linear-gradient(140deg,#1f2838,#0c1018 72%);background-attachment:fixed}
.app{min-height:100%;min-height:100dvh;display:flex;flex-direction:column;max-width:560px;margin:0 auto;padding:max(18px,env(safe-area-inset-top)) 22px max(20px,env(safe-area-inset-bottom))}
header{display:flex;align-items:center;gap:12px;min-height:44px}
.marca{display:flex;align-items:center;gap:9px;font:700 .95rem/1 var(--serif);letter-spacing:.16em;text-transform:uppercase;color:var(--ink);white-space:nowrap}
.marca::before{content:"";width:22px;height:2px;background:var(--grad)}
body.escuro .marca{color:var(--creme)}
.voltar{margin-left:auto;white-space:nowrap;flex:none;background:none;border:1px solid var(--line2);border-radius:999px;color:var(--ink2);font:600 .78rem var(--label);letter-spacing:.12em;text-transform:uppercase;padding:8px 12px;cursor:pointer;visibility:hidden}
.voltar.on{visibility:visible}
/* barra de progresso = fita métrica dourada */
.barra{position:relative;height:12px;border-radius:3px;background:var(--line);overflow:hidden;margin:14px 0 0;border:1px solid var(--line2)}
.barra i{position:relative;display:block;height:100%;width:0;background:linear-gradient(#e6d3a5,#c9a45c);transition:width .45s cubic-bezier(.16,1,.3,1)}
.barra::after{content:"";position:absolute;inset:0 0 auto 0;height:7px;pointer-events:none;background:repeating-linear-gradient(90deg,rgba(26,31,43,.55) 0 1px,transparent 1px 8px)}
body.escuro .barra{background:rgba(255,255,255,.06);border-color:rgba(236,215,166,.25)}
body.escuro .barra::after{background:repeating-linear-gradient(90deg,rgba(236,215,166,.35) 0 1px,transparent 1px 8px)}
.conta{font:600 .8rem var(--label);color:var(--muted);margin-top:10px;letter-spacing:.14em;min-height:1.2em}
.conta b{color:var(--ouro2);font-weight:700}
main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:30px 0 14px}
.tela{animation:entra .45s cubic-bezier(.16,1,.3,1) both}
@keyframes entra{from{opacity:0;transform:translateX(18px)}to{opacity:1;transform:none}}
h1{font:600 clamp(2.5rem,11vw,3.3rem)/1 var(--serif);letter-spacing:-.01em;color:var(--creme)}
h1 .c{background:linear-gradient(95deg,#efdcad,#c9a45c);-webkit-background-clip:text;background-clip:text;color:transparent}
h2{font:600 clamp(1.9rem,8.4vw,2.4rem)/1.06 var(--serif);letter-spacing:-.005em;color:var(--ink)}
body.escuro h2{color:var(--creme)}
.sub{color:rgba(245,240,232,.8);font-size:1.07rem;margin-top:18px;line-height:1.55}
.ajuda{color:var(--muted);font-size:.98rem;margin-top:10px}
.selo{display:inline-flex;align-items:center;font:600 .72rem var(--label);letter-spacing:.18em;text-transform:uppercase;padding:7px 14px;border-radius:999px;margin-bottom:22px;background:rgba(255,255,255,.04);border:1px solid rgba(236,215,166,.45);color:#ecd7a6}
input,textarea{width:100%;margin-top:24px;background:var(--card);border:1.5px solid var(--line2);border-radius:16px;color:var(--ink);font:500 1.1rem var(--corpo);padding:16px 18px;outline:none;box-shadow:var(--sombra);transition:border-color .2s,box-shadow .2s;-webkit-appearance:none}
input::placeholder,textarea::placeholder{color:#9a917f}
textarea{min-height:130px;resize:vertical}
input:focus,textarea:focus{border-color:var(--ouro);box-shadow:0 0 0 4px rgba(201,164,92,.18),var(--sombra)}
.erro{color:#b3261e;font-weight:600;font-size:.92rem;margin-top:10px;min-height:1.3em}
.opcoes{display:grid;gap:10px;margin-top:24px}
.op{position:relative;width:100%;text-align:left;background:var(--card);border:1.5px solid var(--line);border-radius:16px;color:var(--ink);font:600 1.04rem var(--corpo);padding:17px 18px 17px 48px;cursor:pointer;box-shadow:var(--sombra);transition:border-color .15s,background .15s,color .15s;-webkit-tap-highlight-color:transparent}
.op::before{content:"";position:absolute;left:18px;top:50%;width:14px;height:14px;margin-top:-7px;border-radius:50%;border:1.5px solid var(--line2);background:#fff;transition:all .15s}
@media (hover:hover){.op:hover{border-color:var(--ouro)}}
.op.sel{background:linear-gradient(150deg,#232d3f,#0c1018);border-color:#0c1018;color:var(--creme)}
.op.sel::before{border-color:#e3cf9f;background:var(--grad);box-shadow:0 0 0 3px rgba(227,207,159,.25)}
.btn{display:block;width:100%;margin-top:20px;background:var(--grad);color:#fff;border:0;border-radius:16px;font:700 1.06rem var(--titulo);letter-spacing:.01em;padding:17px;cursor:pointer;text-align:center;text-decoration:none;box-shadow:var(--sombra-ouro);transition:filter .15s,transform .15s}
.btn:hover{filter:brightness(1.06)}
.btn:active{transform:translateY(1px)}
.btn[disabled]{opacity:.6;cursor:default}
.dica{color:var(--muted);font:500 .8rem var(--label);letter-spacing:.08em;margin-top:12px;text-align:center}
.fim{text-align:center}
.fim .ok{width:72px;height:72px;border-radius:50%;background:var(--grad);display:grid;place-items:center;margin:0 auto 26px;box-shadow:0 0 0 8px rgba(201,164,92,.14),var(--sombra-ouro)}
.fim h2{font-size:clamp(1.75rem,7.6vw,2.15rem)}
footer{color:var(--muted);font:500 .74rem var(--label);letter-spacing:.06em;text-align:center;padding-top:12px}
body.escuro footer,body.escuro .conta{color:rgba(245,240,232,.6)}
body.escuro .voltar{border-color:rgba(236,215,166,.35);color:#ecd7a6}
</style>
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(pixel)});fbq('track','PageView');</script>
</head>
<body class="escuro">
<div class="app">
  <header><span class="marca" aria-label="Canal do Anfitrião">Canal do Anfitrião</span><button class="voltar" id="voltar" type="button">&larr; Voltar</button></header>
  <div class="barra"><i id="barra"></i></div>
  <div class="conta" id="conta"></div>
  <main id="main"></main>
  <footer>Canal do Anfitrião · seus dados ficam só com a nossa equipe</footer>
</div>
<script>
(function(){
var D=${dados};
var P=D.perguntas, N=P.length;
var main=document.getElementById('main'), barra=document.getElementById('barra'), conta=document.getElementById('conta'), voltar=document.getElementById('voltar');
var q=new URLSearchParams(location.search);
var meta={};['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid'].forEach(function(k){var v=q.get(k);if(v)meta[k]=v.slice(0,300)});
function ck(n){var m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):null}
if(q.get('teste')==='1')meta.teste=true;
meta.url=location.href.slice(0,1000);meta.referrer=document.referrer||null;
var R={}, i=-1, token=null, fila=Promise.resolve();
try{var s=JSON.parse(sessionStorage.getItem('diag')||'null');if(s&&s.token){token=s.token;R=s.R||{};}}catch(e){}
function guarda(){try{sessionStorage.setItem('diag',JSON.stringify({token:token,R:R}))}catch(e){}}
function tituloRealce(t){var k=t.indexOf(' operação');return k<0?esc(t):esc(t.slice(0,k))+' <span class="c">'+esc(t.slice(k+1))+'</span>'}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function post(final){
  meta.fbp=ck('_fbp');meta.fbc=ck('_fbc');
  var corpo={token:token,respostas:R,passo:i,final:!!final,meta:token?undefined:meta};
  return fetch('/diagnostico/salvar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo),keepalive:!final})
    .then(function(r){return r.json()}).then(function(j){if(j&&j.token){token=j.token;guarda()}return j});
}
function salva(){ if(!R.nome||!R.whatsapp) return; fila=fila.then(function(){return post(false)}).catch(function(){}); }
function prog(){var f=i<0?0:Math.min(1,i/N);barra.style.width=(f*100)+'%';conta.innerHTML=i>=0&&i<N?('PERGUNTA <b>'+String(i+1).padStart(2,'0')+'</b> / '+String(N).padStart(2,'0')):'';document.body.className=(i<0||i>=N)?'escuro':'';voltar.classList.toggle('on',i>0&&i<N)}
function intro(){
  i=-1;prog();
  main.innerHTML='<div class="tela"><span class="selo">Canal do Anfitrião</span><h1>'+tituloRealce(${JSON.stringify(TITULO)})+'</h1><p class="sub">'+esc(${JSON.stringify(ABERTURA)})+'</p><button class="btn" id="go" type="button">Começar</button></div>';
  document.getElementById('go').onclick=function(){mostra(0)};
}
function valida(p,v){
  v=(v||'').trim(); if(!v) return 'Responde aqui pra seguir.';
  if(p.tipo==='email'&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(v)) return 'Confere o e-mail.';
  if(p.tipo==='tel'&&v.replace(/\\D/g,'').length<10) return 'Põe o número com DDD.';
  return '';
}
function avanca(){ if(i>=1) salva(); if(i+1<N) mostra(i+1); else envia(); }
function mostra(n){
  i=n;prog();var p=P[n];
  var h='<div class="tela"><h2>'+esc(p.titulo)+'</h2>'+(p.ajuda?'<p class="ajuda">'+esc(p.ajuda)+'</p>':'');
  if(p.tipo==='opcao'){
    h+='<div class="opcoes">'+p.opcoes.map(function(o,k){return '<button type="button" class="op'+(R[p.id]===o?' sel':'')+'" data-k="'+k+'">'+esc(o)+'</button>'}).join('')+'</div>';
  }else{
    var tipo=p.tipo==='tel'?'tel':p.tipo==='email'?'email':'text';
    var extra=p.tipo==='tel'?' inputmode="tel" autocomplete="tel"':p.tipo==='email'?' inputmode="email" autocomplete="email"':p.id==='nome'?' autocomplete="name"':'';
    h+=p.tipo==='longo'?'<textarea id="campo" placeholder="'+esc(p.placeholder||'')+'">'+esc(R[p.id]||'')+'</textarea>'
      :'<input id="campo" type="'+tipo+'"'+extra+' placeholder="'+esc(p.placeholder||'')+'" value="'+esc(R[p.id]||'')+'">';
    h+='<div class="erro" id="erro"></div><button class="btn" id="ok" type="button">Continuar</button>';
    if(p.tipo!=='longo')h+='<p class="dica">ou aperte Enter</p>';
  }
  main.innerHTML=h+'</div>';
  if(p.tipo==='opcao'){
    Array.prototype.forEach.call(main.querySelectorAll('.op'),function(b){b.onclick=function(){
      Array.prototype.forEach.call(main.querySelectorAll('.op'),function(x){x.classList.remove('sel')});b.classList.add('sel');
      R[p.id]=p.opcoes[+b.getAttribute('data-k')];guarda();setTimeout(avanca,180);
    }});
  }else{
    var c=document.getElementById('campo'),ok=document.getElementById('ok'),er=document.getElementById('erro');
    var vai=function(){var e=valida(p,c.value);if(e){er.textContent=e;c.focus();return}R[p.id]=c.value.trim();guarda();avanca()};
    ok.onclick=vai;
    c.addEventListener('keydown',function(ev){if(ev.key==='Enter'&&p.tipo!=='longo'){ev.preventDefault();vai()}});
    setTimeout(function(){try{c.focus({preventScroll:true})}catch(e){}},60);
  }
}
function envia(){
  i=N;prog();barra.style.width='100%';
  main.innerHTML='<div class="tela fim"><h2>Enviando...</h2></div>';
  fila.then(function(){return post(true)}).then(function(j){
    if(!j||!j.ok){throw new Error((j&&j.erro)||'falha')}
    try{fbq('track','Lead',{},{eventID:'diag-'+token})}catch(e){}
    try{sessionStorage.removeItem('diag')}catch(e){}
    var perfil=j.status==='perfil';
    var h='<div class="tela fim"><div class="ok"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div><h2>'+esc(perfil?D.fimPerfil:D.fimSem)+'</h2>';
    if(perfil&&j.agenda)h+='<a class="btn" href="'+esc(j.agenda)+'" target="_blank" rel="noopener">Escolher um horário</a>';
    main.innerHTML=h+'</div>';
    window.__diag={status:j.status,token:token};
  }).catch(function(){
    main.innerHTML='<div class="tela fim"><h2>Não conseguimos enviar agora.</h2><p class="sub">Confere a internet e tenta de novo.</p><button class="btn" id="re" type="button">Tentar de novo</button></div>';
    document.getElementById('re').onclick=envia;
  });
}
voltar.onclick=function(){if(i>0)mostra(i-1)};
intro();
})();
</script>
</body>
</html>`;
}

export function GET() {
  return new Response(html(), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
