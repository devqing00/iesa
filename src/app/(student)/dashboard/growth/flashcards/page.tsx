"use client";

import { useGrowthData } from "@/hooks/useGrowthData";
import { Modal } from "@/components/ui/Modal";
import Link from "next/link";
import { useState, useMemo, useEffect, useCallback } from "react";
import {
  FilmGrainOverlay,
  HeroToroidalVortexCanvas,
  LinedGrid,
} from "@/components/landing/MotionPrimitives";
import { TextReveal } from "@/components/landing/TextReveal";
import { TACTILE_CRIMSON, TACTILE_DARK, TACTILE_LIGHT } from "@/components/student/StudentPrimitives";

/* ─── Types ─────────────────────────────────────────────────────── */
interface Flashcard {
  id: string;
  front: string;
  back: string;
  difficulty: number;
  interval: number;
  repetitions: number;
  nextReview: string;
  lastReviewed?: string;
}

interface Deck {
  id: string;
  name: string;
  color: "lime" | "coral" | "lavender" | "teal" | "sunny";
  icon: string;
  cards: Flashcard[];
  createdAt: string;
}

const STORAGE_KEY = "iesa-flashcards-data";

const PALETTE: Record<Deck["color"], { bg: string; ink: string; label: string }> = {
  lavender: { bg: "#8E74D1", ink: "#FFFFFF", label: "Lavender" },
  teal: { bg: "#3EA898", ink: "#070707", label: "Teal" },
  sunny: { bg: "#E0B434", ink: "#070707", label: "Sunny" },
  coral: { bg: "#F02B42", ink: "#FFFFFF", label: "Crimson" },
  lime: { bg: "#84CC3D", ink: "#070707", label: "Lime" },
};

function sm2(card: Flashcard, quality: number): Partial<Flashcard> {
  let { difficulty, interval, repetitions } = card;
  if (quality >= 3) {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * difficulty);
    repetitions++;
  } else {
    repetitions = 0;
    interval = 1;
  }
  difficulty = Math.max(1.3, difficulty + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  const next = new Date();
  next.setDate(next.getDate() + interval);
  return {
    difficulty,
    interval,
    repetitions,
    nextReview: next.toISOString(),
    lastReviewed: new Date().toISOString(),
  };
}

function makeCard(front: string, back: string): Flashcard {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    front: front.trim(),
    back: back.trim(),
    difficulty: 2.5,
    interval: 0,
    repetitions: 0,
    nextReview: new Date().toISOString(),
  };
}

export default function FlashcardsPage() {
  const [decks, setDecks] = useGrowthData<Deck[]>("flashcards", STORAGE_KEY, []);
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [view, setView] = useState<"decks" | "study" | "manage">("decks");
  const [studyQueue, setStudyQueue] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);

  // Modals
  const [deckModal, setDeckModal] = useState(false);
  const [deckName, setDeckName] = useState("");
  const [deckColor, setDeckColor] = useState<Deck["color"]>("lavender");

  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");

  const nowIso = useMemo(() => new Date().toISOString(), [decks.length, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeDeck = useMemo(() => decks.find((d) => d.id === activeDeckId) ?? null, [decks, activeDeckId]);

  const totalCards = useMemo(() => decks.reduce((s, d) => s + d.cards.length, 0), [decks]);
  const totalDue = useMemo(
    () => decks.reduce((s, d) => s + d.cards.filter((c) => c.nextReview <= nowIso).length, 0),
    [decks, nowIso],
  );
  const mastered = useMemo(
    () => decks.reduce((s, d) => s + d.cards.filter((c) => c.repetitions >= 3).length, 0),
    [decks],
  );

  const createDeck = () => {
    if (!deckName.trim()) return;
    const deck: Deck = {
      id: `${Date.now()}`,
      name: deckName.trim(),
      color: deckColor,
      icon: "books",
      cards: [],
      createdAt: new Date().toISOString(),
    };
    setDecks((prev) => [deck, ...prev]);
    setDeckName("");
    setDeckModal(false);
    setActiveDeckId(deck.id);
    setView("manage");
  };

  const deleteDeck = (id: string) => {
    setDecks((prev) => prev.filter((d) => d.id !== id));
    if (activeDeckId === id) {
      setActiveDeckId(null);
      setView("decks");
    }
  };

  const addCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeckId || !cardFront.trim() || !cardBack.trim()) return;
    const card = makeCard(cardFront, cardBack);
    setDecks((prev) => prev.map((d) => (d.id === activeDeckId ? { ...d, cards: [...d.cards, card] } : d)));
    setCardFront("");
    setCardBack("");
  };

  const importBulk = () => {
    if (!activeDeckId || !bulkText.trim()) return;
    const newCards: Flashcard[] = bulkText
      .split("\n")
      .map((line) => line.split("::"))
      .filter((parts) => parts.length >= 2 && parts[0].trim() && parts[1].trim())
      .map((parts) => makeCard(parts[0], parts.slice(1).join("::")));
    if (newCards.length === 0) return;
    setDecks((prev) => prev.map((d) => (d.id === activeDeckId ? { ...d, cards: [...d.cards, ...newCards] } : d)));
    setBulkText("");
    setBulkOpen(false);
  };

  const deleteCard = (cardId: string) => {
    if (!activeDeckId) return;
    setDecks((prev) =>
      prev.map((d) => (d.id === activeDeckId ? { ...d, cards: d.cards.filter((c) => c.id !== cardId) } : d)),
    );
  };

  const startStudy = (deck: Deck, mode: "due" | "all") => {
    const iso = new Date().toISOString();
    const list = mode === "due" ? deck.cards.filter((c) => c.nextReview <= iso) : deck.cards;
    setActiveDeckId(deck.id);
    setStudyQueue(list.map((c) => c.id));
    setFlipped(false);
    setView("study");
  };

  const currentCard = useMemo(() => {
    if (!activeDeck || studyQueue.length === 0) return null;
    return activeDeck.cards.find((c) => c.id === studyQueue[0]) ?? null;
  }, [activeDeck, studyQueue]);

  const rateCard = useCallback(
    (quality: number) => {
      if (!activeDeckId || !currentCard) return;
      const patch = sm2(currentCard, quality);
      setDecks((prev) =>
        prev.map((d) =>
          d.id === activeDeckId
            ? { ...d, cards: d.cards.map((c) => (c.id === currentCard.id ? { ...c, ...patch } : c)) }
            : d,
        ),
      );
      setFlipped(false);
      setStudyQueue((prev) => (quality < 3 ? [...prev.slice(1), currentCard.id] : prev.slice(1)));
    },
    [activeDeckId, currentCard, setDecks],
  );

  // Study keyboard shortcuts: Space to flip, 1-4 to rate
  useEffect(() => {
    if (view !== "study" || !currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT" || (e.target as HTMLElement | null)?.tagName === "TEXTAREA") return;
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        if (e.key === "1") rateCard(1);
        if (e.key === "2") rateCard(3);
        if (e.key === "3") rateCard(4);
        if (e.key === "4") rateCard(5);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, currentCard, flipped, rateCard]);

  return (
    <div className="min-h-screen bg-[#F2F2F2] text-[#070707]">
      {/* Dark Hero */}
      <section className="relative bg-[#070707] text-white border-b border-white/[0.12] overflow-x-clip">
        <HeroToroidalVortexCanvas variant="hero" />
        <FilmGrainOverlay opacity={0.48} />
        <LinedGrid dark withTicks />

        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-10 sm:py-12">
          <div className="flex flex-col items-center text-center space-y-3">
            <Link href="/dashboard/growth" className="font-mono text-[10px] uppercase tracking-[0.2em] text-white/50 hover:text-white transition-colors">
              ← Growth Hub
            </Link>
            <TextReveal
              as="h1"
              trigger="onAppear"
              duration={140}
              pause={0}
              delay={0}
              text="Flashcards."
              revealColor="#8E74D1"
              revealColor2="#FFFFFF"
              beforeColor="rgba(255,255,255,0.14)"
              afterColor="#FFFFFF"
              className="font-display font-normal tracking-[-0.035em] text-4xl sm:text-5xl leading-[1.02] text-white"
            />
            <p className="text-sm text-white/65 max-w-md">
              Spaced repetition decks with keyboard study (Space to flip, 1–4 to rate) and bulk import.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              {view !== "decks" && (
                <button type="button" onClick={() => setView("decks")} className="px-4 py-2 border border-white/25 text-xs font-bold text-white hover:bg-white/10">
                  ← All Decks
                </button>
              )}
              <button type="button" onClick={() => setDeckModal(true)} className={`${TACTILE_CRIMSON} px-5 py-2 text-xs font-bold`}>
                + New Deck
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4-tile Signal Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#070707]">
        {[
          { label: "Decks", value: String(decks.length), bg: "#8E74D1", ink: "#FFFFFF" },
          { label: "Total Cards", value: String(totalCards), bg: "#3EA898", ink: "#070707" },
          { label: "Due Now", value: String(totalDue), bg: "#F02B42", ink: "#FFFFFF" },
          { label: "Mastered", value: String(mastered), bg: "#84CC3D", ink: "#070707" },
        ].map((tile) => (
          <div
            key={tile.label}
            className="px-4 sm:px-7 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 border-black/15 border-r [&:nth-child(2n)]:border-r-0 lg:[&:nth-child(2n)]:border-r lg:last:border-r-0 border-b lg:border-b-0 [&:nth-last-child(-n+2)]:border-b-0 min-w-0"
            style={{ backgroundColor: tile.bg, color: tile.ink }}
          >
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] opacity-85">{tile.label}</span>
            <span className="font-display font-bold text-lg sm:text-2xl leading-none truncate">{tile.value}</span>
          </div>
        ))}
      </div>

      <section className="relative overflow-x-clip">
        <LinedGrid withTicks />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-10 py-8 sm:py-12">
          {/* DECKS VIEW */}
          {view === "decks" && (
            decks.length === 0 ? (
              <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] p-10 text-center space-y-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8E74D1]">No Decks</span>
                <p className="font-display font-bold text-xl">Create your first flashcard deck</p>
                <p className="text-sm text-white/60">Add cards one by one or paste lines in bulk with :: between front and back.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {decks.map((deck) => {
                  const pal = PALETTE[deck.color] ?? PALETTE.lavender;
                  const due = deck.cards.filter((c) => c.nextReview <= nowIso).length;
                  return (
                    <div
                      key={deck.id}
                      className="bg-white border-2 border-[#070707] border-t-4 p-5 sm:p-6 flex flex-col justify-between gap-4"
                      style={{ borderTopColor: pal.bg }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-xl text-[#070707]">{deck.name}</h3>
                          <button
                            type="button"
                            onClick={() => deleteDeck(deck.id)}
                            className="text-black/35 hover:text-[#F02B42] font-mono text-base font-bold"
                            aria-label="Delete deck"
                          >
                            ×
                          </button>
                        </div>
                        <p className="font-mono text-[10px] text-black/55 uppercase mt-1">
                          {deck.cards.length} cards ·{" "}
                          <span className={due > 0 ? "text-[#B8192C] font-bold" : "text-[#356112]"}>{due} due</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startStudy(deck, "due")}
                          disabled={due === 0}
                          className={`${TACTILE_CRIMSON} px-3.5 py-2 text-[11px] font-bold disabled:opacity-40 disabled:cursor-not-allowed`}
                        >
                          Study Due ({due})
                        </button>
                        <button
                          type="button"
                          onClick={() => startStudy(deck, "all")}
                          disabled={deck.cards.length === 0}
                          className={`${TACTILE_DARK} px-3.5 py-2 text-[11px] font-bold disabled:opacity-40 disabled:cursor-not-allowed`}
                        >
                          Practice All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDeckId(deck.id);
                            setView("manage");
                          }}
                          className={`${TACTILE_LIGHT} px-3.5 py-2 text-[11px] font-bold`}
                        >
                          Cards
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {/* STUDY VIEW */}
          {view === "study" && activeDeck && (
            <div className="max-w-2xl mx-auto space-y-5">
              <div className="flex items-center justify-between font-mono text-xs text-black/60">
                <span className="font-bold uppercase text-[#070707]">{activeDeck.name}</span>
                <span>{studyQueue.length} remaining</span>
              </div>

              {!currentCard ? (
                <div className="bg-[#0B0B0B] text-white border-2 border-[#070707] border-t-4 border-t-[#84CC3D] p-10 text-center space-y-4">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#84CC3D]">Session Complete</span>
                  <p className="font-display font-bold text-2xl">Nice work — queue cleared!</p>
                  <button type="button" onClick={() => setView("decks")} className={`${TACTILE_CRIMSON} px-5 py-2.5 text-xs font-bold`}>
                    Back to Decks
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className="w-full min-h-[260px] bg-white border-2 border-[#070707] border-t-4 p-8 flex flex-col items-center justify-center text-center gap-4 hover:bg-[#FAFAFA] transition-colors"
                    style={{ borderTopColor: flipped ? "#3EA898" : "#8E74D1" }}
                  >
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-black/45">
                      {flipped ? "Answer" : "Question · Tap or press Space"}
                    </span>
                    <p className="font-display font-bold text-2xl sm:text-3xl text-[#070707] leading-snug break-words">
                      {flipped ? currentCard.back : currentCard.front}
                    </p>
                  </button>

                  {flipped && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        { q: 1, label: "1 · Again", sub: "Repeat", bg: "#F02B42", ink: "#FFFFFF" },
                        { q: 3, label: "2 · Hard", sub: `${Math.max(1, currentCard.interval || 1)}d`, bg: "#E0B434", ink: "#070707" },
                        { q: 4, label: "3 · Good", sub: `${Math.max(1, Math.round((currentCard.interval || 1) * 1.6))}d`, bg: "#3EA898", ink: "#070707" },
                        { q: 5, label: "4 · Easy", sub: `${Math.max(2, Math.round((currentCard.interval || 1) * 2.5))}d`, bg: "#84CC3D", ink: "#070707" },
                      ].map((btn) => (
                        <button
                          key={btn.q}
                          type="button"
                          onClick={() => rateCard(btn.q)}
                          className="border-2 border-[#070707] py-3 px-2 text-center hover:brightness-95 transition"
                          style={{ backgroundColor: btn.bg, color: btn.ink }}
                        >
                          <span className="font-mono text-xs font-bold block">{btn.label}</span>
                          <span className="font-mono text-[9px] uppercase opacity-80 block mt-0.5">{btn.sub}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* MANAGE VIEW */}
          {view === "manage" && activeDeck && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/15 pb-3">
                <div>
                  <h2 className="font-display font-bold text-2xl text-[#070707]">{activeDeck.name}</h2>
                  <p className="font-mono text-[10px] text-black/50 uppercase">{activeDeck.cards.length} cards</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setBulkOpen(true)} className={`${TACTILE_LIGHT} px-3.5 py-2 text-xs font-bold`}>
                    Bulk Import
                  </button>
                  <button
                    type="button"
                    onClick={() => startStudy(activeDeck, "all")}
                    disabled={activeDeck.cards.length === 0}
                    className={`${TACTILE_CRIMSON} px-4 py-2 text-xs font-bold disabled:opacity-40`}
                  >
                    Study Deck
                  </button>
                </div>
              </div>

              <form onSubmit={addCard} className="bg-white border-2 border-[#070707] p-4 grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5">
                <input
                  type="text"
                  value={cardFront}
                  onChange={(e) => setCardFront(e.target.value)}
                  placeholder="Front (question / term)"
                  className="bg-[#FAFAFA] border border-black/20 px-3 py-2 text-sm focus:border-[#070707] focus:outline-none"
                />
                <input
                  type="text"
                  value={cardBack}
                  onChange={(e) => setCardBack(e.target.value)}
                  placeholder="Back (answer / definition)"
                  className="bg-[#FAFAFA] border border-black/20 px-3 py-2 text-sm focus:border-[#070707] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!cardFront.trim() || !cardBack.trim()}
                  className={`${TACTILE_DARK} px-4 py-2 text-xs font-bold justify-center disabled:opacity-40`}
                >
                  + Add
                </button>
              </form>

              <div className="space-y-2.5">
                {activeDeck.cards.map((c) => (
                  <div key={c.id} className="bg-white border-2 border-[#070707] p-4 flex items-start justify-between gap-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
                      <div className="min-w-0">
                        <span className="font-mono text-[9px] uppercase text-black/40 block">Front</span>
                        <p className="text-sm font-bold text-[#070707] break-words">{c.front}</p>
                      </div>
                      <div className="min-w-0">
                        <span className="font-mono text-[9px] uppercase text-black/40 block">Back</span>
                        <p className="text-sm text-black/75 break-words">{c.back}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteCard(c.id)}
                      className="text-black/35 hover:text-[#F02B42] font-mono text-base font-bold shrink-0"
                      aria-label="Delete card"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <Modal isOpen={deckModal} onClose={() => setDeckModal(false)} title="New Flashcard Deck" size="sm">
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="font-mono text-[10px] font-bold uppercase text-black/55">Deck Name</span>
            <input
              type="text"
              value={deckName}
              onChange={(e) => setDeckName(e.target.value)}
              placeholder="e.g. TIE 322 Engineering Economics"
              className="w-full bg-[#FAFAFA] border border-black/25 px-3.5 py-2.5 text-sm focus:border-[#070707] focus:outline-none"
            />
          </label>
          <div className="grid grid-cols-5 gap-2">
            {(Object.keys(PALETTE) as Deck["color"][]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setDeckColor(c)}
                className={`h-9 border-2 font-mono text-[9px] font-bold uppercase ${
                  deckColor === c ? "border-[#070707] ring-2 ring-[#070707] ring-offset-1" : "border-black/20"
                }`}
                style={{ backgroundColor: PALETTE[c].bg, color: PALETTE[c].ink }}
              >
                {PALETTE[c].label.slice(0, 3)}
              </button>
            ))}
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setDeckModal(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={createDeck}
              disabled={!deckName.trim()}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45`}
            >
              Create Deck
            </button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Import Cards" size="md">
        <div className="space-y-3">
          <p className="text-xs text-black/60">
            Paste one card per line using <code className="font-mono font-bold">::</code> between question and answer.
          </p>
          <textarea
            rows={7}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"What is Little's Law? :: L = λW\nDefine EOQ :: Optimal order size that minimizes total inventory cost"}
            className="w-full bg-[#FAFAFA] border border-black/25 px-3 py-2 font-mono text-xs focus:border-[#070707] focus:outline-none"
          />
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={() => setBulkOpen(false)} className={`${TACTILE_LIGHT} flex-1 py-2.5 text-xs font-bold justify-center`}>
              Cancel
            </button>
            <button
              type="button"
              onClick={importBulk}
              disabled={!bulkText.includes("::")}
              className={`${TACTILE_CRIMSON} flex-1 py-2.5 text-xs font-bold justify-center disabled:opacity-45`}
            >
              Import Cards
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
