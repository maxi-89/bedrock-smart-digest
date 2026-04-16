import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

const bedrock = new BedrockRuntimeClient({ region: process.env.AWS_REGION ?? 'us-east-1' });

interface Candidate {
  title: string;
  url: string;
  content?: string;
}

interface InterestResult {
  name: string;
  label: string;
  maxItems: number;
  candidates: Candidate[];
}

interface SummarizerEvent {
  digestResults: InterestResult[];
}

interface ArticleOut {
  title: string;
  url: string;
  summary: string;
}

interface CategoryOut {
  label: string;
  articles: ArticleOut[];
}

// Finds the first top-level JSON array by tracking bracket depth,
// so trailing text or nested arrays don't corrupt the result.
function extractTopLevelArray(text: string): string | null {
  const start = text.indexOf('[');
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape)             { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"')         { inString = !inString; continue; }
    if (inString)           continue;
    if (ch === '[' || ch === '{') depth++;
    if (ch === ']' || ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

export const handler = async (event: SummarizerEvent): Promise<CategoryOut[]> => {
  const { digestResults } = event;

  const categories = digestResults.filter((d) => d.candidates.length > 0);

  if (categories.length === 0) return [];

  // Build compact input: only indices, titles, and snippet (no URLs)
  const compactInput = categories.map((cat, catIdx) => ({
    catIdx,
    label: cat.label,
    maxItems: cat.maxItems,
    items: cat.candidates.map((c, itemIdx) => ({
      i: itemIdx,
      t: c.title,
      c: (c.content ?? '').slice(0, 300),
    })),
  }));

  const prompt = `Sos un curador de noticias para un profesional argentino. Recibes categorias con articulos candidatos.
Para cada categoria selecciona los mejores articulos hasta el limite maxItems.
Criterios: prioriza noticias con datos concretos, impacto real o novedades verificables.
Descarta clickbait, titulos sensacionalistas, farandula disfrazada de tech, articulos sin informacion concreta, eventos locales sin relevancia general y duplicados.
Para cada articulo seleccionado escribe exactamente 2 oraciones de resumen en español, directas y sin exageraciones.
Tu respuesta debe comenzar con [ y terminar con ]. No incluyas explicaciones, notas, backticks ni ningun texto fuera del JSON.
Formato: [{"catIdx":N,"articles":[{"i":N,"summary":"..."}]}]

Categorias: ${JSON.stringify(compactInput)}`;

  const response = await bedrock.send(new InvokeModelCommand({
    modelId: 'anthropic.claude-3-haiku-20240307-v1:0',
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 4096,
      messages: [
        { role: 'user',      content: prompt },
        { role: 'assistant', content: '[' },
      ],
    }),
  }));

  // Bedrock omits the prefilled '[' from the response body — prepend it back
  const responseText = '[' + (JSON.parse(Buffer.from(response.body).toString()).content[0].text as string);

  const jsonStr = extractTopLevelArray(responseText);
  if (!jsonStr) {
    console.error('No JSON array in Bedrock response:', responseText.slice(0, 300));
    return [];
  }

  let bedrockResult: { catIdx: number; articles: { i: number; summary: string }[] }[];
  try {
    bedrockResult = JSON.parse(jsonStr);
  } catch (e) {
    console.error('Failed to parse Bedrock JSON:', jsonStr.slice(0, 300));
    return [];
  }

  const output: CategoryOut[] = bedrockResult.map((catResult) => {
    const cat = categories[catResult.catIdx];
    if (!cat) return null;
    const articles: ArticleOut[] = catResult.articles
      .map((a) => {
        const candidate = cat.candidates[a.i];
        if (!candidate) return null;
        return { title: candidate.title, url: candidate.url, summary: a.summary };
      })
      .filter((a): a is ArticleOut => a !== null);
    return { label: cat.label, articles };
  }).filter((c): c is CategoryOut => c !== null);

  return output;
};
