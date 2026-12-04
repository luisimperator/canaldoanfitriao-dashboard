// Raio-X das calls (Fernando, 04/12: "constrói uma página que vai durar só 7
// dias, com o design do deck"). A análise das 74 calls com transcrição e das
// conversas do Téo até a marcação, no visual do deck Gigantes (palco 1920x1080,
// um elemento por clique). Sem nome, telefone ou e-mail de lead e sem valor de
// venda. Some sozinha: a partir de 11/12, 00h de Brasília, responde 410.
// Depois disso a pasta pode ser apagada.
// link.canaldoanfitriao.com.br/internos/raio-x-calls

export const dynamic = "force-dynamic";

const EXPIRA = Date.parse("2026-12-11T00:00:00-03:00");

const CABECALHOS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export function GET() {
  if (Date.now() >= EXPIRA) return new Response(EXPIRADA, { status: 410, headers: CABECALHOS });
  return new Response(HTML, { headers: CABECALHOS });
}

const EXPIRADA = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Página expirada · Canal do Anfitrião</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@700&family=Raleway:wght@500&display=swap">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:linear-gradient(140deg,#56247f,#2b1749 70%);color:#fff;font-family:Raleway,system-ui,sans-serif;text-align:center}h1{font-family:Poppins,system-ui,sans-serif;font-size:32px;margin:0 0 10px}p{margin:0;opacity:.8;font-size:17px}</style>
</head><body><main><h1>Esta página expirou.</h1><p>O raio-X das calls ficou no ar até 10/12. Pede a versão atual pro Fernando.</p></main></body></html>`;

const HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#1b0e30">
<title>Raio-X das calls · Canal do Anfitrião</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&family=Raleway:wght@400;500;600;700&family=Barlow:wght@400;600;700&display=swap">
<style>
:root{
  --bg:#f7f5fa;--card:#fff;--ink:#2a2333;--ink-2:#4b4357;--muted:#776f84;--line:#e8e1f0;--line-2:#d6cbe4;
  --p:#7c46a4;--p-dark:#56247f;--p-mid:#563681;--wash:#f1e9f8;--wash-2:#f3eefa;--lilac:#cdb6ea;
  --dark:#2b1749;--dark-2:#1b0e30;
  --grad:linear-gradient(100deg,#8e55bd,#56247f);--grad-l:linear-gradient(95deg,#ecdcfd,#a878dc);
  --shadow:0 12px 34px rgba(60,30,100,.09);--shadow-p:0 12px 34px rgba(86,36,127,.3);
  --title:"Poppins","Raleway",system-ui,sans-serif;--body:"Raleway",system-ui,-apple-system,"Segoe UI",sans-serif;--label:"Barlow","Raleway",system-ui,sans-serif;
  --ease:cubic-bezier(.16,1,.3,1);--spring:cubic-bezier(.34,1.56,.64,1);
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100%;height:100%;overflow:hidden;overscroll-behavior:none;touch-action:manipulation;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;background:var(--dark-2);color:var(--ink);font-family:var(--body);-webkit-font-smoothing:antialiased}
#stage{position:fixed;inset:0;overflow:hidden}
#deck{position:absolute;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;overflow:hidden;background:var(--bg);box-shadow:0 30px 80px rgba(0,0,0,.35)}

/* chrome */
.counter{position:absolute;right:72px;top:54px;z-index:41;font-family:var(--label);font-weight:600;font-size:20px;letter-spacing:.14em;color:var(--muted)}
.counter b{color:var(--p);font-weight:700}
#deck.darkslide .counter{color:rgba(255,255,255,.7)} #deck.darkslide .counter b{color:#e3cdfb}
.progress{position:absolute;left:0;bottom:0;height:6px;width:0;background:var(--grad);z-index:45;transition:width .7s var(--ease)}
.dots{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);display:flex;gap:9px;z-index:41}
.dots span{width:9px;height:9px;border-radius:50%;background:var(--line-2);transition:all .5s var(--ease)}
.dots span.on{width:34px;border-radius:6px;background:var(--grad)}
#deck.darkslide .dots span{background:rgba(255,255,255,.22)} #deck.darkslide .dots span.on{background:var(--grad-l)}
.hint{position:absolute;right:72px;bottom:28px;z-index:41;font-family:var(--label);font-size:16px;letter-spacing:.12em;color:var(--muted);transition:opacity 1s}
#deck.darkslide .hint{color:rgba(255,255,255,.55)}
.mark{position:absolute;left:72px;top:40px;z-index:5;background:var(--grad);border-radius:16px;padding:14px 22px;box-shadow:var(--shadow-p);font-family:var(--label);font-weight:700;font-size:19px;letter-spacing:.18em;text-transform:uppercase;color:#fff}
.slide.dark .mark{background:transparent;box-shadow:none;padding:0;left:140px;top:62px;color:rgba(255,255,255,.75)}

/* slides */
.slide{position:absolute;inset:0;padding:150px 140px 110px;opacity:0;visibility:hidden;transform:translateX(40px);transition:opacity .6s var(--ease),transform .8s var(--ease),visibility 0s .6s;
  background:radial-gradient(900px 640px at 100% 0%,rgba(124,70,164,.13),transparent 62%),var(--bg)}
.slide.active{opacity:1;visibility:visible;transform:none;transition:opacity .6s var(--ease),transform .8s var(--ease),visibility 0s}
.slide.back{transform:translateX(-40px)}
.slide.dark{color:#fff;background:radial-gradient(900px 600px at 85% 10%,rgba(168,120,220,.35),transparent 60%),radial-gradient(800px 600px at 0% 100%,rgba(20,8,40,.5),transparent 60%),linear-gradient(140deg,#56247f,#2b1749 70%)}
.slide.dark .ink-2{color:rgba(255,255,255,.8)}

.pill{display:inline-flex;align-items:center;gap:10px;font-family:var(--label);font-weight:600;font-size:19px;letter-spacing:.16em;text-transform:uppercase;padding:9px 20px;border-radius:999px;border:1px solid var(--line-2);color:var(--ink-2);background:#fff}
.pill.g{background:var(--grad);border-color:transparent;color:#fff;box-shadow:var(--shadow-p)}
.slide.dark .pill{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.35);color:#fff}
h1,h2,h3{font-family:var(--title);font-weight:700;letter-spacing:-.02em;line-height:1.04;color:var(--ink)}
.slide.dark h1,.slide.dark h2,.slide.dark h3{color:#fff}
h1{font-size:118px} h2{font-size:80px;margin-top:22px} h3{font-size:38px}
.c{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.slide.dark .c{background:var(--grad-l);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:32px;line-height:1.45;color:var(--ink-2);max-width:1520px;margin-top:20px}
.slide.dark .lead{color:rgba(255,255,255,.84)}
.src{position:absolute;left:140px;bottom:62px;font-family:var(--label);font-weight:600;font-size:16px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.slide.dark .src{color:rgba(255,255,255,.5)}
.card{background:var(--card);border-radius:24px;box-shadow:var(--shadow);border:1px solid var(--line)}
.label{font-family:var(--label);font-weight:700;font-size:18px;letter-spacing:.18em;text-transform:uppercase;color:var(--p-mid)}
.slide.dark .label{color:#e3cdfb}
.big{font-family:var(--title);font-weight:800;line-height:1;letter-spacing:-.03em}
.gt{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.slide.dark .gt{background:var(--grad-l);-webkit-background-clip:text;background-clip:text;color:transparent}

/* etapas: um elemento por clique */
.st{opacity:0;transform:translateY(34px);filter:blur(6px);transition:opacity .7s var(--ease),transform .9s var(--ease),filter .7s var(--ease)}
.st.on{opacity:1;transform:none;filter:none}
.st.pop{transform:scale(.86)} .st.pop.on{transform:none;transition:opacity .7s var(--ease),transform .8s var(--spring),filter .7s var(--ease)}
.st.fromleft{transform:translateX(-60px)} .st.fromleft.on{transform:none}
.st.fromright{transform:translateX(60px)} .st.fromright.on{transform:none}

/* 1 capa */
.capa .cover{display:flex;flex-direction:column;justify-content:center;height:100%;padding-top:30px;position:relative;z-index:2}
.capa .pills{display:flex;gap:14px;margin-bottom:34px}
.capa .lead{max-width:920px;margin-top:30px}
.big74{position:absolute;right:70px;top:120px;z-index:1;font-family:var(--title);font-weight:800;font-size:700px;line-height:.82;letter-spacing:-.05em;color:transparent;-webkit-text-stroke:4px var(--line-2)}
.big74 span{position:absolute;left:50%;top:56%;transform:translate(-50%,-50%);-webkit-text-stroke:0;font-family:var(--label);font-weight:700;font-size:24px;letter-spacing:.3em;white-space:nowrap;color:var(--p-mid);background:var(--bg);padding:10px 22px;border-radius:999px;border:1px solid var(--line-2)}
.kpis{display:flex;gap:26px;margin-top:56px}
.kpi{min-width:250px;padding:26px 34px;border-radius:24px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.kpi b{display:block;font-family:var(--title);font-weight:800;font-size:72px;line-height:1;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.kpi span{display:block;margin-top:10px;font-family:var(--label);font-weight:700;font-size:18px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.kpi.g{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p)}
.kpi.g b{background:none;color:#fff;-webkit-background-clip:border-box;background-clip:border-box} .kpi.g span{color:rgba(255,255,255,.8)}
.expira{position:absolute;left:140px;bottom:62px;z-index:3;display:flex;align-items:center;gap:12px;font-family:var(--label);font-weight:600;font-size:17px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.expira i{width:10px;height:10px;border-radius:50%;background:var(--p);box-shadow:0 0 0 6px var(--wash)}

/* temperatura (escuro) */
.temps{display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:54px}
.temp{padding:36px 40px 38px;border-radius:28px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14)}
.temp .tl{font-family:var(--label);font-weight:700;font-size:20px;letter-spacing:.2em;text-transform:uppercase;color:#e3cdfb}
.temp .tn{margin-top:10px;font-family:var(--title);font-weight:800;font-size:176px;line-height:1;letter-spacing:-.04em;color:#fff}
.temp .tn small{font-size:.5em;letter-spacing:0}
.temp.hot{background:rgba(255,255,255,.1);border-color:rgba(227,205,251,.45);box-shadow:0 30px 70px rgba(10,0,30,.35)}
.temp.hot .tn{background:var(--grad-l);-webkit-background-clip:text;background-clip:text;color:transparent}
.temp.cold .tn{color:rgba(255,255,255,.38)}
.temp .ts{margin-top:8px;font-family:var(--title);font-weight:600;font-size:28px;color:#fff}
.temp .tx{margin-top:6px;font-size:23px;color:rgba(255,255,255,.66)}
.nota{margin-top:34px;display:flex;gap:20px;align-items:center;padding:22px 30px;border-radius:22px;font-size:26px;line-height:1.4;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:rgba(255,255,255,.9)}
.nota b{color:#e3cdfb}
.nota i{flex:none;width:46px;height:46px;border-radius:50%;background:var(--grad);display:grid;place-items:center;font-style:normal;font-family:var(--title);font-weight:700;font-size:24px;color:#fff}

/* barras horizontais */
.two{display:grid;grid-template-columns:1.55fr 1fr;gap:44px;margin-top:46px;align-items:start}
.hb{display:grid;gap:16px;padding:34px 38px;border-radius:26px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.hb .r{display:grid;grid-template-columns:300px 1fr 150px;align-items:center;gap:24px}
.hb .lb{font-family:var(--title);font-weight:600;font-size:26px;line-height:1.15;color:var(--ink)}
.hb .tr{height:50px;border-radius:14px;background:var(--wash-2);overflow:hidden}
.fill{height:100%;width:0;border-radius:14px;background:var(--grad);transition:width 1.3s var(--ease) .25s}
.hb .r.lo .fill{background:linear-gradient(100deg,#cbb7e3,#a993c6)}
.hb .v{font-family:var(--title);font-weight:800;font-size:42px;line-height:1;color:var(--ink);text-align:right}
.hb .v small{display:block;margin-top:5px;font-family:var(--label);font-weight:600;font-size:16px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.hb .r.hi .v{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.slide.active .fill{width:var(--w)}
.slide.active .st:not(.on) .fill{width:0}

/* card lateral com borda */
.lcard{padding:40px 42px;border-radius:24px;background:#fff;border:1px solid var(--line);border-left:8px solid var(--p);box-shadow:var(--shadow)}
.lcard .big{font-size:120px}
.lcard p{margin-top:16px;font-family:var(--title);font-weight:600;font-size:32px;line-height:1.25;color:var(--ink)}
.lcard p + p{font-family:var(--body);font-weight:500;font-size:25px;line-height:1.45;color:var(--ink-2)}
.lcard .label{display:block}

/* barras verticais */
.vcards{display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:40px}
.vcard{padding:30px 36px 26px;border-radius:26px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.vb{display:flex;align-items:flex-end;gap:22px;height:330px;margin-top:6px}
.vb .col{flex:1;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end}
.vb .val{font-family:var(--title);font-weight:800;font-size:44px;line-height:1;margin-bottom:12px;color:var(--ink)}
.vb .bar{width:100%;max-width:124px;height:0;border-radius:16px 16px 6px 6px;background:var(--grad);transition:height 1.3s var(--ease) .25s;min-height:0}
.vb .col.lo .bar{background:linear-gradient(180deg,#cbb7e3,#a993c6)}
.vb .col.hi .val{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.slide.active .vb .bar{height:var(--h)}
.slide.active .st:not(.on) .vb .bar{height:0}
.vb .x{height:74px;margin-top:14px;text-align:center;font-family:var(--title);font-weight:600;font-size:24px;line-height:1.1;color:var(--ink)}
.vb .x small{display:block;margin-top:6px;font-family:var(--label);font-weight:600;font-size:15px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}

/* cartões numerados */
.ncards{display:grid;gap:28px;margin-top:46px}
.ncards.c3{grid-template-columns:repeat(3,1fr)} .ncards.c4{grid-template-columns:repeat(4,1fr)}
.ncard{padding:38px 40px 40px;border-radius:24px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);display:flex;flex-direction:column;justify-content:space-between;min-height:290px}
.ncard .n{font-family:var(--title);font-weight:800;font-size:104px;line-height:1;letter-spacing:-.03em;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.ncard .n small{font-size:.5em}
.ncard .w{margin-top:18px;font-family:var(--title);font-weight:600;font-size:31px;line-height:1.2;color:var(--ink)}
.ncard .s{margin-top:10px;font-family:var(--label);font-weight:700;font-size:17px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.ncard.lo .n{background:none;color:#c3b3d6}
.ncard.g{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p)}
.ncard.g .n{background:none;color:#fff} .ncard.g .w{color:#fff} .ncard.g .s{color:rgba(255,255,255,.75)}
.chips{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:28px}
.chip{display:flex;align-items:center;gap:26px;padding:24px 32px;border-radius:22px;background:var(--wash-2);border:1px solid var(--line)}
.chip .big{font-size:60px;flex:none}
.chip p{font-family:var(--title);font-weight:600;font-size:25px;line-height:1.3;color:var(--ink)}
.chip p small{display:block;font-family:var(--body);font-weight:500;font-size:21px;color:var(--muted);margin-top:4px}

/* comparativo (dois cartões) */
.vs{display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:46px}
.vsc{padding:40px 44px;border-radius:28px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.vsc h3{display:flex;align-items:center;gap:16px;margin-bottom:12px}
.vsc h3 i{width:16px;height:16px;border-radius:50%;background:#c3b3d6;flex:none}
.vsc.b{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p)}
.vsc.b h3{color:#fff} .vsc.b h3 i{background:#fff}
.vsl{display:grid;grid-template-columns:1fr auto;align-items:center;gap:24px;padding:20px 0;border-top:1px solid var(--line)}
.vsc.b .vsl{border-top-color:rgba(255,255,255,.2)}
.vsl span{font-family:var(--title);font-weight:600;font-size:28px;line-height:1.2;color:var(--ink)}
.vsl b{font-family:var(--label);font-weight:700;font-size:20px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);white-space:nowrap}
.vsl b em{font-style:normal;font-family:var(--title);font-weight:800;font-size:34px;letter-spacing:0;color:var(--ink)}
.vsc.b .vsl span,.vsc.b .vsl b em{color:#fff} .vsc.b .vsl b{color:rgba(255,255,255,.75)}

/* conversa (mock) */
.camp{display:grid;grid-template-columns:600px 90px 1fr;gap:30px;align-items:center;margin-top:40px}
.chat{padding:28px 26px;border-radius:30px;background-color:var(--wash-2);background-image:radial-gradient(rgba(124,70,164,.12) 1.4px,transparent 1.5px);background-size:22px 22px;border:1px solid var(--line);box-shadow:var(--shadow)}
.chat .who{font-family:var(--label);font-weight:700;font-size:16px;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);margin:0 0 14px 6px}
.b1{width:fit-content;max-width:84%;margin:10px 0;padding:16px 22px;border-radius:22px 22px 22px 6px;background:#fff;font-size:24px;line-height:1.35;color:var(--ink);box-shadow:0 2px 0 rgba(60,30,100,.05)}
.b1 em{display:block;font-style:normal;font-family:var(--label);font-weight:700;font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:var(--p);margin-bottom:4px}
.b2{width:fit-content;max-width:60%;margin:10px 0 10px auto;padding:14px 22px;border-radius:22px 22px 6px 22px;background:#e4d3f5;font-size:26px;font-weight:600;color:var(--ink);text-align:right}
.arrow{display:grid;place-items:center}
.arrow svg{width:84px;height:84px}
.callq{display:flex;flex-direction:column;gap:20px}
.q1{position:relative;padding:24px 30px 22px 74px;border-radius:24px 24px 24px 8px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);font-family:var(--title);font-weight:600;font-size:32px;line-height:1.25;color:var(--ink)}
.q1::before{content:"“";position:absolute;left:22px;top:6px;font-family:var(--title);font-weight:800;font-size:80px;line-height:1;color:var(--lilac)}
.q1 small{display:block;margin-top:8px;font-family:var(--label);font-weight:700;font-size:16px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.stat{display:flex;align-items:center;gap:26px;padding:24px 32px;border-radius:24px;background:var(--grad);box-shadow:var(--shadow-p);color:#fff}
.stat .big{font-size:76px}
.stat p{font-family:var(--title);font-weight:600;font-size:26px;line-height:1.25}
.stat p small{display:block;font-family:var(--body);font-weight:500;font-size:21px;opacity:.82;margin-top:4px}

/* produto */
.prod{display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:46px}
.pcard{padding:44px 48px;border-radius:30px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.pcard .big{font-size:190px}
.pcard .w{margin-top:8px;font-family:var(--title);font-weight:600;font-size:34px;color:var(--ink)}
.pcard .s{margin-top:6px;font-family:var(--label);font-weight:700;font-size:18px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.pcard.g{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p)}
.pcard.g .big,.pcard.g .w{color:#fff} .pcard.g .s{color:rgba(255,255,255,.78)}
.pcard.lo .big{color:#c3b3d6}
.prodx{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:24px;margin-top:28px}
.px{padding:22px 28px;border-radius:20px;background:var(--wash-2);border:1px solid var(--line);font-family:var(--title);font-weight:600;font-size:23px;line-height:1.3;color:var(--ink)}
.px b{font-weight:800;font-size:34px;margin-right:10px;background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.px.q{font-family:var(--body);font-weight:600;font-style:italic;color:var(--ink-2)}

/* comparativo com/sem (escuro) */
.cmp{margin-top:46px;border-radius:28px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);overflow:hidden}
.cmp .hd,.cmp .row{display:grid;grid-template-columns:1fr 250px 250px;align-items:center;gap:20px;padding:0 44px}
.cmp .hd{height:64px;font-family:var(--label);font-weight:700;font-size:18px;letter-spacing:.2em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.cmp .hd span:not(:first-child),.cmp .row .k{text-align:center}
.cmp .row{min-height:158px;border-top:1px solid rgba(255,255,255,.12)}
.cmp .row .t{font-family:var(--title);font-weight:600;font-size:34px;line-height:1.2;color:#fff}
.cmp .row .t small{display:block;margin-top:6px;font-family:var(--body);font-weight:500;font-size:22px;color:rgba(255,255,255,.62)}
.cmp .row .k{font-family:var(--title);font-weight:800;font-size:88px;line-height:1;letter-spacing:-.03em}
.cmp .row .k.y{background:var(--grad-l);-webkit-background-clip:text;background-clip:text;color:transparent}
.cmp .row .k.n{color:rgba(255,255,255,.34)}
.cmp .row .k small{display:block;font-family:var(--label);font-weight:700;font-size:15px;letter-spacing:.14em;color:rgba(255,255,255,.55);margin-top:6px;-webkit-text-fill-color:rgba(255,255,255,.55)}

/* aspas pequenas */
.saidas{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:24px;margin-top:30px;align-items:stretch}
.saidas .label{align-self:center;max-width:190px;line-height:1.4}
.sq{padding:22px 26px;border-radius:22px 22px 22px 6px;background:var(--wash-2);border:1px solid var(--line);font-family:var(--body);font-weight:600;font-style:italic;font-size:24px;line-height:1.35;color:var(--ink-2)}

/* quentes perdidas */
.mech{display:grid;grid-template-columns:repeat(3,1fr);gap:30px;margin-top:44px}
.mc{display:flex;flex-direction:column;border-radius:26px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);overflow:hidden}
.mc .top{padding:30px 34px 26px;flex:1}
.mc .top .label{display:block;margin-bottom:16px}
.mc .top q{display:block;quotes:none;font-family:var(--title);font-weight:600;font-size:30px;line-height:1.28;color:var(--ink)}
.mc .top q + q{margin-top:12px}
.mc .top p{font-family:var(--title);font-weight:600;font-size:28px;line-height:1.3;color:var(--ink)}
.mc .fix{min-height:184px;padding:24px 34px 28px;background:var(--grad);color:#fff;font-size:24px;line-height:1.4}
.mc .fix b{display:block;font-family:var(--label);font-weight:700;font-size:16px;letter-spacing:.18em;text-transform:uppercase;opacity:.8;margin-bottom:6px}

/* tabela de objeções */
.tab{margin-top:40px;border-radius:26px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);overflow:hidden}
.tab .hd,.tab .row{display:grid;grid-template-columns:430px 120px 120px 1fr;align-items:center;gap:20px;padding:0 38px}
.tab .hd{height:58px;background:var(--wash-2);font-family:var(--label);font-weight:700;font-size:17px;letter-spacing:.18em;text-transform:uppercase;color:var(--p-mid)}
.tab .row{min-height:112px;border-top:1px solid var(--line)}
.tab .o{font-family:var(--title);font-weight:600;font-size:29px;line-height:1.2;color:var(--ink)}
.tab .k{font-family:var(--title);font-weight:800;font-size:44px;text-align:center;color:var(--ink)}
.tab .k.z{color:#c3b3d6}
.tab .hd span:nth-child(2),.tab .hd span:nth-child(3){text-align:center}
.tab .f{font-size:23px;line-height:1.38;color:var(--ink-2)}
.tab .f b{color:var(--p-dark);font-weight:700}

/* desconto (escuro) */
.desc{display:grid;grid-template-columns:520px 1fr;gap:44px;margin-top:46px;align-items:stretch}
.dbig{padding:40px 44px;border-radius:30px;background:rgba(255,255,255,.08);border:1px solid rgba(227,205,251,.4)}
.dbig .big{font-size:150px;background:var(--grad-l);-webkit-background-clip:text;background-clip:text;color:transparent}
.dbig .big small{font-size:.42em;margin-left:.12em;letter-spacing:0;-webkit-text-fill-color:rgba(255,255,255,.7)}
.dbig p{margin-top:12px;font-family:var(--title);font-weight:600;font-size:32px;line-height:1.25;color:#fff}
.dbig p small{display:block;margin-top:10px;font-family:var(--body);font-weight:500;font-size:23px;color:rgba(255,255,255,.7)}
.dq{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.dq .x{padding:24px 26px;border-radius:24px 24px 24px 8px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);font-family:var(--title);font-weight:600;font-size:30px;line-height:1.25;color:#fff}
.dq .x small{display:block;margin-top:10px;font-family:var(--label);font-weight:700;font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.55)}
.dright{display:flex;flex-direction:column;gap:22px}
.dline{padding:26px 30px;border-radius:24px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-size:26px;line-height:1.42;color:rgba(255,255,255,.9)}
.dline b{color:#e3cdfb}
.fala{padding:26px 34px;border-radius:28px 28px 28px 8px;background:var(--grad);box-shadow:var(--shadow-p);font-family:var(--title);font-weight:600;font-size:34px;line-height:1.25;color:#fff}
.slide.dark .fala{background:#fff;color:var(--dark);box-shadow:0 20px 50px rgba(10,0,30,.35)}
.slide.dark .fala b{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}

/* max */
.maxg{display:grid;grid-template-columns:1fr 1fr;gap:44px;margin-top:44px}
.achados{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.ach{padding:26px 28px;border-radius:22px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);font-family:var(--title);font-weight:600;font-size:27px;line-height:1.25;color:var(--ink)}
.ach i{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;margin-bottom:16px;background:var(--wash);color:var(--p);font-style:normal;font-family:var(--title);font-weight:800;font-size:24px}
.flow{display:flex;flex-direction:column;gap:14px}
.fl{display:flex;align-items:center;gap:22px;padding:22px 28px;border-radius:22px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);font-family:var(--title);font-weight:600;font-size:28px;color:var(--ink)}
.fl i{flex:none;width:54px;height:54px;border-radius:50%;background:var(--grad);display:grid;place-items:center;font-style:normal;font-weight:700;font-size:24px;color:#fff}
.fl.g{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p);color:#fff}
.fl.g i{background:#fff;color:var(--p)}

/* téo */
.teo{display:grid;grid-template-columns:1.05fr 1fr 1fr;gap:28px;margin-top:42px}
.tc{padding:34px 36px;border-radius:26px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow)}
.tc.g{background:var(--grad);border-color:transparent;box-shadow:var(--shadow-p)}
.tc .label{display:block;margin-bottom:16px}
.tc.g .label{color:rgba(255,255,255,.8)}
.tc p{font-family:var(--title);font-weight:600;font-size:29px;line-height:1.3;color:var(--ink)}
.tc.g p{color:#fff}
.tc ul{list-style:none;display:flex;flex-direction:column;gap:12px}
.tc li{position:relative;padding-left:30px;font-size:24px;line-height:1.35;color:var(--ink-2);font-weight:500}
.tc li::before{content:"";position:absolute;left:4px;top:13px;width:11px;height:11px;border-radius:50%;background:var(--p)}
.tc.no li::before{background:none;border:2px solid #c3b3d6;width:9px;height:9px}
.tc p + ul{margin-top:16px}
.tc.g li{color:rgba(255,255,255,.88)} .tc.g li::before{background:#fff}
.perfil{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:20px;margin-top:26px;align-items:stretch}
.perfil .label{align-self:center;max-width:170px;line-height:1.4}
.pf{padding:20px 26px;border-radius:20px;background:var(--wash-2);border:1px solid var(--line);font-size:22px;line-height:1.35;color:var(--ink-2)}
.pf b{display:block;font-family:var(--title);font-weight:700;font-size:26px;color:var(--ink);margin-top:4px}

/* checklist */
.check{display:grid;grid-template-columns:1fr 1fr;gap:18px 30px;margin-top:42px}
.ck{display:flex;align-items:center;gap:22px;padding:20px 28px;border-radius:22px;background:#fff;border:1px solid var(--line);box-shadow:var(--shadow);font-family:var(--title);font-weight:600;font-size:27px;line-height:1.25;color:var(--ink)}
.ck i{flex:none;width:50px;height:50px;border-radius:50%;background:var(--grad);display:grid;place-items:center;font-style:normal;color:#fff;font-size:24px;font-weight:700}
.ck small{display:block;font-family:var(--body);font-weight:500;font-size:20px;color:var(--muted);margin-top:4px}
.feedx{margin-top:24px;display:flex;align-items:center;gap:20px;font-size:24px;line-height:1.4;color:var(--ink-2)}
.feedx .pill{flex:none}

/* regras (escuro) */
.facts{display:grid;grid-template-columns:1fr 1fr;gap:22px 30px;margin-top:46px}
.fact{display:flex;align-items:center;gap:26px;padding:24px 32px;border-radius:22px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-family:var(--title);font-weight:600;font-size:32px;line-height:1.2;color:#fff}
.fact i{flex:none;width:62px;height:62px;border-radius:50%;background:var(--grad-l);display:grid;place-items:center;font-style:normal;font-family:var(--title);font-size:28px;font-weight:800;color:var(--dark)}
.fact small{display:block;margin-top:6px;font-family:var(--body);font-weight:500;font-size:22px;color:rgba(255,255,255,.66)}
.metodo{margin-top:34px;font-size:22px;line-height:1.5;color:rgba(255,255,255,.62);max-width:1500px}

#rot{position:fixed;left:0;right:0;bottom:0;z-index:90;display:none;padding:14px 18px calc(14px + env(safe-area-inset-bottom));text-align:center;font-family:var(--label);font-weight:600;letter-spacing:.08em;font-size:14px;color:#fff;background:rgba(124,70,164,.95)}
@media (orientation:portrait) and (max-width:900px){#rot{display:block}}
@media (prefers-reduced-motion:reduce){.slide,.st,.fill,.vb .bar{transition:none!important}}
</style>
</head>
<body>
<div id="stage">
<div id="deck">
  <div class="counter"><b id="cs">01</b> / <span id="ct">00</span></div>
  <div class="dots" id="dots"></div>
  <div class="hint" id="hint">→ ou toque: próximo · ← volta</div>
  <div class="progress" id="prog"></div>

<!-- 1 · CAPA -->
<section class="slide capa" data-title="Capa">
  <div class="mark">Canal do Anfitrião</div>
  <div class="big74" aria-hidden="true">74<span>CALLS LIDAS INTEIRAS</span></div>
  <div class="cover">
    <div class="pills"><span class="pill g">Raio-X das calls</span><span class="pill">09/11 a 03/12</span></div>
    <h1>Onde a venda<br>se <span class="c">decide</span>.</h1>
    <p class="lead">Lemos as 74 calls com transcrição completa e as conversas de WhatsApp que levaram até elas. O que separa quem compra de quem não compra, e o que já mudou no Téo e no feedback.</p>
    <div class="kpis">
      <div class="kpi g"><b>14</b><span>vendas</span></div>
      <div class="kpi"><b>19%</b><span>de conversão</span></div>
      <div class="kpi"><b>3</b><span>partes</span></div>
    </div>
  </div>
  <div class="expira"><i></i>Página interna · disponível até 10/12</div>
</section>

<!-- 2 · TEMPERATURA -->
<section class="slide dark" data-title="Temperatura">
  <span class="pill">01 · Antes da call</span>
  <h2>A venda se decide <span class="c">antes</span> da call.</h2>
  <p class="lead">Como o lead chegou na call, lido na própria transcrição.</p>
  <div class="temps">
    <div class="temp hot st" data-s="1"><div class="tl">Quente</div><div class="tn"><span data-count="50">50</span><small>%</small></div><div class="ts">8 vendas em 16 calls</div><div class="tx">Já decidido ou com dor urgente</div></div>
    <div class="temp st" data-s="2"><div class="tl">Morno</div><div class="tn"><span data-count="14">14</span><small>%</small></div><div class="ts">6 vendas em 42 calls</div><div class="tx">Interesse, mas sem pressa</div></div>
    <div class="temp cold st" data-s="3"><div class="tl">Frio</div><div class="tn">0<small>%</small></div><div class="ts">Nenhuma venda em 16 calls</div><div class="tx">Sem dor ou sem intenção</div></div>
  </div>
  <div class="nota st" data-s="4"><i>!</i><span>As frias: queria só o ingresso do Encontro, queria indicação de gestor, <b>93% de ocupação e nenhuma dor</b>. Isso se resolve antes de marcar.</span></div>
  <div class="src">Base: 74 calls com transcrição completa · 09/11 a 03/12</div>
</section>

<!-- 3 · PORTA DE ENTRADA -->
<section class="slide" data-title="Porta de entrada">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">01 · Antes da call</span>
  <h2>Quem veio <span class="c">sozinho</span> compra mais.</h2>
  <div class="two">
    <div class="hb st" data-s="1">
      <div class="label">Conversão por porta de entrada</div>
      <div class="r hi"><div class="lb">Escreveu sozinho</div><div class="tr"><div class="fill" style="--w:72%"></div></div><div class="v">36%<small>4 de 11</small></div></div>
      <div class="r hi"><div class="lb">Imersão</div><div class="tr"><div class="fill" style="--w:60%"></div></div><div class="v">30%<small>3 de 10</small></div></div>
      <div class="r hi"><div class="lb">Formulário e lista de espera</div><div class="tr"><div class="fill" style="--w:50%"></div></div><div class="v">25%<small>6 de 24</small></div></div>
      <div class="r"><div class="lb">Presente do Max</div><div class="tr"><div class="fill" style="--w:40%"></div></div><div class="v">20%<small>1 de 5</small></div></div>
      <div class="r lo"><div class="lb">Campanha de alunos</div><div class="tr"><div class="fill" style="--w:10%"></div></div><div class="v">5%<small>1 de 21</small></div></div>
      <div class="r lo"><div class="lb">Aviso do Encontro</div><div class="tr"><div class="fill" style="--w:1.5%"></div></div><div class="v">0%<small>0 de 5</small></div></div>
    </div>
    <div class="lcard st fromright" data-s="2">
      <span class="label">Quem escreveu por conta própria</span>
      <div class="big gt">7x</div>
      <p>mais conversão do que quem foi puxado pela campanha de alunos.</p>
      <p>A campanha gerou 21 calls e 1 venda. Ocupou a agenda dos especialistas com quem não tinha uma dor pra resolver agora.</p>
    </div>
  </div>
  <div class="src">Base: 76 calls marcadas pelo Téo, com a conversa de WhatsApp até a call</div>
</section>

<!-- 4 · CEDO DEMAIS -->
<section class="slide" data-title="Cedo demais">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">01 · Antes da call</span>
  <h2>Call oferecida cedo <span class="c">não vende</span>.</h2>
  <p class="lead">Oferecer a call na primeira resposta vendeu <b>1 em 24</b>. Depois de duas trocas ou mais, <b>1 em 4</b>.</p>
  <div class="vcards">
    <div class="vcard st" data-s="1">
      <div class="label">A call foi oferecida depois da resposta nº</div>
      <div class="vb">
        <div class="col lo"><div class="val">4%</div><div class="bar" style="--h:17px"></div><div class="x">1ª<small>1 de 24</small></div></div>
        <div class="col hi"><div class="val">23%</div><div class="bar" style="--h:96px"></div><div class="x">2ª<small>7 de 30</small></div></div>
        <div class="col hi"><div class="val">38%</div><div class="bar" style="--h:159px"></div><div class="x">3ª ou 4ª<small>5 de 13</small></div></div>
        <div class="col"><div class="val">22%</div><div class="bar" style="--h:92px"></div><div class="x">5ª em diante<small>2 de 9</small></div></div>
      </div>
    </div>
    <div class="vcard st" data-s="2">
      <div class="label">Mensagens que o lead mandou antes da call</div>
      <div class="vb">
        <div class="col lo"><div class="val">0%</div><div class="bar" style="--h:4px"></div><div class="x">1 ou 2<small>0 de 6</small></div></div>
        <div class="col lo"><div class="val">9%</div><div class="bar" style="--h:38px"></div><div class="x">3 a 5<small>3 de 35</small></div></div>
        <div class="col hi"><div class="val">29%</div><div class="bar" style="--h:121px"></div><div class="x">6 a 10<small>6 de 21</small></div></div>
        <div class="col hi"><div class="val">43%</div><div class="bar" style="--h:180px"></div><div class="x">Mais de 10<small>6 de 14</small></div></div>
      </div>
    </div>
  </div>
  <div class="src">Base: 76 calls marcadas pelo Téo</div>
</section>

<!-- 5 · O QUE O TÉO PERGUNTOU -->
<section class="slide" data-title="O que o Téo perguntou">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">01 · Antes da call</span>
  <h2>Perguntar a <span class="c">dor</span> muda tudo.</h2>
  <p class="lead">O que o Téo perguntou antes de oferecer a call, e quanto vendeu depois.</p>
  <div class="ncards c3">
    <div class="ncard lo st" data-s="1"><div class="n">7<small>%</small></div><div><div class="w">Só o número de imóveis</div><div class="s">2 vendas em 30 calls</div></div></div>
    <div class="ncard st" data-s="2"><div class="n">28<small>%</small></div><div><div class="w">Como está a operação hoje</div><div class="s">11 vendas em 39 calls</div></div></div>
    <div class="ncard g st pop" data-s="3"><div class="n">32<small>%</small></div><div><div class="w">A dor ou o objetivo do lead</div><div class="s">8 vendas em 25 calls</div></div></div>
  </div>
  <div class="chips st" data-s="4">
    <div class="chip"><div class="big gt">4%</div><p>Lead sem nenhuma dor declarada<small>1 venda em 25 calls</small></p></div>
    <div class="chip"><div class="big gt">33%</div><p>Lead que disse o objetivo ou o prazo<small>contra 12% de quem não disse</small></p></div>
  </div>
  <div class="src">Base: 76 calls marcadas pelo Téo</div>
</section>

<!-- 6 · SINAIS -->
<section class="slide" data-title="Sinais">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">01 · Antes da call</span>
  <h2>Os sinais estão na <span class="c">conversa</span>.</h2>
  <div class="vs">
    <div class="vsc st fromleft" data-s="1">
      <h3><i></i>Sinais de frio</h3>
      <div class="vsl"><span>Respostas de uma palavra</span><b><em>0</em> vendas em 23</b></div>
      <div class="vsl"><span>Veio por outra coisa</span><b><em>1</em> venda em 14</b></div>
      <div class="vsl"><span>Pediu "a condição", sem dizer a dor</span><b><em>0</em> vendas em 8</b></div>
      <div class="vsl"><span>Topou a call só depois de insistência</span><b><em>0</em> vendas em 4</b></div>
    </div>
    <div class="vsc b st fromright" data-s="2">
      <h3><i></i>Sinais de quente</h3>
      <div class="vsl"><span>Disse que quer entrar</span><b><em>4</em> vendas em 6</b></div>
      <div class="vsl"><span>Contou uma dor clara</span><b><em>5</em> vendas em 11</b></div>
      <div class="vsl"><span>Comprou a Imersão paga</span><b><em>2</em> vendas em 3</b></div>
      <div class="vsl"><span>Mandou mais de 10 mensagens</span><b><em>6</em> vendas em 14</b></div>
    </div>
  </div>
  <div class="src">Base: 76 calls marcadas pelo Téo</div>
</section>

<!-- 7 · CAMPANHA DE ALUNOS -->
<section class="slide" data-title="Campanha de alunos">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">01 · Antes da call</span>
  <h2>O padrão da campanha de <span class="c">alunos</span>.</h2>
  <div class="camp">
    <div class="chat st fromleft" data-s="1">
      <div class="who">O roteiro que mais se repetiu</div>
      <div class="b1"><em>Téo</em>Quantos imóveis você tem hoje no Airbnb?</div>
      <div class="b2">2</div>
      <div class="b1"><em>Téo</em>Que tal um papo de 20 min com um especialista do Rômulo? Tenho amanhã às 14h.</div>
      <div class="b2">Pode ser</div>
    </div>
    <div class="arrow st" data-s="2" aria-hidden="true"><svg viewBox="0 0 84 84" fill="none"><circle cx="42" cy="42" r="40" fill="#f1e9f8"/><path d="M28 42h26M45 31l11 11-11 11" stroke="#7c46a4" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <div class="callq">
      <div class="q1 st fromright" data-s="2">Vou pensar.<small>Fim da call</small></div>
      <div class="q1 st fromright" data-s="2">Ano que vem eu vejo.<small>Fim da call</small></div>
      <div class="q1 st fromright" data-s="3">Nem sabia o que era a Black.<small>Aluna que tinha comprado o Anfitrião 5 Estrelas semanas antes</small></div>
      <div class="stat st pop" data-s="4"><div class="big">1</div><p>venda em 21 calls da campanha<small>O número sozinho não diz se a pessoa tem uma dor pra resolver agora.</small></p></div>
    </div>
  </div>
  <div class="src">Base: 76 calls marcadas pelo Téo · conversa reconstruída do padrão, sem dados de lead</div>
</section>

<!-- 8 · PRODUTO -->
<section class="slide" data-title="Produto pelo perfil">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>Produto errado <span class="c">zera</span> a venda.</h2>
  <div class="prod">
    <div class="pcard g st fromleft" data-s="1"><div class="big"><span data-count="26">26</span>%</div><div class="w">Produto certo pro perfil</div><div class="s">Conversão em 50 calls</div></div>
    <div class="pcard lo st fromright" data-s="2"><div class="big">4%</div><div class="w">Produto inadequado ou duvidoso</div><div class="s">Conversão em 24 calls</div></div>
  </div>
  <div class="prodx st" data-s="3">
    <div class="px"><b>10%</b>Black oferecida a quem já é aluno</div>
    <div class="px"><b>26%</b>Anfitrião 5 Estrelas pra quem ainda não é aluno</div>
    <div class="px q">Em duas calls, o próprio vendedor disse no meio da conversa que o pacote "não conversa com o seu momento".</div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 9 · FECHAMENTO -->
<section class="slide dark" data-title="Fechamento">
  <span class="pill">02 · Na call</span>
  <h2>A venda se perde no <span class="c">fechamento</span>.</h2>
  <div class="cmp">
    <div class="hd"><span>O que o vendedor fez</span><span>Fez</span><span>Não fez</span></div>
    <div class="row st" data-s="1"><div class="t">Mandou o link e acompanhou o pagamento na call<small>6 vendas em 8 calls</small></div><div class="k y"><span data-count="75">75</span>%</div><div class="k n">12%</div></div>
    <div class="row st" data-s="2"><div class="t">Pediu o fechamento com todas as letras</div><div class="k y"><span data-count="33">33</span>%</div><div class="k n">7%</div></div>
    <div class="row st" data-s="3"><div class="t">Fez a Calculadora com os números do lead e pediu o fechamento</div><div class="k y"><span data-count="40">40</span>%</div><div class="k n">14%</div></div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 10 · AS 60 PERDIDAS -->
<section class="slide" data-title="As 60 perdidas">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>Nas 60 que não <span class="c">venderam</span>.</h2>
  <div class="ncards c4">
    <div class="ncard st" data-s="1"><div class="n" data-count="39">39</div><div class="w">aceitaram a objeção sem tratar</div></div>
    <div class="ncard st" data-s="1"><div class="n" data-count="38">38</div><div class="w">acabaram sem o vendedor pedir a venda</div></div>
    <div class="ncard st" data-s="1"><div class="n" data-count="44">44</div><div class="w">acabaram sem próximo passo com data e hora</div></div>
    <div class="ncard g st pop" data-s="2"><div class="n">11</div><div class="w">o vendedor ofereceu a saída antes do lead</div></div>
  </div>
  <div class="saidas st" data-s="3">
    <span class="label">A saída, na voz do vendedor</span>
    <div class="sq">"Quando sentir necessidade, me chama."</div>
    <div class="sq">"Quer assistir a Imersão primeiro?"</div>
    <div class="sq">"Pra você o curso não faria sentido."</div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 11 · QUENTES PERDIDAS -->
<section class="slide" data-title="Quentes perdidas">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>As quentes que <span class="c">escaparam</span>.</h2>
  <p class="lead">Das 8 calls quentes que não venderam, <b>6 se perderam só na mecânica do fechamento</b>.</p>
  <div class="mech">
    <div class="mc st" data-s="1"><div class="top"><span class="label">A data do dinheiro</span><q>"Meu cartão vira dia 29."</q><q>"Só tenho dinheiro dia 20."</q></div><div class="fix"><b>Faltou</b>Gerar ali o boleto com vencimento na data que a pessoa deu, em vez de combinar de chamar depois.</div></div>
    <div class="mc st" data-s="2"><div class="top"><span class="label">O checkout</span><p>A lead pediu o boleto, e a call acabou em 4 minutos sem preço e sem link.</p></div><div class="fix"><b>Faltou</b>Mandar o link na hora e acompanhar até o pagamento aprovado.</div></div>
    <div class="mc st" data-s="3"><div class="top"><span class="label">O decisor ausente</span><p>Um cônjuge ou sócio que ninguém tinha perguntado apareceu na hora do link.</p></div><div class="fix"><b>Faltou</b>Perguntar no começo da call quem decide junto.</div></div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 12 · OBJEÇÕES -->
<section class="slide" data-title="Objeções">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>Objeções: o que <span class="c">funciona</span>.</h2>
  <div class="tab">
    <div class="hd"><span>Objeção</span><span>Calls</span><span>Vendas</span><span>O que fazer</span></div>
    <div class="row st" data-s="1"><div class="o">Sem caixa agora</div><div class="k">20</div><div class="k">4</div><div class="f">Fazer a conta: <b>uma diária a mais por mês paga a parcela</b>. Quase nunca foi feita, mesmo com a diária na mão.</div></div>
    <div class="row st" data-s="2"><div class="o">Outra pessoa decide</div><div class="k">12</div><div class="k">3</div><div class="f"><b>Perguntar no começo quem decide junto.</b> Foi perguntado em só 9 das 74 calls.</div></div>
    <div class="row st" data-s="3"><div class="o">Preço</div><div class="k">10</div><div class="k">4</div><div class="f"><b>Calculadora antes de qualquer desconto.</b> Em 8 delas, a resposta foi desconto.</div></div>
    <div class="row st" data-s="4"><div class="o">Vou pensar / manda por escrito</div><div class="k">9</div><div class="k z">0</div><div class="f"><b>"O que falta pra você decidir agora?"</b> Ninguém perguntou. "Manda no WhatsApp" é não.</div></div>
    <div class="row st" data-s="5"><div class="o">Esperar a Imersão</div><div class="k">8</div><div class="k">1</div><div class="f"><b>Não oferecer essa saída.</b> Em 3 calls, ela veio do próprio vendedor.</div></div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 13 · DESCONTO -->
<section class="slide dark" data-title="Desconto">
  <span class="pill">02 · Na call</span>
  <h2>Desconto: <span class="c">margem</span> vazando.</h2>
  <div class="desc">
    <div class="dbig st fromleft" data-s="1"><div class="big">9 <small>de 14</small></div><p>vendas saíram com desconto<small>Em várias, o lead já estava comprado e só perguntou se tinha mais.</small></p></div>
    <div class="dright">
      <div class="dq st" data-s="2">
        <div class="x">"Tá justo."<small>e ganhou bônus</small></div>
        <div class="x">"Já queria comprar."<small>e ganhou cupom</small></div>
        <div class="x">"Achei que fosse bem mais caro."<small>e ganhou desconto</small></div>
      </div>
      <div class="dline st" data-s="3">Nas calls perdidas, o desconto apareceu <b>20 vezes</b>, <b>9 delas antes de qualquer objeção</b>. Não salvou a venda.</div>
      <div class="fala st pop" data-s="4">Desconto <b>só depois da Calculadora</b>, e só contra uma objeção real.</div>
    </div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 14 · O QUE NÃO IMPORTOU -->
<section class="slide" data-title="O que não fez diferença">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>O que <span class="c">não</span> fez diferença.</h2>
  <div class="vs">
    <div class="vsc st fromleft" data-s="1">
      <h3><i></i>Diagnóstico longo</h3>
      <div class="vsl"><span>Perguntou "o que você já tentou?"</span><b><em>12%</em></b></div>
      <div class="vsl"><span>Não perguntou</span><b><em>25%</em></b></div>
      <div class="vsl"><span style="font-family:var(--body);font-weight:500;font-size:24px;color:var(--ink-2)">O que pesa é pegar a diária e a ocupação e usar na Calculadora e na hora da objeção.</span><b></b></div>
    </div>
    <div class="vsc st fromright" data-s="2">
      <h3><i></i>Duração e tempo de fala</h3>
      <div class="vsl"><span>Call mais longa</span><b>Não separa</b></div>
      <div class="vsl"><span>Vendedor falando menos</span><b>Não separa</b></div>
      <div class="vsl"><span style="font-family:var(--body);font-weight:500;font-size:24px;color:var(--ink-2)">Vendidas e perdidas tiveram o mesmo tamanho e o mesmo equilíbrio de fala. O que muda é o fim da call.</span><b></b></div>
    </div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 15 · MAX -->
<section class="slide" data-title="Raio-X do Max">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill">02 · Na call</span>
  <h2>O raio-X do Max é o ponto <span class="c">alto</span>.</h2>
  <p class="lead">O Max analisando ao vivo o anúncio do lead foi o momento mais forte das calls. Numa das vendas, foi o que fez a lead pedir o preço.</p>
  <div class="maxg">
    <div class="achados st" data-s="1">
      <div class="ach"><i>1</i>Título errado no anúncio</div>
      <div class="ach"><i>2</i>Réveillon com preço de dia de semana</div>
      <div class="ach"><i>3</i>Regra da casa que o Airbnb proíbe</div>
      <div class="ach"><i>4</i>Fotos fracas na capa</div>
    </div>
    <div class="flow">
      <div class="label st" data-s="2">O que faltou nas perdidas: transformar em reais</div>
      <div class="fl st" data-s="2"><i>1</i>O achado do Max</div>
      <div class="fl st" data-s="3"><i>2</i>Quantas diárias por mês ele custa</div>
      <div class="fl st" data-s="4"><i>3</i>Quantas diárias pagam a parcela</div>
      <div class="fl g st pop" data-s="5"><i>4</i>Pedir a venda</div>
    </div>
  </div>
  <div class="src">Base: 74 calls com transcrição completa</div>
</section>

<!-- 16 · TÉO -->
<section class="slide" data-title="O Téo agora qualifica">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill g">03 · O que já mudou</span>
  <h2>O Téo agora <span class="c">qualifica</span>.</h2>
  <div class="teo">
    <div class="tc g st" data-s="1"><span class="label">Antes de oferecer a call</span><p>Ele precisa saber a situação e a dor ou o objetivo, nas palavras do lead.</p><ul><li>No máximo 2 ou 3 perguntas</li><li>Um número, um "sim" ou um "quero saber" não contam</li></ul></div>
    <div class="tc no st" data-s="2"><span class="label">Não oferece call</span><ul><li>Pra quem responde com uma palavra</li><li>Pra quem veio por outra coisa</li><li>Pra aluno sem dor, ou que comprou há menos de 30 dias</li><li>Depois de duas esquivas</li></ul></div>
    <div class="tc st" data-s="3"><span class="label">A ficha do especialista</span><ul><li>Situação e número de imóveis</li><li>A dor, entre aspas, como o lead falou</li><li>Prazo ou momento</li><li>Quem decide junto</li><li>O produto pelo perfil</li></ul></div>
  </div>
  <div class="perfil st" data-s="4">
    <span class="label">Produto pelo perfil</span>
    <div class="pf">1 a 5 imóveis próprios<b>Anfitrião 5 Estrelas</b></div>
    <div class="pf">Gestão pra terceiros ou 6+ imóveis<b>Gigantes</b></div>
    <div class="pf">Aluno com dor de crescer<b>Black</b></div>
  </div>
</section>

<!-- 17 · FEEDBACK -->
<section class="slide" data-title="O feedback cobra o fechamento">
  <div class="mark">Canal do Anfitrião</div>
  <span class="pill g">03 · O que já mudou</span>
  <h2>O feedback cobra o <span class="c">fechamento</span>.</h2>
  <div class="check">
    <div class="ck st" data-s="1"><i>✓</i>Pediu a venda com todas as letras</div>
    <div class="ck st" data-s="1"><i>✓</i>Mandou o link e acompanhou até o pagamento</div>
    <div class="ck st" data-s="2"><i>✓</i><span>Resolveu a data do dinheiro na hora<small>Boleto com vencimento na data que o lead deu</small></span></div>
    <div class="ck st" data-s="2"><i>✓</i><span>"Vou pensar" virou "o que falta pra decidir agora?"</span></div>
    <div class="ck st" data-s="3"><i>✓</i>Desconto só depois da Calculadora e contra objeção real</div>
    <div class="ck st" data-s="3"><i>✓</i>Raio-X do Max transformado em reais por mês</div>
    <div class="ck st" data-s="4"><i>✓</i>Não ofereceu a saída</div>
    <div class="ck st" data-s="4"><i>✓</i>Perguntou cedo quem decide junto</div>
  </div>
  <div class="feedx st" data-s="5"><span class="pill">Em toda call</span>O bloco de fechamento vem sempre no feedback, com a frase do vendedor e a correção em cada item que faltou.</div>
</section>

<!-- 18 · REGRAS -->
<section class="slide dark" data-title="As 6 regras">
  <span class="pill">Resumo</span>
  <h2>As 6 regras da <span class="c">call</span>.</h2>
  <div class="facts">
    <div class="fact st" data-s="1"><i>1</i><span>Lead qualificado<small>Situação e dor antes de marcar</small></span></div>
    <div class="fact st" data-s="1"><i>2</i><span>Produto pelo perfil<small>Decidido antes da call</small></span></div>
    <div class="fact st" data-s="2"><i>3</i><span>Sempre pedir a venda<small>E fazer o checkout na call</small></span></div>
    <div class="fact st" data-s="2"><i>4</i><span>Desconto só depois da conta<small>E contra uma objeção real</small></span></div>
    <div class="fact st" data-s="3"><i>5</i><span>Raio-X do Max em reais por mês<small>Em toda call</small></span></div>
    <div class="fact st" data-s="3"><i>6</i><span>Nunca oferecer a saída<small>Quem desiste é o lead, nunca o vendedor</small></span></div>
  </div>
  <p class="metodo st" data-s="4">Como foi feito: 74 calls com transcrição completa, de 09/11 a 03/12, e as conversas de WhatsApp de 76 calls até o momento da marcação. Cada call foi lida por IA. A amostra é pequena: os números mostram associação, não causa comprovada.</p>
</section>

</div>
</div>
<div id="rot">Deite o celular para ver em tela cheia</div>
<script>
(function(){
  var deck=document.getElementById("deck"),stage=document.getElementById("stage");
  var slides=[].slice.call(deck.querySelectorAll(".slide"));
  var N=slides.length;
  var info=slides.map(function(s){var els=[].slice.call(s.querySelectorAll("[data-s]"));var mx=0;els.forEach(function(e){mx=Math.max(mx,+e.getAttribute("data-s"))});return{els:els,max:mx}});
  var cur=0,step=0;
  document.getElementById("ct").textContent=String(N).padStart(2,"0");
  var dots=document.getElementById("dots");slides.forEach(function(){dots.appendChild(document.createElement("span"))});
  function fit(){var W=window.innerWidth,H=window.innerHeight,sc=Math.min(W/1920,H/1080);deck.style.transform="translate("+((W-1920*sc)/2)+"px,"+((H-1080*sc)/2)+"px) scale("+sc+")"}
  window.addEventListener("resize",fit);
  function countUp(el){var to=+el.getAttribute("data-count");var t0=performance.now();(function f(n){var p=Math.min(1,(n-t0)/1100);var e=1-Math.pow(1-p,3);el.textContent=Math.round(to*e);if(p<1)requestAnimationFrame(f)})(t0)}
  function render(){
    slides.forEach(function(s,i){var was=s.classList.contains("active");s.classList.toggle("active",i===cur);s.classList.toggle("back",i<cur);
      if(i===cur&&!was){[].forEach.call(s.querySelectorAll("[data-count]"),function(el){if(!el.closest(".st"))countUp(el)})}});
    var s=slides[cur],inf=info[cur];
    inf.els.forEach(function(e){var on=+e.getAttribute("data-s")<=step;if(on&&!e.classList.contains("on")){[].forEach.call(e.querySelectorAll("[data-count]"),countUp);if(e.hasAttribute("data-count"))countUp(e)}e.classList.toggle("on",on)});
    deck.classList.toggle("darkslide",s.classList.contains("dark"));
    document.getElementById("cs").textContent=String(cur+1).padStart(2,"0");
    [].forEach.call(dots.children,function(d,i){d.classList.toggle("on",i===cur)});
    var total=0,done=0;info.forEach(function(x,i){total+=x.max+1;if(i<cur)done+=x.max+1});done+=step+1;
    document.getElementById("prog").style.width=(done/total*100)+"%";
    try{history.replaceState(null,"","#"+(cur+1)+"."+step)}catch(e){}
  }
  function next(){if(step<info[cur].max)step++;else if(cur<N-1){cur++;step=0}render()}
  function prev(){if(step>0)step--;else if(cur>0){cur--;step=info[cur].max}render()}
  function go(i,st){cur=Math.max(0,Math.min(N-1,i));step=Math.max(0,Math.min(info[cur].max,st||0));render()}
  document.addEventListener("keydown",function(e){var k=e.key;
    if(["ArrowRight","ArrowDown","PageDown"," ","Enter"].indexOf(k)>=0){e.preventDefault();next()}
    else if(["ArrowLeft","ArrowUp","PageUp","Backspace"].indexOf(k)>=0){e.preventDefault();prev()}
    else if(k==="Home")go(0,0);else if(k==="End")go(N-1,info[N-1].max);
    else if(k==="f"||k==="F"){if(!document.fullscreenElement){if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen()}else document.exitFullscreen()}});
  var tx=null,ty=null,moved=false;
  stage.addEventListener("touchstart",function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY;moved=false},{passive:true});
  stage.addEventListener("touchend",function(e){if(tx===null)return;var dx=e.changedTouches[0].clientX-tx,dy=e.changedTouches[0].clientY-ty;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)){moved=true;if(dx<0)next();else prev()}tx=null},{passive:true});
  stage.addEventListener("click",function(e){if(moved){moved=false;return}if(e.clientX<window.innerWidth*0.28)prev();else next()});
  setTimeout(function(){document.getElementById("hint").style.opacity=0},9000);
  var h=location.hash.replace("#","").split(".");
  fit();
  if(h[0]&&!isNaN(+h[0]))go(+h[0]-1,+(h[1]||0));else render();
})();
</script>
</body>
</html>
`;
