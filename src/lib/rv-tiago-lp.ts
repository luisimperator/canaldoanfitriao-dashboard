// Ordem do dia do Rômulo Visita com o Tiago Bueno Diniz (Host Gestão, #RV025),
// segunda 07/12/2026: link.canaldoanfitriao.com.br/internos/rv-tiago (template em src/lib/rv-ordem-lp.ts).
// Plano fechado pelo Fernando com o Tiago no grupo #RV025 (06/12 23h40, "Bora!!" do Tiago):
// 13h às ~15h gravação no escritório da Host em Alphaville; 15h segue pro studio da Consolação 297
// e faz o tour até ~17h (no máximo 17h30). Tempos de carro pela regra única (rvTempoCarro).

import { RV_DESLOC_HD_ROMULO, rvHoraMais, rvSomaMin, type Desloc, type OrdemDoDia } from "@/lib/rv-ordem-lp";

const IMG = "/lp/rv-tiago";
const AIRBNB_STUDIO = "https://www.airbnb.com.br/rooms/1828468212489935589";
// Destinos de carro (botões Google Maps/Waze/Uber). Endereços que o Tiago mandou no grupo em 03/12.
const ESCRITORIO = { endereco: "Av. Andrômeda, 885, Alphaville Empresarial, Barueri - SP, 06473-000" };
const STUDIO = { endereco: "Rua da Consolação, 297, Consolação, São Paulo - SP" };

// Trechos de carro (minutos OSRM). O texto dos cards não cita tempo: o número só sai do cardzinho.
const T_ALPHAVILLE: Desloc = { carro: { osrm: 31.0, via: "urbano" }, trajeto: "Casa do Rômulo → Alphaville", mapa: { src: `${IMG}/rota-alphaville.webp`, alt: "Rota de São Paulo até Alphaville", de: "São Paulo - SP", ate: ESCRITORIO.endereco } };
const T_CONSOLACAO: Desloc = { carro: { osrm: 33.1, via: "urbano" }, trajeto: "Alphaville → Consolação", mapa: { src: `${IMG}/rota-consolacao.webp`, alt: "Rota de Alphaville até a Consolação", de: ESCRITORIO.endereco, ate: STUDIO.endereco } };

// Linha do tempo: cada chegada = saída + tempo do trecho.
const H_SAIDA = "10h45";
const H_ENCONTRO = rvHoraMais(H_SAIDA, RV_DESLOC_HD_ROMULO, false);
const H_ESTRADA = rvSomaMin(H_ENCONTRO, 15); // passar o equipamento pro carro do Rômulo
const H_GRAVA1 = "13h00";
const H_SAIDA_STUDIO = "15h00";
const H_FIM = "17h30";

export const RV_TIAGO: OrdemDoDia = {
  expira: Date.parse("2026-12-14T00:00:00-03:00"),
  titulo: "Rômulo Visita · Tiago Bueno Diniz · Segunda, 07/12",
  descricao: "Ordem do dia da gravação do Rômulo Visita com o Tiago Bueno Diniz, da Host Gestão: escritório em Alphaville e studio na Consolação, segunda 07/12.",
  ogImg: `${IMG}/topo.webp`,
  hero: { src: `${IMG}/topo.webp`, alt: "Escritório da Host Gestão com vista para os prédios", pos: "50% 50%", w: 1440, h: 1080 },
  kicker: "Segunda, 07/12 · Host Gestão",
  nome: "Tiago Bueno Diniz",
  lead: "Tiago, que alegria gravar com você e com o seu sócio! A conversa começa no escritório da Host, em Alphaville, e depois a gente segue pro studio da Consolação pra ver na prática tudo o que vocês contaram.",
  quando: [["Quando", "Segunda, 07/12"], ["Gravação", "13h00 às ~17h30"], ["Onde", "Alphaville + Consolação"]],
  agendaNota: "Horários de carro estimados pra uma segunda-feira. Se o trânsito mudar alguma coisa, a gente avisa pelo grupo.",
  agenda: [
    { hora: H_SAIDA, titulo: "Saída da Heavy Drops", texto: "A equipe sai com câmeras, luz e áudio.", icone: "🎒", lugar: { nome: "Heavy Drops", busca: "Heavy Drops, Av. das Nações Unidas, 14401, Torre Tarumã, São Paulo - SP" } },
    { hora: H_ENCONTRO, titulo: "Encontro com o Rômulo", texto: "O time se junta ao Rômulo e segue no carro dele.", icone: "🤝", desloc: RV_DESLOC_HD_ROMULO },
    { hora: H_ESTRADA, titulo: "Rumo a Alphaville", texto: "Saída pela Marginal e pela Castello Branco.", icone: "🛣️" },
    { hora: rvHoraMais(H_ESTRADA, T_ALPHAVILLE), titulo: "Chegada no escritório", texto: "O prédio tem vaga de garagem. Montagem de câmeras e luz, e um café com o Tiago e o sócio.", icone: "🏢", desloc: T_ALPHAVILLE, destino: ESCRITORIO },
    { hora: H_GRAVA1, titulo: "Gravação 1 · Escritório da Host", texto: "O Rômulo conduz a conversa com o Tiago e o sócio: a história da Host, a equipe e como cada imóvel é preparado.", icone: "🎬", destaque: true, foto: { src: `${IMG}/escritorio-1.webp`, alt: "Escritório da Host Gestão" }, destino: ESCRITORIO },
    { hora: H_SAIDA_STUDIO, titulo: "Saída pra Consolação", texto: "Equipamento no carro e direto pro studio.", icone: "🚙" },
    { hora: rvHoraMais(H_SAIDA_STUDIO, T_CONSOLACAO), titulo: "Gravação 2 · Tour no studio da Consolação", texto: "O Rômulo conhece o studio com o Tiago e o tour mostra na prática a preparação que vocês contaram na conversa. O prédio não tem vaga: estacionamento por perto.", icone: "🎬", destaque: true, foto: { src: `${IMG}/studio-1.webp`, alt: "Sala do studio da Consolação" }, desloc: T_CONSOLACAO, destino: STUDIO },
    { hora: H_FIM, titulo: "Fim da gravação", texto: "Equipamento guardado e volta.", icone: "👋" },
  ],
  casas: [
    {
      id: "escritorio",
      rotulo: `Gravação 1 · ${H_GRAVA1}`,
      nome: "Escritório da Host em Alphaville",
      endereco: "Av. Andrômeda, 885",
      endSub: "Brascan Century Plaza · 30º andar · Alphaville Empresarial · Barueri · SP",
      fotos: [
        { src: `${IMG}/escritorio-1.webp`, alt: "Recepção e área de trabalho do escritório" },
        { src: `${IMG}/escritorio-2.webp`, alt: "Equipe trabalhando no escritório" },
        { src: `${IMG}/escritorio-3.webp`, alt: "Sala com vista panorâmica" },
      ],
      resumo: "A base da operação, de onde a equipe da Host cuida dos 61 imóveis. Aqui o Rômulo conversa com o Tiago e o sócio sobre a história da empresa.",
    },
    {
      id: "studio-consolacao",
      rotulo: "Gravação 2 · tour no studio",
      nome: "Studio na Consolação · perto da Praça Roosevelt",
      endereco: "Rua da Consolação, 297 · ap. 709",
      endSub: "Consolação · São Paulo · SP",
      link: AIRBNB_STUDIO,
      fotos: [
        { src: `${IMG}/studio-1.webp`, alt: "Sala com sofá e painel de TV" },
        { src: `${IMG}/studio-2.webp`, alt: "Quarto com cama de casal" },
        { src: `${IMG}/studio-3.webp`, alt: "Cozinha com bancada e home office" },
        { src: `${IMG}/studio-4.webp`, alt: "Varanda com vista para a cidade" },
        { src: `${IMG}/studio-5.webp`, alt: "Sala integrada com a varanda" },
      ],
      resumo: "Um dos studios novos da Host, que está abrindo o calendário agora. É onde a preparação do imóvel, da decoração à entrega, aparece na prática.",
    },
  ],
  fechoTitulo: "Até segunda, |Tiago!",
  fechoTexto: "Qualquer dúvida ou mudança, é só chamar no nosso grupo do WhatsApp. O Rômulo e o time estão animados pra conhecer a sua operação.",
  rodape: "Rômulo Visita · Tiago Bueno Diniz · Segunda, 07/12/2026 · Alphaville e São Paulo/SP",
};
