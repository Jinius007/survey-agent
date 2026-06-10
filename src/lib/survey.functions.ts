import { createServerFn } from "@tanstack/react-start";
import { generateText, Output } from "ai";
import { z } from "zod";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

function getGateway() {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("Missing LOVABLE_API_KEY");
  return createLovableAiGatewayProvider(key);
}

// ====== 1) Parse a survey document into structured questions ======
const QuestionSchema = z.object({
  id: z.string(),
  text: z.string(),
  type: z.enum(["open", "single_choice", "multi_choice", "numeric", "yes_no"]),
  options: z.array(z.string()).optional(),
  follow_up_hints: z.string().optional(),
});

export const parseSurveyDoc = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ rawText: z.string().min(10).max(60000), filename: z.string().optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const gateway = getGateway();
    const { output } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      output: Output.object({
        schema: z.object({
          title: z.string(),
          description: z.string(),
          source_language: z.string(),
          questions: z.array(QuestionSchema).min(1).max(40),
        }),
      }),
      prompt: `You extract a structured survey from a raw document. Identify each question, classify type (open / single_choice / multi_choice / numeric / yes_no), and list options if present. Generate short id like "q1". Add a brief follow_up_hints note describing what a good probing follow-up might cover (e.g. brand name, quantity, frequency). Detect the language of the source.

DOCUMENT:
"""
${data.rawText}
"""`,
    });
    return output;
  });

// ====== 2) Conversational turn ======
// Given survey + language + transcript so far, decide the next agent utterance.
type Turn = { role: "agent" | "farmer"; text: string; questionId?: string };

export const nextAgentTurn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        surveyId: z.string().uuid(),
        language: z.string(),
        transcript: z.array(
          z.object({
            role: z.enum(["agent", "farmer"]),
            text: z.string(),
            questionId: z.string().optional(),
          }),
        ),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { data: survey, error } = await supabaseAdmin
      .from("surveys")
      .select("title, description, questions")
      .eq("id", data.surveyId)
      .single();
    if (error || !survey) throw new Error("Survey not found");

    const gateway = getGateway();
    const transcript = (data.transcript as Turn[])
      .map((t) => `${t.role === "agent" ? "AGENT" : "FARMER"}: ${t.text}`)
      .join("\n");

    const { output } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      output: Output.object({
        schema: z.object({
          speak: z.string().describe("What the agent should say next, in the target language."),
          currentQuestionId: z.string().describe("Which survey question this turn relates to, or 'intro'/'closing'."),
          isFollowUp: z.boolean(),
          isComplete: z.boolean().describe("True only when every survey question has been answered satisfactorily."),
          extractedAnswerEnglish: z.string().optional().describe("If the farmer just answered a question, the English-translated answer."),
          answerForQuestionId: z.string().optional(),
        }),
      }),
      prompt: `You are a warm, patient AI agent conducting a voice survey with an Indian farmer. Speak ONLY in the language with code "${data.language}" (use the script natural to that language).

SURVEY TITLE: ${survey.title}
DESCRIPTION: ${survey.description ?? ""}
QUESTIONS (JSON):
${JSON.stringify(survey.questions, null, 2)}

RULES:
- If transcript is empty, start with a 1-sentence friendly greeting + first question.
- Ask ONE thing at a time. Keep utterances short (under 25 words).
- Listen to the previous farmer reply: if vague, incomplete, or interesting, ask ONE clarifying follow-up (isFollowUp=true). Otherwise move to the next survey question.
- When a question gets a clear answer, set extractedAnswerEnglish (translated to English) and answerForQuestionId.
- After ALL questions answered, give a short thank-you closing and set isComplete=true.
- Never speak English unless the language code is "en".

TRANSCRIPT SO FAR:
${transcript || "(empty - start the call)"}
`,
    });
    return output;
  });

// ====== 3) Generate AI report from all sessions of a survey ======
export const generateSurveyReport = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ surveyId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { data: survey } = await supabaseAdmin
      .from("surveys")
      .select("title, description, questions")
      .eq("id", data.surveyId)
      .single();
    const { data: sessions } = await supabaseAdmin
      .from("sessions")
      .select("language, answers_english, status, farmer_name, started_at")
      .eq("survey_id", data.surveyId);
    if (!survey) throw new Error("Survey not found");

    const gateway = getGateway();
    const { output } = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      output: Output.object({
        schema: z.object({
          summary: z.string().describe("A 2-4 paragraph executive narrative of the findings."),
          key_findings: z.array(z.string()).min(1).max(8),
          per_question: z.array(
            z.object({
              questionId: z.string(),
              questionText: z.string(),
              insight: z.string(),
              distribution: z.array(z.object({ label: z.string(), count: z.number() })).optional(),
            }),
          ),
          recommendations: z.array(z.string()).min(1).max(6),
        }),
      }),
      prompt: `Analyze responses from a multilingual farmer survey and produce a clear English report.

SURVEY: ${survey.title}
${survey.description ?? ""}

QUESTIONS:
${JSON.stringify(survey.questions, null, 2)}

RESPONSES (${sessions?.length ?? 0} sessions, all answers translated to English):
${JSON.stringify(sessions ?? [], null, 2)}

Produce an executive summary, key findings, per-question insights with simple count distributions where it makes sense (group similar free-text answers), and actionable recommendations. If there is too little data, say so honestly.`,
    });

    await supabaseAdmin.from("survey_reports").upsert(
      {
        survey_id: data.surveyId,
        summary: output.summary,
        insights: JSON.parse(JSON.stringify(output)),
        generated_at: new Date().toISOString(),
      },
      { onConflict: "survey_id" },
    );

    return output;
  });

// ====== 4) Create a survey (admin) ======
import { requireAdminAuth } from "@/integrations/supabase/admin-auth-middleware";

export const createSurvey = createServerFn({ method: "POST" })
  .middleware([requireAdminAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        title: z.string().min(1),
        description: z.string().optional(),
        source_filename: z.string().optional(),
        source_language: z.string().default("en"),
        questions: z.array(QuestionSchema),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { data: row, error } = await supabaseAdmin
      .from("surveys")
      .insert({
        title: data.title,
        description: data.description,
        source_filename: data.source_filename,
        source_language: data.source_language,
        questions: data.questions,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

// ====== 5) Fetch survey report (admin) ======
export const getSurveyReport = createServerFn({ method: "POST" })
  .middleware([requireAdminAuth])
  .inputValidator((d: unknown) => z.object({ surveyId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { data: report, error } = await supabaseAdmin
      .from("survey_reports")
      .select("*")
      .eq("survey_id", data.surveyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return report;
  });
