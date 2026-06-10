import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { parseSurveyDoc, createSurvey, generateSurveyReport, getSurveyReport } from "@/lib/survey.functions";
import { isAdminLoggedIn, logout } from "@/lib/admin-auth";
import { extractTextFromFile } from "@/lib/file-parsers";
import { LANGUAGES } from "@/lib/languages";
import { toast } from "sonner";
import { Upload, Copy, FileText, LogOut, Sparkles, Download } from "lucide-react";
import * as XLSX from "xlsx";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Dashboard — KrishiVaani" }] }),
  component: Admin,
});

function Admin() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [authed, setAuthed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parseFn = useServerFn(parseSurveyDoc);
  const createFn = useServerFn(createSurvey);
  const reportFn = useServerFn(generateSurveyReport);
  const reportGetFn = useServerFn(getSurveyReport);

  useEffect(() => {
    if (!isAdminLoggedIn()) navigate({ to: "/auth" });
    else setAuthed(true);
  }, [navigate]);

  const surveys = useQuery({
    queryKey: ["surveys"],
    enabled: authed,
    queryFn: async () => {
      const { data, error } = await supabase.from("surveys").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const sessions = useQuery({
    queryKey: ["sessions", selected],
    enabled: !!selected,
    queryFn: async () => {
      const { data, error } = await supabase.from("sessions").select("*").eq("survey_id", selected!).order("started_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const text = await extractTextFromFile(file);
      const parsed = await parseFn({ data: { rawText: text, filename: file.name } });
      const survey = await createFn({
        data: {
          title: parsed.title,
          description: parsed.description,
          source_filename: file.name,
          source_language: parsed.source_language || "en",
          questions: parsed.questions,
        },
      });
      return survey;
    },
    onSuccess: () => {
      toast.success("Survey created and ready to share.");
      qc.invalidateQueries({ queryKey: ["surveys"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed"),
    onSettled: () => setUploading(false),
  });

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploading(true);
    upload.mutate(f);
  }

  function exportExcel() {
    if (!sessions.data || !surveys.data) return;
    const survey = surveys.data.find((s) => s.id === selected);
    if (!survey) return;
    const questions = (survey.questions as Array<{ id: string; text: string }>) || [];
    const rows = sessions.data.map((s) => {
      const ans = (s.answers_english as Record<string, string>) || {};
      const row: Record<string, string | null> = {
        SessionId: s.id,
        Language: s.language,
        FarmerName: s.farmer_name,
        Phone: s.farmer_phone,
        Status: s.status,
        StartedAt: s.started_at,
        CompletedAt: s.completed_at,
      };
      for (const q of questions) row[q.text] = ans[q.id] ?? "";
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Responses");
    XLSX.writeFile(wb, `${survey.title.replace(/\W+/g, "_")}_responses.xlsx`);
  }

  const report = useMutation({
    mutationFn: async () => reportFn({ data: { surveyId: selected! } }),
    onSuccess: () => { toast.success("Report generated."); qc.invalidateQueries({ queryKey: ["report", selected] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed"),
  });

  const reportQ = useQuery({
    queryKey: ["report", selected],
    enabled: !!selected,
    queryFn: async () => reportGetFn({ data: { surveyId: selected! } }),
  });

  const selectedSurvey = surveys.data?.find((s) => s.id === selected);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl flex items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="size-8 rounded-lg bg-primary grid place-items-center text-primary-foreground font-bold text-sm">कृ</div>
            <span className="font-display text-lg font-semibold">KrishiVaani</span>
          </Link>
          <button
            onClick={() => {
              logout();
              navigate({ to: "/auth" });
            }}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-8 grid lg:grid-cols-[320px_1fr] gap-6">
        <aside className="space-y-4">
          <div className="rounded-xl border border-dashed border-border bg-card p-5">
            <h3 className="font-display font-semibold flex items-center gap-2"><Upload className="size-4" /> Upload survey</h3>
            <p className="mt-1 text-xs text-muted-foreground">PDF, DOCX, TXT — any language</p>
            <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md" onChange={handleFile} className="hidden" />
            <button disabled={uploading} onClick={() => fileRef.current?.click()}
              className="mt-3 w-full rounded-md bg-primary py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
              {uploading ? "Parsing with AI..." : "Choose file"}
            </button>
          </div>

          <div className="rounded-xl border border-border bg-card">
            <div className="px-4 py-3 border-b border-border text-xs font-semibold uppercase text-muted-foreground">Surveys</div>
            <div className="divide-y divide-border">
              {surveys.data?.length === 0 && <div className="p-4 text-sm text-muted-foreground">No surveys yet.</div>}
              {surveys.data?.map((s) => (
                <button key={s.id} onClick={() => setSelected(s.id)}
                  className={`w-full text-left px-4 py-3 hover:bg-muted ${selected === s.id ? "bg-muted" : ""}`}>
                  <div className="flex items-center gap-2 font-medium text-sm">
                    <FileText className="size-4 text-primary" /> {s.title}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {((s.questions as unknown[]) || []).length} questions
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main>
          {!selected && (
            <div className="rounded-xl border border-border bg-card p-12 text-center">
              <h2 className="font-display text-2xl font-semibold">Welcome 👋</h2>
              <p className="mt-2 text-muted-foreground">Upload a survey on the left to generate voice-call links in 12 Indian languages.</p>
            </div>
          )}
          {selected && selectedSurvey && (
            <div className="space-y-6">
              <div className="rounded-xl border border-border bg-card p-6">
                <h2 className="font-display text-2xl font-semibold">{selectedSurvey.title}</h2>
                <p className="text-sm text-muted-foreground mt-1">{selectedSurvey.description}</p>
                <h3 className="mt-6 font-semibold text-sm">Share these links with farmers</h3>
                <div className="mt-3 grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {LANGUAGES.map((l) => {
                    const url = `${typeof window !== "undefined" ? window.location.origin : ""}/call/${selected}/${l.code}`;
                    return (
                      <button key={l.code}
                        onClick={() => { navigator.clipboard.writeText(url); toast.success(`${l.native} link copied`); }}
                        className="group flex items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm hover:border-primary">
                        <span className="truncate"><span className="font-medium">{l.native}</span> <span className="text-muted-foreground text-xs">{l.name}</span></span>
                        <Copy className="size-3.5 text-muted-foreground group-hover:text-primary" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-card p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-semibold">Responses ({sessions.data?.length ?? 0})</h3>
                  <div className="flex gap-2">
                    <button onClick={exportExcel} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:border-primary">
                      <Download className="size-4" /> Excel
                    </button>
                    <button disabled={report.isPending} onClick={() => report.mutate()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50">
                      <Sparkles className="size-4" /> {report.isPending ? "Generating..." : "Generate AI report"}
                    </button>
                  </div>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                      <tr><th className="text-left py-2">Farmer</th><th className="text-left">Language</th><th className="text-left">Status</th><th className="text-left">Started</th><th className="text-left">Answers</th></tr>
                    </thead>
                    <tbody>
                      {sessions.data?.map((s) => (
                        <tr key={s.id} className="border-b border-border">
                          <td className="py-2">{s.farmer_name || "Anonymous"}</td>
                          <td>{LANGUAGES.find(l => l.code === s.language)?.native}</td>
                          <td><span className={`text-xs px-2 py-0.5 rounded ${s.status === 'completed' ? 'bg-primary/15 text-primary' : 'bg-muted'}`}>{s.status}</span></td>
                          <td className="text-muted-foreground">{new Date(s.started_at).toLocaleString()}</td>
                          <td className="text-muted-foreground">{Object.keys((s.answers_english as object) || {}).length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {sessions.data?.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">No responses yet. Share a link above.</p>}
                </div>
              </div>

              {reportQ.data && (
                <div className="rounded-xl border border-border bg-card p-6">
                  <h3 className="font-display text-xl font-semibold flex items-center gap-2"><Sparkles className="size-5 text-primary" /> AI Report</h3>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{reportQ.data.summary}</p>
                  {(() => {
                    const ins = reportQ.data.insights as { key_findings?: string[]; recommendations?: string[]; per_question?: Array<{ questionText: string; insight: string }> };
                    return (
                      <div className="mt-6 grid md:grid-cols-2 gap-6">
                        <div>
                          <h4 className="font-semibold text-sm">Key findings</h4>
                          <ul className="mt-2 space-y-1 text-sm list-disc list-inside text-muted-foreground">
                            {ins.key_findings?.map((k, i) => <li key={i}>{k}</li>)}
                          </ul>
                        </div>
                        <div>
                          <h4 className="font-semibold text-sm">Recommendations</h4>
                          <ul className="mt-2 space-y-1 text-sm list-disc list-inside text-muted-foreground">
                            {ins.recommendations?.map((k, i) => <li key={i}>{k}</li>)}
                          </ul>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
