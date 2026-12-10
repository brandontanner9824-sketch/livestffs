import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.post('/api/ai/product-content', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    const { productName, brandName, categoryName, sku, condition, existingNotes } = req.body || {};
    if (!productName || typeof productName !== 'string') {
      return res.status(400).json({ error: 'productName is required.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      `Generate enterprise e-commerce product catalog content for SuppliesForSales.com.`,
      `Product Name: ${productName}`,
      brandName ? `Brand: ${brandName}` : '',
      categoryName ? `Category: ${categoryName}` : '',
      sku ? `SKU: ${sku}` : '',
      condition ? `Condition: ${condition}` : '',
      existingNotes ? `Notes: ${existingNotes}` : '',
      `Keep descriptions accurate, technical, concise, and conversion-focused without hype.`,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are a senior industrial and consumer e-commerce catalog merchandiser. Return crisp, factual JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            shortDescription: { type: Type.STRING },
            longDescription: { type: Type.STRING },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            specifications: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  key: { type: Type.STRING },
                  value: { type: Type.STRING },
                },
              },
            },
            seoTitle: { type: Type.STRING },
            seoDescription: { type: Type.STRING },
            seoKeywords: { type: Type.STRING },
            suggestedCategory: { type: Type.STRING },
            relatedKeywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate product content.';
    console.error('AI Product Content Error:', message);
    return res.status(500).json({ error: message });
  }
});

app.post('/api/ai/marketing-studio', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    const { contentType, topic, targetAudience, catalogSummary } = req.body || {};
    if (!topic || typeof topic !== 'string') {
      return res.status(400).json({ error: 'topic is required.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const prompt = [
      `Create enterprise e-commerce ${contentType || 'marketing campaign'} copy for SuppliesForSales.com.`,
      `Topic / Campaign Focus: ${topic}`,
      targetAudience ? `Target Audience: ${targetAudience}` : '',
      catalogSummary ? `Live Catalog Context: ${catalogSummary}` : '',
      `Never invent product technical specs, prices, or third-party links. Keep all copy SuppliesForSales.com native, trustworthy, and conversion-focused.`,
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an enterprise e-commerce growth, SEO, and content strategist for SuppliesForSales.com. Return clean JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            seoTitle: { type: Type.STRING },
            seoDescription: { type: Type.STRING },
            bodyCopy: { type: Type.STRING },
            ctaText: { type: Type.STRING },
            emailSubject: { type: Type.STRING },
            adHeadlines: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            crossSellIdeas: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            faqItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Marketing studio generation failed.';
    return res.status(500).json({ error: message });
  }
});

app.post('/api/ai/marketplace-intel', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    const { metricsSummary } = req.body || {};
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this multi-vendor marketplace snapshot for SuppliesForSales.com & Go-Carts.pro and produce actionable seller ranking, commission optimization, fraud/compliance checks, and demand recommendations:\n${JSON.stringify(metricsSummary || {})}`,
      config: {
        systemInstruction:
          'You are a multi-vendor marketplace operations & risk advisor. Return concise structured JSON.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            commissionRecommendations: { type: Type.ARRAY, items: { type: Type.STRING } },
            moderationAndRiskAlerts: { type: Type.ARRAY, items: { type: Type.STRING } },
            growthOpportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    return res.json(JSON.parse((response.text ?? '{}').trim()));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Marketplace analysis failed.';
    return res.status(500).json({ error: message });
  }
});

function extractMeasurementTokens(text: string): string[] {
  const matches = text.match(/\b\d+(?:[.,]\d+)?\s*(?:mm|cm|m|km|kg|g|mg|l|ml|w|kw|v|kv|hz|khz|bar|psi|rpm|a|ah|mah|db|dba|year|years|jahr|jahre|month|months|monate|%)\b/gi);
  return matches ? Array.from(new Set(matches.map((m) => m.toLowerCase().replace(/\s+/g, '')))) : [];
}

app.post('/api/ai/product-intelligence', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    const { action, product, availableCategories } = req.body || {};
    if (!product || typeof product !== 'object' || !product.productName) {
      return res.status(400).json({ error: 'Valid product payload with productName is required.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const sourceCorpus = JSON.stringify(product);
    const sourceTokens = new Set(extractMeasurementTokens(sourceCorpus));
    const targetLang = String(product.language || 'en').toLowerCase();

    if (action === 'rewrite_description') {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `STRICTLY FACTUAL ENTERPRISE CATALOGUE STRUCTURING TASK for SuppliesForSales.com.`,
          `Target Language Code (STRICT ISOLATION — output ONLY in this language): ${targetLang}`,
          `Mandatory Output Structure:`,
          `A) shortDescription (NOT one sentence; rich structured summary using clean headings + bullets, max 2000 chars):`,
          `   Include ONLY sections supported by facts in INPUT JSON:`,
          `   - Product Overview`,
          `   - Main Features (bullet list)`,
          `   - Key Benefits (bullet list)`,
          `   - Important Specifications (key: value bullets)`,
          `   - Compatibility / Dimensions / Capacity / Material (when present in input)`,
          `   - Package Contents & Important Notes`,
          `B) longDescription (Significantly more detailed than shortDescription, formatted cleanly with numbered section headings separated by blank lines):`,
          `   1. Product Introduction`,
          `   2. Main Features`,
          `   3. Benefits`,
          `   4. Applications`,
          `   5. Technical Information`,
          `   6. Package Contents`,
          `   7. Compatibility`,
          `   8. Warranty Information`,
          `   9. Delivery Information`,
          `   10. Additional Information`,
          `Strict Factual Rules:`,
          `1. Use ONLY facts, numbers, materials, dimensions, capabilities, warranty, and terms explicitly present in INPUT FIRESTORE PRODUCT.`,
          `2. NEVER invent specifications, dimensions, certifications, warranty periods, materials, compatibility claims, or features.`,
          `3. If technical specifications or dimensions are missing for a section, state concisely that additional documentation is listed under SKU reference rather than fabricating values.`,
          `4. Remove any external URLs, third-party seller names, or contact details if any remain.`,
          `5. Quote verbatim phrases from the input inside evidenceSnippets.`,
          `INPUT FIRESTORE PRODUCT:`,
          sourceCorpus,
        ].join('\n'),
        config: {
          systemInstruction:
            'You are a strict factual technical catalog editor. Never fabricate product facts or specifications. Produce a rich multi-part structured shortDescription and a full 10-section longDescription strictly grounded in input data.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              shortDescription: { type: Type.STRING },
              longDescription: { type: Type.STRING },
              highlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              specificationRows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                },
              },
              faqItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                },
              },
              evidenceSnippets: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        shortDescription?: string;
        longDescription?: string;
        highlights?: string[];
        specificationRows?: Array<{ key: string; value: string }>;
        faqItems?: Array<{ question: string; answer: string }>;
        evidenceSnippets?: string[];
      };

      const emittedText = JSON.stringify(parsed);
      const emittedTokens = extractMeasurementTokens(emittedText);
      const flaggedUnverifiedTokens = emittedTokens.filter((tok) => !sourceTokens.has(tok));

      return res.json({
        ...parsed,
        factVerified: flaggedUnverifiedTokens.length === 0,
        flaggedUnverifiedTokens,
      });
    }

    if (action === 'classify_and_extract') {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `STRICTLY FACTUAL CLASSIFICATION & ATTRIBUTE EXTRACTION TASK.`,
          `Target Language: ${targetLang}`,
          Array.isArray(availableCategories) && availableCategories.length > 0
            ? `Available Store Categories: ${availableCategories.slice(0, 80).join(' | ')}`
            : '',
          `Rules:`,
          `1. Classify Main Category, Subcategory, Department, and Product Type based strictly on the product name and existing description.`,
          `2. Extract attributes (Colour, Material, Dimensions, Weight, Capacity, Power, Voltage, Features, Compatibility) ONLY if explicitly stated in the INPUT JSON.`,
          `3. Include verbatim evidenceSnippets supporting every extracted attribute.`,
          `INPUT FIRESTORE PRODUCT:`,
          sourceCorpus,
        ]
          .filter(Boolean)
          .join('\n'),
        config: {
          systemInstruction:
            'You are a factual catalog taxonomy & attribute extraction engine. Never guess or fabricate unstated attributes.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mainCategory: { type: Type.STRING },
              subcategory: { type: Type.STRING },
              department: { type: Type.STRING },
              productType: { type: Type.STRING },
              detectedBrand: { type: Type.STRING },
              extractedAttributes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING },
                    value: { type: Type.STRING },
                    evidence: { type: Type.STRING },
                  },
                },
              },
              seoTitle: { type: Type.STRING },
              seoDescription: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              evidenceSnippets: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      return res.json(JSON.parse((response.text ?? '{}').trim()));
    }

    return res.status(400).json({ error: 'Unsupported action. Use rewrite_description or classify_and_extract.' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI Product Intelligence error.';
    console.error('AI Product Intelligence Error:', message);
    return res.status(500).json({ error: message });
  }
});

app.post('/api/ai/autonomous-ops', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
      });
    }

    const { opsSummary, websiteName } = req.body || {};
    if (!opsSummary || typeof opsSummary !== 'object') {
      return res.status(400).json({ error: 'opsSummary object is required.' });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        `You are the Autonomous Marketplace Operations Director for ${String(websiteName || 'SuppliesForSales.com')} (multi-store ecosystem: SuppliesForSales.com, Go-Carts.pro, AnimalInVendita.com).`,
        `Generate a crisp, factual executive operations briefing grounded EXCLUSIVELY in the live operational metrics JSON below.`,
        `STRICT RULES:`,
        `1. Never invent product specifications, pricing changes, revenue figures, or metrics not present in the input JSON.`,
        `2. Clearly separate safe automated actions (formatting, SEO metadata, internal link cleanup, category verification) from actions requiring explicit Administrator approval (pricing, publishing drafts, supplier POs, deletions).`,
        `3. Keep every bullet concise, specific, and immediately actionable.`,
        `LIVE OPERATIONAL SNAPSHOT:`,
        JSON.stringify(opsSummary).slice(0, 14000),
      ].join('\n'),
      config: {
        systemInstruction:
          'You are an enterprise e-commerce autonomous operations director. Return strictly grounded, high-signal executive JSON with zero fabricated data.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            topRisks: { type: Type.ARRAY, items: { type: Type.STRING } },
            immediateSafeActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            adminApprovalPriorities: { type: Type.ARRAY, items: { type: Type.STRING } },
            revenueAndGrowthLevers: { type: Type.ARRAY, items: { type: Type.STRING } },
            multiWebsiteStrategy: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    return res.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Autonomous Operations AI briefing failed.';
    console.error('Autonomous Ops AI Error:', message);
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  const PORT = 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SuppliesForSales.com server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
