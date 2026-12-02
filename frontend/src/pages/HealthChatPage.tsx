import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/Button";
import { sendHealthQuestion, type HealthChatResponse } from "@/api/health_chat";
import { useProfile } from "@/hooks/useProfile";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  keyPoints?: string[];
  nextSteps?: string[];
  disclaimer?: string;
  emergency?: boolean;
  reportContextRequested?: boolean;
  reportContextAvailable?: boolean;
  reportsInContext?: number;
}

interface ChatRequest {
  message: string;
  includeReports: boolean;
  profileId: string;
  history: { role: "user" | "assistant"; content: string }[];
}

const SUGGESTED_QUESTIONS = [
  "What does hemoglobin measure?",
  "What does a reference range mean?",
  "How can I prepare for a doctor visit?",
];

function paragraphs(text: string) {
  return text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
}

export function HealthChatPage() {
  const { currentProfile } = useProfile();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [includeReports, setIncludeReports] = useState(false);

  useEffect(() => {
    setMessages([]);
    setDraft("");
    setError("");
    setIncludeReports(false);
  }, [currentProfile?.id]);

  const chatMutation = useMutation<HealthChatResponse, { detail?: string }, ChatRequest>({
    mutationFn: (request) => sendHealthQuestion(
      request.message,
      request.includeReports,
      request.history,
      request.profileId,
    ),
    onSuccess: (result, request) => {
      // Do not show one family profile's answer after the user switches profiles mid-request.
      if (localStorage.getItem("current_profile_id") !== request.profileId) return;
      setMessages((current) => [...current, {
        role: "assistant",
        text: result.answer,
        keyPoints: result.key_points,
        nextSteps: result.next_steps,
        disclaimer: result.disclaimer,
        emergency: result.emergency,
        reportContextRequested: request.includeReports,
        reportContextAvailable: typeof result.reports_in_context === "number",
        reportsInContext: result.reports_in_context,
      }]);
      setError("");
    },
    onError: (reason, request) => {
      if (localStorage.getItem("current_profile_id") === request.profileId) {
        setError(reason?.detail || "The assistant could not respond. Please try again.");
      }
    },
  });

  const submitQuestion = (question: string) => {
    const message = question.trim();
    const profileId = currentProfile?.id;
    if (!message || !profileId || chatMutation.isPending) return;

    const history = messages.slice(-8).map((item) => ({
      role: item.role,
      content: [item.text, ...(item.keyPoints || [])].join("\n"),
    }));
    setMessages((current) => [...current, { role: "user", text: message }]);
    setDraft("");
    setError("");
    chatMutation.mutate({ message, includeReports, profileId, history });
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    submitQuestion(draft);
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-4xl space-y-5 pb-8">
        <header className="rounded-3xl bg-gradient-to-br from-primary-700 to-teal-700 px-6 py-7 text-white shadow-sm sm:px-8">
          <div className="flex items-center gap-3">
            <div aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-2xl bg-white/15 text-xl">✦</div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/75">Health companion</p>
              <h1 className="text-2xl font-bold">Ask a health question</h1>
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-white/85">
            Get a clear explanation of health terms, common tests, or your confirmed blood results.
            This assistant provides education, not diagnosis or treatment.
          </p>
          <p className="mt-2 text-xs text-white/70">Chatting for: {currentProfile?.name || "your active profile"}</p>
        </header>

        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5" aria-label="Report context settings">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={includeReports}
              onChange={(event) => setIncludeReports(event.target.checked)}
              className="mt-1 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            <span>
              <span className="block text-sm font-semibold text-gray-900">Include my confirmed blood reports</span>
              <span className="mt-1 block text-xs leading-5 text-gray-500">
                When enabled, the assistant can use recent confirmed results for {currentProfile?.name || "this profile"}. Only confirmed results are sent to the AI provider with your question. Unreviewed uploads are not included.
              </span>
            </span>
          </label>
        </section>

        <section aria-live="polite" aria-label="Chat messages" className="min-h-[380px] space-y-5 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 sm:p-6">
          {messages.length === 0 && (
            <div className="mx-auto max-w-xl py-10 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary-50 text-2xl text-primary-700" aria-hidden="true">✦</div>
              <h2 className="mt-4 text-lg font-semibold text-gray-900">How can I help you understand your health?</h2>
              <p className="mt-2 text-sm text-gray-500">Ask one clear question. I’ll keep the answer focused and easy to follow.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((question) => (
                  <button
                    key={question}
                    type="button"
                    onClick={() => submitQuestion(question)}
                    disabled={chatMutation.isPending || !currentProfile}
                    className="rounded-full border border-gray-200 bg-white px-3 py-2 text-left text-xs text-gray-700 transition hover:border-primary-300 hover:bg-primary-50 disabled:opacity-50"
                  >
                    {question}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <div key={`${message.role}-${index}`} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
              {message.role === "user" ? (
                <div className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary-700 px-4 py-3 text-sm leading-6 text-white shadow-sm">
                  {message.text}
                </div>
              ) : (
                <article className={`w-full max-w-[92%] rounded-2xl rounded-bl-md border p-4 shadow-sm sm:p-5 ${
                  message.emergency ? "border-red-200 bg-red-50" : "border-gray-200 bg-white"
                }`}>
                  {message.reportContextRequested && (
                    <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800">
                      <span aria-hidden="true">●</span>
                      {message.emergency
                        ? "Report data wasn't used for urgent guidance"
                        : !message.reportContextAvailable
                          ? "Report-aware chat update is not active on the server yet"
                          : message.reportsInContext
                        ? `Used ${message.reportsInContext} confirmed report${message.reportsInContext === 1 ? "" : "s"}`
                        : "No confirmed report data was available"}
                    </div>
                  )}
                  <div className={`space-y-3 text-sm leading-6 ${message.emergency ? "text-red-900" : "text-gray-800"}`}>
                    {paragraphs(message.text).map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}
                  </div>
                  {!!message.keyPoints?.length && (
                    <div className="mt-4 rounded-xl bg-primary-50/70 p-3.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-primary-900">Key points</h3>
                      <ul className="mt-2 space-y-2">
                        {message.keyPoints.map((point, pointIndex) => (
                          <li key={pointIndex} className="flex gap-2 text-sm leading-5 text-gray-700">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary-600" aria-hidden="true" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!!message.nextSteps?.length && (
                    <div className="mt-3 rounded-xl border border-gray-100 p-3.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">What you can do next</h3>
                      <ul className="mt-2 space-y-2">
                        {message.nextSteps.map((step, stepIndex) => (
                          <li key={stepIndex} className="flex gap-2 text-sm leading-5 text-gray-700">
                            <span className="font-semibold text-teal-700" aria-hidden="true">{stepIndex + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {message.disclaimer && <p className="mt-4 border-t border-gray-100 pt-3 text-[11px] leading-5 text-gray-500">{message.disclaimer}</p>}
                </article>
              )}
            </div>
          ))}

          {chatMutation.isPending && (
            <div className="flex justify-start" role="status">
              <div className="rounded-2xl rounded-bl-md border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600 shadow-sm">
                Preparing a focused response…
              </div>
            </div>
          )}
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        </section>

        <form onSubmit={submit} className="rounded-2xl border border-gray-200 bg-white p-3 shadow-sm">
          <label className="sr-only" htmlFor="health-question">Your question</label>
          <div className="flex items-end gap-3">
            <textarea
              id="health-question"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={2000}
              rows={2}
              placeholder="For example: What does this result measure?"
              className="min-h-12 flex-1 resize-y rounded-xl border border-gray-200 px-3 py-2.5 text-sm leading-5 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
            <Button type="submit" isLoading={chatMutation.isPending} disabled={!draft.trim() || !currentProfile || chatMutation.isPending}>Send</Button>
          </div>
          <p className="mt-2 px-1 text-[11px] leading-5 text-gray-400">This chat is not saved. Your question and recent chat turns are sent to the AI provider to answer. Avoid sharing identifying information. For urgent symptoms, contact local emergency services.</p>
        </form>
      </div>
    </DashboardLayout>
  );
}
