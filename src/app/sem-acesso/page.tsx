import { SairButton } from "./SairButton";

// Tela de quem tem login no Supabase mas nenhuma aba do painel (ver proxy.ts).
// Não lê dado nenhum: só avisa e oferece sair.
export const dynamic = "force-dynamic";

export default function SemAcessoPage() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border border-black/10 p-8 text-center dark:border-white/10">
      <h1 className="text-xl font-semibold">Sem acesso ao painel</h1>
      <p className="mt-3 text-sm opacity-70">
        Seu login não tem nenhuma área liberada neste painel. Se precisar de acesso, fale com a administração do Canal do Anfitrião.
      </p>
      <div className="mt-6">
        <SairButton />
      </div>
    </div>
  );
}
