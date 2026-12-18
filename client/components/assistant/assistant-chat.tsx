"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ListingCard } from "@/components/listings/listing-card";
import { askAssistant, type PublicListing } from "@/lib/public-api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  listings?: PublicListing[];
}

const suggestions = [
  "I need a used iPhone under 30,000 BDT in Dhaka",
  "What do the listing conditions mean?",
  "How do payments work?",
  "How do reviews work?",
];

function UserBubble({ message }: { message: ChatMessage }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[88%] rounded-2xl rounded-br-md bg-emerald-800 px-4 py-3 text-sm leading-6 text-white shadow-sm sm:max-w-[75%]">
        <p className="whitespace-pre-line break-words">{message.content}</p>
      </div>
    </div>
  );
}

function AssistantBubble({ message }: { message: ChatMessage }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden="true" className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-sm font-black text-emerald-900">b.</span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Bechedaw Assistant</p>
        <div className="mt-1 max-w-2xl rounded-2xl rounded-tl-md border border-stone-200 bg-white px-4 py-3 text-sm leading-6 text-stone-800 shadow-sm">
          <p className="whitespace-pre-line break-words">{message.content}</p>
        </div>
        {message.listings && message.listings.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Recommended listings from Bechedaw</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {message.listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div role="status" aria-live="polite" className="flex gap-3">
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-100 text-sm font-black text-emerald-900">b.</span>
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-stone-500">Bechedaw Assistant</p>
        <div className="mt-1 inline-flex items-center gap-1.5 rounded-2xl rounded-tl-md border border-stone-200 bg-white px-4 py-3 shadow-sm">
          {[0, 1, 2].map((dot) => (
            <span key={dot} aria-hidden="true" className="h-2 w-2 animate-bounce rounded-full bg-emerald-700" style={{ animationDelay: `${dot * 140}ms` }} />
          ))}
          <span className="ml-1 text-sm text-stone-600">Bechedaw Assistant is thinking…</span>
        </div>
      </div>
    </div>
  );
}

export function AssistantChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastPrompt, setLastPrompt] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (messages.length === 0 && !loading && !error) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, loading, error]);

  async function submitPrompt(rawText: string) {
    const text = rawText.trim();
    if (!text || loading) return;
    if (text.length > 1000) {
      setError("Messages must be 1,000 characters or fewer.");
      return;
    }

    const history = messages.slice(-10).map(({ role, content }) => ({ role, content }));
    const id = `user-${nextId.current++}`;
    const userMessage: ChatMessage = { id, role: "user", content: text };
    setMessages((current) => [...current, userMessage]);
    setInput("");
    setError("");
    setLastPrompt(text);
    setLoading(true);

    try {
      const result = await askAssistant({ message: text, history });
      setMessages((current) => [
        ...current,
        { id: `assistant-${nextId.current++}`, role: "assistant", content: result.reply, listings: result.listings },
      ]);
    } catch (cause) {
      setMessages((current) => current.filter((message) => message.id !== id));
      setInput(text);
      setError(cause instanceof Error ? cause.message : "Bechedaw Assistant is unavailable right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrompt(input);
  }

  return (
    <main className="min-h-[70vh] bg-[#f5f3ed] py-10 sm:py-16">
      <div className="mx-auto max-w-5xl px-4 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-800">Bechedaw Assistant</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-950 sm:text-4xl">Find the right thing, faster.</h1>
          <p className="mt-3 leading-7 text-stone-600">
            Describe what you need in your own words, or ask how buying, selling, payments, reviews, and listing conditions work. Recommendations come only from approved Bechedaw listings.
          </p>
        </div>

        <section aria-label="Bechedaw Assistant chat" className="mt-8 flex min-h-[520px] flex-col overflow-hidden rounded-[2rem] border border-stone-200 bg-[#fffdf9] shadow-[0_10px_40px_rgba(42,52,43,0.07)]">
          <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-5 py-4 sm:px-6">
            <span aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-800 text-lg font-black text-white">b.</span>
            <div className="min-w-0">
              <h2 className="truncate font-extrabold text-stone-950">Bechedaw Assistant</h2>
              <p className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
                Grounded in real platform listings and categories
              </p>
            </div>
          </header>

          <div className="flex-1 space-y-6 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite">
            {messages.length === 0 && !loading && (
              <div className="mx-auto max-w-2xl text-center">
                <span aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-xl font-black text-emerald-900">b.</span>
                <h2 className="mt-4 text-xl font-extrabold text-stone-950">Hi, I&apos;m Bechedaw Assistant</h2>
                <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-stone-600">
                  Tell me what you are shopping for, your budget, condition preference, or location. You can also ask me anything about buying and selling on Bechedaw.
                </p>
                <div className="mt-6 grid gap-2 sm:grid-cols-2">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => void submitPrompt(suggestion)}
                      className="rounded-xl border border-stone-200 bg-white px-4 py-3 text-left text-sm font-medium text-stone-700 transition hover:border-emerald-700 hover:bg-emerald-50 hover:text-emerald-900"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              message.role === "user"
                ? <UserBubble key={message.id} message={message} />
                : <AssistantBubble key={message.id} message={message} />
            ))}

            {loading && <TypingIndicator />}

            {error && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <span>{error}</span>
                {lastPrompt && !loading && (
                  <button
                    type="button"
                    onClick={() => void submitPrompt(lastPrompt)}
                    className="rounded-full border border-red-300 bg-white px-3 py-1.5 text-xs font-bold text-red-800 transition hover:bg-red-100"
                  >
                    Try again
                  </button>
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length > 0 && (
            <div className="hidden gap-2 overflow-x-auto border-t border-stone-200 bg-white px-5 py-3 sm:flex sm:px-6">
              {suggestions.slice(1).map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={loading}
                  onClick={() => void submitPrompt(suggestion)}
                  className="shrink-0 rounded-full border border-stone-200 bg-[#fffdf9] px-3 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2 border-t border-stone-200 bg-white px-4 py-4 sm:px-6">
            <label htmlFor="assistant-message" className="sr-only">Message Bechedaw Assistant</label>
            <textarea
              id="assistant-message"
              rows={1}
              maxLength={1000}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (!loading) void submitPrompt(input);
                }
              }}
              placeholder="Describe what you're looking for…"
              className="max-h-32 min-h-[48px] flex-1 resize-none rounded-xl border border-stone-300 bg-[#fffdf9] px-4 py-3 text-sm text-stone-900 outline-none placeholder:text-stone-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white transition hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
            >
              {loading ? "Sending…" : "Send"}
              {!loading && <span aria-hidden="true">→</span>}
            </button>
          </form>
        </section>

        <p className="mt-4 text-center text-xs leading-5 text-stone-500">
          Bechedaw Assistant can make mistakes. Listing details come from approved Bechedaw listings — always confirm item details and order through the platform.
        </p>
      </div>
    </main>
  );
}
