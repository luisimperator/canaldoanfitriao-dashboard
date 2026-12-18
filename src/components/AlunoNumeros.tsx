"use client";

// Números do mês de um aluno (o que ele contou pro Max): faturamento em
// barras, ocupação e diária em linha. Um gráfico por número, mesma escala de
// meses, pra não misturar R$ com %.

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Ponto = { mes: string; faturamento: number | null; ocupacao: number | null; diaria: number | null };

const brl = (v: unknown) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

function rotuloMes(m: string): string {
  const [y, mm] = m.split("-").map(Number);
  return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-ink-2">{titulo}</div>
      {children}
    </div>
  );
}

export function AlunoNumeros({ dados }: { dados: Ponto[] }) {
  const pts = dados.map((d) => ({ ...d, rotulo: rotuloMes(d.mes) }));
  const tem = (k: keyof Ponto) => pts.some((p) => p[k] != null);
  const eixo = { tick: { fontSize: 11 }, minTickGap: 16 } as const;
  return (
    <div className="space-y-5">
      {tem("faturamento") && (
        <Bloco titulo="Faturamento do mês">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="rotulo" {...eixo} />
              <YAxis tick={{ fontSize: 11 }} width={56} tickFormatter={(v) => `${Math.round(Number(v) / 1000)} mil`} />
              <Tooltip formatter={(v) => brl(v)} />
              <Bar dataKey="faturamento" name="Faturamento" fill="#e11d48" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Bloco>
      )}
      {tem("ocupacao") && (
        <Bloco titulo="Ocupação (%)">
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="rotulo" {...eixo} />
              <YAxis tick={{ fontSize: 11 }} width={56} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
              <Tooltip formatter={(v) => `${Number(v).toLocaleString("pt-BR")}%`} />
              <Line type="monotone" dataKey="ocupacao" name="Ocupação" stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </Bloco>
      )}
      {tem("diaria") && (
        <Bloco titulo="Diária média">
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
              <XAxis dataKey="rotulo" {...eixo} />
              <YAxis tick={{ fontSize: 11 }} width={56} tickFormatter={(v) => `R$${Number(v).toLocaleString("pt-BR")}`} />
              <Tooltip formatter={(v) => brl(v)} />
              <Line type="monotone" dataKey="diaria" name="Diária" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </Bloco>
      )}
    </div>
  );
}
