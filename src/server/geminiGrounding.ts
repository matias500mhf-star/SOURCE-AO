/**
 * Server-Side Google Search Grounding for Source AO Angola
 * Uses @google/genai Interactions API with gemini-4-hydrogen and google_search tool.
 */

import { GoogleGenAI } from '@google/genai';

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface SearchGroundingResult {
  ok: true;
  model: string;
  query: string;
  location: string;
  serviceArea?: string;
  summary: string;
  sources: GroundedSource[];
  generatedAt: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    const err = new Error('GEMINI_API_KEY is not configured in the server environment.');
    (err as any).statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function runAngolaSearchGrounding(params: {
  query: string;
  location?: string;
  serviceArea?: string;
}): Promise<SearchGroundingResult> {
  const query = String(params.query || '').trim();
  const location = String(params.location || 'Luanda').trim();
  const serviceArea = params.serviceArea ? String(params.serviceArea).trim() : undefined;

  if (!query) {
    const err = new Error('O termo de pesquisa é obrigatório para a pesquisa web com Google Search.');
    (err as any).statusCode = 400;
    throw err;
  }

  const ai = getGeminiClient();

  const promptParts = [
    `Pesquisa comercial e técnica em Angola para a HMATIAS (comercialhmatiasps.com / Source AO).`,
    `Produto ou serviço solicitado: "${query}".`,
    serviceArea ? `Área de serviço: ${serviceArea}.` : '',
    `Local de entrega / obra: ${location}, Angola.`,
    `Forneça uma síntese objetiva em português de Angola com:`,
    `1) Enquadramento técnico e especificações recomendadas a confirmar;`,
    `2) Potenciais canais de fornecimento, marcas comuns em Angola/Luanda ou normas aplicáveis;`,
    `3) Fatores de prazo logístico ou disponibilidade comercial a validar na cotação.`,
    `Baseie-se apenas em factos verificáveis encontrados na pesquisa Google Search e não invente preços fechados.`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: promptParts,
    system_instruction:
      'És um analista sénior de procurement e construção civil em Angola da HMATIAS. Responde em português claro, conciso e estruturado, distinguindo factos encontrados via Google Search de itens que carecem de confirmação comercial direta.',
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const sourcesByUrl = new Map<string, GroundedSource>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
              sourcesByUrl.set(ann.url, {
                url: ann.url,
                title: ann.title || ann.url,
              });
            }
          }
        }
      }
    }
  }

  return {
    ok: true,
    model: 'gemini-4-hydrogen',
    query,
    location,
    serviceArea,
    summary: (interaction.output_text || '').trim(),
    sources: Array.from(sourcesByUrl.values()),
    generatedAt: new Date().toISOString(),
  };
}
