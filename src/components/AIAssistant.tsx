import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  MessageSquare,
  Send,
  Sparkles,
  X,
  RefreshCw,
  Trash2,
  Copy,
  Check,
  Zap,
  Brain,
  Eye,
} from "lucide-react";
import { UserProfile } from "../data/users";
import type { Personnel } from "../mockData";
import type { PejabatPati } from "../data/patiData";
import type { LocalKaporlapRecord, LocalRegulationDoc } from "../utils/localHubDb";
import {
  buildCompactDriveContextForAI,
  buildCrossAnalysisReport,
} from "../utils/personnelRegulationAnalyzer";
import {
  buildAnalyticsContext,
  buildLocalStructuredAnswer,
  type ActiveScreenContext,
} from "../utils/aiAnalyticsEngine";

type AnalysisMode = "fast" | "deep";

interface Message {
  role: "user" | "model";
  text: string;
  modelUsed?: string;
  modeUsed?: AnalysisMode;
  fallbackTriggered?: boolean;
}

const QUICK_CHIPS = [
  "Ringkas kekuatan & anomali data saat ini",
  "Siapa prioritas rotasi (jabatan > 3 thn)?",
  "Analisis gap pemenuhan 2.725 satuan baru",
  "Rekomendasi penempatan & pensiun 1 thn",
] as const;

const SUGGESTIONS = [
  "Analisis data yang sedang tampil di layar saat ini",
  "Siapa kandidat UKP prioritas periode ini?",
  "Bandingkan skenario pemenuhan 100% (2.725) vs 80% (2.180)",
  "Ringkas sebaran Pejabat PATI Korps Lek dan luar formasi",
] as const;

interface AIAssistantProps {
  currentUser?: UserProfile | null;
  personnel?: Personnel[];
  kaporlapList?: LocalKaporlapRecord[];
  regulations?: LocalRegulationDoc[];
  patiList?: PejabatPati[];
  activeScreenContext?: ActiveScreenContext;
}

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx++}`} className="text-zinc-100 font-bold">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${partIdx++}`}
          className="px-1.5 py-0.5 bg-zinc-800 text-emerald-300 font-mono text-[10px] rounded border border-zinc-700 font-semibold"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${partIdx++}`} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function isTableDividerLine(line: string): boolean {
  const t = line.trim();
  return t.startsWith("|") && /^[\s|:-]+$/.test(t) && t.includes("-");
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

export default function AIAssistant({
  currentUser,
  personnel = [],
  kaporlapList = [],
  regulations = [],
  patiList,
  activeScreenContext,
}: AIAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>("fast");
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "model",
      text: currentUser
        ? `Siap Komando, ${currentUser.pangkatNama} (${currentUser.jabatan})! Saya **Analis Pembinaan Profesi & Personel Korps Elektronika (Lek) TNI AU** — siap menganalisis kekuatan aktif, prioritas rotasi, pensiun, Pejabat PATI, hingga proyeksi **2.725 satuan baru** sesuai layar yang sedang dibuka.`
        : "Siap! Saya **Analis Pembinaan Profesi & Personel Korps Elektronika (Lek) TNI AU** — siap membantu analisis sesuai layar dan filter aktif.",
    },
  ]);

  useEffect(() => {
    if (currentUser) {
      setMessages([
        {
          role: "model",
          text: `Siap Komando, ${currentUser.pangkatNama} (${currentUser.jabatan})! Saya **Analis Pembinaan Profesi & Personel Korps Elektronika (Lek) TNI AU** — siap menganalisis kekuatan aktif, prioritas rotasi, pensiun, Pejabat PATI, hingga proyeksi **2.725 satuan baru** sesuai layar yang sedang dibuka.`,
        },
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

  const activeFilterChips = useMemo(() => {
    if (!activeScreenContext) return [];
    return Object.entries(activeScreenContext.filterAktif)
      .filter(([, val]) => {
        if (typeof val === "boolean") return val;
        if (Array.isArray(val)) return val.length > 0;
        return Boolean(val) && val !== "Semua" && val !== "Tidak ada filter khusus";
      })
      .map(([key, val]) => {
        if (typeof val === "boolean") return key;
        if (Array.isArray(val)) return `${key}: ${val.slice(0, 2).join(", ")}${val.length > 2 ? ` +${val.length - 2}` : ""}`;
        return `${key}: ${val}`;
      });
  }, [activeScreenContext]);

  const handleCopy = (text: string, idx: number) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  const handleSend = async (textToSend?: string) => {
    const prompt = (textToSend ?? inputValue).trim();
    if (!prompt || isLoading) return;

    const newMsg: Message = { role: "user", text: prompt };
    setMessages((prev) => [...prev, newMsg]);
    if (!textToSend) setInputValue("");
    setIsLoading(true);

    // Hitung konteks deterministik lokal sebelum setiap pertanyaan dikirim ke AI
    const report = buildCrossAnalysisReport(personnel, regulations, kaporlapList);
    const analyticsContext = buildAnalyticsContext({
      personnel,
      regulations,
      kaporlapList,
      patiList,
      activeScreen: activeScreenContext,
      precomputedReport: report,
    });
    const offlineAnswer = buildLocalStructuredAnswer(prompt, analyticsContext);

    if (!navigator.onLine) {
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: offlineAnswer,
          modelUsed: "Mesin Hitung Lokal (Offline)",
          modeUsed: analysisMode,
        },
      ]);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    const timeoutMs = analysisMode === "deep" ? 50000 : 25000;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const history = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const driveContext =
        personnel.length > 0 || regulations.length > 0
          ? buildCompactDriveContextForAI(prompt, report, personnel, regulations)
          : undefined;

      const response = await fetch("/api/drive-analyzer/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          question: prompt,
          analyticsContext,
          context: driveContext,
          mode: analysisMode,
          chatHistory: history,
        }),
      });
      window.clearTimeout(timer);

      const data = await response.json();
      if (data?.ok && data?.answerText) {
        setMessages((prev) => [
          ...prev,
          {
            role: "model",
            text: data.answerText,
            modelUsed:
              data.modelUsed ||
              (analysisMode === "deep" ? "Gemini AI · Mendalam" : "Gemini AI · Cepat"),
            modeUsed: analysisMode,
            fallbackTriggered: false,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "model",
            text: offlineAnswer,
            modelUsed: "Mesin Hitung Lokal (Fallback)",
            modeUsed: analysisMode,
            fallbackTriggered: true,
          },
        ]);
      }
    } catch {
      window.clearTimeout(timer);
      setMessages((prev) => [
        ...prev,
        {
          role: "model",
          text: offlineAnswer,
          modelUsed: "Mesin Hitung Lokal (Fallback)",
          modeUsed: analysisMode,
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
        text: "Siap! Obrolan telah dibersihkan. Pilih pertanyaan cepat di bawah atau tanyakan langsung analisis data di layar aktif.",
      },
    ]);
  };

  const renderMessageText = (text: string) => {
    const lines = text.split("\n");
    const elements: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        elements.push(<div key={`sp-${i}`} className="h-1.5" />);
        i++;
        continue;
      }

      // Render tabel markdown kecil secara aman (React elements, tanpa innerHTML)
      if (
        trimmed.startsWith("|") &&
        trimmed.endsWith("|") &&
        i + 1 < lines.length &&
        isTableDividerLine(lines[i + 1])
      ) {
        const headerCells = parseTableRow(trimmed);
        const bodyRows: string[][] = [];
        let j = i + 2;
        while (j < lines.length && lines[j].trim().startsWith("|")) {
          if (!isTableDividerLine(lines[j])) {
            bodyRows.push(parseTableRow(lines[j]));
          }
          j++;
        }
        elements.push(
          <div
            key={`tbl-${i}`}
            className="my-2 overflow-x-auto rounded-lg border border-zinc-700/80 bg-zinc-950/70"
          >
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-zinc-800/90 text-sky-300">
                <tr>
                  {headerCells.map((cell, hIdx) => (
                    <th
                      key={`th-${hIdx}`}
                      className="px-2 py-1.5 font-bold border-b border-zinc-700 whitespace-nowrap"
                    >
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr
                    key={`tr-${rIdx}`}
                    className={rIdx % 2 === 1 ? "bg-zinc-900/50" : ""}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={`td-${cIdx}`}
                        className="px-2 py-1.5 text-zinc-200 border-b border-zinc-800/70 align-top"
                      >
                        {renderInlineFormatting(cell, `tbl-${i}-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        i = j;
        continue;
      }

      if (trimmed.startsWith("### ")) {
        const title = trimmed.substring(4);
        const isRekom = /rekomendasi/i.test(title);
        const isData = /data pendukung/i.test(title);
        elements.push(
          <h4
            key={`h4-${i}`}
            className={`text-[11px] font-black mt-3 mb-1.5 tracking-wider uppercase flex items-center gap-1.5 ${
              isRekom
                ? "text-amber-300"
                : isData
                ? "text-sky-300"
                : "text-emerald-400"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isRekom
                  ? "bg-amber-300"
                  : isData
                  ? "bg-sky-300"
                  : "bg-emerald-400"
              }`}
            />
            <span>{title}</span>
          </h4>
        );
        i++;
        continue;
      }

      if (trimmed.startsWith("## ")) {
        elements.push(
          <h3
            key={`h3-${i}`}
            className="text-xs font-black text-sky-400 mt-3.5 mb-1.5 tracking-wider uppercase flex items-center gap-1.5"
          >
            <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
            <span>{trimmed.substring(3)}</span>
          </h3>
        );
        i++;
        continue;
      }

      if (
        rawLine.startsWith("  - ") ||
        rawLine.startsWith("   - ") ||
        rawLine.startsWith("    - ") ||
        rawLine.startsWith("  • ") ||
        rawLine.startsWith("    • ")
      ) {
        const content = trimmed.replace(/^[-•*]\s*/, "");
        elements.push(
          <div
            key={`sub-${i}`}
            className="ml-5 my-0.5 text-xs text-zinc-300 flex items-start gap-2 leading-relaxed"
          >
            <span className="text-amber-400 font-bold shrink-0 text-[11px]">-</span>
            <span>{renderInlineFormatting(content, `sub-${i}`)}</span>
          </div>
        );
        i++;
        continue;
      }

      if (trimmed.startsWith("• ") || trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
        const content = trimmed.substring(2);
        elements.push(
          <div
            key={`li-${i}`}
            className="ml-1 mt-1.5 mb-0.5 text-xs text-zinc-200 flex items-start gap-2 leading-relaxed"
          >
            <span className="text-emerald-400 font-bold shrink-0">•</span>
            <span>{renderInlineFormatting(content, `li-${i}`)}</span>
          </div>
        );
        i++;
        continue;
      }

      elements.push(
        <p key={`p-${i}`} className="text-xs text-zinc-200 leading-relaxed my-0.5">
          {renderInlineFormatting(trimmed, `p-${i}`)}
        </p>
      );
      i++;
    }

    return <div className="space-y-0.5">{elements}</div>;
  };

  return (
    <>
      {/* Floating Chat Trigger Button */}
      <button
        id="ai-trigger-floating"
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-6 right-6 p-3.5 btn-level-1 rounded-lg shadow-2xl flex items-center justify-center gap-2 group z-40 cursor-pointer"
        title="Buka AI Elektronika Assistant"
      >
        <Sparkles className="w-5 h-5 animate-pulse text-blue-300" />
        <span className="max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-300 ease-out font-black text-xs uppercase tracking-wider text-white whitespace-nowrap">
          AI Elektronika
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
        className={`fixed top-0 right-0 h-full w-full sm:w-[465px] bg-zinc-950 border-l border-zinc-800 shadow-2xl flex flex-col justify-between z-50 transition-transform duration-300 ease-in-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {/* Drawer Header + Mode Toggle + Context-Aware Bar */}
        <div className="bg-zinc-900 text-white border-b border-zinc-800">
          <div className="p-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-black tracking-wide truncate">
                  AI Elektronika Assistant
                </h3>
                <p className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider truncate">
                  Analis Pembinaan Personel · Diskomlekau
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                id="ai-clear-btn"
                type="button"
                onClick={clearChat}
                className="p-1.5 btn-level-icon transition-colors cursor-pointer"
                title="Bersihkan Obrolan"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                id="ai-close-btn"
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 btn-level-icon transition-colors cursor-pointer"
                aria-label="Tutup panel AI"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Toggle Mode: Cepat vs Analisis Mendalam */}
          <div className="px-3.5 pb-2.5 flex items-center gap-2">
            <div
              role="group"
              aria-label="Pilih mode analisis AI"
              className="grid grid-cols-2 w-full rounded-lg border border-zinc-700/80 bg-zinc-950 p-0.5"
            >
              <button
                id="ai-mode-fast"
                type="button"
                onClick={() => setAnalysisMode("fast")}
                className={`min-h-[34px] px-2.5 rounded-md text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  analysisMode === "fast"
                    ? "bg-sky-600 text-white shadow-xs"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Zap className="w-3.5 h-3.5 shrink-0" />
                <span>Cepat</span>
              </button>
              <button
                id="ai-mode-deep"
                type="button"
                onClick={() => setAnalysisMode("deep")}
                className={`min-h-[34px] px-2.5 rounded-md text-[11.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  analysisMode === "deep"
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Brain className="w-3.5 h-3.5 shrink-0" />
                <span>Analisis Mendalam</span>
              </button>
            </div>
          </div>

          {/* Context-Aware Indicator */}
          {activeScreenContext && (
            <div className="px-3.5 pb-2.5 flex items-start gap-1.5 text-[10.5px] text-zinc-300">
              <Eye className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
              <div className="min-w-0 leading-snug">
                <span className="text-sky-300 font-bold">
                  Konteks: {activeScreenContext.tabLabel}
                </span>
                <span className="text-zinc-500"> · </span>
                <span className="tabular-nums text-zinc-300">
                  {activeScreenContext.jumlahBarisTampil.toLocaleString("id-ID")} baris
                </span>
                {activeFilterChips.length > 0 && (
                  <span className="text-amber-300/90">
                    {" "}
                    · {activeFilterChips.slice(0, 3).join(" · ")}
                    {activeFilterChips.length > 3 ? ` +${activeFilterChips.length - 3}` : ""}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Message Panel */}
        <div className="flex-1 overflow-y-auto p-4 bg-zinc-950 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[94%] rounded-2xl p-3.5 shadow-md border ${
                  msg.role === "user"
                    ? "bg-emerald-950/40 text-emerald-300 border-emerald-900/50 rounded-br-none"
                    : "bg-zinc-900 text-zinc-100 border border-zinc-800 rounded-bl-none"
                }`}
              >
                {msg.role === "user" ? (
                  <p className="text-xs leading-relaxed whitespace-pre-line font-bold text-emerald-300">
                    {msg.text}
                  </p>
                ) : (
                  renderMessageText(msg.text)
                )}
              </div>
              <div className="flex items-center gap-2 mt-1 px-1 w-full max-w-[94%] justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[9px] text-zinc-500 font-extrabold font-mono shrink-0">
                    {msg.role === "user" ? "USER" : "ANALIS AI"}
                  </span>
                  {msg.modelUsed && (
                    <span
                      className={`text-[9px] font-mono px-1.5 py-0.5 rounded border truncate ${
                        msg.fallbackTriggered
                          ? "text-amber-300 bg-amber-950/40 border-amber-800/60 font-semibold"
                          : "text-zinc-400 bg-zinc-900 border-zinc-800"
                      }`}
                    >
                      {msg.modelUsed}
                    </span>
                  )}
                </div>
                {msg.role === "model" && (
                  <button
                    type="button"
                    onClick={() => handleCopy(msg.text, idx)}
                    className="p-1 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded transition-colors text-[10px] flex items-center gap-1 cursor-pointer shrink-0"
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

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-zinc-300 font-semibold p-2.5 bg-zinc-900 border border-zinc-800 rounded-lg max-w-[290px] shadow-sm">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
              <span>
                {analysisMode === "deep"
                  ? "Menjalankan Analisis Mendalam..."
                  : "Menghitung data & menyusun ringkasan..."}
              </span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Chips & Input */}
        <div className="p-3.5 border-t border-zinc-800 bg-zinc-950 space-y-2.5">
          {/* 4 Tombol Pertanyaan Cepat (Selalu tersedia) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {QUICK_CHIPS.map((chip, qIdx) => (
              <button
                key={qIdx}
                type="button"
                disabled={isLoading}
                onClick={() => void handleSend(chip)}
                className="px-2.5 py-2 text-left bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-sky-500/50 text-zinc-200 rounded-lg text-[10.5px] font-bold leading-tight transition-colors disabled:opacity-40 cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {messages.length === 1 && (
            <div className="space-y-1">
              <p className="text-[10px] font-bold text-sky-300 uppercase tracking-wider">
                Saran Pertanyaan Lanjutan:
              </p>
              <div className="flex flex-col gap-1">
                {SUGGESTIONS.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => void handleSend(s)}
                    className="p-2 text-left btn-level-3-inactive rounded-lg text-[11px] font-semibold flex items-center gap-2 cursor-pointer transition-all"
                  >
                    <MessageSquare className="w-3 h-3 text-sky-400 shrink-0" />
                    <span className="truncate">{s}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            id="ai-chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              id="ai-chat-input"
              type="text"
              placeholder='Contoh: "analisis data ini" atau "siapa urgent dirotasi?"'
              className="flex-1 border border-zinc-700 rounded-lg px-3.5 py-2.5 text-xs focus:outline-hidden focus:ring-1 focus:ring-sky-500 focus:bg-zinc-950 text-white placeholder-zinc-500 bg-zinc-900"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />
            <button
              id="ai-send-btn"
              type="submit"
              disabled={!inputValue.trim() || isLoading}
              className="p-2.5 btn-level-1 text-white rounded-lg transition-all disabled:opacity-40 cursor-pointer flex items-center justify-center shrink-0"
              aria-label="Kirim pertanyaan"
            >
              <Send className="w-4 h-4 text-blue-300" />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
