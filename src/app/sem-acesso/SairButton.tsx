"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export function SairButton() {
  const [saindo, setSaindo] = useState(false);
  async function sair() {
    setSaindo(true);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) await createBrowserClient(url, key).auth.signOut();
    window.location.href = "/login";
  }
  return (
    <button
      type="button"
      onClick={sair}
      disabled={saindo}
      className="rounded-lg bg-black px-5 py-2 text-sm font-medium text-white disabled:opacity-60 dark:bg-white dark:text-black"
    >
      {saindo ? "Saindo..." : "Sair"}
    </button>
  );
}
