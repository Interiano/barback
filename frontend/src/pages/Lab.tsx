import { useEffect, useRef, useState } from "react";
import { api } from "../auth";

// The drink card the bartender fills in (matches recommend_cocktail in backend/src/ai/app.py).
type Drink = {
  name: string;
  tagline: string;
  ingredients: { item: string; amount: string }[];
  method: string;
  glass: string;
  garnish: string;
  pairing?: string;
  why: string;
};

type Message = { role: "user" | "assistant"; text: string; drink?: Drink };

const MAX_MESSAGES = 12; // the backend accepts at most 12
const MAX_GUEST_CHARS = 500;
const MAX_BARTENDER_CHARS = 3000;

const STARTERS = [
  "I'm having steak for dinner",
  "Something bright and refreshing",
  "Feature something we're overstocked on",
];

// Bedrock remembers nothing between calls, so every request re-sends the conversation.
// A drink card is turned back into words so the bartender remembers what he served.
function toHistory(messages: Message[]) {
  const history = messages.map((m) => {
    let text = m.text;
    if (m.drink) {
      const list = m.drink.ingredients.map((i) => `${i.amount} ${i.item}`).join(", ");
      text = `${text}\n\n[Recommended: ${m.drink.name}. ${list}. ${m.drink.method}]`.trim();
    }
    const limit = m.role === "user" ? MAX_GUEST_CHARS : MAX_BARTENDER_CHARS;
    return { role: m.role, text: text.slice(0, limit) };
  });
  // Keep the newest 11 so the list still starts with the guest and ends with the guest.
  return history.length > MAX_MESSAGES ? history.slice(-(MAX_MESSAGES - 1)) : history;
}

function DrinkCard({ drink }: { drink: Drink }) {
  return (
    <div className="drink-card">
      <h3>{drink.name}</h3>
      <p className="drink-tagline">{drink.tagline}</p>
      <ul className="drink-ingredients">
        {drink.ingredients.map((i) => (
          <li key={i.item}>
            <span className="drink-amount">{i.amount}</span> {i.item}
          </li>
        ))}
      </ul>
      <p><strong>Method:</strong> {drink.method}</p>
      <p><strong>Glass:</strong> {drink.glass} · <strong>Garnish:</strong> {drink.garnish}</p>
      {drink.pairing && <p><strong>Pairing:</strong> {drink.pairing}</p>}
      <p className="muted">{drink.why}</p>
    </div>
  );
}

function Lab() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  // Scroll to the newest message.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;
    const next: Message[] = [...messages, { role: "user", text: clean }];
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);
    try {
      const r = await api("/ai/lab", { method: "POST", body: JSON.stringify({ messages: toHistory(next) }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.error ?? `Something went wrong (${r.status})`);
      setMessages([...next, { role: "assistant", text: body.text ?? "", drink: body.drink }]);
    } catch (e) {
      // Take the guest's message back out so the conversation still alternates, and refill the box.
      setMessages(messages);
      setInput(clean);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="lab">
      <div className="lab-header">
        <img src="/avatar.png" alt="" className="avatar small" />
        <div>
          <h1>Cocktail Lab</h1>
          <p className="muted small-text">Built only from tonight's shelf and house basics.</p>
        </div>
        {messages.length > 0 && (
          <button className="btn small" onClick={() => { setMessages([]); setError(""); }} disabled={busy}>
            New guest
          </button>
        )}
      </div>

      <div className="chat">
        <div className="bubble assistant">
          Good evening. What brings you in tonight? If you're dining, tell me what's on the plate and I'll
          find something to suit it.
        </div>

        {messages.length === 0 && (
          <div className="chips">
            {STARTERS.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.text && <p>{m.text}</p>}
            {m.drink && <DrinkCard drink={m.drink} />}
          </div>
        ))}

        {busy && <div className="bubble assistant muted">Mixing an answer…</div>}
        <div ref={endRef} />
      </div>

      {error && <p className="error">{error}</p>}

      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <input
          aria-label="Message the bartender"
          className="field"
          placeholder="Tell the bartender what you'd like"
          maxLength={MAX_GUEST_CHARS}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
        />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}

export default Lab;
