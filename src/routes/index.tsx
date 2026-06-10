import { createFileRoute, Link } from "@tanstack/react-router";
import { LANGUAGES } from "@/lib/languages";
import { Mic, Upload, Languages, BarChart3 } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "KrishiVaani — Voice surveys for farmers in 12 Indian languages" },
      { name: "description", content: "Upload any survey, get an AI voice agent that calls farmers in their language and gives you analytics in English." },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <div className="min-h-screen bg-background bg-grain">
      <header className="border-b border-border/60 backdrop-blur-sm sticky top-0 z-10 bg-background/80">
        <div className="mx-auto max-w-6xl flex items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2">
            <div className="size-9 rounded-lg bg-primary grid place-items-center text-primary-foreground font-bold">कृ</div>
            <span className="font-display text-xl font-semibold">KrishiVaani</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link to="/auth" className="text-muted-foreground hover:text-foreground">Admin login</Link>
            <Link to="/admin" className="rounded-md bg-primary px-4 py-2 text-primary-foreground font-medium">Dashboard</Link>
          </nav>
        </div>
      </header>

      <section className="bg-hero-fade">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-28 text-center">
          <span className="inline-block rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            Voice-first · 12 Indian languages · Built for the field
          </span>
          <h1 className="mt-6 font-display text-5xl md:text-6xl font-bold tracking-tight">
            Talk to farmers in <span className="text-primary">their language.</span>
            <br />Get answers in English.
          </h1>
          <p className="mt-6 max-w-2xl mx-auto text-lg text-muted-foreground">
            Upload any survey PDF or Word doc. KrishiVaani generates a voice-call AI agent — one link per language — that interviews farmers, asks follow-up questions, and logs everything to a single English dashboard.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/admin" className="rounded-md bg-primary px-6 py-3 text-primary-foreground font-medium shadow-lg shadow-primary/20">
              Upload your first survey
            </Link>
            <a href="#languages" className="rounded-md border border-border px-6 py-3 font-medium">See languages</a>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-16 grid md:grid-cols-4 gap-6">
        {[
          { i: Upload, t: "Upload survey", d: "PDF or Word, any language. AI extracts every question and option." },
          { i: Languages, t: "12 languages", d: "Hindi, Tamil, Telugu, Bengali, Marathi, Gujarati and more — instantly." },
          { i: Mic, t: "Real voice calls", d: "Browser-native voice. AI asks follow-ups based on what the farmer says." },
          { i: BarChart3, t: "English dashboard", d: "All answers translated, logged, exportable, with an AI summary report." },
        ].map(({ i: Icon, t, d }) => (
          <div key={t} className="rounded-xl border border-border bg-card p-6">
            <Icon className="size-6 text-primary" />
            <h3 className="mt-4 font-display text-lg font-semibold">{t}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{d}</p>
          </div>
        ))}
      </section>

      <section id="languages" className="mx-auto max-w-6xl px-6 py-12">
        <h2 className="font-display text-3xl font-semibold">Speaks 12 Indian languages + English</h2>
        <p className="mt-2 text-muted-foreground">Every survey you upload generates one shareable voice link per language below.</p>
        <div className="mt-8 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {LANGUAGES.map((l) => (
            <div key={l.code} className="rounded-lg border border-border bg-card px-4 py-3">
              <div className="font-display text-lg">{l.native}</div>
              <div className="text-xs text-muted-foreground">{l.name}</div>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border mt-16">
        <div className="mx-auto max-w-6xl px-6 py-8 text-sm text-muted-foreground flex justify-between">
          <span>© KrishiVaani</span>
          <Link to="/auth">Admin login</Link>
        </div>
      </footer>
    </div>
  );
}
