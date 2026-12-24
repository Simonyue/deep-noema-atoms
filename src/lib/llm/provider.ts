import { GoogleGenAI } from '@google/genai';

export type SupportedModel =
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.5-flash'
  | 'gemini-3.1-pro-preview';

export const FAST_ROUTER_MODEL: SupportedModel = 'gemini-3.5-flash-lite';
export const FAST_ENGINEER_MODEL: SupportedModel = 'gemini-3.5-flash';
export const DEFAULT_ENGINEER_MODEL: SupportedModel = 'gemini-3.1-pro-preview';

export const SUPPORTED_MODELS: SupportedModel[] = [
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-pro-preview',
];

export interface LLMMessage {
  role: 'user' | 'model';
  text: string;
}

export interface LLMGenerateOptions {
  model: SupportedModel;
  systemInstruction: string;
  messages: LLMMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  responseMimeType?: 'text/plain' | 'application/json';
  apiKey?: string;
  signal?: AbortSignal;
}

/**
 * Model-agnostic LLM Provider interface.
 * To add Claude / OpenAI / DeepSeek or Race Mode multi-model support,
 * implement this interface and register the provider in getLLMProvider().
 */
export interface LLMProvider {
  readonly id: string;
  generateText(options: LLMGenerateOptions): Promise<string>;
  streamText(options: LLMGenerateOptions): AsyncIterable<string>;
}

function resolveApiKey(overrideKey?: string): string {
  const key = (overrideKey || process.env.GEMINI_API_KEY || '').trim();
  if (!key) {
    throw new Error(
      '未配置 GEMINI_API_KEY。请在环境变量中设置 GEMINI_API_KEY，或在右上角设置中填入你的 Google AI Studio Key。'
    );
  }
  return key;
}

export function sanitizeModel(
  model?: string,
  fallback: SupportedModel = DEFAULT_ENGINEER_MODEL
): SupportedModel {
  if (model && (SUPPORTED_MODELS as string[]).includes(model)) {
    return model as SupportedModel;
  }
  return fallback;
}

class GeminiProvider implements LLMProvider {
  readonly id = 'gemini';

  async generateText(options: LLMGenerateOptions): Promise<string> {
    const ai = new GoogleGenAI({ apiKey: resolveApiKey(options.apiKey) });
    const response = await ai.models.generateContent({
      model: options.model,
      contents: options.messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction: options.systemInstruction,
        temperature: options.temperature ?? 0.4,
        maxOutputTokens: options.maxOutputTokens ?? 8192,
        responseMimeType: options.responseMimeType ?? 'text/plain',
      },
    });
    return response.text ?? '';
  }

  async *streamText(options: LLMGenerateOptions): AsyncIterable<string> {
    const ai = new GoogleGenAI({ apiKey: resolveApiKey(options.apiKey) });
    const stream = await ai.models.generateContentStream({
      model: options.model,
      contents: options.messages.map((m) => ({
        role: m.role,
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction: options.systemInstruction,
        temperature: options.temperature ?? 0.35,
        maxOutputTokens: options.maxOutputTokens ?? 16384,
        responseMimeType: options.responseMimeType ?? 'text/plain',
      },
    });

    for await (const chunk of stream) {
      if (options.signal?.aborted) break;
      const text = chunk.text;
      if (text) {
        yield text;
      }
    }
  }
}

const geminiProvider = new GeminiProvider();

export function getLLMProvider(): LLMProvider {
  return geminiProvider;
}
