// LP da corrida "Corre Anfitrião" (12/12/2026, Campus da USP, parceria E-Corpus):
// link.canaldoanfitriao.com.br/corrida-anfitriao (/corrida redireciona pra cá).
// Página estática; imagens em public/lp/corrida/.
import { PIXEL_PADRAO } from "@/lib/imersao-lp";

// Link do botão "Comprar agora": ÚNICO lugar pra trocar. O produto na Eduzz
// ainda não existe (falta o preço); enquanto isso o botão aponta pra "#".
// Dá pra trocar sem deploy de código definindo CORRIDA_CHECKOUT_URL na Vercel.
export const CORRIDA_CHECKOUT_PADRAO = "#";

export function corridaCheckout(): string {
  return process.env.CORRIDA_CHECKOUT_URL?.trim() || CORRIDA_CHECKOUT_PADRAO;
}

function attr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}


// Visual na linha do Deck A5E (02/12/2026): fundo claro do painel, Poppins/Raleway/Barlow,
// coral #e23d59 + teal #24757f, cartões brancos, blocos escuros de número, foto em moldura
// inclinada e entrada com blur no scroll (respeita prefers-reduced-motion).
export function corridaHtml(checkout: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Corre Anfitrião · 12/12/2026 · Canal do Anfitrião</title>
<meta name="description" content="Bora correr 5 km para fechar o ano de 2026 e tomar um café da manhã juntos. Ingresso: R$ 147,00, com camiseta e café da manhã. À parte, cada participante leva uma doação (1 kg de alimento, uma toalha, roupa de cama ou item de higiene) para o programa Chá do Padre da Paróquia São Francisco de Assis. 12/12, 7h, Campus da USP.">
<meta property="og:title" content="Corre Anfitrião · 12/12/2026">
<meta property="og:description" content="5 km pra fechar 2026 e café da manhã juntos. Ingresso: R$ 147,00, com camiseta e café da manhã. E uma doação pro programa Chá do Padre. Campus da USP, 7h. 100 vagas.">
<meta property="og:image" content="https://link.canaldoanfitriao.com.br/lp/corrida/og-v7.jpg">
<meta name="theme-color" content="#f6f6f6">
<link rel="icon" href="/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Poppins:ital,wght@0,500;0,600;0,700;0,800;1,800&family=Raleway:wght@400;500;600;700&family=Barlow:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="preload" as="image" href="/lp/corrida/foto-v8.webp" media="(min-width:961px)">
<link rel="preload" as="image" href="/lp/corrida/foto-v8-celular.webp" media="(max-width:960px)">
<script>document.documentElement.className+=' js'</script>
<style>
:root{
  --bg:#f6f6f6;--card:#fff;--ink:#333;--ink-2:#4a4a4a;--muted:#69727d;--line:#ececec;--line-2:#dadada;
  --coral:#e23d59;--coral-dark:#c92e49;--coral-wash:#fdeef1;
  --teal:#24757f;--teal-light:#aadbe1;--teal-wash:#eaf5f6;
  --dark:#1c1c1c;--dark-2:#141414;
  --shadow:0 10px 30px rgba(17,24,39,.06);--shadow-coral:0 8px 20px rgba(226,61,89,.18);
  --title:"Poppins","Raleway",system-ui,sans-serif;--body:"Raleway",system-ui,-apple-system,"Segoe UI",sans-serif;--label:"Barlow","Raleway",system-ui,sans-serif;
  --ease:cubic-bezier(.16,1,.3,1);
  --pad:clamp(20px,5vw,72px);
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 var(--body);-webkit-font-smoothing:antialiased;overflow-x:hidden}
main{overflow-x:clip}
img{display:block;max-width:100%}
a{color:inherit}
h1,h2,h3{font-family:var(--title);font-weight:700;letter-spacing:-.02em;line-height:1.06;color:var(--ink);margin:0}
.c{color:var(--coral)}
.wrap{max-width:1320px;margin:0 auto;padding:0 var(--pad)}

/* pílulas e rótulos (como no deck) */
.pill{display:inline-flex;align-items:center;gap:9px;font-family:var(--label);font-weight:600;font-size:13px;letter-spacing:.16em;text-transform:uppercase;padding:7px 16px;border-radius:999px;border:1px solid var(--line-2);color:var(--ink-2);background:#fff;white-space:nowrap}
.pill.coral{background:var(--coral);border-color:var(--coral);color:#fff;box-shadow:var(--shadow-coral)}
.pill.vivo:before{content:"";width:8px;height:8px;border-radius:50%;background:var(--coral);box-shadow:0 0 0 0 rgba(226,61,89,.6);animation:pulso 1.8s infinite}
@keyframes pulso{70%{box-shadow:0 0 0 9px rgba(226,61,89,0)}100%{box-shadow:0 0 0 0 rgba(226,61,89,0)}}
.label{font-family:var(--label);font-weight:700;font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:var(--teal)}
.card{background:var(--card);border-radius:22px;box-shadow:var(--shadow);border:1px solid var(--line)}

/* ===== dobra ===== */
.hero{position:relative;overflow:hidden}
.hero:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(700px 500px at 0% 0%,rgba(226,61,89,.07),transparent 70%)}
.hero .wrap{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,4vw,64px);align-items:center;min-height:100vh;min-height:100svh;padding-top:clamp(22px,3.4vh,40px);padding-bottom:clamp(28px,4vh,48px)}
.txt{display:flex;flex-direction:column;gap:clamp(14px,2.1vh,22px);min-width:0}
.topo{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:10px;background:var(--dark);color:#fff;border-radius:14px;padding:8px 14px 8px 8px;box-shadow:var(--shadow);font-family:var(--label);font-weight:600;font-size:13px;letter-spacing:.14em;text-transform:uppercase}
.chip img{width:30px;height:30px;border-radius:8px}
.pills{display:flex;gap:10px;flex-wrap:wrap}
.logo-corre{width:min(330px,100%);height:auto;display:block}
h1{font-size:clamp(38px,4.3vw,66px);line-height:1.02}
.lead{margin:0;font-size:clamp(16px,1.2vw,19px);line-height:1.5;color:var(--ink-2);max-width:600px;font-weight:500}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;max-width:640px}
.stat{padding:14px 14px 13px;border-radius:16px;background:var(--dark);color:#fff}
.stat .n{font-family:var(--title);font-weight:700;font-size:clamp(22px,1.8vw,28px);line-height:1;letter-spacing:-.02em;white-space:nowrap}
.stat .n small{font-size:.52em;color:var(--coral);font-weight:700;letter-spacing:0}
.stat .l{font-family:var(--label);font-size:12px;letter-spacing:.16em;text-transform:uppercase;opacity:.72;margin-top:7px}
.acao{display:flex;align-items:center;gap:18px 22px;flex-wrap:wrap}
.preco{font-family:var(--label);font-size:13px;letter-spacing:.06em;color:var(--muted);line-height:1.2;white-space:nowrap}
.preco b{display:block;font-family:var(--title);color:var(--ink);font-size:30px;font-weight:700;letter-spacing:-.02em;line-height:1.05}
.btn{position:relative;isolation:isolate;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:14px;background:var(--coral);color:#fff;font-family:var(--title);font-weight:700;font-size:18px;text-decoration:none;padding:18px 36px;border-radius:999px;box-shadow:0 14px 30px -10px rgba(226,61,89,.6);transition:transform .35s var(--ease),box-shadow .35s var(--ease),background .25s;white-space:nowrap}
.btn:hover{transform:translateY(-3px);background:var(--coral-dark);box-shadow:0 22px 40px -14px rgba(226,61,89,.75)}
.btn i{font-style:normal;font-size:20px;transition:transform .3s var(--ease)}
.btn:hover i{transform:translateX(5px)}
.btn:after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.35) 50%,transparent 65%);transform:translateX(-120%);animation:brilho 3.8s ease-in-out infinite}
@keyframes brilho{0%,55%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
.vagas{font-family:var(--label);font-size:13px;letter-spacing:.06em;color:var(--muted);line-height:1.3}
.vagas b{display:block;font-family:var(--title);color:var(--ink);font-size:16px;letter-spacing:0}

/* foto: recorte com fundo transparente solto na frente dos círculos coral/teal (v8) */
.foto{position:relative;display:flex;justify-content:center;align-items:flex-end;min-width:0;padding:40px 10px 40px}
.blob{position:absolute;left:50%;top:46%;width:min(92%,560px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 40% 40%,var(--coral),var(--coral-dark));opacity:.95;translate:-50% -50%}
.blob2{position:absolute;left:2%;top:9%;width:24%;aspect-ratio:1;border-radius:50%;background:var(--teal);opacity:.9}
.moldura{position:relative;z-index:1;width:min(100%,620px,calc((100svh - 130px) * .868))}
.moldura:before{content:"";position:absolute;left:8%;right:8%;bottom:1%;height:9%;border-radius:50%;background:radial-gradient(closest-side,rgba(17,24,39,.32),rgba(17,24,39,0));filter:blur(6px);z-index:-1}
.moldura picture,.moldura img{display:block;width:100%;height:auto}
.moldura img{aspect-ratio:1126/1297;filter:drop-shadow(0 18px 26px rgba(17,24,39,.22))}
.moldura .tag{position:absolute;left:3%;bottom:15%;display:flex;flex-direction:column;gap:2px;padding:9px 18px 10px;border-radius:16px;background:var(--coral);color:#fff;box-shadow:var(--shadow-coral);font-family:var(--label);font-size:12.5px;letter-spacing:.08em;line-height:1.25}
.moldura .tag b{font-family:var(--title);font-size:15px;letter-spacing:0;font-weight:700}
.selo-giro{position:absolute;z-index:2;top:-14px;right:-26px;width:126px;height:126px;filter:drop-shadow(0 12px 22px rgba(0,0,0,.25))}
.selo-giro .anel{transform-origin:50% 50%;animation:gira 22s linear infinite}
@keyframes gira{to{transform:rotate(360deg)}}
.parceria{position:absolute;z-index:3;right:-4px;bottom:6px;display:flex;align-items:center;gap:16px;background:#fff;border-radius:20px;padding:10px 20px 10px 12px;box-shadow:0 20px 44px -16px rgba(17,24,39,.35);border:1px solid var(--line)}
.parceria img{height:56px;width:auto}
.parceria .div{width:1px;align-self:stretch;background:var(--line)}
.parceria p{margin:0;font-family:var(--label);font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--teal);line-height:1.3}
.parceria p b{display:block;font-family:var(--title);font-size:17px;letter-spacing:0;text-transform:none;color:var(--ink)}

/* ===== seções ===== */
.sec{padding:clamp(56px,9vh,104px) 0}
.sec h2{font-size:clamp(32px,3.6vw,54px);margin-top:16px}
.sec .lead.sub{margin-top:14px}
.inc{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;margin-top:40px}
.ncard{padding:30px 30px 32px;min-height:230px;display:flex;flex-direction:column;justify-content:space-between;gap:24px}
.ncard .top{display:flex;justify-content:space-between;align-items:flex-start}
.ncard .n{font-family:var(--title);font-weight:700;font-size:64px;line-height:1;color:var(--coral)}
.ico{width:58px;height:58px;border-radius:18px;display:grid;place-items:center;background:var(--coral-wash);font-size:28px}
.ncard:nth-child(2) .ico{background:var(--teal-wash)}
.ico .tee{width:34px;height:34px;display:block}
.ncard .w{font-family:var(--title);font-weight:600;font-size:clamp(22px,1.8vw,27px);line-height:1.18;color:var(--ink)}

.ingresso{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:24px;margin-top:40px}
.doa{position:relative;padding:36px 40px 38px;border-radius:26px 26px 26px 8px;background:var(--coral);color:#fff;box-shadow:var(--shadow-coral)}
.doa .mark{position:absolute;right:30px;top:18px;font-size:64px;line-height:1;opacity:.9}
.doa .k{font-family:var(--label);font-weight:700;font-size:13px;letter-spacing:.18em;text-transform:uppercase;opacity:.85}
.doa .v{font-family:var(--title);font-weight:700;font-size:clamp(28px,2.7vw,40px);line-height:1.12;margin:12px 0 14px;letter-spacing:-.02em;padding-right:70px}
.doa p{margin:0;font-size:18px;line-height:1.5;font-weight:600}
.sefras-card{padding:30px 34px 32px;display:flex;flex-direction:column;justify-content:space-between;gap:22px}
.sefras-card .logo{display:inline-grid;place-items:center;align-self:flex-start;padding:12px 16px;border-radius:14px;border:1px solid var(--line);background:#fff;transition:box-shadow .3s var(--ease),transform .3s var(--ease)}
.sefras-card .logo:hover{transform:translateY(-2px);box-shadow:var(--shadow)}
.sefras-card .logo img{height:34px;width:auto}
.sefras-card p{margin:0;font-family:var(--title);font-weight:600;font-size:20px;line-height:1.35;color:var(--ink)}
.sefras-card a.lk{font-family:var(--label);font-weight:700;font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--teal);text-decoration:none;display:inline-flex;gap:10px;align-items:center}
.sefras-card a.lk:before{content:"";width:30px;height:3px;border-radius:2px;background:var(--coral)}
.sefras-card a.lk:hover{color:var(--coral)}

.local{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:24px;margin-top:40px}
.end{padding:32px 34px;display:flex;flex-direction:column;justify-content:center;gap:10px}
.end b{font-family:var(--title);font-size:28px;line-height:1.15;letter-spacing:-.02em}
.end span{font-size:18px;color:var(--ink-2);font-weight:500}
.end a{margin-top:8px;align-self:flex-start;font-family:var(--label);font-weight:700;font-size:14px;letter-spacing:.12em;text-transform:uppercase;text-decoration:none;color:#fff;background:var(--teal);padding:11px 18px;border-radius:999px;transition:background .25s}
.end a:hover{background:var(--coral)}
.mapa{overflow:hidden;padding:10px}
.mapa iframe{display:block;width:100%;height:100%;min-height:300px;border:0;border-radius:14px;filter:grayscale(.2) contrast(1.04)}

.rodape{background:var(--dark);color:rgba(255,255,255,.7);position:relative;overflow:hidden}
.rodape:before{content:"";position:absolute;inset:0;background:radial-gradient(600px 300px at 90% 0%,rgba(226,61,89,.22),transparent 60%),radial-gradient(500px 300px at 0% 100%,rgba(36,117,127,.3),transparent 60%)}
.rodape .wrap{position:relative;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:26px;padding-bottom:26px;font-family:var(--label);font-size:14px;letter-spacing:.06em}

/* entrada no scroll (motion do deck: sobe + desfoca -> nítido) */
.js .rv{opacity:0;transform:translateY(34px);filter:blur(6px);transition:opacity .7s var(--ease),transform .9s var(--ease),filter .7s var(--ease);transition-delay:var(--d,0s)}
.js .rv.pop{transform:scale(.9) rotate(-2deg)}
.js .rv.dir{transform:translateX(60px)}
.js .rv.on{opacity:1;transform:none;filter:none}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .js .rv,.js .rv.pop,.js .rv.dir{opacity:1;transform:none;filter:none;transition:none}
  .btn:after,.selo-giro .anel,.pill.vivo:before{animation:none}
}

/* telas baixas no computador */
@media (min-width:961px) and (max-height:820px){
  .txt{gap:12px}
  .logo-corre{width:270px}
  h1{font-size:clamp(34px,3.6vw,54px)}
  .lead{font-size:16px}
  .btn{padding:15px 30px}
}
/* celular e tablet: foto em cima */
@media (max-width:960px){
  .hero .wrap{grid-template-columns:1fr;min-height:0;gap:12px;padding-top:16px}
  .txt{display:contents}
  .txt>h2{order:-4}
  .txt>h1{order:-3;margin-top:2px}
  .foto{order:-2;padding:22px 6px 26px}
  .moldura{width:min(86vw,430px)}
  .moldura .tag{left:2%;bottom:15%;padding:7px 14px 8px;font-size:11px}
  .moldura .tag b{font-size:13.5px}
  .selo-giro{width:84px;height:84px;top:-18px;right:-4px}
  .blob{top:46%;width:88%}
  .blob2{left:-2%;top:8%;width:26%}
  .parceria{right:0;bottom:4px;padding:8px 14px 8px 10px;gap:12px;border-radius:16px}
  .parceria img{height:40px}
  .parceria p{font-size:10px}
  .parceria p b{font-size:14px}
  .topo{order:-5}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .acao{flex-direction:column;align-items:stretch;gap:12px;text-align:center}
  .btn{font-size:18px;padding:19px 20px}
  .inc{grid-template-columns:1fr;gap:14px;margin-top:28px}
  .ncard{min-height:0;flex-direction:row;align-items:center;justify-content:flex-start;padding:18px 20px;gap:16px}
  .ncard .top{flex:none;gap:12px;align-items:center}
  .ncard .n{font-size:34px;width:46px}
  .ico{width:46px;height:46px;font-size:22px;border-radius:14px}
  .ico .tee{width:27px;height:27px}
  .ncard .w{font-size:19px}
  .ingresso,.local{grid-template-columns:1fr;gap:14px;margin-top:28px}
  .doa{padding:28px 24px 30px}
  .doa .mark{font-size:44px;right:20px;top:16px}
  .doa .v{padding-right:48px}
  .doa p{font-size:16.5px}
  .sefras-card{padding:24px}
  .sefras-card p{font-size:18px}
  .end{padding:24px}
  .mapa iframe{min-height:240px}
  .rodape .wrap{justify-content:center;text-align:center}
}
@media (max-width:380px){.stat .n{font-size:22px}.pill{font-size:11.5px;padding:6px 12px}}
</style>
<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',"${PIXEL_PADRAO}");fbq('track','PageView');</script>
<noscript><img height="1" width="1" style="display:none" alt="" src="https://www.facebook.com/tr?id=${PIXEL_PADRAO}&ev=PageView&noscript=1"></noscript>
</head>
<body>
<main>
<section class="hero">
 <div class="wrap">
  <div class="txt">
    <div class="topo rv" style="--d:.02s">
      <span class="chip"><img src="/marca/cda-icone.png" alt="" width="30" height="30">Canal do Anfitrião</span>
      <span class="pills"><span class="pill coral">12.12.2026 · 7h</span><span class="pill vivo">100 vagas</span></span>
    </div>

    <h2 class="rv" style="margin:0;--d:.08s">
      <svg class="logo-corre" viewBox="0 0 420 132" role="img" aria-label="Corre Anfitrião">
        <g stroke="#e23d59" stroke-linecap="round" stroke-width="7">
          <line x1="4" y1="44" x2="38" y2="44" opacity=".45"/>
          <line x1="14" y1="62" x2="46" y2="62" opacity=".75"/>
          <line x1="4" y1="80" x2="36" y2="80" opacity=".45"/>
        </g>
        <path transform="translate(52 12) skewX(-10)" fill="#e23d59" d="M52 0l14.6 31.2 34.2 4.2-25.2 23.5 6.6 33.8L52 76 21.8 92.7l6.6-33.8L3.2 35.4l34.2-4.2z"/>
        <text x="160" y="66" font-family="Poppins,system-ui,sans-serif" font-weight="800" font-style="italic" font-size="62" letter-spacing="-2" fill="#333">CORRE</text>
        <text x="162" y="114" font-family="Poppins,system-ui,sans-serif" font-weight="700" font-size="42" letter-spacing="-1" fill="#e23d59">Anfitrião</text>
        <text x="390" y="112" text-anchor="middle" font-family="Barlow,system-ui,sans-serif" font-weight="700" font-size="14" letter-spacing="1.5" fill="#24757f">5 KM</text>
      </svg>
    </h2>

    <h1 class="rv" style="--d:.14s">5 km pra <span class="c">fechar 2026</span> juntos.</h1>
    <p class="lead rv" style="--d:.2s">Bora correr 5 km para fechar o ano de 2026 e tomar um café da manhã juntos. E, de quebra, ajudar pessoas em situação de rua: cada participante leva uma doação (1 kg de alimento, uma toalha, roupa de cama ou item de higiene) para o programa Chá do Padre da Paróquia São Francisco de Assis.</p>

    <div class="stats">
      <div class="stat rv" style="--d:.26s"><div class="n">12/12<small>/2026</small></div><div class="l">Data</div></div>
      <div class="stat rv" style="--d:.3s"><div class="n">07h00</div><div class="l">Largada</div></div>
      <div class="stat rv" style="--d:.34s"><div class="n">5<small> km</small></div><div class="l">Percurso</div></div>
      <div class="stat rv" style="--d:.38s"><div class="n">100</div><div class="l">Vagas</div></div>
    </div>

    <div class="acao rv" style="--d:.44s">
      <span class="preco"><b>R$ 147,00</b>Ingresso · + 1 item pra doação</span>
      <a class="btn" id="comprar" href="${attr(checkout)}">Comprar agora <i>→</i></a>
      <span class="vagas"><b>100 participantes</b>Vagas limitadas</span>
    </div>
  </div>

  <div class="foto">
    <span class="blob rv" style="--d:.1s" aria-hidden="true"></span>
    <span class="blob2 rv" style="--d:.3s" aria-hidden="true"></span>
    <div class="moldura rv pop" style="--d:.16s">
      <picture>
        <source media="(max-width:960px)" srcset="/lp/corrida/foto-v8-celular.webp">
        <img src="/lp/corrida/foto-v8.webp" alt="Rômulo Villela e Zilli, da E-Corpus Assessoria Esportiva" width="1126" height="1297" fetchpriority="high">
      </picture>
      <span class="tag"><b>Rômulo Villela</b>com o Fernando Zilli</span>
      <svg class="selo-giro" viewBox="0 0 200 200" aria-hidden="true">
        <defs><path id="anelp" d="M100,100 m-74,0 a74,74 0 1,1 148,0 a74,74 0 1,1 -148,0"/></defs>
        <circle cx="100" cy="100" r="98" fill="#1c1c1c"/>
        <circle cx="100" cy="100" r="95" fill="none" stroke="#e23d59" stroke-width="3"/>
        <g class="anel"><text font-family="Barlow,system-ui,sans-serif" font-weight="700" font-size="17" letter-spacing="3.4" fill="#fff"><textPath href="#anelp">CORRE ANFITRIÃO · 5 KM · 12.12.2026 ·</textPath></text></g>
        <path transform="translate(70 62) scale(.6)" fill="#e23d59" d="M50 0l14.6 31.2 34.2 4.2-25.2 23.5 6.6 33.8L50 76 19.8 92.7l6.6-33.8L1.2 35.4l34.2-4.2z"/>
        <text x="100" y="138" text-anchor="middle" font-family="Poppins,system-ui,sans-serif" font-weight="700" font-size="15" letter-spacing="1" fill="#fff">5 KM</text>
      </svg>
    </div>
    <div class="parceria rv" style="--d:.5s">
      <img src="/lp/corrida/ecorpus.webp" alt="E-Corpus Assessoria Esportiva" width="500" height="302">
      <span class="div"></span>
      <p>Parceria oficial<b>com E-Corpus</b></p>
    </div>
  </div>
 </div>
</section>

<section class="sec">
 <div class="wrap">
  <span class="pill rv">Ingresso · R$ 147,00</span>
  <h2 class="rv" style="--d:.06s">O que o ingresso <span class="c">inclui</span></h2>
  <p class="lead rv sub" style="--d:.08s">Com o ingresso de R$ 147,00 você participa da corrida de 5 km e leva:</p>
  <div class="inc">
    <div class="card ncard rv" style="--d:.1s"><div class="top"><span class="n">01</span><span class="ico">☕</span></div><div class="w">Café da manhã</div></div>
    <div class="card ncard rv" style="--d:.2s"><div class="top"><span class="n">02</span><span class="ico"><svg class="tee" viewBox="0 0 64 64" aria-hidden="true"><path d="M22 8 L10 14 L3 27 L13 32 L16 26 L16 57 L48 57 L48 26 L51 32 L61 27 L54 14 L42 8 C40 13 36 16 32 16 C28 16 24 13 22 8 Z" fill="#1d1d1f"/><path d="M38.5 23.5 l1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z" fill="#fff"/></svg></span></div><div class="w">Camiseta de corrida do Canal do Anfitrião</div></div>
    <div class="card ncard rv" style="--d:.3s"><div class="top"><span class="n">03</span><span class="ico">💬</span></div><div class="w">Bate-papo entre anfitriões</div></div>
  </div>
 </div>
</section>

<section class="sec" style="padding-top:0">
 <div class="wrap">
  <span class="pill rv">Doação · à parte do ingresso</span>
  <h2 class="rv" style="--d:.06s">Programa <span class="c">Chá do Padre</span></h2>
  <div class="ingresso">
    <div class="doa rv" style="--d:.1s">
      <span class="mark" aria-hidden="true">🤝</span>
      <div class="k">Sua doação</div>
      <div class="v">1 kg de alimento ou um item pra doar</div>
      <p>Além do ingresso, cada participante leva uma doação: 1 kg de alimento não perecível, uma toalha, uma roupa de cama ou um item de higiene pessoal (pasta de dente, escova, sabonete). Tudo vai para o programa Chá do Padre da Paróquia São Francisco de Assis, para pessoas em situação de rua.</p>
    </div>
    <div class="card sefras-card rv dir" style="--d:.2s">
      <a class="logo" href="https://www.sefras.org.br/" target="_blank" rel="noopener" aria-label="Sefras – Ação Social Franciscana (abre em nova aba)"><img src="/lp/corrida/sefras.webp" alt="Sefras – Ação Social Franciscana" width="240" height="55" loading="lazy"></a>
      <p>O Chá do Padre é um serviço do Sefras – Ação Social Franciscana.</p>
      <a class="lk" href="https://www.sefras.org.br/" target="_blank" rel="noopener">Conheça o trabalho do Sefras ↗</a>
    </div>
  </div>
 </div>
</section>

<section class="sec" style="padding-top:0">
 <div class="wrap">
  <span class="pill rv">Local</span>
  <h2 class="rv" style="--d:.06s">Campus da <span class="c">USP</span></h2>
  <div class="local">
    <div class="card end rv" style="--d:.1s">
      <span class="label">Largada às 07h00</span>
      <b>Campus da USP</b>
      <span>R. do Matão, 1577 · Butantã, São Paulo</span>
      <a href="https://www.google.com/maps/search/?api=1&amp;query=R.%20do%20Mat%C3%A3o%2C%201577%20-%20Butant%C3%A3%2C%20S%C3%A3o%20Paulo" target="_blank" rel="noopener">Abrir no mapa ↗</a>
    </div>
    <div class="card mapa rv dir" style="--d:.2s">
      <iframe title="Mapa: R. do Matão, 1577 - Butantã, São Paulo" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=R.%20do%20Mat%C3%A3o%2C%201577%20-%20Butant%C3%A3%2C%20S%C3%A3o%20Paulo&amp;z=15&amp;output=embed"></iframe>
    </div>
  </div>
 </div>
</section>
</main>
<footer class="rodape">
 <div class="wrap">
  <span>Corre Anfitrião · 12/12/2026 · 07h00 · Campus da USP</span>
  <span>Canal do Anfitrião · Parceria oficial E-Corpus Assessoria Esportiva</span>
 </div>
</footer>
<script>
/* entrada no scroll: cada .rv aparece quando entra na tela */
(function(){
var els=[].slice.call(document.querySelectorAll('.rv'));
function on(e){e.classList.add('on')}
if(!('IntersectionObserver' in window)){els.forEach(on);return}
var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){on(x.target);io.unobserve(x.target)}})},{threshold:.12,rootMargin:'0px 0px -6% 0px'});
els.forEach(function(e){io.observe(e)});
setTimeout(function(){els.forEach(function(e){if(e.getBoundingClientRect().top<innerHeight)on(e)})},2500);
})();
</script>
<script>
/* rastreamento: os parâmetros do anúncio (utm_*, fbclid etc.) vão pro botão de compra. O InitiateCheckout NÃO sai daqui: vem só do checkout da Eduzz (mesmo pixel), senão a Meta conta em dobro */
(function(){
var q=[];try{new URLSearchParams(location.search).forEach(function(v,k){v=v.trim();if(v)q.push([k,v])})}catch(e){}
var a=document.getElementById('comprar');if(!a||!q.length)return;
try{var u=new URL(a.href,location.href);if(u.origin===location.origin)return;q.forEach(function(p){if(!u.searchParams.has(p[0]))u.searchParams.set(p[0],p[1])});a.href=u.toString()}catch(e){}
})();
</script>
</body>
</html>
`;
}
