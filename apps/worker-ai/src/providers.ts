import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModelV1 } from 'ai';
import type { AiProviderType } from '@omnihub/shared';

export interface ProviderConfig {
  providerType: AiProviderType;
  apiKey: string;
  baseUrl?: string | null;
  modelName: string;
}

export function createLanguageModel(config: ProviderConfig): LanguageModelV1 {
  switch (config.providerType) {
    case 'openai': {
      const openai = createOpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? undefined,
      });
      return openai(config.modelName);
    }
    case 'anthropic': {
      const anthropic = createAnthropic({
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? undefined,
      });
      return anthropic(config.modelName);
    }
    case 'google': {
      const google = createGoogleGenerativeAI({
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? undefined,
      });
      return google(config.modelName);
    }
    case 'groq': {
      const groq = createGroq({
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? undefined,
      });
      return groq(config.modelName);
    }
    case 'deepseek': {
      const deepseek = createOpenAICompatible({
        name: 'deepseek',
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? 'https://api.deepseek.com/v1',
      });
      return deepseek(config.modelName);
    }
    case 'mistral': {
      const mistral = createOpenAICompatible({
        name: 'mistral',
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? 'https://api.mistral.ai/v1',
      });
      return mistral(config.modelName);
    }
    case 'openrouter': {
      const openrouter = createOpenAICompatible({
        name: 'openrouter',
        apiKey: config.apiKey,
        baseURL: config.baseUrl ?? 'https://openrouter.ai/api/v1',
      });
      return openrouter(config.modelName);
    }
    case 'ollama': {
      const ollama = createOpenAICompatible({
        name: 'ollama',
        apiKey: config.apiKey || 'ollama',
        baseURL: config.baseUrl ?? 'http://localhost:11434/v1',
      });
      return ollama(config.modelName);
    }
    default:
      throw new Error(`Provider não suportado: ${String(config.providerType)}`);
  }
}
