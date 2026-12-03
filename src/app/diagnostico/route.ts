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
<meta name="theme-color" content="#1c1c1c">
<link rel="icon" href="/marca/cda-icone.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700&family=Raleway:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--bg:#1c1c1c;--bg2:#262626;--line:#3a3a3a;--ink:#fff;--ink2:#c9c9c9;--muted:#8d8d8d;--coral:#e23d59;--coral2:#c92e49;--teal:#24757f;--teal2:#2f95a1}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%}
body{font-family:Raleway,system-ui,sans-serif;background:var(--bg);color:var(--ink);-webkit-font-smoothing:antialiased;line-height:1.5}
.app{min-height:100%;min-height:100dvh;display:flex;flex-direction:column;max-width:560px;margin:0 auto;padding:max(16px,env(safe-area-inset-top)) 20px max(20px,env(safe-area-inset-bottom))}
header{display:flex;align-items:center;gap:12px;min-height:44px}
header img{height:28px;width:auto}
.voltar{margin-left:auto;background:none;border:0;color:var(--ink2);font:600 .95rem Raleway,sans-serif;padding:10px 4px;cursor:pointer;visibility:hidden}
.voltar.on{visibility:visible}
.barra{height:6px;border-radius:99px;background:var(--bg2);overflow:hidden;margin:10px 0 0}
.barra i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--teal),var(--teal2));border-radius:99px;transition:width .35s ease}
.conta{font-size:.8rem;color:var(--muted);margin-top:8px;letter-spacing:.04em;min-height:1.2em}
main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:28px 0 12px}
.tela{animation:entra .28s ease both}
@keyframes entra{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
h1{font:700 clamp(1.8rem,7vw,2.4rem)/1.12 Poppins,sans-serif;letter-spacing:-.02em}
h2{font:600 clamp(1.35rem,5.6vw,1.75rem)/1.2 Poppins,sans-serif;letter-spacing:-.01em}
.sub{color:var(--ink2);font-size:1.05rem;margin-top:14px}
.ajuda{color:var(--muted);font-size:.95rem;margin-top:8px}
.selo{display:inline-block;font:700 .75rem Raleway,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--teal2);margin-bottom:14px}
input,textarea{width:100%;margin-top:22px;background:var(--bg2);border:1.5px solid var(--line);border-radius:14px;color:var(--ink);font:500 1.1rem Raleway,sans-serif;padding:16px;outline:none;transition:border-color .2s}
textarea{min-height:130px;resize:vertical}
input:focus,textarea:focus{border-color:var(--teal2)}
.erro{color:#ff8a9c;font-size:.92rem;margin-top:10px;min-height:1.3em}
.opcoes{display:grid;gap:10px;margin-top:22px}
.op{width:100%;text-align:left;background:var(--bg2);border:1.5px solid var(--line);border-radius:14px;color:var(--ink);font:600 1.05rem Raleway,sans-serif;padding:16px 18px;cursor:pointer;transition:border-color .15s,background .15s;-webkit-tap-highlight-color:transparent}
.op:hover{border-color:var(--teal2)}
.op.sel{border-color:var(--coral);background:#3a1f25}
.btn{display:block;width:100%;margin-top:18px;background:var(--coral);color:#fff;border:0;border-radius:14px;font:700 1.08rem Poppins,sans-serif;padding:17px;cursor:pointer;transition:background .15s}
.btn:hover{background:var(--coral2)}
.btn[disabled]{opacity:.6;cursor:default}
.dica{color:var(--muted);font-size:.82rem;margin-top:10px;text-align:center}
.fim{text-align:center}
.fim .ok{width:64px;height:64px;border-radius:50%;background:var(--teal);display:grid;place-items:center;margin:0 auto 22px}
.fim h2{font-size:clamp(1.3rem,5.4vw,1.6rem)}
footer{color:var(--muted);font-size:.75rem;text-align:center;padding-top:10px}
</style>
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(pixel)});fbq('track','PageView');</script>
</head>
<body>
<div class="app">
  <header><img src="/marca/cda-logo-branco.png" alt="Canal do Anfitrião"><button class="voltar" id="voltar" type="button">&larr; Voltar</button></header>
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
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function post(final){
  meta.fbp=ck('_fbp');meta.fbc=ck('_fbc');
  var corpo={token:token,respostas:R,passo:i,final:!!final,meta:token?undefined:meta};
  return fetch('/diagnostico/salvar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo),keepalive:!final})
    .then(function(r){return r.json()}).then(function(j){if(j&&j.token){token=j.token;guarda()}return j});
}
function salva(){ if(!R.nome||!R.whatsapp) return; fila=fila.then(function(){return post(false)}).catch(function(){}); }
function prog(){var f=i<0?0:Math.min(1,i/N);barra.style.width=(f*100)+'%';conta.textContent=i>=0&&i<N?('Pergunta '+(i+1)+' de '+N):'';voltar.classList.toggle('on',i>0&&i<N)}
function intro(){
  i=-1;prog();
  main.innerHTML='<div class="tela"><span class="selo">Canal do Anfitrião</span><h1>'+esc(${JSON.stringify(TITULO)})+'</h1><p class="sub">'+esc(${JSON.stringify(ABERTURA)})+'</p><button class="btn" id="go" type="button">Começar</button></div>';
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
