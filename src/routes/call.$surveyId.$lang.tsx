import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { nextAgentTurn } from "@/lib/survey.functions";
import { langByCode } from "@/lib/languages";
import { Mic, MicOff, PhoneOff, Loader2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/call/$surveyId/$lang")({
  head: () => ({ meta: [{ title: "Voice Survey — KrishiVaani" }] }),
  component: CallPage,
});

type Turn = { role: "agent" | "farmer"; text: string; questionId?: string };

function CallPage() {
  const { surveyId, lang } = Route.useParams();
  const language = langByCode(lang);
  const nextTurn = useServerFn(nextAgentTurn);

  const [started, setStarted] = useState(false);
  const [farmerName, setFarmerName] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<Turn[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [agentThinking, setAgentThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [agentSpeaking, setAgentSpeaking] = useState(false);
  const [complete, setComplete] = useState(false);

  type SR = {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
    onend: (() => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    start: () => void;
    stop: () => void;
  };
  const recognitionRef = useRef<SR | null>(null);
  const transcriptRef = useRef<Turn[]>([]);
  const answersRef = useRef<Record<string, string>>({});

  useEffect(() => { transcriptRef.current = transcript; }, [transcript]);
  useEffect(() => { answersRef.current = answers; }, [answers]);

  function speak(text: string): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) { resolve(); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = language.bcp47;
      u.rate = 0.95;
      const voices = window.speechSynthesis.getVoices();
      const v = voices.find((vo) => vo.lang === language.bcp47) || voices.find((vo) => vo.lang.startsWith(language.code));
      if (v) u.voice = v;
      u.onend = () => { setAgentSpeaking(false); resolve(); };
      u.onerror = () => { setAgentSpeaking(false); resolve(); };
      setAgentSpeaking(true);
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    });
  }

  function listen(): Promise<string> {
    return new Promise((resolve, reject) => {
      const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
      const SRClass = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (!SRClass) { reject(new Error("Voice recognition not supported. Please use Chrome or Edge.")); return; }
      const rec = new SRClass();
      rec.lang = language.bcp47;
      rec.interimResults = false;
      rec.continuous = false;
      let finalText = "";
      rec.onresult = (e) => {
        for (let i = 0; i < e.results.length; i++) {
          if (e.results[i].isFinal) finalText += e.results[i][0].transcript + " ";
        }
      };
      rec.onend = () => { setListening(false); resolve(finalText.trim()); };
      rec.onerror = (e) => { setListening(false); reject(new Error(e.error)); };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    });
  }

  async function runAgentTurn(currentTranscript: Turn[]) {
    setAgentThinking(true);
    try {
      const res = await nextTurn({ data: { surveyId, language: lang, transcript: currentTranscript } });
      setAgentThinking(false);

      const newTranscript: Turn[] = [...currentTranscript, { role: "agent", text: res.speak, questionId: res.currentQuestionId }];
      setTranscript(newTranscript);

      let newAnswers = answersRef.current;
      if (res.extractedAnswerEnglish && res.answerForQuestionId) {
        newAnswers = { ...newAnswers, [res.answerForQuestionId]: res.extractedAnswerEnglish };
        setAnswers(newAnswers);
      }

      // Persist
      if (sessionId) {
        await supabase.from("sessions").update({
          transcript: newTranscript,
          answers_english: newAnswers,
          status: res.isComplete ? "completed" : "in_progress",
          completed_at: res.isComplete ? new Date().toISOString() : null,
        }).eq("id", sessionId);
      }

      await speak(res.speak);

      if (res.isComplete) { setComplete(true); return; }

      // Listen for farmer reply
      try {
        const reply = await listen();
        if (!reply) {
          await speak(language.code === "en" ? "Sorry, I didn't catch that. Please try again." : res.speak);
          return runAgentTurn(newTranscript);
        }
        const updated: Turn[] = [...newTranscript, { role: "farmer", text: reply }];
        setTranscript(updated);
        return runAgentTurn(updated);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Mic error");
      }
    } catch (e) {
      setAgentThinking(false);
      toast.error(e instanceof Error ? e.message : "Agent error");
    }
  }

  async function startCall() {
    // Warm up voices
    if (typeof window !== "undefined") window.speechSynthesis.getVoices();

    const { data, error } = await supabase.from("sessions").insert({
      survey_id: surveyId, language: lang, farmer_name: farmerName || null, status: "in_progress",
    }).select().single();
    if (error) { toast.error(error.message); return; }
    setSessionId(data.id);
    setStarted(true);
    await runAgentTurn([]);
  }

  function endCall() {
    recognitionRef.current?.stop();
    if (typeof window !== "undefined") window.speechSynthesis.cancel();
    setComplete(true);
  }

  if (!started) {
    return (
      <div className="min-h-screen grid place-items-center bg-background bg-grain px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-xl">
          <div className="mx-auto size-16 rounded-full bg-primary grid place-items-center text-primary-foreground font-display text-2xl">
            {language.native[0]}
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold">{language.native} Survey</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            A voice agent will call you and ask a few questions in {language.native}. Please allow microphone access.
          </p>
          <input
            value={farmerName} onChange={(e) => setFarmerName(e.target.value)}
            placeholder={language.code === "en" ? "Your name (optional)" : "नाम (वैकल्पिक)"}
            className="mt-6 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          <button onClick={startCall} className="mt-4 w-full rounded-md bg-primary py-3 font-medium text-primary-foreground inline-flex items-center justify-center gap-2">
            <Mic className="size-4" /> Start call
          </button>
          <p className="mt-3 text-xs text-muted-foreground">Best in Chrome or Edge on a phone or laptop.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-background to-muted">
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
        <div className={`size-40 rounded-full bg-primary grid place-items-center text-primary-foreground font-display text-5xl ${agentSpeaking ? "pulse-ring" : ""}`}>
          {language.native[0]}
        </div>
        <div className="mt-6 text-sm font-medium uppercase tracking-wider text-muted-foreground">
          {complete ? "Call ended" : agentThinking ? "Thinking..." : agentSpeaking ? "Agent speaking" : listening ? "Listening..." : "Connecting"}
        </div>

        <div className="mt-8 max-w-xl w-full space-y-3 text-left max-h-[40vh] overflow-y-auto">
          {transcript.slice(-6).map((t, i) => (
            <div key={i} className={`rounded-lg px-4 py-3 text-sm ${t.role === "agent" ? "bg-card border border-border" : "bg-primary/10 ml-8"}`}>
              <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">{t.role === "agent" ? "Agent" : "You"}</div>
              {t.text}
            </div>
          ))}
          {agentThinking && <Loader2 className="size-5 animate-spin text-muted-foreground mx-auto" />}
        </div>
      </div>

      <div className="border-t border-border bg-card p-4 flex justify-center gap-3">
        {complete ? (
          <div className="text-center">
            <p className="font-medium">Thank you! Your answers have been recorded.</p>
          </div>
        ) : (
          <>
            <button disabled={!listening} className="rounded-full size-12 grid place-items-center bg-muted text-muted-foreground">
              {listening ? <Mic className="size-5 text-primary" /> : <MicOff className="size-5" />}
            </button>
            <button onClick={endCall} className="rounded-full size-12 grid place-items-center bg-destructive text-destructive-foreground">
              <PhoneOff className="size-5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
