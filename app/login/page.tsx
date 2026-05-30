"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function login() {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      alert("Email ou senha incorretos.");
      return;
    }

    router.push("/admin");
  }

  return (
    <main className="min-h-screen bg-black text-white flex items-center justify-center p-6">
      <div className="bg-zinc-950 border border-zinc-800 rounded-3xl p-8 w-full max-w-md">
        <h1 className="text-4xl font-black text-orange-500">
          After Burger
        </h1>

        <p className="text-zinc-400 mt-2">
          Login administrativo
        </p>

        <div className="mt-8 space-y-4">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            type="email"
            className="w-full bg-black border border-zinc-800 rounded-xl p-4 outline-none focus:border-orange-500"
          />

          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Senha"
            type="password"
            className="w-full bg-black border border-zinc-800 rounded-xl p-4 outline-none focus:border-orange-500"
          />

          <button
            onClick={login}
            className="w-full bg-orange-500 hover:bg-orange-600 transition text-black font-black rounded-xl p-4"
          >
            Entrar
          </button>
        </div>
      </div>
    </main>
  );
}