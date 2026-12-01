// Ordem do dia do Rômulo Visita com a Natália Rocha e a Karine (Búzios Hosting, #RV035),
// sexta 19/02/2027, 14h às 17h, em Armação dos Búzios/RJ:
// link.canaldoanfitriao.com.br/internos/rv-natalia (template em src/lib/rv-ordem-lp.ts).
// Os imóveis/locais da gravação ainda não foram definidos (como na rv-tiago): o trecho até o local fica
// "a definir". Estrada estimada até Búzios (OSRM São Paulo → Shopping Talhamar: 483 min, 586 km, trânsito
// livre), pela regra única rvTempoCarro. Pela distância, a sugestão é viajar na véspera (quinta 18/02);
// hospedagem e horário da volta a definir. Fotos: anúncios públicos da Búzios Hosting no Airbnb (BZ08 e BZ19).

import { RV_DESLOC_HD_ROMULO, rvHoraMais, rvSomaMin, type Desloc, type OrdemDoDia } from "@/lib/rv-ordem-lp";

const IMG = "/lp/rv-natalia";

// Trechos de carro (minutos OSRM). O texto dos cards não cita tempo: o número só sai do cardzinho.
const T_ESTRADA: Desloc = { carro: { osrm: 483.1, via: "estrada", picoSP: true }, trajeto: "Casa do Rômulo → Búzios" };
const T_VOLTA: Desloc = { carro: { osrm: 483.1, via: "estrada" }, trajeto: "Búzios → Casa do Rômulo" };
// Linha do tempo da véspera: cada chegada = saída + tempo do trecho.
const H_SAIDA = "07h30";
const H_ENCONTRO = rvHoraMais(H_SAIDA, RV_DESLOC_HD_ROMULO, false);
const H_ESTRADA = rvSomaMin(H_ENCONTRO, 15); // passar o equipamento pro carro do Rômulo

export const RV_NATALIA: OrdemDoDia = {
  expira: Date.parse("2027-02-26T00:00:00-03:00"),
  titulo: "Rômulo Visita · Natália Rocha e Karine · Sexta, 19/02",
  descricao: "Ordem do dia da gravação do Rômulo Visita com a Natália Rocha e a Karine, da Búzios Hosting, em Búzios, sexta 19/02.",
  ogImg: `${IMG}/topo.webp`,
  hero: { src: `${IMG}/topo.webp`, alt: "Vista aérea de Geribá, em Búzios, com o mar ao fundo", pos: "50% 45%", w: 1440, h: 958 },
  kicker: "Sexta, 19/02 · Búzios Hosting · Búzios",
  nome: "Natália Rocha e Karine",
  lead: "Natália e Karine, que alegria gravar com vocês! Aqui está a ordem do dia. Os imóveis da gravação a gente fecha com vocês pelo grupo, e aí esta página ganha os horários de deslocamento em Búzios.",
  quando: [["Quando", "Sexta, 19/02"], ["Gravação", "14h00 às 17h00"], ["Onde", "Búzios · RJ"]],
  agendaNota: "São cerca de 590 km de São Paulo até Búzios, então o natural é a equipe viajar na véspera e gravar descansada na sexta. Horários de estrada estimados; hospedagem, local da gravação e horário da volta ainda a definir.",
  agenda: [
    { hora: "Qui 18/02", titulo: "Véspera: viagem pra Búzios", texto: "Sugestão pela distância: a equipe e o Rômulo pegam a estrada na quinta.", icone: "📅" },
    { hora: H_SAIDA, titulo: "Saída da Heavy Drops", texto: "A equipe sai de São Paulo com câmeras, luz e áudio.", icone: "🎒", lugar: { nome: "Heavy Drops", busca: "Heavy Drops, Av. das Nações Unidas, 14401, Torre Tarumã, São Paulo - SP" } },
    { hora: H_ENCONTRO, titulo: "Encontro com o Rômulo", texto: "Ainda em São Paulo, o time se junta ao Rômulo e segue no carro dele.", icone: "🤝", desloc: RV_DESLOC_HD_ROMULO },
    { hora: H_ESTRADA, titulo: "Pé na estrada", texto: "Dutra até o Rio e depois a Região dos Lagos, com uma parada no caminho.", icone: "🛣️" },
    { hora: rvHoraMais(H_ESTRADA, T_ESTRADA), titulo: "Chegada em Búzios", texto: "Noite em Búzios. Hospedagem a definir.", icone: "🌙", desloc: T_ESTRADA },
    { hora: "Sex 19/02", titulo: "Dia da gravação", texto: "Manhã livre e almoço em Búzios antes de começar.", icone: "☀️" },
    { hora: "13h30", titulo: "Chegada no local", texto: "Montagem de câmeras e luz, e um café com a Natália e a Karine.", icone: "📍", desloc: { trajeto: "Hospedagem → local da gravação" } },
    { hora: "14h00", titulo: "Gravação · Búzios Hosting", texto: "O Rômulo conduz a conversa com a Natália e a Karine sobre a história, a operação e as casas. Cerca de 3h.", icone: "🎬", destaque: true, foto: { src: `${IMG}/bz08-1.webp`, alt: "Casa da Búzios Hosting com piscina, em Geribá" } },
    { hora: "17h00", titulo: "Fim da gravação", texto: "Equipamento guardado.", icone: "👋" },
    { hora: "A definir", titulo: "Volta pra São Paulo", texto: "Sexta à noite ou sábado: a gente fecha com o time.", icone: "🏁", desloc: T_VOLTA },
  ],
  casas: [
    {
      id: "loja",
      rotulo: "Base da operação em Búzios",
      nome: "Loja da Búzios Hosting",
      endereco: "Av. José Bento Ribeiro Dantas, 1000, loja 7",
      endSub: "Shopping Talhamar · Manguinhos · Búzios · RJ",
      fotos: [],
      resumo: "A loja perto do Porto da Barra, de onde a equipe cuida de cerca de 120 casas de proprietários, de médio e alto padrão, a maioria no centro, a poucos minutos da Rua das Pedras. O local da gravação a gente fecha com vocês pelo grupo.",
    },
    {
      id: "bz08",
      rotulo: "Uma das casas da operação",
      nome: "BZ08 · Geribá, com área gourmet",
      endereco: "Geribá",
      endSub: "Búzios · RJ · casa da gravação a definir",
      link: "https://www.airbnb.com.br/rooms/49792663",
      fotos: [
        { src: `${IMG}/bz08-1.webp`, alt: "Piscina e área externa da casa" },
        { src: `${IMG}/bz08-2.webp`, alt: "Fachada das casas do condomínio" },
        { src: `${IMG}/bz08-3.webp`, alt: "Entrada da casa com jardim" },
        { src: `${IMG}/bz08-4.webp`, alt: "Terraço com vista ao pôr do sol" },
        { src: `${IMG}/bz08-5.webp`, alt: "Sala integrada com a cozinha" },
      ],
      resumo: "Casa a cerca de 300 m da praia de Geribá, com piscina e área gourmet.",
    },
    {
      id: "bz19",
      rotulo: "Uma das casas da operação",
      nome: "BZ19 · perto da Praia da Ferradura",
      endereco: "Ferradura",
      endSub: "Búzios · RJ · casa da gravação a definir",
      link: "https://www.airbnb.com.br/rooms/802332363391274749",
      fotos: [
        { src: `${IMG}/bz19-1.webp`, alt: "Deck com redes e vista para o verde" },
        { src: `${IMG}/bz19-2.webp`, alt: "Piscina e fachada da casa" },
        { src: `${IMG}/bz19-3.webp`, alt: "Varanda coberta com redes" },
        { src: `${IMG}/bz19-4.webp`, alt: "Varanda dos quartos" },
        { src: `${IMG}/bz19-5.webp`, alt: "Deck com rede e piscina ao fundo" },
      ],
      resumo: "Casa independente a cerca de 200 m da Praia da Ferradura, com piscina e varandas.",
    },
  ],
  fechoTitulo: "Até sexta, |Natália e Karine!",
  fechoTexto: "Qualquer dúvida ou mudança, é só chamar no nosso grupo do WhatsApp. O Rômulo e o time estão animados pra conhecer a operação de vocês.",
  rodape: "Rômulo Visita · Natália Rocha e Karine · Sexta, 19/02/2027",
};
