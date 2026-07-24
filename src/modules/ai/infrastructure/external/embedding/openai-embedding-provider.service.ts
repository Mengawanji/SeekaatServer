import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { AppConfigService } from '../../../../../config/app-config.service';
import { EMBEDDING_MODEL } from '../../../ai.constants';
import { IEmbeddingProvider } from './embedding-provider.interface';

@Injectable()
export class OpenAiEmbeddingProviderService implements IEmbeddingProvider {
  private readonly client: OpenAI;

  constructor(appConfig: AppConfigService) {
    this.client = new OpenAI({ apiKey: appConfig.openai.apiKey });
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const response = await this.client.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
    });

    return response.data.map((item) => item.embedding);
  }
}
