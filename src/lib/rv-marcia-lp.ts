// Ordem do dia do Rômulo Visita com a Marcia Taveira (#RV045), quarta 13/01/2027, 14h às 17h,
// em Águas de Lindóia/SP: link.canaldoanfitriao.com.br/internos/rv-marcia (template em src/lib/rv-ordem-lp.ts).
// O imóvel da gravação ainda não foi definido (como na rv-tiago/rv-natalia): o trecho até o local fica
// "a definir". Estrada estimada (OSRM São Paulo → Águas de Lindóia: 149,7 min, 154 km, trânsito livre),
// pela regra única rvTempoCarro. ~2h30 de trânsito livre: dá pra ir e voltar no mesmo dia.
// Foto: cabana domo que a própria Marcia mandou no grupo #RV045 (30/11). Sem anúncio do Airbnb conferido ainda.

import { RV_DESLOC_HD_ROMULO, rvHoraMais, rvSomaMin, type Desloc, type OrdemDoDia } from "@/lib/rv-ordem-lp";

const IMG = "/lp/rv-marcia";

// Trechos de carro (minutos OSRM). O texto dos cards não cita tempo: o número só sai do cardzinho.
const T_ESTRADA: Desloc = { carro: { osrm: 149.7, via: "estrada", picoSP: true }, trajeto: "Casa do Rômulo → Águas de Lindóia" };
const T_VOLTA: Desloc = { carro: { osrm: 149.7, via: "estrada", picoSP: true }, trajeto: "Águas de Lindóia → São Paulo" };
// Linha do tempo: cada chegada = saída + tempo do trecho.
const H_SAIDA = "07h30";
const H_ENCONTRO = rvHoraMais(H_SAIDA, RV_DESLOC_HD_ROMULO, false);
const H_ESTRADA = rvSomaMin(H_ENCONTRO, 15); // passar o equipamento pro carro do Rômulo
const H_VOLTA = "17h15";

export const RV_MARCIA: OrdemDoDia = {
  expira: Date.parse("2027-01-20T00:00:00-03:00"),
  titulo: "Rômulo Visita · Marcia Taveira · Quarta, 13/01",
  descricao: "Ordem do dia da gravação do Rômulo Visita com a Marcia Taveira, em Águas de Lindóia, quarta 13/01.",
  ogImg: `${IMG}/topo.webp`,
  hero: { src: `${IMG}/topo.webp`, alt: "Cabana domo geodésico com jardim e deck, em Águas de Lindóia", pos: "50% 50%", w: 1600, h: 894 },
  kicker: "Quarta, 13/01 · Águas de Lindóia",
  nome: "Marcia Taveira",
  lead: "Marcia, que alegria gravar com você! Aqui está a ordem do dia. O imóvel da gravação a gente fecha com você pelo grupo, e aí esta página ganha o endereço e o deslocamento em Águas de Lindóia.",
  quando: [["Quando", "Quarta, 13/01"], ["Gravação", "14h00 às 17h00"], ["Onde", "Águas de Lindóia · SP"]],
  agendaNota: "Águas de Lindóia fica a cerca de 155 km de São Paulo, então dá pra ir e voltar no mesmo dia. Horários de estrada estimados com trânsito; o imóvel da gravação ainda a definir.",
  agenda: [
    { hora: H_SAIDA, titulo: "Saída da Heavy Drops", texto: "A equipe sai de São Paulo com câmeras, luz e áudio.", icone: "🎒", lugar: { nome: "Heavy Drops", busca: "Heavy Drops, Av. das Nações Unidas, 14401, Torre Tarumã, São Paulo - SP" } },
    { hora: H_ENCONTRO, titulo: "Encontro com o Rômulo", texto: "Ainda em São Paulo, o time se junta ao Rômulo e segue no carro dele.", icone: "🤝", desloc: RV_DESLOC_HD_ROMULO },
    { hora: H_ESTRADA, titulo: "Pé na estrada", texto: "Rumo ao Circuito das Águas, com uma parada no caminho.", icone: "🛣️" },
    { hora: rvHoraMais(H_ESTRADA, T_ESTRADA), titulo: "Chegada em Águas de Lindóia", texto: "Almoço na cidade antes de começar. Lugar a definir.", icone: "🍽️", desloc: T_ESTRADA },
    { hora: "13h30", titulo: "Chegada no local", texto: "Montagem de câmeras e luz, e um café com a Marcia.", icone: "📍", desloc: { trajeto: "Centro → local da gravação" } },
    { hora: "14h00", titulo: "Gravação · Marcia Taveira", texto: "O Rômulo conduz a conversa com a Marcia sobre a história, a operação e os imóveis. Cerca de 3h.", icone: "🎬", destaque: true, foto: { src: `${IMG}/domo-1.webp`, alt: "Cabana domo geodésico em Águas de Lindóia" } },
    { hora: "17h00", titulo: "Fim da gravação", texto: "Equipamento guardado.", icone: "👋" },
    { hora: H_VOLTA, titulo: "Saída de volta", texto: "Estrada de volta pra São Paulo.", icone: "🚗" },
    { hora: rvHoraMais(H_VOLTA, T_VOLTA), titulo: "Chegada em São Paulo", texto: "Fim do dia.", icone: "🏁", desloc: T_VOLTA },
  ],
  casas: [
    {
      id: "operacao",
      rotulo: "A operação",
      nome: "Gestão em Águas de Lindóia",
      endereco: "Águas de Lindóia",
      endSub: "Circuito das Águas · SP · imóvel da gravação a definir",
      fotos: [],
      resumo: "A Marcia começou com um apartamento próprio e hoje cuida de 28 imóveis na região, entre apartamentos, casas de veraneio e chácaras. O imóvel da gravação a gente fecha com você pelo grupo.",
    },
    {
      id: "domo",
      rotulo: "Novidade da operação",
      nome: "Cabanas domo",
      endereco: "Águas de Lindóia",
      endSub: "Circuito das Águas · SP",
      fotos: [{ src: `${IMG}/domo-1.webp`, alt: "Cabana domo geodésico com jardim e deck" }],
      resumo: "Duas cabanas domo geodésico inaugurando em dezembro, em parceria com um casal de amigos.",
    },
  ],
  fechoTitulo: "Até quarta, |Marcia!",
  fechoTexto: "Qualquer dúvida ou mudança, é só chamar no nosso grupo do WhatsApp. O Rômulo e o time estão animados pra conhecer a sua operação.",
  rodape: "Rômulo Visita · Marcia Taveira · Quarta, 13/01/2027",
};
