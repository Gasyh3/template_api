"use client";

import { useEffect, useState } from "react";

// NEXT_PUBLIC_API_URL est INLINEE dans ce bundle au moment de `next build`
// (donc dans l'image Docker au moment du `docker build`, via --build-arg —
// voir apps/web/Dockerfile et README). Elle doit pointer vers une URL
// joignable DEPUIS LE NAVIGATEUR de l'utilisateur (jamais un nom de service
// docker interne comme "http://api:4000").
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

type Item = { id: string; label: string; createdAt: string };
type HealthStatus = "loading" | "ok" | "error";

export default function HomePage() {
  const [health, setHealth] = useState<HealthStatus>("loading");
  const [items, setItems] = useState<Item[]>([]);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  function loadItems() {
    fetch(`${API_URL}/api/items`)
      .then((res) => {
        if (!res.ok) throw new Error(`API a repondu ${res.status}`);
        // apps/api renvoie l'enveloppe paginee { data, meta } (factory CRUD
        // generique, voir README) : seul `data` est utilise ici.
        return res.json() as Promise<{ data: Item[] }>;
      })
      .then((body) => setItems(body.data))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Erreur inconnue"));
  }

  // Chargement initial : chaque appel setState a lieu dans un callback .then,
  // jamais de facon synchrone dans le corps de l'effet (voir la regle
  // react-hooks/set-state-in-effect qui evite les cascades de rendu).
  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((res) => setHealth(res.ok ? "ok" : "error"))
      .catch(() => setHealth("error"));
    loadItems();
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!label.trim()) return;
    const res = await fetch(`${API_URL}/api/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label }),
    });
    if (res.ok) {
      setLabel("");
      loadItems();
    }
  }

  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1.5rem" }}>
      <h1>Template DevOps — demo web ↔ api ↔ postgres</h1>
      <p style={{ color: "#555" }}>
        Cette page et l&apos;API associee sont des demos jetables destinees a prouver que la
        pipeline fonctionne de bout en bout. Remplace-les par ta vraie application (voir README,
        section &laquo;&nbsp;Pour un nouveau projet&nbsp;&raquo;).
      </p>

      <section
        style={{ margin: "2rem 0", padding: "1rem", border: "1px solid #ddd", borderRadius: 8 }}
      >
        <strong>Statut API ({API_URL}/health) :</strong>{" "}
        {health === "loading" && "verification en cours..."}
        {health === "ok" && <span style={{ color: "green" }}>connectee ✔</span>}
        {health === "error" && <span style={{ color: "crimson" }}>injoignable ✘</span>}
      </section>

      <section>
        <h2>Items (table Postgres, via Prisma)</h2>
        <form onSubmit={handleSubmit} style={{ display: "flex", gap: 8, marginBottom: "1rem" }}>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Nouvel item"
            style={{ flex: 1, padding: 8 }}
          />
          <button type="submit" style={{ padding: "8px 16px" }}>
            Ajouter
          </button>
        </form>
        {error && <p style={{ color: "crimson" }}>{error}</p>}
        <ul>
          {items.map((item) => (
            <li key={item.id}>{item.label}</li>
          ))}
          {items.length === 0 && !error && <li>Aucun item pour le moment.</li>}
        </ul>
      </section>
    </main>
  );
}
