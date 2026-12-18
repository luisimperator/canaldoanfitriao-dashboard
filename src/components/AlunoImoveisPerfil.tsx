"use client";

// Imóveis no perfil do Airbnb, mês a mês (Fernando, 18/12): quantos anúncios
// ativos a página pública do anfitrião mostrava em cada medição mensal.

import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Ponto = { mes: string; qtd: number };

function rotuloMes(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
}

export function AlunoImoveisPerfil({ dados }: { dados: Ponto[] }) {
  const pts = dados.map((d) => ({ ...d, rotulo: rotuloMes(d.mes) }));
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={pts} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="rotulo" tick={{ fontSize: 11 }} minTickGap={16} />
        <YAxis tick={{ fontSize: 11 }} width={32} allowDecimals={false} />
        <Tooltip formatter={(v) => [`${v} ${Number(v) === 1 ? "anúncio" : "anúncios"}`, "No perfil"]} />
        <Bar dataKey="qtd" name="Anúncios" fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={48}>
          <LabelList dataKey="qtd" position="top" fontSize={11} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
