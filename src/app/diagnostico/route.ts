import { PERGUNTAS } from "@/lib/diagnostico";
import { PIXEL_PADRAO } from "@/lib/imersao-lp";

// Visual: o do /deck (deck do A5E), Fernando 03/12 19h12.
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
<meta name="theme-color" content="#141414">
<link rel="icon" href="/marca/cda-icone.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&family=Raleway:wght@400;500;600;700&family=Barlow:wght@400;600;700&display=swap" rel="stylesheet">
<style>
/* Visual do /deck (deck do A5E, deck-a5e.vercel.app): Poppins nos títulos,
   Barlow espaçada nos rótulos, Raleway no corpo; coral #e23d59 + verde-petróleo
   #24757f; fundo escuro #141414 na abertura/fim e claro #f6f6f6 nas perguntas,
   cartões brancos, pílulas, contador "01 / 12" e barra coral. Texto continua neutro. */
:root{--bg:#f6f6f6;--card:#fff;--ink:#333;--ink2:#4a4a4a;--muted:#69727d;--line:#ececec;--line2:#dadada;--coral:#e23d59;--coral2:#c92e49;--coral-wash:#fdeef1;--teal:#24757f;--teal2:#2a8995;--dark:#1c1c1c;--dark2:#141414;--sombra:0 10px 30px rgba(17,24,39,.06);--sombra-coral:0 8px 20px rgba(226,61,89,.18);--titulo:Poppins,Raleway,system-ui,sans-serif;--corpo:Raleway,system-ui,-apple-system,"Segoe UI",sans-serif;--label:Barlow,Raleway,system-ui,sans-serif;--ease:cubic-bezier(.16,1,.3,1)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{font-family:var(--corpo);color:var(--ink);-webkit-font-smoothing:antialiased;line-height:1.5;background:var(--bg);overflow-x:hidden;transition:background-color .3s}
body.escuro{color:#fff;background:radial-gradient(520px 420px at 100% 0%,rgba(226,61,89,.2),transparent 62%),radial-gradient(520px 460px at 0% 100%,rgba(36,117,127,.3),transparent 62%),var(--dark2);background-attachment:fixed}
/* círculos do deck (coral grande + verde-petróleo pequeno) no canto */
.deco{position:fixed;right:-150px;bottom:-165px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle at 40% 40%,#e23d59,#c92e49);opacity:.9;pointer-events:none;z-index:0}
.deco::before{content:"";position:absolute;left:-18px;top:14px;width:62px;height:62px;border-radius:50%;background:var(--teal);opacity:.95}
body.escuro .deco{right:-110px;bottom:-125px;width:230px;height:230px;background:none;border:34px solid var(--coral);opacity:.85}
body.escuro .deco::before{left:-40px;top:-46px;width:52px;height:52px;background:var(--teal)}
footer{position:relative;z-index:1}
.app{position:relative;z-index:1;min-height:100%;min-height:100dvh;display:flex;flex-direction:column;max-width:560px;margin:0 auto;padding:max(18px,env(safe-area-inset-top)) 22px max(20px,env(safe-area-inset-bottom))}
header{display:flex;align-items:center;gap:12px;min-height:44px}
.logo{display:inline-flex;align-items:center;background:var(--dark);border-radius:12px;padding:7px 11px;box-shadow:var(--sombra)}
.logo img{height:30px;width:auto;display:block}
body.escuro .logo{background:transparent;box-shadow:none;padding:0}
body.escuro .logo img{height:40px}
.conta{margin-left:auto;font:600 .82rem var(--label);letter-spacing:.14em;color:var(--muted);white-space:nowrap}
.conta b{color:var(--coral);font-weight:700}
body.escuro .conta{color:rgba(255,255,255,.7)}
.voltar{white-space:nowrap;flex:none;background:#fff;border:1px solid var(--line2);border-radius:999px;color:var(--ink2);font:600 .74rem var(--label);letter-spacing:.14em;text-transform:uppercase;padding:7px 12px;cursor:pointer;display:none}
.voltar.on{display:inline-block}
.barra{height:6px;border-radius:6px;background:var(--line);overflow:hidden;margin:16px 0 0}
.barra i{display:block;height:100%;width:0;background:var(--coral);border-radius:6px;transition:width .7s var(--ease)}
body.escuro .barra{background:rgba(255,255,255,.12)}
main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:30px 0 40px}
.tela{animation:entra .6s var(--ease) both}
@keyframes entra{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
h1{font:700 clamp(2.3rem,10.4vw,3.2rem)/1.04 var(--titulo);letter-spacing:-.02em;color:#fff}
h1 .c,h2 .c{color:var(--coral)}
h2{font:700 clamp(1.7rem,7.6vw,2.2rem)/1.08 var(--titulo);letter-spacing:-.02em;color:var(--ink)}
body.escuro h2{color:#fff}
.sub{color:rgba(255,255,255,.86);font-size:1.07rem;margin-top:18px;line-height:1.55}
.ajuda{color:var(--muted);font-size:.98rem;margin-top:10px}
.selo{display:inline-flex;align-items:center;font:600 .74rem var(--label);letter-spacing:.16em;text-transform:uppercase;padding:7px 15px;border-radius:999px;margin-bottom:22px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.35);color:#fff}
input,textarea{width:100%;margin-top:24px;background:var(--card);border:1px solid var(--line2);border-radius:18px;color:var(--ink);font:500 1.1rem var(--corpo);padding:16px 18px;outline:none;box-shadow:var(--sombra);transition:border-color .2s,box-shadow .2s;-webkit-appearance:none}
input::placeholder,textarea::placeholder{color:#a0a6ad}
textarea{min-height:130px;resize:vertical}
input:focus,textarea:focus{border-color:var(--coral);box-shadow:0 0 0 4px rgba(226,61,89,.14),var(--sombra)}
.erro{color:var(--coral2);font-weight:600;font-size:.92rem;margin-top:10px;min-height:1.3em}
.opcoes{display:grid;gap:10px;margin-top:24px}
.op{position:relative;width:100%;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:18px;color:var(--ink);font:600 1.02rem var(--titulo);letter-spacing:-.005em;padding:16px 18px 16px 50px;cursor:pointer;box-shadow:var(--sombra);transition:border-color .15s,background .15s,color .15s;-webkit-tap-highlight-color:transparent}
.op::before{content:"";position:absolute;left:18px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid var(--line2);background:#fff;transition:all .15s}
@media (hover:hover){.op:hover{border-color:var(--coral)}}
.op.sel{background:var(--coral-wash);border-color:var(--coral);color:var(--coral2)}
.op.sel::before{border-color:var(--coral);background:var(--coral);box-shadow:inset 0 0 0 3px #fff}
.btn{display:block;width:100%;margin-top:20px;background:var(--coral);color:#fff;border:0;border-radius:18px;font:700 1.06rem var(--titulo);letter-spacing:.005em;padding:17px;cursor:pointer;text-align:center;text-decoration:none;box-shadow:var(--sombra-coral);transition:background .15s,transform .15s}
.btn:hover{background:var(--coral2)}
.btn:active{transform:translateY(1px)}
.btn[disabled]{opacity:.6;cursor:default}
.dica{color:var(--muted);font:500 .78rem var(--label);letter-spacing:.12em;margin-top:12px;text-align:center}
.fim{text-align:center}
.fim .ok{width:76px;height:76px;border-radius:50%;background:radial-gradient(circle at 40% 40%,#e23d59,#c92e49);display:grid;place-items:center;margin:0 auto 26px;box-shadow:0 0 0 10px rgba(226,61,89,.16),var(--sombra-coral)}
.fim h2{font-size:clamp(1.45rem,6.4vw,1.9rem);line-height:1.15}
footer{color:var(--muted);font:500 .74rem var(--label);letter-spacing:.1em;text-align:center;padding-top:12px}
body.escuro footer{color:rgba(255,255,255,.55)}
</style>
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(pixel)});fbq('track','PageView');</script>
</head>
<body class="escuro">
<div class="deco" aria-hidden="true"></div>
<div class="app">
  <header><span class="logo"><img src="/marca/cda-logo-branco.png" alt="Canal do Anfitrião"></span><span class="conta" id="conta"></span><button class="voltar" id="voltar" type="button">&larr; Voltar</button></header>
  <div class="barra"><i id="barra"></i></div>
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
function prog(){var f=i<0?0:Math.min(1,i/N);barra.style.width=(f*100)+'%';conta.innerHTML=i>=0&&i<N?('<b>'+String(i+1).padStart(2,'0')+'</b> / '+String(N).padStart(2,'0')):'';document.body.className=(i<0||i>=N)?'escuro':'';voltar.classList.toggle('on',i>0&&i<N)}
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
