import React, { useState, useRef, useEffect } from "react";
import { MessageSquare, Send, Sparkles, X, RefreshCw, Trash2, Copy, Check } from "lucide-react";
import { UserProfile } from "../data/users";
import type { Personnel } from "../mockData";
import type { LocalKaporlapRecord, LocalRegulationDoc } from "../utils/localHubDb";
import {
  answerDriveQuestionLocally,
  buildCompactDriveContextForAI,
  buildCrossAnalysisReport,
} from "../utils/personnelRegulationAnalyzer";

interface Message {
  role: "user" | "model";
  text: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

const SUGGESTIONS = [
  "🎯 Siapa saja kandidat Mayor/Letkol yang memenuhi syarat untuk Dansatrad?",
  "📜 Jelaskan aturan Batas Usia Pensiun (BUP) terbaru sesuai SE/23/VIII/2025 dan UU No 3 Tahun 2025",
  "⭐ Tampilkan daftar personel yang siap diusulkan UKP periode 2025/2026",
  "📊 Bagaimana kesenjangan kebutuhan pengawakan 23 Satuan Baru (Radar & Rudal)?",
  "⏳ Analisis proyeksi personel yang akan pensiun dalam 1-2 tahun ke depan",
  "🎓 Siapa saja perwira yang siap mengikuti Dikbang Seskoau dan Sekkau?",
  "👥 Berikan ringkasan statistik kekuatan personel di setiap sub-korps",
];

const QUICK_TOPICS = [
  { label: "🎯 Calon Dansatrad", prompt: "Siapa saja kandidat Mayor/Letkol yang memenuhi syarat untuk Dansatrad Radar?" },
  { label: "📜 BUP SE/23/2025", prompt: "Jelaskan aturan Batas Usia Pensiun (BUP) terbaru berdasarkan Surat Edaran Nomor SE/23/VIII/2025 dan UU No 3 Tahun 2025" },
  { label: "⭐ Kandidat UKP", prompt: "Tampilkan daftar personel yang siap diusulkan UKP periode ini sesuai SE/9/IV/2025 (Perpang TNI 15/2025)" },
  { label: "📊 Satuan Baru", prompt: "Berapa kebutuhan personel Lek untuk pengawakan 23 Satuan Baru (60 Unit)?" },
  { label: "⏳ Pensiun 1-2 Thn", prompt: "Analisis proyeksi personel yang akan pensiun 1-2 tahun ke depan sesuai SE/23/VIII/2025" },
  { label: "🎓 Dikbang", prompt: "Siapa saja perwira yang siap mengikuti Dikbang Seskoau dan Sekkau?" },
  { label: "👥 Sub-Korps", prompt: "Berapa jumlah personel di setiap sub-korps Radar, Avionik, dan Komunikasi?" },
];

interface AIAssistantProps {
  currentUser?: UserProfile | null;
  personnel?: Personnel[];
  kaporlapList?: LocalKaporlapRecord[];
  regulations?: LocalRegulationDoc[];
}

export default function AIAssistant({
  currentUser,
  personnel = [],
  kaporlapList = [],
  regulations = [],
}: AIAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "model",
      text: currentUser
        ? `Siap Komando, ${currentUser.pangkatNama} (${currentUser.jabatan})! Saya siap membantu menganalisis data personel dan regulasi yang Anda muat dari Folder Google Drive Korps Elektronika.`
        : "Siap! Saya siap membantu menganalisis data personel dan regulasi yang dimuat dari Folder Google Drive Korps Elektronika."
    }
  ]);

  // Update greeting if user changes
  useEffect(() => {
    if (currentUser) {
      setMessages([
        {
          role: "model",
          text: `Siap Komando, ${currentUser.pangkatNama} (${currentUser.jabatan})! Saya siap membantu menganalisis data personel dan regulasi yang Anda muat dari Folder Google Drive Korps Elektronika.`
        }
      ]);
    }
  }, [currentUser?.id]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  const handleSend = async (textToSend?: string) => {
    const prompt = textToSend || inputValue;
    if (!prompt.trim() || isLoading) return;

    const newMsg: Message = { role: "user", text: prompt };
    setMessages((prev) => [...prev, newMsg]);
    if (!textToSend) setInputValue("");
    setIsLoading(true);

    if (personnel.length === 0 && regulations.length === 0) {
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: `**Belum ada data dari Google Drive yang dimuat.**\n\n• Aplikasi berjalan dalam mode **Zero Seed Data (0 data)** agar HP tetap super ringan.\n• Klik tombol **Muat & Analisis dari Drive** di bagian atas untuk memilih file dari Folder Drive \`1oyescsEcNceqehTryKl5ZVC7Y8Kpc6sp\` (.lekenc, Excel/CSV, Word, PDF, JPG/PNG), lalu tanyakan analisis Anda.`,
          modelUsed: "Drive-Only Guard",
        },
      ]);
      setIsLoading(false);
      return;
    }

    const report = buildCrossAnalysisReport(personnel, regulations, kaporlapList);
    const offlineAnswer = answerDriveQuestionLocally(prompt, report, personnel, regulations);

    if (!navigator.onLine) {
      const citedFooter =
        offlineAnswer.citedSources.length > 0
          ? `\n\n### Rujukan Regulasi Sumber\n${offlineAnswer.citedSources
              .map((c) => `- **${c.fileName}** — ${c.judul}`)
              .join("\n")}`
          : "";
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: `${offlineAnswer.answerText}${citedFooter}`,
          modelUsed: "Engine Aturan Lokal (Offline)",
        },
      ]);
      setIsLoading(false);
      return;
    }

    try {
      const history = messages.slice(1).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const driveContext = buildCompactDriveContextForAI(prompt, report, personnel, regulations);

      const response = await fetch("/api/drive-analyzer/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: prompt,
          driveContext,
          chatHistory: history,
        }),
      });

      const data = await response.json();
      if (data.success && data.text) {
        setMessages((prev) => [
          ...prev,
          {
            role: "model",
            text: data.text,
            modelUsed: data.modelUsed || "Gemini AI Drive Analyzer",
            fallbackTriggered: Boolean(data.fallbackTriggered),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "model",
            text: offlineAnswer.answerText,
            modelUsed: "Engine Aturan Lokal (Fallback)",
            fallbackTriggered: true,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: offlineAnswer.answerText,
          modelUsed: "Engine Aturan Lokal (Fallback)",
          fallbackTriggered: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const clearChat = () => {
    setMessages([
      {
        role: "model",
        text: "Siap! Obrolan telah dibersihkan. Ada analisis kekuatan personel lain yang ingin Anda diskusikan?"
      }
    ]);
  };

  // Helper to render pure vertical multilevel bullet points (strictly NO tables)
  const renderMessageText = (text: string) => {
    const lines = text.split("\n");
    const elements: React.ReactNode[] = [];

    lines.forEach((line, lIdx) => {
      const trimmed = line.trim();

      // If the line is an old markdown table divider (e.g. |---|---|), skip completely
      if (trimmed.startsWith("|") && (trimmed.includes("---") || trimmed.includes("-|-"))) {
        return;
      }

      // If a line is formatted as a table row with pipes, convert it vertically
      if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
        const cells = trimmed
          .split("|")
          .map((c) => c.trim())
          .filter(Boolean);
        if (cells.length > 0) {
          elements.push(
            <div key={`pipe-${lIdx}`} className="ml-2 my-1 text-xs text-zinc-300 flex items-start gap-2">
              <span className="text-emerald-400 font-bold">•</span>
              <span dangerouslySetInnerHTML={{ __html: formatBoldAndLists(cells.join(" — ")) }} />
            </div>
          );
        }
        return;
      }

      if (!trimmed) {
        elements.push(<div key={`space-${lIdx}`} className="h-1.5" />);
        return;
      }

      // Section Headers
      if (trimmed.startsWith("### ")) {
        elements.push(
          <h4 key={`h4-${lIdx}`} className="text-xs font-black text-emerald-400 mt-3 mb-1.5 tracking-wider uppercase flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <span>{trimmed.substring(4)}</span>
          </h4>
        );
        return;
      }
      if (trimmed.startsWith("## ")) {
        elements.push(
          <h3 key={`h3-${lIdx}`} className="text-xs font-black text-blue-400 mt-3.5 mb-1.5 tracking-wider uppercase flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-400"></span>
            <span>{trimmed.substring(3)}</span>
          </h3>
        );
        return;
      }

      // Nested Sub-bullet points: "  - " or "    - " or "   • "
      if (line.startsWith("    - ") || line.startsWith("   - ") || line.startsWith("  - ") || line.startsWith("    • ") || line.startsWith("  • ")) {
        const content = trimmed.replace(/^[-•*]\s*/, "");
        elements.push(
          <div key={`nested-${lIdx}`} className="ml-5 my-0.5 text-xs text-zinc-300 flex items-start gap-2 leading-relaxed">
            <span className="text-amber-400 font-bold shrink-0 text-[11px]">-</span>
            <span dangerouslySetInnerHTML={{ __html: formatBoldAndLists(content) }} />
          </div>
        );
        return;
      }

      // Top-level bullet points: "• ", "- ", "* "
      if (trimmed.startsWith("• ") || trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        const content = trimmed.substring(2);
        elements.push(
          <div key={`top-${lIdx}`} className="ml-1 mt-2 mb-0.5 text-xs text-zinc-200 flex items-start gap-2 leading-relaxed">
            <span className="text-emerald-400 font-bold shrink-0">•</span>
            <span dangerouslySetInnerHTML={{ __html: formatBoldAndLists(content) }} />
          </div>
        );
        return;
      }

      // Standard paragraph
      elements.push(
        <p
          key={`p-${lIdx}`}
          className="text-xs text-zinc-200 leading-relaxed my-0.5"
          dangerouslySetInnerHTML={{ __html: formatBoldAndLists(trimmed) }}
        />
      );
    });

    return <div className="space-y-0.5">{elements}</div>;
  };

  const formatBoldAndLists = (str: string) => {
    return str
      .replace(/\*\*(.*?)\*\*/g, "<strong class='text-zinc-100 font-bold'>$1</strong>")
      .replace(/`([^`]+)`/g, "<code class='px-1.5 py-0.5 bg-zinc-800 text-emerald-300 font-mono text-[10px] rounded border border-zinc-700 font-semibold'>$1</code>");
  };

  return (
    <>
      {/* Floating Chat Trigger Button */}
      <button
        id="ai-trigger-floating"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 p-3.5 btn-level-1 rounded-lg shadow-2xl flex items-center justify-center gap-2 group z-40 cursor-pointer"
        title="Buka Asisten AI Analisis Profesi"
      >
        <Sparkles className="w-5 h-5 animate-pulse text-blue-300" />
        <span className="max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-300 ease-out font-black text-xs uppercase tracking-wider text-white">
          Asisten AI Profesi
        </span>
      </button>

      {/* Slide-over Drawer Backdrop */}
      {isOpen && (
        <div
          id="ai-backdrop"
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs z-40"
        />
      )}

      {/* Drawer Panel */}
      <div
        id="ai-panel"
        className={`fixed top-0 right-0 h-full w-full sm:w-[450px] bg-zinc-950 border-l border-zinc-800 shadow-2xl flex flex-col justify-between z-50 transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Drawer Header */}
        <div className="bg-zinc-900 text-white p-4 flex items-center justify-between border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-400 animate-pulse" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black tracking-wide">Asisten AI Elektronika</h3>
                <span
                  className="inline-flex items-center gap-1 text-[9px] font-extrabold text-emerald-400 bg-emerald-950/70 border border-emerald-800/60 px-2 py-0.5 rounded-full shadow-xs"
                  title="Sistem dilengkapi Model Cadangan Otomatis (Gemini Flash -> Gemini Flash Lite -> Engine Data Internal)"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Auto-Fallback Aktif
                </span>
              </div>
              <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">Pakar Analisis Profesi TNI AU</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              id="ai-clear-btn"
              onClick={clearChat}
              className="p-1.5 btn-level-icon transition-colors cursor-pointer"
              title="Bersihkan Obrolan"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              id="ai-close-btn"
              onClick={() => setIsOpen(false)}
              className="p-1.5 btn-level-icon transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Message Panel */}
        <div className="flex-1 overflow-y-auto p-4 bg-zinc-950 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-2xl p-3.5 shadow-md border ${
                  msg.role === "user"
                    ? "bg-emerald-950/40 text-emerald-300 border-emerald-900/50 rounded-br-none"
                    : "bg-zinc-900 text-zinc-100 border border-zinc-800 rounded-bl-none"
                }`}
              >
                {msg.role === "user" ? (
                  <p className="text-xs leading-relaxed whitespace-pre-line font-bold text-emerald-300">{msg.text}</p>
                ) : (
                  renderMessageText(msg.text)
                )}
              </div>
              <div className="flex items-center gap-2 mt-1 px-1 w-full max-w-[92%] justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] text-zinc-500 font-extrabold font-mono">
                    {msg.role === "user" ? "USER" : "AI ASISTEN"}
                  </span>
                  {msg.modelUsed && (
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border flex items-center gap-1 ${
                        msg.fallbackTriggered
                          ? "text-amber-300 bg-amber-950/40 border-amber-800/60 font-semibold"
                          : "text-zinc-400 bg-zinc-900 border-zinc-800"
                      }`}
                      title={
                        msg.fallbackTriggered
                          ? "Kueri otomatis dialihkan ke Model Cadangan karena model utama sedang mengalami lonjakan antrean/503"
                          : "Dilayani oleh model utama"
                      }
                    >
                      {msg.fallbackTriggered && (
                        <span className="text-[10px]">🛡️</span>
                      )}
                      <span>{msg.modelUsed}</span>
                    </span>
                  )}
                </div>
                {msg.role === "model" && (
                  <button
                    onClick={() => handleCopy(msg.text, idx)}
                    className="p-1 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded transition-colors text-[10px] flex items-center gap-1 cursor-pointer"
                    title="Salin analisis ini ke clipboard"
                  >
                    {copiedIdx === idx ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400 text-[9px] font-bold">Tersalin!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span className="text-[9px]">Salin</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}

          {/* Thinking spinner */}
          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-zinc-400 font-semibold p-2 bg-zinc-900 border border-zinc-800 rounded-lg max-w-[240px] shadow-sm">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
              <span>Memproses analisis intelijen profesi...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* suggestion and inputs */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-950 space-y-2.5">
          {/* Quick Action Chips (Always available above input) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
            {QUICK_TOPICS.map((item, qIdx) => (
              <button
                key={qIdx}
                disabled={isLoading}
                onClick={() => handleSend(item.prompt)}
                className="shrink-0 px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-zinc-300 rounded-full text-[10px] font-bold transition-colors flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Suggestion Chips when only greeting */}
          {messages.length === 1 && (
            <div>
              <p className="text-[10px] font-bold text-blue-300 uppercase tracking-wider mb-2">Rekomendasi Analisis:</p>
              <div className="flex flex-col gap-1.5">
                {SUGGESTIONS.map((s, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSend(s)}
                    className="p-2.5 text-left btn-level-3-inactive rounded-lg text-[11px] font-bold flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <MessageSquare className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{s}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Form input */}
          <form
            id="ai-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              id="ai-chat-input"
              type="text"
              placeholder="Tanyakan analisis kekuatan, calon Dansatrad, atau UKP..."
              className="flex-1 border border-zinc-850 rounded-lg px-3.5 py-2 text-xs focus:outline-hidden focus:ring-1 focus:ring-blue-500 focus:bg-zinc-950 text-white placeholder-zinc-500 bg-zinc-900"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />
            <button
              id="ai-send-btn"
              type="submit"
              disabled={!inputValue.trim() || isLoading}
              className="p-2.5 btn-level-1 text-white rounded-lg transition-all disabled:opacity-40 cursor-pointer flex items-center justify-center"
            >
              <Send className="w-4 h-4 text-blue-300" />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}

