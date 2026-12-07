import { PERGUNTAS, TEXTO_WHATSAPP_FIM, WHATSAPP_FERNANDO } from "@/lib/aplicacao";

// Aplicação da Mentoria Alfaiate: link.canaldoanfitriao.com.br/aplicacao
// (Fernando 07/12 13h17). Página única (HTML + JS puro), uma pergunta por tela,
// salva a cada passo em /aplicacao/salvar. Visual do deck do Mauro/Alfaiate
// (creme, azul-marinho e dourado, EB Garamond nos títulos, fita métrica).
// ?lead=<slug> marca a origem (ex.: mauro-luiza). Sem pixel (Fernando 07/12).

export const dynamic = "force-dynamic";

const TITULO = "Aplicação para a Mentoria Alfaiate";
const ABERTURA = "São 12 perguntas rápidas sobre a operação de vocês. A gente analisa e o Fernando te chama no WhatsApp.";
const FIM = "Aplicação recebida. O Fernando te chama no WhatsApp.";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function html(): string {
  const wa = `https://wa.me/${WHATSAPP_FERNANDO}?text=${encodeURIComponent(TEXTO_WHATSAPP_FIM)}`;
  const dados = JSON.stringify({ perguntas: PERGUNTAS, fim: FIM, wa }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(TITULO)} · Canal do Anfitrião</title>
<meta name="description" content="${esc(ABERTURA)}">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta property="og:title" content="${esc(TITULO)}">
<meta property="og:description" content="${esc(ABERTURA)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#0c1018">
<link rel="icon" href="/marca/cda-icone.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=EB+Garamond:wght@500;600;700&family=Poppins:wght@500;600;700&family=Raleway:wght@400;500;600;700&family=Barlow:wght@500;600;700&display=swap" rel="stylesheet">
<style>
/* Visual do deck da Mentoria Alfaiate / deck do Mauro: creme, azul-marinho e
   dourado; EB Garamond nos títulos (a Cormorant entorta o acento, ver 03/12),
   Poppins nos botões, Barlow espaçada nos rótulos, Raleway no corpo. */
:root{--bg:#f5f0e8;--card:#fffdf9;--ink:#1a1f2b;--ink2:#3e4250;--muted:#7a7366;--line:#e7dfd1;--line2:#d6cbb6;--gold:#a8823f;--gold-d:#7d5f27;--gold-wash:#f4ead7;--grad:linear-gradient(100deg,#c9a45c,#8c6a2c);--sombra:0 14px 34px rgba(40,30,10,.08);--sombra-gold:0 14px 34px rgba(140,106,44,.28);--serif:"EB Garamond",Georgia,serif;--titulo:Poppins,Raleway,system-ui,sans-serif;--corpo:Raleway,system-ui,-apple-system,"Segoe UI",sans-serif;--label:Barlow,Raleway,system-ui,sans-serif;--ease:cubic-bezier(.16,1,.3,1)}
*{box-sizing:border-box;margin:0;padding:0}
html,body{min-height:100%}
body{font-family:var(--corpo);color:var(--ink);-webkit-font-smoothing:antialiased;line-height:1.5;background:var(--bg);overflow-x:hidden;padding-bottom:30px}
body.escuro{color:#f5f0e8;background:linear-gradient(140deg,#1f2838,#0c1018 72%) fixed}
/* fita métrica no rodapé, igual ao deck */
.fita{position:fixed;left:0;right:0;bottom:0;height:30px;background:linear-gradient(#e6d3a5,#d2b77c);border-top:1px solid rgba(0,0,0,.18);z-index:2;pointer-events:none}
.fita::before{content:"";position:absolute;left:0;right:0;top:0;height:14px;background:repeating-linear-gradient(90deg,rgba(26,31,43,.8) 0 2px,transparent 2px 60px),repeating-linear-gradient(90deg,rgba(26,31,43,.5) 0 1px,transparent 1px 12px)}
.fita::after{content:"";position:absolute;left:0;right:0;top:0;height:8px;background:repeating-linear-gradient(90deg,transparent 0 30px,rgba(26,31,43,.65) 30px 31px,transparent 31px 60px)}
.app{position:relative;z-index:1;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;max-width:580px;margin:0 auto;padding:max(20px,env(safe-area-inset-top)) 22px 46px}
header{display:flex;align-items:center;gap:12px;min-height:44px}
.alogo{display:flex;align-items:center;gap:10px;font:700 1.2rem var(--serif);letter-spacing:.2em;color:var(--ink);white-space:nowrap}
.alogo::before{content:"";width:24px;height:2px;background:var(--grad)}
body.escuro .alogo{color:#f5f0e8}
.conta{margin-left:auto;font:600 .82rem var(--label);letter-spacing:.14em;color:var(--muted);white-space:nowrap}
.conta b{color:var(--gold);font-weight:700}
.voltar{white-space:nowrap;flex:none;background:var(--card);border:1px solid var(--line2);border-radius:999px;color:var(--ink2);font:600 .74rem var(--label);letter-spacing:.14em;text-transform:uppercase;padding:7px 12px;cursor:pointer;display:none}
.voltar.on{display:inline-block}
.barra{height:6px;border-radius:6px;background:var(--line);overflow:hidden;margin:16px 0 0}
.barra i{display:block;height:100%;width:0;background:var(--grad);border-radius:6px;transition:width .7s var(--ease)}
body.escuro .barra{background:rgba(255,255,255,.12)}
main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:30px 0 40px}
.tela{animation:entra .6s var(--ease) both}
@keyframes entra{from{opacity:0;transform:translateX(24px)}to{opacity:1;transform:none}}
.pill{display:inline-flex;align-items:center;font:600 .74rem var(--label);letter-spacing:.16em;text-transform:uppercase;padding:7px 15px;border-radius:999px;margin-bottom:22px;background:rgba(255,255,255,.04);border:1px solid rgba(236,215,166,.45);color:#ecd7a6}
h1{font:600 clamp(2.4rem,11vw,3.4rem)/1.02 var(--serif);letter-spacing:-.01em;color:#f5f0e8}
h1 .c,h2 .c{background:linear-gradient(95deg,#efdcad,#c9a45c);-webkit-background-clip:text;background-clip:text;color:transparent}
h2{font:600 clamp(1.9rem,8.2vw,2.4rem)/1.08 var(--serif);letter-spacing:-.005em;color:var(--ink)}
body.escuro h2{color:#f5f0e8}
.sub{color:rgba(245,240,232,.82);font-size:1.07rem;margin-top:18px;line-height:1.55}
.ajuda{color:var(--muted);font-size:.98rem;margin-top:10px}
input,textarea{width:100%;margin-top:24px;background:var(--card);border:1px solid var(--line2);border-radius:18px;color:var(--ink);font:500 1.1rem var(--corpo);padding:16px 18px;outline:none;box-shadow:var(--sombra);transition:border-color .2s,box-shadow .2s;-webkit-appearance:none}
input::placeholder,textarea::placeholder{color:#a79f90}
textarea{min-height:130px;resize:vertical}
input:focus,textarea:focus{border-color:var(--gold);box-shadow:0 0 0 4px rgba(168,130,63,.16),var(--sombra)}
.erro{color:#a2402c;font-weight:600;font-size:.92rem;margin-top:10px;min-height:1.3em}
.opcoes{display:grid;gap:10px;margin-top:24px}
.op{position:relative;width:100%;text-align:left;background:var(--card);border:1px solid var(--line);border-radius:18px;color:var(--ink);font:600 1.02rem var(--titulo);padding:16px 18px 16px 50px;cursor:pointer;box-shadow:var(--sombra);transition:border-color .15s,background .15s,color .15s;-webkit-tap-highlight-color:transparent}
.op::before{content:"";position:absolute;left:18px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;border:2px solid var(--line2);background:#fff;transition:all .15s}
@media (hover:hover){.op:hover{border-color:var(--gold)}}
.op.sel{background:var(--gold-wash);border-color:var(--gold);color:var(--gold-d)}
.op.sel::before{border-color:var(--gold);background:var(--gold);box-shadow:inset 0 0 0 3px #fff}
.btn{display:block;width:100%;margin-top:20px;background:var(--grad);color:#fff;border:0;border-radius:999px;font:700 1.06rem var(--titulo);padding:17px;cursor:pointer;text-align:center;text-decoration:none;box-shadow:var(--sombra-gold);transition:filter .15s,transform .15s}
.btn:hover{filter:brightness(1.06)}
.btn:active{transform:translateY(1px)}
.btn[disabled]{opacity:.6;cursor:default}
.dica{color:var(--muted);font:500 .78rem var(--label);letter-spacing:.12em;margin-top:12px;text-align:center}
.fim{text-align:center}
.fim .ok{width:76px;height:76px;border-radius:50%;background:var(--grad);display:grid;place-items:center;margin:0 auto 26px;box-shadow:0 0 0 10px rgba(201,164,92,.18),var(--sombra-gold)}
.fim h2{font-size:clamp(1.7rem,7.4vw,2.2rem);line-height:1.12}
footer{position:relative;z-index:1;color:var(--muted);font:500 .74rem var(--label);letter-spacing:.1em}
body.escuro footer{color:rgba(245,240,232,.55)}
</style>
</head>
<body class="escuro">
<div class="app">
  <header><span class="alogo">ALFAIATE</span><span class="conta" id="conta"></span><button class="voltar" id="voltar" type="button">&larr; Voltar</button></header>
  <div class="barra"><i id="barra"></i></div>
  <main id="main"></main>
  <footer>Canal do Anfitrião · suas respostas ficam só com a nossa equipe</footer>
</div>
<div class="fita" aria-hidden="true"></div>
<script>
(function(){
var D=${dados};
var P=D.perguntas, N=P.length;
var main=document.getElementById('main'), barra=document.getElementById('barra'), conta=document.getElementById('conta'), voltar=document.getElementById('voltar');
var q=new URLSearchParams(location.search);
var meta={};['utm_source','utm_medium','utm_campaign','utm_content','utm_term','lead'].forEach(function(k){var v=q.get(k);if(v)meta[k]=v.slice(0,300)});
if(q.get('teste')==='1')meta.teste=true;
meta.url=location.href.slice(0,1000);meta.referrer=document.referrer||null;
var R={}, i=-1, token=null, fila=Promise.resolve();
try{var s=JSON.parse(sessionStorage.getItem('aplic')||'null');if(s&&s.token){token=s.token;R=s.R||{};}}catch(e){}
function guarda(){try{sessionStorage.setItem('aplic',JSON.stringify({token:token,R:R}))}catch(e){}}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function post(final){
  var corpo={token:token,respostas:R,passo:i,final:!!final,meta:token?undefined:meta};
  return fetch('/aplicacao/salvar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(corpo),keepalive:!final})
    .then(function(r){return r.json()}).then(function(j){if(j&&j.token){token=j.token;guarda()}return j});
}
function salva(){ if(!R.nome||!R.whatsapp) return; fila=fila.then(function(){return post(false)}).catch(function(){}); }
function prog(){var f=i<0?0:Math.min(1,i/N);barra.style.width=(f*100)+'%';conta.innerHTML=i>=0&&i<N?('<b>'+String(i+1).padStart(2,'0')+'</b> / '+String(N).padStart(2,'0')):'';document.body.className=(i<0||i>=N)?'escuro':'';voltar.classList.toggle('on',i>0&&i<N)}
function intro(){
  i=-1;prog();
  main.innerHTML='<div class="tela"><span class="pill">Mentoria Alfaiate · Canal do Anfitrião</span><h1>Aplicação para a <span class="c">Mentoria Alfaiate</span></h1><p class="sub">'+esc(${JSON.stringify(ABERTURA)})+'</p><button class="btn" id="go" type="button">Começar a aplicação</button></div>';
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
    h+='<div class="erro" id="erro"></div><button class="btn" id="ok" type="button">'+(n===N-1?'Enviar aplicação':'Continuar')+'</button>';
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
    try{sessionStorage.removeItem('aplic')}catch(e){}
    main.innerHTML='<div class="tela fim"><div class="ok"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></div><h2>'+esc(D.fim)+'</h2><a class="btn" href="'+esc(D.wa)+'" target="_blank" rel="noopener">Falar com o Fernando agora</a></div>';
    window.__aplic={status:j.status,token:token};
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
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}
