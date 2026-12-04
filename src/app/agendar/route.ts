import type { NextRequest } from "next/server";

// Link de agendamento que o Max manda pro lead (Fernando, 04/12: "se for pra
// mandar, sugere call e marca a call com os caras"). O lead escolhe um
// horário livre dos especialistas (hoje e amanhã, a mesma agenda do Téo),
// põe nome, WhatsApp e e-mail, e a call entra na agenda com o convite do
// Teams. Quem marca de verdade é /api/agendar → /api/sync/teo.
// ?tel=5511... e ?nome=... já preenchem o formulário.

export const dynamic = "force-dynamic";

const MAX_WA = "https://wa.me/5511936195525";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function GET(req: NextRequest) {
  const tel = (req.nextUrl.searchParams.get("tel") ?? "").replace(/\D/g, "").slice(0, 15);
  const nome = (req.nextUrl.searchParams.get("nome") ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Marcar call · Canal do Anfitrião</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Raleway:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{--bg:#f6f6f6;--card:#fff;--ink:#2b2b2b;--muted:#69727d;--line:#e6e6e6;--coral:#e23d59;--coral-dark:#c92e49;--coral-wash:#fdeef1;--teal:#24757f;--teal-wash:#eaf5f6;--title:"Poppins",system-ui,sans-serif;--body:"Raleway",system-ui,-apple-system,"Segoe UI",sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:16px;line-height:1.5}
main{max-width:560px;margin:0 auto;padding:28px 16px 48px}
.marca{font-family:var(--title);font-weight:700;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--teal)}
h1{font-family:var(--title);font-weight:800;font-size:28px;line-height:1.15;margin:8px 0 10px}
h1 span{color:var(--coral)}
.sub{color:var(--muted);margin:0 0 22px}
.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;box-shadow:0 10px 30px rgba(17,24,39,.05);margin-bottom:16px}
h2{font-family:var(--title);font-size:15px;font-weight:700;margin:0 0 12px}
.dia{font-weight:700;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:14px 0 8px}
.dia:first-child{margin-top:0}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}
.slot{border:1.5px solid var(--line);background:#fff;border-radius:12px;padding:10px 8px;text-align:center;cursor:pointer;font:inherit;color:inherit;transition:.15s}
.slot b{display:block;font-family:var(--title);font-size:18px}
.slot small{color:var(--muted);font-size:12px}
.slot:hover{border-color:var(--teal)}
.slot[aria-pressed=true]{border-color:var(--coral);background:var(--coral-wash)}
.slot[aria-pressed=true] small{color:var(--coral-dark)}
label{display:block;font-weight:600;font-size:14px;margin:12px 0 6px}
input{width:100%;font:inherit;padding:12px 14px;border:1.5px solid var(--line);border-radius:12px;background:#fff;color:var(--ink)}
input:focus{outline:none;border-color:var(--teal)}
.oculto{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
button.cta{width:100%;margin-top:18px;border:0;border-radius:14px;background:var(--coral);color:#fff;font-family:var(--title);font-weight:700;font-size:17px;padding:15px;cursor:pointer;box-shadow:0 10px 26px rgba(226,61,89,.28)}
button.cta:disabled{opacity:.55;cursor:default;box-shadow:none}
.erro{color:var(--coral-dark);background:var(--coral-wash);border-radius:12px;padding:10px 12px;margin-top:12px;font-size:14px;display:none}
.vazio{color:var(--muted)}
.ok{text-align:center}
.ok .selo{width:64px;height:64px;border-radius:50%;background:var(--teal-wash);color:var(--teal);display:grid;place-items:center;font-size:30px;margin:4px auto 10px}
.ok h2{font-size:22px}
.ok a.sala{display:block;word-break:break-all;background:var(--teal-wash);color:var(--teal);border-radius:12px;padding:12px;margin:12px 0;font-weight:600;text-decoration:none}
.passos{text-align:left;color:var(--muted);font-size:14px;margin:12px 0 0;padding-left:18px}
a.voltar{display:inline-block;margin-top:16px;color:var(--teal);font-weight:700}
.nota{color:var(--muted);font-size:13px;text-align:center;margin-top:14px}
</style>
</head>
<body>
<main>
  <div class="marca">Canal do Anfitrião</div>
  <h1>Seu papo de <span>20 min</span> com um especialista do Rômulo</h1>
  <p class="sub">Ele entende o seu cenário e te mostra como a comunidade funciona e se faz sentido pro seu momento. É por vídeo, no Teams.</p>

  <section id="passo1">
    <div class="card">
      <h2>1. Escolha o horário</h2>
      <div id="horarios"><p class="vazio">Carregando os horários…</p></div>
    </div>
    <form class="card" id="form" novalidate>
      <h2>2. Seus dados</h2>
      <label for="nome">Nome</label>
      <input id="nome" name="nome" autocomplete="name" value="${esc(nome)}" required>
      <label for="telefone">WhatsApp (o mesmo em que você fala com o Max)</label>
      <input id="telefone" name="telefone" inputmode="tel" autocomplete="tel" value="${esc(tel)}" placeholder="(11) 99999-9999" required>
      <label for="email">E-mail (o convite da call vai pra ele)</label>
      <input id="email" name="email" type="email" inputmode="email" autocomplete="email" required>
      <div class="oculto" aria-hidden="true"><label for="site">Site</label><input id="site" name="site" tabindex="-1" autocomplete="off"></div>
      <div class="erro" id="erro" role="alert"></div>
      <button class="cta" id="enviar" type="submit" disabled>Marcar minha call</button>
      <p class="nota">Só hoje e amanhã: a agenda dos especialistas é disputada.</p>
    </form>
  </section>

  <section id="passo2" class="card ok" hidden>
    <div class="selo">✓</div>
    <h2 id="okTitulo">Call marcada!</h2>
    <p id="okTexto"></p>
    <a class="sala" id="okLink" href="#" target="_blank" rel="noopener" hidden></a>
    <ul class="passos">
      <li>O convite foi pro seu e-mail, com o link da sala.</li>
      <li>Pelo celular: instale antes o app Microsoft Teams (grátis) e, na hora, toque no link e em "Entrar como convidado".</li>
      <li>No computador: abra o link no Chrome ou no Edge e escolha "Continuar neste navegador".</li>
    </ul>
    <a class="voltar" href="${MAX_WA}">Voltar pro Max</a>
  </section>
</main>
<script>
(function(){
  var DIAS=["domingo","segunda","terça","quarta","quinta","sexta","sábado"];
  var escolhido=null;
  var $=function(id){return document.getElementById(id)};
  function hojeSP(off){var d=new Date(Date.now()+(off||0)*864e5);return d.toLocaleDateString("en-CA",{timeZone:"America/Sao_Paulo"})}
  function rotuloDia(dia){
    var d=new Date(dia+"T12:00:00-03:00");
    var nome=dia===hojeSP(0)?"Hoje":dia===hojeSP(1)?"Amanhã":DIAS[d.getUTCDay()];
    return nome+" · "+dia.slice(8,10)+"/"+dia.slice(5,7);
  }
  function hora(h){var x=h.slice(11,16);return x.slice(3)==="00"?Number(x.slice(0,2))+"h":x.replace(":","h")}
  function quando(h){var dia=h.slice(0,10);var r=dia===hojeSP(0)?"hoje":dia===hojeSP(1)?"amanhã":DIAS[new Date(dia+"T12:00:00-03:00").getUTCDay()];return r+" ("+dia.slice(8,10)+"/"+dia.slice(5,7)+") às "+hora(h)}
  function atualizarBotao(){$("enviar").disabled=!escolhido}
  function erro(msg){var e=$("erro");e.textContent=msg||"";e.style.display=msg?"block":"none"}
  function carregar(){
    fetch("/api/agendar",{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){
      var lista=(j&&j.horarios)||[];var box=$("horarios");box.innerHTML="";escolhido=null;atualizarBotao();
      if(!lista.length){box.innerHTML='<p class="vazio">A agenda de hoje e de amanhã fechou. Fala com o Max que ele te avisa quando abrir horário.</p>';return}
      var porDia={};lista.forEach(function(s){(porDia[s.horario.slice(0,10)]=porDia[s.horario.slice(0,10)]||[]).push(s)});
      Object.keys(porDia).sort().forEach(function(dia){
        var t=document.createElement("div");t.className="dia";t.textContent=rotuloDia(dia);box.appendChild(t);
        var g=document.createElement("div");g.className="grade";
        porDia[dia].forEach(function(s){
          var b=document.createElement("button");b.type="button";b.className="slot";b.setAttribute("aria-pressed","false");
          b.innerHTML="<b>"+hora(s.horario)+"</b><small>com "+(s.especialista||"especialista")+"</small>";
          b.onclick=function(){Array.prototype.forEach.call(box.querySelectorAll(".slot"),function(x){x.setAttribute("aria-pressed","false")});b.setAttribute("aria-pressed","true");escolhido=s.horario;atualizarBotao();erro("")};
          g.appendChild(b)});
        box.appendChild(g)});
    }).catch(function(){$("horarios").innerHTML='<p class="vazio">Não consegui carregar a agenda. Recarregue a página.</p>'});
  }
  $("form").addEventListener("submit",function(ev){
    ev.preventDefault();if(!escolhido)return;erro("");
    var btn=$("enviar");btn.disabled=true;btn.textContent="Marcando…";
    fetch("/api/agendar",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({horario:escolhido,nome:$("nome").value,telefone:$("telefone").value,email:$("email").value,site:$("site").value})})
      .then(function(r){return r.json().then(function(j){return{st:r.status,j:j}})})
      .then(function(x){
        btn.textContent="Marcar minha call";
        if(!x.j||x.j.error){erro((x.j&&x.j.error)||"Não deu pra marcar agora. Tente de novo.");if(x.j&&x.j.ocupado)carregar();else atualizarBotao();return}
        if(!x.j.horario){erro("Não deu pra marcar agora. Tente de novo.");atualizarBotao();return}
        $("passo1").hidden=true;$("passo2").hidden=false;window.scrollTo(0,0);
        $("okTitulo").textContent=x.j.ja_tinha?"Você já tem call marcada":"Call marcada!";
        $("okTexto").textContent="É "+quando(x.j.horario)+(x.j.especialista?" com "+x.j.especialista:"")+", por vídeo, 20 minutos.";
        if(x.j.link){var a=$("okLink");a.href=x.j.link;a.textContent=x.j.link;a.hidden=false}
      }).catch(function(){btn.textContent="Marcar minha call";erro("Não deu pra marcar agora. Tente de novo.");atualizarBotao()});
  });
  carregar();
})();
</script>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
