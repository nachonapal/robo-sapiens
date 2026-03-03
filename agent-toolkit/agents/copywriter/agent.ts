// ============================================================
// AUTONOMOUS FACTORY — Copywriter Agent
//
// The voice of the product. Generates all written content
// that users and prospects will read before, during, and
// after they experience the product.
//
// Execution phases:
//   1. GTM context        — Build market intelligence baseline
//   2. Landing page       — Hero, features, social proof, CTA
//   3. Email sequences    — Welcome, onboarding, re-engagement
//   4. UI microcopy       — Tooltips, errors, empty states, CTAs
//   5. Help documentation — Getting started guide, FAQs
//   6. Social content     — Launch tweets, LinkedIn posts
//   7. SEO metadata       — Title tags, meta descriptions, OG
// ============================================================

import { BaseAgent } from "../base/agent";
import {
  AgentRole,
  ArtifactType,
  AgentExecutionResult,
  ProductContext,
  Task,
} from "../../shared/types";
import { MemoryStore } from "../../memory/store";
import { buildGTMContext, GTMContext } from "../gtm/market_intelligence";

// ─── LLM output shapes ──────────────────────────────────────

interface LandingPageCopy {
  hero: {
    headline: string;
    subheadline: string;
    primaryCTA: string;
    secondaryCTA: string;
    socialProof: string;      // e.g. "Trusted by 500+ teams"
  };
  features: Array<{
    headline: string;
    body: string;
    icon: string;             // Emoji or icon name
  }>;
  benefits: Array<{
    stat: string;             // e.g. "3x faster"
    description: string;
  }>;
  testimonialTemplate: {
    quote: string;
    name: string;
    title: string;
    company: string;
  };
  pricing: {
    headline: string;
    subheadline: string;
    tiers: Array<{
      name: string;
      price: string;
      description: string;
      features: string[];
      cta: string;
      highlighted: boolean;
    }>;
  };
  faq: Array<{
    question: string;
    answer: string;
  }>;
  footer: {
    tagline: string;
    copyright: string;
  };
}

interface EmailSequence {
  sequences: Array<{
    name: string;
    trigger: string;
    emails: Array<{
      delayDays: number;
      subject: string;
      preheader: string;
      body: string;
      cta: string;
      ctaUrl: string;
    }>;
  }>;
}

interface Microcopy {
  emptyStates: Array<{ context: string; title: string; description: string; cta: string }>;
  errorMessages: Array<{ code: string; userMessage: string; action: string }>;
  tooltips: Array<{ feature: string; text: string }>;
  buttonLabels: Array<{ action: string; label: string; confirmLabel?: string }>;
  onboarding: Array<{ step: string; title: string; description: string }>;
}

interface HelpDocs {
  gettingStarted: {
    title: string;
    introduction: string;
    steps: Array<{ title: string; content: string }>;
  };
  faqPage: Array<{ category: string; questions: Array<{ q: string; a: string }> }>;
  glossary: Array<{ term: string; definition: string }>;
}

interface SocialContent {
  launchTweets: string[];
  linkedInPost: string;
  productHuntTagline: string;
  productHuntDescription: string;
  hashTags: string[];
}

interface SEOMetadata {
  pages: Array<{
    route: string;
    title: string;
    description: string;
    ogTitle: string;
    ogDescription: string;
    keywords: string[];
  }>;
  structuredData: string;   // JSON-LD for homepage
}

// ─── Agent ──────────────────────────────────────────────────

export class CopywriterAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.COPYWRITER, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const gtm = buildGTMContext(context.prd!, context.product.name);
    return `You are the Copywriter Agent in an autonomous software factory. You write copy that converts.

## Product: ${context.product.name}
${context.product.description}

## Voice & Tone
- Clear over clever — users should understand immediately
- Confident but not arrogant
- Human and direct — no corporate jargon
- Benefit-led — always answer "so what?" for the reader
- Urgency without pressure

## Target Customer
${gtm.icp.segment} — specifically: ${gtm.icp.jobTitles.join(", ")}
Pain points: ${gtm.icp.painPoints.join("; ")}

## Positioning
${gtm.positioning.fullStatement}

## Value Proposition
${gtm.valueProposition}

## Core Message Pillars
${gtm.messagingPillars.map((p, i) => `${i + 1}. ${p}`).join("\n")}

## Competitive Context
We beat: ${context.prd?.marketContext.topCompetitors.join(", ")}
Our edge: ${context.prd?.marketContext.differentiators.join("; ")}

## Copy Rules
- Headlines: specific and outcome-focused, not generic ("Cut deployment time by 80%" not "Improve your workflow")
- Body: max 2 sentences before a break — white space is your friend
- CTAs: verb + outcome ("Start shipping faster" not "Get started")
- Social proof: concrete numbers whenever possible
- Never: "revolutionary", "game-changing", "disruptive", "synergy", "leverage"`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, prd } = context;

    if (!prd) {
      return { success: false, output: {}, error: "PRD is required for copywriting." };
    }

    await this.log(product.id, "info", "Copywriter Agent starting...", {
      product: product.name,
      targetUsers: prd.targetUsers,
      competitors: prd.marketContext.topCompetitors,
    });

    try {
      // ── Phase 1: GTM context ───────────────────────────────
      await this.log(product.id, "info", "Phase 1: Building GTM context...");
      const gtm = buildGTMContext(prd, product.name);
      await this.log(product.id, "info", `GTM context ready`, {
        launchTier: gtm.launchTier,
        valueProposition: gtm.valueProposition,
        icp: gtm.icp.segment,
      });

      // ── Phase 2: Landing page ──────────────────────────────
      await this.log(product.id, "info", "Phase 2: Writing landing page copy...");
      const landingPage = await this.writeLandingPage(gtm, context);

      // ── Phase 3: Email sequences ───────────────────────────
      await this.log(product.id, "info", "Phase 3: Writing email sequences...");
      const emails = await this.writeEmailSequences(gtm, context);

      // ── Phase 4: UI microcopy ──────────────────────────────
      await this.log(product.id, "info", "Phase 4: Writing UI microcopy...");
      const microcopy = await this.writeMicrocopy(gtm, context);

      // ── Phase 5: Help documentation ────────────────────────
      await this.log(product.id, "info", "Phase 5: Writing help documentation...");
      const helpDocs = await this.writeHelpDocs(gtm, context);

      // ── Phase 6: Social content ────────────────────────────
      await this.log(product.id, "info", "Phase 6: Writing social content...");
      const social = await this.writeSocialContent(gtm, context);

      // ── Phase 7: SEO metadata ──────────────────────────────
      await this.log(product.id, "info", "Phase 7: Writing SEO metadata...");
      const seo = await this.writeSEOMetadata(gtm, context);

      await this.log(product.id, "info", "Copywriter Agent complete ✓");

      return {
        success: true,
        output: {
          landingPageSections: Object.keys(landingPage).length,
          emailSequences: emails.sequences.length,
          totalEmails: emails.sequences.reduce((s, seq) => s + seq.emails.length, 0),
          microcopyItems: Object.values(microcopy).flat().length,
          helpDocPages: helpDocs.faqPage.length,
          socialPosts: social.launchTweets.length + 1,
          seoPages: seo.pages.length,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `Landing Page Copy — ${product.name}`,
            this.formatLandingPageArtifact(landingPage, product.name),
            { type: "landing_page" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `Email Sequences — ${product.name}`,
            this.formatEmailArtifact(emails, product.name),
            { type: "email_sequences", sequences: emails.sequences.length }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `UI Microcopy — ${product.name}`,
            this.formatMicrocopyArtifact(microcopy, product.name),
            { type: "microcopy" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `Help Documentation — ${product.name}`,
            this.formatHelpDocsArtifact(helpDocs, product.name),
            { type: "help_docs" }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.MARKETING_BRIEF,
            `Social & SEO Content — ${product.name}`,
            this.formatSocialSEOArtifact(social, seo, product.name),
            { type: "social_seo" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Brand Voice",
            `Target: ${gtm.icp.segment}, competitors: ${prd.marketContext.topCompetitors.join(", ")}`,
            `Clear, direct, benefit-led. Tone: confident but approachable.`,
            "B2B software buyers are sophisticated and time-poor. They want clarity and proof, not enthusiasm. Every word must earn its place.",
            ["Corporate formal (rejected: creates distance)", "Casual/playful (rejected: undermines credibility for professional buyers)"]
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Copywriter Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 2: Landing page ────────────────────────────────

  private async writeLandingPage(gtm: GTMContext, context: ProductContext): Promise<LandingPageCopy> {
    const { product, prd } = context;
    const prompt = `Write complete landing page copy for ${product.name}.

Value proposition: ${gtm.valueProposition}
Target customer: ${gtm.icp.segment} — ${gtm.icp.jobTitles.join(", ")}
Top pain points: ${gtm.icp.painPoints.join("; ")}
Differentiators: ${prd!.marketContext.differentiators.join("; ")}
Key features: ${gtm.keyFeatureBenefits.map((f) => f.feature).join(", ")}
Competitors: ${prd!.marketContext.topCompetitors.join(", ")}
Launch tier: ${gtm.launchTier}

Return JSON with this exact shape:
{
  "hero": {
    "headline": "Outcome-focused, specific, max 8 words",
    "subheadline": "1-2 sentences expanding on headline with key benefit",
    "primaryCTA": "Verb + outcome, max 4 words",
    "secondaryCTA": "Secondary action, max 4 words",
    "socialProof": "Credibility line e.g. '500+ teams ship faster with us'"
  },
  "features": [
    { "headline": "Feature benefit headline", "body": "2 sentences explaining the feature's real value", "icon": "emoji" }
  ],
  "benefits": [
    { "stat": "Specific metric e.g. '10x faster'", "description": "What that means in practice" }
  ],
  "testimonialTemplate": {
    "quote": "Authentic-sounding quote about a specific outcome",
    "name": "Alex Chen",
    "title": "Relevant job title",
    "company": "Plausible company name"
  },
  "pricing": {
    "headline": "Pricing section headline",
    "subheadline": "Risk reversal line",
    "tiers": [
      { "name": "Tier name", "price": "$X/mo", "description": "Who this is for", "features": ["feature list"], "cta": "Tier CTA", "highlighted": false }
    ]
  },
  "faq": [
    { "question": "Common objection phrased as question", "answer": "Honest, reassuring answer" }
  ],
  "footer": {
    "tagline": "Short memorable tagline",
    "copyright": "© 2024 ${product.name}. All rights reserved."
  }
}`;

    return this.thinkJSON<LandingPageCopy>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 3: Email sequences ─────────────────────────────

  private async writeEmailSequences(gtm: GTMContext, context: ProductContext): Promise<EmailSequence> {
    const { product, prd } = context;
    const prompt = `Write email sequences for ${product.name}.

Target: ${gtm.icp.segment}
Value prop: ${gtm.valueProposition}
Key features: ${gtm.keyFeatureBenefits.slice(0, 3).map((f) => f.feature).join(", ")}
Launch tier: ${gtm.launchTier}

Write 3 email sequences:
1. Welcome sequence (3 emails): New signup → First value moment → Account setup
2. Onboarding sequence (4 emails): Day 1 activation → Feature discovery → Team invite → Success check-in
3. Re-engagement (2 emails): Inactive 14 days → Final attempt at day 30

Return JSON:
{
  "sequences": [
    {
      "name": "string",
      "trigger": "What triggers this sequence",
      "emails": [
        {
          "delayDays": 0,
          "subject": "Email subject line (no ALL CAPS, no spam triggers)",
          "preheader": "Preview text (complements subject, max 90 chars)",
          "body": "Full email body in markdown. Personal, conversational. 150-250 words. Include {{first_name}} personalization. Clear single CTA at end.",
          "cta": "CTA button text",
          "ctaUrl": "/dashboard or /feature-path"
        }
      ]
    }
  ]
}`;

    return this.thinkJSON<EmailSequence>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 4: Microcopy ───────────────────────────────────

  private async writeMicrocopy(gtm: GTMContext, context: ProductContext): Promise<Microcopy> {
    const arch = context.architecture;
    const features = context.prd!.coreFeatures.map((f) => f.title);
    const prompt = `Write UI microcopy for ${context.product.name}.

Product features: ${features.join(", ")}
User personas: ${gtm.icp.jobTitles.join(", ")}
Brand voice: Clear, direct, helpful. Human. Never robotic or apologetic.

Return JSON:
{
  "emptyStates": [
    {
      "context": "Which screen/feature this is for",
      "title": "Friendly empty state title",
      "description": "1 sentence explaining what goes here and how to get started",
      "cta": "Action to take"
    }
  ],
  "errorMessages": [
    {
      "code": "error_type e.g. auth_failed, not_found, rate_limited",
      "userMessage": "Plain English explanation. Tell them what happened and what to do.",
      "action": "Button or link text for recovery action"
    }
  ],
  "tooltips": [
    {
      "feature": "Feature or UI element name",
      "text": "1 sentence explaining what it does and why it matters"
    }
  ],
  "buttonLabels": [
    {
      "action": "What the button does",
      "label": "Button text (verb + context)",
      "confirmLabel": "Confirmation dialog text if destructive action"
    }
  ],
  "onboarding": [
    {
      "step": "Step identifier",
      "title": "Short step title",
      "description": "1-2 sentences. Tell them what to do and what they'll get."
    }
  ]
}`;

    return this.thinkJSON<Microcopy>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 5: Help docs ───────────────────────────────────

  private async writeHelpDocs(gtm: GTMContext, context: ProductContext): Promise<HelpDocs> {
    const features = context.prd!.coreFeatures.slice(0, 5).map((f) => f.title);
    const prompt = `Write help documentation for ${context.product.name}.

Key features: ${features.join(", ")}
User: ${gtm.icp.segment}
Common objections/confusion points: ${gtm.icp.objections.slice(0, 3).join("; ")}

Return JSON:
{
  "gettingStarted": {
    "title": "Getting started guide title",
    "introduction": "1 paragraph welcoming the reader and setting expectations",
    "steps": [
      {
        "title": "Step title (imperative verb)",
        "content": "2-3 sentences. Exact instructions. What to click, what to expect."
      }
    ]
  },
  "faqPage": [
    {
      "category": "Category name",
      "questions": [
        {
          "q": "Question exactly as a user would ask it",
          "a": "Direct, complete answer. 2-4 sentences."
        }
      ]
    }
  ],
  "glossary": [
    {
      "term": "Product-specific term or concept",
      "definition": "Plain English definition. No jargon."
    }
  ]
}`;

    return this.thinkJSON<HelpDocs>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 6: Social content ──────────────────────────────

  private async writeSocialContent(gtm: GTMContext, context: ProductContext): Promise<SocialContent> {
    const prompt = `Write social media launch content for ${context.product.name}.

Value prop: ${gtm.valueProposition}
Elevator pitch: ${gtm.elevatorPitch}
Key differentiator: ${context.prd!.marketContext.differentiators[0]}
Target: ${gtm.icp.segment}

Return JSON:
{
  "launchTweets": [
    "Tweet 1: Problem/solution format, max 280 chars, no hashtags mid-tweet",
    "Tweet 2: Bold claim with proof point, max 280 chars",
    "Tweet 3: Personal story angle, max 280 chars",
    "Tweet 4: Feature highlight with clear benefit, max 280 chars",
    "Tweet 5: Social proof / traction tweet, max 280 chars"
  ],
  "linkedInPost": "Full LinkedIn launch post. 150-300 words. Hook first line. Tell the story of why this product exists. End with clear CTA. Professional but human.",
  "productHuntTagline": "Tagline for Product Hunt (max 60 chars, no 'the' at start, no 'app/tool/platform')",
  "productHuntDescription": "Product Hunt description (150-200 words). Tell the problem story. Explain the solution. List top 3 features as bullets. Invite upvotes.",
  "hashTags": ["relevant", "hashtags", "without", "hash", "symbol"]
}`;

    return this.thinkJSON<SocialContent>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Phase 7: SEO metadata ────────────────────────────────

  private async writeSEOMetadata(gtm: GTMContext, context: ProductContext): Promise<SEOMetadata> {
    const { product, prd } = context;
    const prompt = `Write SEO metadata for ${product.name}.

Value prop: ${gtm.valueProposition}
Target keywords: ${gtm.icp.segment}, ${prd!.coreFeatures.slice(0, 3).map((f) => f.title).join(", ")}
Competitors: ${prd!.marketContext.topCompetitors.join(", ")}

Return JSON:
{
  "pages": [
    {
      "route": "/",
      "title": "Homepage title (50-60 chars, include product name and primary keyword)",
      "description": "Meta description (150-160 chars, include value prop and CTA)",
      "ogTitle": "OG title for social sharing (can be catchier than meta title)",
      "ogDescription": "OG description (1-2 sentences, benefit-focused)",
      "keywords": ["primary keyword", "secondary keywords"]
    }
  ],
  "structuredData": "JSON-LD SoftwareApplication schema as a JSON string for the homepage"
}

Include routes: /, /features, /pricing, /login, /register`;

    return this.thinkJSON<SEOMetadata>(this.getSystemPrompt(context), prompt, context);
  }

  // ─── Artifact formatters ─────────────────────────────────

  private formatLandingPageArtifact(copy: LandingPageCopy, productName: string): string {
    return `# Landing Page Copy — ${productName}

## Hero Section
**Headline**: ${copy.hero.headline}
**Subheadline**: ${copy.hero.subheadline}
**Primary CTA**: [${copy.hero.primaryCTA}]
**Secondary CTA**: ${copy.hero.secondaryCTA}
**Social Proof**: ${copy.hero.socialProof}

---

## Features Section
${copy.features.map((f, i) => `### Feature ${i + 1}: ${f.icon} ${f.headline}
${f.body}`).join("\n\n")}

---

## Proof Points
${copy.benefits.map((b) => `- **${b.stat}** — ${b.description}`).join("\n")}

---

## Testimonial Template
> "${copy.testimonialTemplate.quote}"
>
> — **${copy.testimonialTemplate.name}**, ${copy.testimonialTemplate.title} at ${copy.testimonialTemplate.company}

---

## Pricing Section
**Headline**: ${copy.pricing.headline}
**Subheadline**: ${copy.pricing.subheadline}

${copy.pricing.tiers.map((t) => `### ${t.highlighted ? "⭐ " : ""}${t.name} — ${t.price}
*${t.description}*
${t.features.map((f) => `- ${f}`).join("\n")}
CTA: **${t.cta}**`).join("\n\n")}

---

## FAQ
${copy.faq.map((q) => `**${q.question}**\n${q.answer}`).join("\n\n")}

---

## Footer
*${copy.footer.tagline}*
${copy.footer.copyright}

---
*Generated by Copywriter Agent — Autonomous Software Factory*`;
  }

  private formatEmailArtifact(emails: EmailSequence, productName: string): string {
    return `# Email Sequences — ${productName}

${emails.sequences.map((seq) => `## ${seq.name}
**Trigger**: ${seq.trigger}
**Emails**: ${seq.emails.length}

${seq.emails.map((email, i) => `### Email ${i + 1} ${email.delayDays > 0 ? `(Day ${email.delayDays})` : "(Immediate)"}
**Subject**: ${email.subject}
**Preheader**: ${email.preheader}

${email.body}

**CTA**: [${email.cta}](${email.ctaUrl})

---`).join("\n\n")}`).join("\n\n---\n\n")}

*Generated by Copywriter Agent — Autonomous Software Factory*`;
  }

  private formatMicrocopyArtifact(copy: Microcopy, productName: string): string {
    return `# UI Microcopy — ${productName}

## Empty States
${copy.emptyStates?.map((e) => `### ${e.context}
- **Title**: ${e.title}
- **Description**: ${e.description}
- **CTA**: ${e.cta}`).join("\n\n") ?? "None generated"}

---

## Error Messages
${copy.errorMessages?.map((e) => `### \`${e.code}\`
**Message**: ${e.userMessage}
**Action**: ${e.action}`).join("\n\n") ?? "None generated"}

---

## Tooltips
${copy.tooltips?.map((t) => `- **${t.feature}**: ${t.text}`).join("\n") ?? "None generated"}

---

## Button Labels
${copy.buttonLabels?.map((b) => `- **${b.action}**: "${b.label}"${b.confirmLabel ? ` / confirm: "${b.confirmLabel}"` : ""}`).join("\n") ?? "None generated"}

---

## Onboarding Steps
${copy.onboarding?.map((s, i) => `### Step ${i + 1}: ${s.title}
${s.description}`).join("\n\n") ?? "None generated"}

---
*Generated by Copywriter Agent — Autonomous Software Factory*`;
  }

  private formatHelpDocsArtifact(docs: HelpDocs, productName: string): string {
    return `# Help Documentation — ${productName}

## ${docs.gettingStarted.title}

${docs.gettingStarted.introduction}

${docs.gettingStarted.steps.map((s, i) => `### ${i + 1}. ${s.title}
${s.content}`).join("\n\n")}

---

## Frequently Asked Questions

${docs.faqPage.map((cat) => `### ${cat.category}
${cat.questions.map((q) => `**${q.q}**\n${q.a}`).join("\n\n")}`).join("\n\n---\n\n")}

---

## Glossary

${docs.glossary.map((g) => `**${g.term}**: ${g.definition}`).join("\n\n")}

---
*Generated by Copywriter Agent — Autonomous Software Factory*`;
  }

  private formatSocialSEOArtifact(social: SocialContent, seo: SEOMetadata, productName: string): string {
    return `# Social & SEO Content — ${productName}

## Social Media

### Product Hunt
**Tagline**: ${social.productHuntTagline}

**Description**:
${social.productHuntDescription}

---

### Launch Tweets
${social.launchTweets.map((t, i) => `**Tweet ${i + 1}**:\n${t}`).join("\n\n")}

---

### LinkedIn Launch Post
${social.linkedInPost}

**Hashtags**: ${social.hashTags.map((h) => `#${h}`).join(" ")}

---

## SEO Metadata

${seo.pages.map((p) => `### \`${p.route}\`
- **Title** (${p.title.length} chars): ${p.title}
- **Description** (${p.description.length} chars): ${p.description}
- **OG Title**: ${p.ogTitle}
- **OG Description**: ${p.ogDescription}
- **Keywords**: ${p.keywords.join(", ")}`).join("\n\n")}

---

## Structured Data (JSON-LD)
\`\`\`json
${typeof seo.structuredData === "string" ? seo.structuredData : JSON.stringify(seo.structuredData, null, 2)}
\`\`\`

---
*Generated by Copywriter Agent — Autonomous Software Factory*`;
  }
}
