import { requireSupabase } from '@/services/supabase';

export type AssistantMessage = { role: 'user' | 'assistant'; content: string };
export type ExtractedValue<T> = { value: T | null; evidence: string | null };
export type MedicalReportExtraction = {
  blood_group: ExtractedValue<string>;
  units: ExtractedValue<number>;
  needed_at: ExtractedValue<string>;
};

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke('medical-ai-assistant', { body });
  if (error) {
    const context = error.context;
    if (context instanceof Response) {
      try {
        const payload = await context.json() as { error?: unknown };
        if (typeof payload.error === 'string') throw new AssistantRequestError(payload.error);
      } catch (reason) {
        if (reason instanceof AssistantRequestError) throw new Error(reason.message);
      }
    }
    throw new Error('The assistant could not complete that request. Check your connection and try again.');
  }
  if (!data || typeof data !== 'object') throw new Error('The assistant returned an invalid response.');
  return data as T;
}

class AssistantRequestError extends Error {}

export async function askMedicalAssistant(messages: AssistantMessage[]): Promise<string> {
  const result = await invoke<{ answer?: unknown }>({ action: 'chat', consent: true, messages: messages.slice(-12) });
  if (typeof result.answer !== 'string' || !result.answer.trim()) throw new Error('The assistant returned an empty response.');
  return result.answer.trim();
}

export async function extractMedicalReport(reportId: string): Promise<MedicalReportExtraction> {
  const result = await invoke<{ extraction?: unknown }>({ action: 'extract_report', consent: true, reportId });
  const extraction = result.extraction as MedicalReportExtraction | undefined;
  if (!extraction || !isExtractedValue(extraction.blood_group, 'string')
    || !isExtractedValue(extraction.units, 'number') || !isExtractedValue(extraction.needed_at, 'string')) {
    throw new Error('The report extraction could not be verified. Please try again or enter the information manually.');
  }
  return extraction;
}

function isExtractedValue<T extends string | number>(value: unknown, type: T extends string ? 'string' : 'number'): value is ExtractedValue<T> {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { value?: unknown; evidence?: unknown };
  return (candidate.value === null || typeof candidate.value === type)
    && (candidate.evidence === null || typeof candidate.evidence === 'string');
}
