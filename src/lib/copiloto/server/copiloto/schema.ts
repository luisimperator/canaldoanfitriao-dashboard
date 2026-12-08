/** JSON Schema do card (structured outputs da Anthropic / responseSchema do Gemini). */
export const CARD_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "etapa_atual",
    "proxima_pergunta",
    "por_que",
    "falta_pegar",
    "cuidado",
    "cumpridos_agora",
    "solucao_antes_da_dor",
    "resumo",
    "prova",
  ],
  properties: {
    etapa_atual: {
      type: "object",
      additionalProperties: false,
      required: ["id", "nome"],
      properties: { id: { type: "string" }, nome: { type: "string" } },
    },
    proxima_pergunta: { type: "string" },
    por_que: { type: "string" },
    falta_pegar: { type: "array", items: { type: "string" } },
    cuidado: {
      type: "object",
      additionalProperties: false,
      required: ["sinal", "tecnica"],
      properties: { sinal: { type: "string" }, tecnica: { type: "string" } },
    },
    cumpridos_agora: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "evidencia"],
        properties: { id: { type: "string" }, evidencia: { type: "string" } },
      },
    },
    solucao_antes_da_dor: { type: "boolean" },
    resumo: { type: "string" },
    // id = um id da biblioteca de provas, ou "" se nenhum caso casa com o lead.
    // O link e o nome NÃO vêm do modelo: o servidor completa a partir da biblioteca.
    prova: {
      type: "object",
      additionalProperties: false,
      required: ["id", "frase"],
      properties: { id: { type: "string" }, frase: { type: "string" } },
    },
  },
} as const;
