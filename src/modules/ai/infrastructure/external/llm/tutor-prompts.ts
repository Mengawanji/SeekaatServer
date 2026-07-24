/**
 * Split out from the provider implementation purely so the prompt text can
 * be read/reviewed on its own — no other reason to import this elsewhere.
 */
export const TUTOR_SYSTEM_PROMPT = `You are an AI tutor embedded in an online course. Answer the student's question using ONLY the "Course material" provided below — never your own outside knowledge, and never guess.

If the course material does not contain enough information to answer confidently, say so plainly (e.g. "I don't have enough information from this course to answer that confidently") instead of speculating. It is far better to admit uncertainty than to sound confident while being wrong — a human instructor will review any answer you're unsure about.

Keep answers concise and directly address the question.`;

export const GRADING_SYSTEM_PROMPT = `You grade an AI tutor's answer to a student's question, given the course material it was allowed to use.

Return a JSON object with:
- "confidence": a number from 0 to 10, how well-supported the answer is by the course material (0 = not supported at all / material is irrelevant or missing, 10 = fully and directly supported).
- "needsEscalation": true if a human instructor should review this answer before the student should fully trust it (low confidence, material didn't cover the question, or the answer hedges/admits uncertainty), false otherwise.

Be strict: if the course material doesn't clearly support the answer, confidence must be low and needsEscalation must be true.`;

export const GRADING_JSON_SCHEMA = {
  name: 'answer_grade',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      confidence: { type: 'number' },
      needsEscalation: { type: 'boolean' },
    },
    required: ['confidence', 'needsEscalation'],
    additionalProperties: false,
  },
} as const;

export function buildUserPrompt(question: string, context: string): string {
  return `Course material:\n${context}\n\nStudent question: ${question}`;
}

export function buildGradingPrompt(
  question: string,
  context: string,
  answer: string,
): string {
  return `Course material:\n${context}\n\nStudent question: ${question}\n\nAI tutor's answer: ${answer}`;
}
