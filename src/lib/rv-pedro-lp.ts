// Ordem do dia do Rômulo Visita com o Pedro Siqueira (Intelecto Stays, #RV028),
// quarta 16/12/2026, em Poços de Caldas/MG:
// link.canaldoanfitriao.com.br/internos/rv-pedro (template em src/lib/rv-ordem-lp.ts).
// Roteiro (Gusta 15/12 23h24): sede só 30 min (14h-14h30) > Urban 300 (unidade 367) > Casa Santa Rosália;
// Motel e lavanderia saíram. Gravação 14h e saída de volta até 17h (Gusta ao Pedro, 15/12 20h50:
// "não devemos passar de 17h"; o Pedro tem compromisso às 18h). Tempos de carro pela regra única (rvTempoCarro).

import { RV_DESLOC_HD_ROMULO, rvHoraMais, rvSomaMin, type Desloc, type OrdemDoDia } from "@/lib/rv-ordem-lp";

const IMG = "/lp/rv-pedro";
const AIRBNB_URBAN = "https://www.airbnb.com.br/h/urban367";
const AIRBNB_CASA = "https://www.airbnb.com.br/h/casasantarosalia";
// Destinos de carro (botões Google Maps/Waze/Uber). Coordenadas do geocoder ArcGIS (conferidas com o OSM).
const SEDE = { endereco: "Rua Sapucaí, 185 - São Benedito, Poços de Caldas - MG", lat: -21.791864, lng: -46.5600206 };
const URBAN = { endereco: "Rua Capitão Afonso Junqueira, 300 - Centro, Poços de Caldas - MG", lat: -21.794138, lng: -46.568433 };
const CASA = { endereco: "Rua Gabrielina Loyola Junqueira, 275 - Santa Rosália, Poços de Caldas - MG", lat: -21.78555, lng: -46.543782 };

// Trechos de carro (minutos OSRM). O texto dos cards não cita tempo: o número só sai do cardzinho.
const T_ESTRADA: Desloc = { carro: { osrm: 203.1, via: "estrada", picoSP: true }, trajeto: "Casa do Rômulo → Poços de Caldas", mapa: { src: `${IMG}/rota-estrada.webp`, alt: "Rota de São Paulo até Poços de Caldas", de: "São Paulo - SP", ate: "Poços de Caldas - MG" } };
const T_URBAN: Desloc = { carro: { osrm: 3.7, via: "urbano" }, trajeto: "Sede → Urban 300", mapa: { src: `${IMG}/rota-urban.webp`, alt: "Rota da sede até o Urban 300", de: SEDE.endereco, ate: URBAN.endereco } };
const T_CASA: Desloc = { carro: { osrm: 6.0, via: "urbano" }, trajeto: "Urban 300 → Santa Rosália", mapa: { src: `${IMG}/rota-casa.webp`, alt: "Rota do Urban 300 até a Casa Santa Rosália", de: URBAN.endereco, ate: CASA.endereco } };
// Volta: OSRM 208,4 min da Casa Santa Rosália até a casa do Rômulo (mapinha chega em "São Paulo - SP").
const T_VOLTA: Desloc = { carro: { osrm: 208.4, via: "estrada" }, trajeto: "Santa Rosália → Casa do Rômulo", mapa: { src: `${IMG}/rota-volta.webp`, alt: "Rota de Poços de Caldas de volta pra São Paulo", de: CASA.endereco, ate: "São Paulo - SP" } };

// Linha do tempo: cada chegada = saída + tempo do trecho.
const H_SAIDA = "07h30";
const H_ENCONTRO = rvHoraMais(H_SAIDA, RV_DESLOC_HD_ROMULO, false);
const H_ESTRADA = rvSomaMin(H_ENCONTRO, 15); // passar o equipamento pro carro do Rômulo
const H_GRAVA = "14h00";
const H_SAI_SEDE = "14h30"; // sede só 30 min (Gusta 15/12 23h24)
const H_GRAVA_URBAN = rvSomaMin(H_SAI_SEDE, 10, true); // ~5 min de carro + subir o equipamento = ~14h40
const H_SAI_URBAN = "15h40";
const H_VOLTA = "17h00";

export const RV_PEDRO: OrdemDoDia = {
  expira: Date.parse("2026-12-23T00:00:00-03:00"),
  titulo: "Rômulo Visita · Pedro Siqueira · Quarta, 16/12",
  descricao: "Ordem do dia da gravação do Rômulo Visita com o Pedro Siqueira, da Intelecto Stays, em Poços de Caldas, quarta 16/12: sede, Urban 300 e Casa Santa Rosália.",
  ogImg: `${IMG}/topo.webp`,
  hero: { src: `${IMG}/topo.webp`, alt: "Piscina coberta do Urban 300, com vista para Poços de Caldas", pos: "50% 50%", w: 1200, h: 900 },
  kicker: "Quarta, 16/12 · Intelecto Stays",
  nome: "Pedro Siqueira",
  lead: "Pedro, que alegria gravar com você! A conversa começa na sede da Intelecto Stays e depois a gente roda a cidade: o Urban 300 e a Casa Santa Rosália. Tudo termina até as 17h.",
  quando: [["Quando", "Quarta, 16/12"], ["Gravação", "14h00 às 17h00"], ["Onde", "Poços de Caldas"]],
  agendaNota: "Horários de estrada estimados pra uma quarta-feira, e os horários entre os imóveis são aproximados. A saída de volta fica até as 17h. Se o trânsito mudar alguma coisa, a gente avisa pelo grupo.",
  agenda: [
    { hora: H_SAIDA, titulo: "Saída da Heavy Drops", texto: "A equipe sai de São Paulo com câmeras, luz e áudio.", icone: "🎒", lugar: { nome: "Heavy Drops", busca: "Heavy Drops, Av. das Nações Unidas, 14401, Torre Tarumã, São Paulo - SP" } },
    { hora: H_ENCONTRO, titulo: "Encontro com o Rômulo", texto: "Ainda em São Paulo, o time se junta ao Rômulo e segue no carro dele.", icone: "🤝", desloc: RV_DESLOC_HD_ROMULO },
    { hora: H_ESTRADA, titulo: "Pé na estrada", texto: "Bandeirantes e as rodovias do interior até o sul de Minas, com uma parada no caminho.", icone: "🛣️" },
    { hora: rvHoraMais(H_ESTRADA, T_ESTRADA), titulo: "Chegada e almoço em Poços de Caldas", texto: "Tempo pra comer antes de começar.", icone: "🍽️", desloc: T_ESTRADA },
    { hora: "13h30", titulo: "Chegada na sede", texto: "Montagem de câmeras e luz, e um café com o Pedro.", icone: "🏢", desloc: { trajeto: "Almoço → Sede" }, destino: SEDE },
    { hora: H_GRAVA, titulo: "Gravação 1 · Sede da Intelecto Stays", texto: "O Rômulo conduz a conversa com o Pedro sobre a história, a operação e a equipe.", icone: "🎬", destaque: true, destino: SEDE, lugar: { nome: "Intelecto Stays", busca: "Intelecto Stays, " + SEDE.endereco } },
    { hora: H_SAI_SEDE, titulo: "Saída pro Urban 300", texto: "Equipamento no carro e direto pro prédio.", icone: "🚙" },
    { hora: H_GRAVA_URBAN, titulo: "Gravação 2 · Urban 300, unidade 367", texto: "Tour no apartamento de 2 quartos com suíte, montado pela Intelecto com home staging pra temporada.", icone: "🎬", destaque: true, foto: { src: `${IMG}/urban-2.webp`, alt: "Sala com cozinha do Urban 300" }, desloc: T_URBAN, destino: URBAN },
    { hora: H_SAI_URBAN, titulo: "Saída pra Santa Rosália", texto: "Equipamento no carro e direto pra casa.", icone: "🚙" },
    { hora: rvHoraMais(H_SAI_URBAN, T_CASA), titulo: "Gravação 3 · Casa Santa Rosália", texto: "A frente dos imóveis maiores, avulsos.", icone: "🎬", destaque: true, foto: { src: `${IMG}/casa-1.webp`, alt: "Sala da Casa Santa Rosália" }, desloc: T_CASA, destino: CASA },
    { hora: H_VOLTA, titulo: "Saída de volta", texto: "Equipamento guardado e, da Casa Santa Rosália, estrada de volta pra São Paulo.", icone: "👋" },
    { hora: rvHoraMais(H_VOLTA, T_VOLTA), titulo: "Chegada na casa do Rômulo", texto: "Fim do dia.", icone: "🌙", desloc: T_VOLTA },
  ],
  casas: [
    {
      id: "sede",
      rotulo: `Gravação 1 · ${H_GRAVA}`,
      nome: "Sede da Intelecto Stays",
      endereco: "Rua Sapucaí, 185",
      endSub: "São Benedito · Poços de Caldas · MG",
      fotos: [],
      resumo: "A base da operação, de onde a equipe cuida de quase 150 imóveis na cidade. Aqui o Rômulo conversa com o Pedro sobre a história da Intelecto.",
    },
    {
      id: "urban-367",
      rotulo: "Gravação 2 · Urban 300",
      nome: "Urban 300 · unidade 367, 2 quartos com suíte",
      endereco: "Rua Capitão Afonso Junqueira, 300",
      endSub: "Centro · Poços de Caldas · MG",
      link: AIRBNB_URBAN,
      fotos: [
        { src: `${IMG}/urban-1.webp`, alt: "Sala com mesa de jantar e sofá" },
        { src: `${IMG}/urban-2.webp`, alt: "Sala integrada com a cozinha e a varanda" },
        { src: `${IMG}/urban-3.webp`, alt: "Quarto com cama de casal" },
        { src: `${IMG}/urban-4.webp`, alt: "Piscina coberta com vista para a cidade" },
        { src: `${IMG}/urban-5.webp`, alt: "Academia do prédio" },
      ],
      resumo: "Prédio novo com umas 20 unidades montadas pela Intelecto pros proprietários, entre studios e apartamentos de 2 quartos, com home staging pensado pra temporada.",
    },
    {
      id: "casa-santa-rosalia",
      rotulo: "Gravação 3 · Casa Santa Rosália",
      nome: "Casa Santa Rosália",
      endereco: "Rua Gabrielina Loyola Junqueira, 275",
      endSub: "Santa Rosália · Poços de Caldas · MG",
      link: AIRBNB_CASA,
      fotos: [
        { src: `${IMG}/casa-1.webp`, alt: "Sala ampla com sofás" },
        { src: `${IMG}/casa-2.webp`, alt: "Terraço com mesa e ombrelone" },
        { src: `${IMG}/casa-3.webp`, alt: "Cozinha e sala de jantar integradas" },
        { src: `${IMG}/casa-4.webp`, alt: "Quarto com cama de casal" },
        { src: `${IMG}/casa-5.webp`, alt: "Cozinha planejada" },
      ],
      resumo: "A outra frente da Intelecto: os imóveis maiores, avulsos. Uma casa grande que o proprietário também usa bastante.",
    },
  ],
  fechoTitulo: "Até quarta, |Pedro!",
  fechoTexto: "Qualquer dúvida ou mudança, é só chamar no nosso grupo do WhatsApp. O Rômulo e o time estão animados pra conhecer a sua operação.",
  rodape: "Rômulo Visita · Pedro Siqueira · Quarta, 16/12/2026 · Poços de Caldas/MG",
};
