import React, { useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { Bot, Send, Sparkles, ShieldCheck, LoaderCircle } from "lucide-react";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL || "https://yreldfrbqpocgymszoif.supabase.co",
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_0qJDK0msGuUqBIeM-b7x1Q_WSR3ZtFX",
  { auth: { persistSession: true, autoRefreshToken: true } }
);

const starterPrompts = [
  "Explain how ORBIT's double-entry ledger works.",
  "What is the difference between an internal balance and settled money?",
  "Help me understand the ORBIT transfer process."
];

export default function OrbitAI() {
  const [messages, setMessages] = useState([{
    role: "assistant",
    text: "Welcome to ORBIT AI. I can explain financial workflows, help interpret ORBIT features, and prepare draft instructions. I cannot move money, approve transactions, or change balances."
  }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remaining = useMemo(() => 4000 - draft.length, [draft]);

  async function sendMessage(value = draft) {
    const message = value.trim();
    if (!message || busy || message.length > 4000) return;
    setDraft("");
    setError("");
    setMessages(current => [...current, { role: "user", text: message }]);
    setBusy(true);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("orbit-ai-assistant", {
        body: { message }
      });
      if (invokeError) throw invokeError;
      if (!data?.answer) {
        const missingKey = data?.error === "ai_provider_not_configured";
        throw new Error(missingKey
          ? "ORBIT AI is deployed, but the owner must add the OPENAI_API_KEY secret in Supabase before it can answer."
          : data?.message || data?.error || "The AI service returned no answer.");
      }
      setMessages(current => [...current, { role: "assistant", text: data.answer }]);
    } catch (err) {
      setError(err?.message || "ORBIT AI is temporarily unavailable. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="orbit-ai">
      <div className="orbit-ai-hero">
        <div className="orbit-ai-mark"><Sparkles size={24}/></div>
        <div>
          <span className="orbit-ai-eyebrow">ORBIT INTELLIGENCE LAYER</span>
          <h2>ORBIT AI Assistant</h2>
          <p>Independent financial infrastructure. AI-powered understanding and decision support.</p>
        </div>
      </div>
      <div className="orbit-ai-boundary"><ShieldCheck size={17}/><span>Advisory only · No transaction execution · Your ORBIT authorization remains in control</span></div>
      <div className="orbit-ai-chat" aria-live="polite">
        {messages.map((item, index) => (
          <article className={item.role === "user" ? "orbit-ai-message user" : "orbit-ai-message"} key={index}>
            <div className="orbit-ai-avatar">{item.role === "user" ? "YOU" : <Bot size={17}/>}</div>
            <div className="orbit-ai-copy"><small>{item.role === "user" ? "YOU" : "ORBIT AI"}</small><p>{item.text}</p></div>
          </article>
        ))}
        {busy && <article className="orbit-ai-message"><div className="orbit-ai-avatar"><Bot size={17}/></div><div className="orbit-ai-copy"><small>ORBIT AI</small><p><LoaderCircle className="orbit-ai-spin" size={16}/> Thinking…</p></div></article>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {messages.length === 1 && <div className="orbit-ai-starters">{starterPrompts.map(prompt => <button key={prompt} type="button" onClick={() => sendMessage(prompt)} disabled={busy}>{prompt}</button>)}</div>}
      <form className="orbit-ai-composer" onSubmit={event => { event.preventDefault(); sendMessage(); }}>
        <textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} rows={3} placeholder="Ask ORBIT AI about accounts, ledgers, transfers or financial workflows…" aria-label="Message ORBIT AI"/>
        <div className="orbit-ai-compose-foot"><small>{remaining} characters remaining · Do not enter passwords, OTPs, seed phrases or private keys.</small><button className="oc-primary" type="submit" disabled={busy || !draft.trim() || draft.length > 4000}><Send size={15}/> Send</button></div>
      </form>
      <p className="orbit-ai-disclaimer">AI responses are informational and may be incorrect. They are not payment instructions or proof of settlement. Never share authentication secrets.</p>
    </section>
  );
}
