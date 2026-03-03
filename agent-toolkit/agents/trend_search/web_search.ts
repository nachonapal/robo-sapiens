// ============================================================
// AUTONOMOUS FACTORY — Web Search Client
// Wraps Tavily (primary) or Brave Search (fallback) for
// real-time web + social media searches.
// ============================================================

import Anthropic from "@anthropic-ai/sdk";

// ─── Claude tool definition ─────────────────────────────────

export const WEB_SEARCH_TOOL: Anthropic.Tool = {
  name: "web_search",
  description:
    "Search the web for real-time information about trends, business needs, social media discussions, and market signals. " +
    "Supports site-scoped queries like 'site:reddit.com AI tools' to target specific platforms.",
  input_schema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "The search query. Use site: prefix to target specific platforms (e.g., site:reddit.com, site:twitter.com).",
      },
      num_results: {
        type: "number",
        description: "Number of results to return (1-20, default 10).",
      },
    },
    required: ["query"],
  },
};

// ─── Types ──────────────────────────────────────────────────

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

interface TavilyResponse {
  results: Array<{
    title: string;
    url: string;
    content: string;
    score: number;
  }>;
}

interface BraveSearchResponse {
  web?: {
    results: Array<{
      title: string;
      url: string;
      description: string;
    }>;
  };
}

// ─── Client ─────────────────────────────────────────────────

export class WebSearchClient {
  private tavilyKey?: string;
  private braveKey?: string;

  constructor() {
    this.tavilyKey = process.env.TAVILY_API_KEY;
    this.braveKey = process.env.BRAVE_SEARCH_API_KEY;

    if (!this.tavilyKey && !this.braveKey) {
      console.warn(
        "[web-search] No search API key found. Set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY."
      );
    }
  }

  async search(query: string, numResults = 10): Promise<WebSearchResult[]> {
    if (this.tavilyKey) {
      return this.searchTavily(query, numResults);
    }
    if (this.braveKey) {
      return this.searchBrave(query, numResults);
    }
    throw new Error(
      "No search API configured. Set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY in your environment."
    );
  }

  private async searchTavily(query: string, numResults: number): Promise<WebSearchResult[]> {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: this.tavilyKey,
        query,
        max_results: Math.min(numResults, 20),
        search_depth: "advanced",
        include_answer: false,
      }),
    });

    if (!response.ok) {
      throw new Error(`Tavily search failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as TavilyResponse;

    return data.results.map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content.slice(0, 500),
      source: new URL(r.url).hostname,
    }));
  }

  private async searchBrave(query: string, numResults: number): Promise<WebSearchResult[]> {
    const params = new URLSearchParams({
      q: query,
      count: String(Math.min(numResults, 20)),
    });

    const response = await fetch(
      `https://api.search.brave.com/res/v1/web/search?${params}`,
      {
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip",
          "X-Subscription-Token": this.braveKey!,
        },
      }
    );

    if (!response.ok) {
      throw new Error(`Brave search failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as BraveSearchResponse;

    return (data.web?.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.description.slice(0, 500),
      source: new URL(r.url).hostname,
    }));
  }
}
