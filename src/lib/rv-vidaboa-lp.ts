// Ordem do dia do Rômulo Visita com a Ana Claudia e a Vick (Vidaboa Ubatuba Flats, #RV042),
// quarta 10/03/2027, 13h às 16h, em Ubatuba/SP (Praia do Lázaro):
// link.canaldoanfitriao.com.br/internos/rv-vidaboa (template em src/lib/rv-ordem-lp.ts).
// Estrada: OSRM São Paulo (Sé) → Praia do Lázaro: 206,6 min, 212 km, trânsito livre; pela regra única
// rvTempoCarro (estrada ×1,15 + pico SP + parada de 30 min) = ~4h45. Dá pra ir e voltar no dia saindo cedo.
// Endereço exato do prédio ainda a confirmar com elas (por isso sem botões de navegação).
// Fotos: anúncio público do Vidaboa no Airbnb (rooms/1054934939644803187, host "Ana & Vick" conferido).

import { RV_DESLOC_HD_ROMULO, rvHoraMais, rvSomaMin, type Desloc, type OrdemDoDia } from "@/lib/rv-ordem-lp";

const IMG = "/lp/rv-vidaboa";

// Trechos de carro (minutos OSRM). O texto dos cards não cita tempo: o número só sai do cardzinho.
const T_ESTRADA: Desloc = { carro: { osrm: 206.6, via: "estrada", picoSP: true }, trajeto: "Casa do Rômulo → Ubatuba" };
const T_VOLTA: Desloc = { carro: { osrm: 206.6, via: "estrada" }, trajeto: "Ubatuba → Casa do Rômulo" };
// Linha do tempo: cada chegada = saída + tempo do trecho.
const H_SAIDA = "06h00";
const H_ENCONTRO = rvHoraMais(H_SAIDA, RV_DESLOC_HD_ROMULO, false);
const H_ESTRADA = rvSomaMin(H_ENCONTRO, 15); // passar o equipamento pro carro do Rômulo
const H_CHEGADA = rvHoraMais(H_ESTRADA, T_ESTRADA);
const H_VOLTA = "16h15";

export const RV_VIDABOA: OrdemDoDia = {
  expira: Date.parse("2027-03-17T00:00:00-03:00"),
  titulo: "Rômulo Visita · Ana e Vick · Quarta, 10/03",
  descricao: "Ordem do dia da gravação do Rômulo Visita com a Ana Claudia e a Vick, do Vidaboa Ubatuba Flats, em Ubatuba, quarta 10/03.",
  ogImg: `${IMG}/topo.webp`,
  hero: { src: `${IMG}/topo.webp`, alt: "Fachada do Vidaboa Ubatuba Flats com o morro ao fundo, na Praia do Lázaro", pos: "50% 40%", w: 1440, h: 960 },
  kicker: "Quarta, 10/03 · Vidaboa Ubatuba Flats · Ubatuba",
  nome: "Ana e Vick",
  lead: "Ana e Vick, que alegria gravar com vocês no Vidaboa! Aqui está a ordem do dia, da saída de São Paulo até o fim da gravação.",
  quando: [["Quando", "Quarta, 10/03"], ["Gravação", "13h00 às 16h00"], ["Onde", "Praia do Lázaro · Ubatuba · SP"]],
  agendaNota: "Ubatuba fica a cerca de 210 km de São Paulo, então a equipe sai bem cedo e volta no mesmo dia. Horários de estrada estimados, já com trânsito e uma parada; o endereço exato do prédio a gente confirma com vocês pelo grupo.",
  agenda: [
    { hora: H_SAIDA, titulo: "Saída da Heavy Drops", texto: "A equipe sai de São Paulo com câmeras, luz e áudio.", icone: "🎒", lugar: { nome: "Heavy Drops", busca: "Heavy Drops, Av. das Nações Unidas, 14401, Torre Tarumã, São Paulo - SP" } },
    { hora: H_ENCONTRO, titulo: "Encontro com o Rômulo", texto: "Ainda em São Paulo, o time se junta ao Rômulo e segue no carro dele.", icone: "🤝", desloc: RV_DESLOC_HD_ROMULO },
    { hora: H_ESTRADA, titulo: "Pé na estrada", texto: "Rumo ao litoral norte pela Tamoios ou pela Oswaldo Cruz, com uma parada no caminho.", icone: "🛣️" },
    { hora: H_CHEGADA, titulo: "Chegada em Ubatuba", texto: "Almoço rápido perto da Praia do Lázaro antes de começar.", icone: "🍽️", desloc: T_ESTRADA },
    { hora: "12h30", titulo: "Chegada no Vidaboa", texto: "Montagem de câmeras e luz, e um café com a Ana e a Vick.", icone: "📍" },
    { hora: "13h00", titulo: "Gravação · Vidaboa Ubatuba Flats", texto: "O Rômulo conduz a conversa com a Ana e a Vick sobre a história da família, a virada da pousada pro Airbnb e a operação do prédio. Cerca de 3h.", icone: "🎬", destaque: true, foto: { src: `${IMG}/vidaboa-1.webp`, alt: "Fachada do Vidaboa Ubatuba Flats" } },
    { hora: "16h00", titulo: "Fim da gravação", texto: "Equipamento guardado.", icone: "👋" },
    { hora: H_VOLTA, titulo: "Volta pra São Paulo", texto: "Estrada de volta, com uma parada no caminho.", icone: "🏁" },
    { hora: rvHoraMais(H_VOLTA, T_VOLTA), titulo: "Chegada em São Paulo", texto: "Fim do dia.", icone: "🌙", desloc: T_VOLTA },
  ],
  casas: [
    {
      id: "vidaboa",
      rotulo: "Local da gravação",
      nome: "Vidaboa Ubatuba Flats",
      endereco: "Praia do Lázaro",
      endSub: "Ubatuba · SP · endereço exato a confirmar",
      link: "https://www.airbnb.com.br/rooms/1054934939644803187",
      fotos: [
        { src: `${IMG}/vidaboa-1.webp`, alt: "Fachada do prédio com o morro ao fundo" },
        { src: `${IMG}/vidaboa-2.webp`, alt: "Varanda com vista para a mata" },
        { src: `${IMG}/vidaboa-3.webp`, alt: "Corredor do 1º andar" },
        { src: `${IMG}/vidaboa-4.webp`, alt: "Quarto com ar-condicionado" },
        { src: `${IMG}/vidaboa-5.webp`, alt: "Cozinha do flat" },
      ],
      resumo: "Prédio próprio com 12 flats de 1 quarto, construído do zero no terreno onde a família morava, a poucos minutos do mar da Praia do Lázaro. A família tem também uma casa de 3 suítes com piscina; se ela entrar na gravação, a gente combina pelo grupo.",
    },
  ],
  fechoTitulo: "Até quarta, |Ana e Vick!",
  fechoTexto: "Qualquer dúvida ou mudança, é só chamar no nosso grupo do WhatsApp. O Rômulo e o time estão animados pra conhecer o Vidaboa.",
  rodape: "Rômulo Visita · Ana e Vick · Quarta, 10/03/2027",
};
