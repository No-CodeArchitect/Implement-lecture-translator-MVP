import { summarySchema, type LectureSummary } from "@/lib/validation/schemas";
import { serverEnv } from "@/lib/env";

export interface SummaryGenerator {
  generate(koreanTranscript: string, englishTranscript?: string): Promise<LectureSummary>;
}

export class OpenAISummaryGenerator implements SummaryGenerator {
  async generate(koreanTranscript: string, englishTranscript = "") {
    const env = serverEnv();
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.OPENAI_SUMMARY_MODEL,
        input: [
          {
            role: "system",
            content:
              "강의 자막을 한국어로 요약하세요. 반드시 JSON만 출력하고 overview, keyPoints(string[]), keyTerms({term,definition}[]), followUps(string[]) 키를 사용하세요.",
          },
          { role: "user", content: `한국어 자막:\n${koreanTranscript}\n\n참고용 영어 원문:\n${englishTranscript}` },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "lecture_summary",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                overview: { type: "string" },
                keyPoints: { type: "array", items: { type: "string" } },
                keyTerms: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: { term: { type: "string" }, definition: { type: "string" } },
                    required: ["term", "definition"],
                  },
                },
                followUps: { type: "array", items: { type: "string" } },
              },
              required: ["overview", "keyPoints", "keyTerms", "followUps"],
            },
          },
        },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`Summary generation failed (${response.status})`);
    const data = (await response.json()) as { output_text?: string; output?: Array<Record<string, unknown>> };
    let text = data.output_text;
    if (!text && Array.isArray(data.output)) {
      for (const item of data.output) {
        const content = item.content;
        if (!Array.isArray(content)) continue;
        for (const part of content as Array<Record<string, unknown>>) {
          if (typeof part.text === "string") text = part.text;
        }
      }
    }
    if (!text) throw new Error("Summary response did not contain output text");
    return summarySchema.parse(JSON.parse(text));
  }
}
