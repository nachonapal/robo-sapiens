// ============================================================
// AUTONOMOUS FACTORY — Market Intelligence
// Pre-LLM analysis module shared by all three GTM agents.
// Derives positioning, ICP, and competitive context from
// the PRD's MarketContext before any LLM call.
// ============================================================

import { PRD, MarketContext, Feature } from "../../shared/types";

export interface ICPProfile {
  segment: string;          // e.g. "Mid-market SaaS companies"
  jobTitles: string[];      // Primary buyers/users
  companySize: string;      // e.g. "50–500 employees"
  painPoints: string[];     // Top 3 pain points this product solves
  successMetrics: string[]; // How they measure success
  objections: string[];     // Common objections to buying
  channels: string[];       // Where to reach them
  budget: string;           // Likely budget range
}

export interface PositioningStatement {
  // Classic positioning template
  // "For [target], who [need/problem], [product] is a [category]
  //  that [key benefit]. Unlike [competitor], [differentiator]."
  targetCustomer: string;
  problem: string;
  category: string;
  keyBenefit: string;
  primaryCompetitor: string;
  differentiator: string;
  fullStatement: string;
}

export interface CompetitiveMatrix {
  competitors: CompetitorProfile[];
  ourAdvantages: string[];
  ourWeaknesses: string[];
  whyWeWin: string;
  whyWeLose: string;
}

export interface CompetitorProfile {
  name: string;
  positioning: string;   // How they position themselves
  strengths: string[];
  weaknesses: string[];
  targetCustomer: string;
  pricingModel: string;
}

export interface GTMContext {
  icp: ICPProfile;
  positioning: PositioningStatement;
  competitiveMatrix: CompetitiveMatrix;
  messagingPillars: string[];    // 3-4 core message pillars
  valueProposition: string;      // One crisp sentence
  elevatorPitch: string;         // 30-second spoken pitch
  keyFeatureBenefits: Array<{    // Feature → benefit mapping
    feature: string;
    benefit: string;
    proof: string;
  }>;
  launchTier: "indie" | "startup" | "growth" | "enterprise";
}

// ─── ICP derivation ──────────────────────────────────────────

function deriveICP(prd: PRD): ICPProfile {
  const { marketContext, targetUsers, successMetrics, problemStatement } = prd;

  // Infer company size from TAM phrasing
  const tam = marketContext.estimatedTAM.toLowerCase();
  let companySize = "10–200 employees";
  if (tam.includes("billion") || /enterprise|fortune/.test(marketContext.targetMarket.toLowerCase())) {
    companySize = "500+ employees";
  } else if (/smb|small business|freelance|solopreneur/.test(marketContext.targetMarket.toLowerCase())) {
    companySize = "1–50 employees";
  }

  // Derive job titles from target users
  const jobTitles = targetUsers.slice(0, 3);

  // Extract pain points from problem statement
  const painPoints = extractPainPoints(problemStatement, prd.coreFeatures);

  // Infer channels from market
  const channels = deriveChannels(marketContext, prd);

  // Infer budget from market/competitor signals
  const budget = deriveBudget(marketContext, prd);

  // Derive objections from differentiators (inverse)
  const objections = [
    "We already have an existing solution",
    "Limited budget for new tools",
    "Integration complexity with our current stack",
    "Team adoption concerns",
  ];

  return {
    segment: marketContext.targetMarket,
    jobTitles,
    companySize,
    painPoints,
    successMetrics: successMetrics.slice(0, 3),
    objections,
    channels,
    budget,
  };
}

function extractPainPoints(problemStatement: string, features: Feature[]): string[] {
  const painPoints: string[] = [];

  // Extract from problem statement (split on periods/semicolons)
  const sentences = problemStatement.split(/[.;]/).filter((s) => s.trim().length > 20);
  if (sentences.length > 0) painPoints.push(sentences[0].trim());

  // Infer from must-have features
  const mustHave = features.filter((f) => f.priority === "must_have").slice(0, 2);
  for (const feature of mustHave) {
    if (feature.userStories.length > 0) {
      painPoints.push(feature.userStories[0].replace(/^As a .+, I want .+, so that /, ""));
    }
  }

  // Fallback generic pain points
  if (painPoints.length < 3) {
    painPoints.push("Manual processes that don't scale");
    painPoints.push("Lack of visibility and reporting");
  }

  return painPoints.slice(0, 3);
}

function deriveChannels(marketContext: MarketContext, prd: PRD): string[] {
  const text = [
    marketContext.targetMarket,
    marketContext.goToMarketSummary,
    ...prd.targetUsers,
  ].join(" ").toLowerCase();

  const channels: string[] = [];

  if (/developer|engineer|technical|devops/.test(text)) {
    channels.push("Product-led growth (PLG)", "Developer communities", "Technical content marketing", "GitHub / open source");
  } else if (/enterprise|b2b|corporate|business/.test(text)) {
    channels.push("Outbound sales", "LinkedIn advertising", "Industry conferences", "Partner ecosystem");
  } else if (/consumer|b2c|user|personal/.test(text)) {
    channels.push("Social media advertising", "Content marketing / SEO", "Referral program", "App stores");
  } else {
    channels.push("Content marketing / SEO", "Social media", "Email marketing", "Partnerships");
  }

  return channels.slice(0, 4);
}

function deriveBudget(marketContext: MarketContext, prd: PRD): string {
  const tam = marketContext.estimatedTAM.toLowerCase();
  const target = marketContext.targetMarket.toLowerCase();

  if (tam.includes("billion") || /enterprise/.test(target)) return "$50k–$500k/year";
  if (tam.includes("hundred million") || /mid.?market/.test(target)) return "$5k–$50k/year";
  if (/smb|small/.test(target)) return "$500–$5k/year";
  if (/consumer|individual|personal/.test(target)) return "$0–$99/month";
  return "$1k–$10k/year";
}

// ─── Positioning derivation ───────────────────────────────────

function derivePositioning(prd: PRD): PositioningStatement {
  const { marketContext, targetUsers, proposedSolution } = prd;
  const primaryTarget = targetUsers[0] ?? "teams";
  const primaryCompetitor = marketContext.topCompetitors[0] ?? "existing solutions";
  const primaryDiff = marketContext.differentiators[0] ?? "better user experience";

  // Distill the category from the proposed solution
  const category = distillCategory(proposedSolution);
  const keyBenefit = distillBenefit(prd);

  const fullStatement = `For ${primaryTarget} who struggle with ${prd.problemStatement.split(".")[0].toLowerCase()}, ` +
    `our product is a ${category} that ${keyBenefit}. ` +
    `Unlike ${primaryCompetitor}, we ${primaryDiff.toLowerCase()}.`;

  return {
    targetCustomer: primaryTarget,
    problem: prd.problemStatement.split(".")[0],
    category,
    keyBenefit,
    primaryCompetitor,
    differentiator: primaryDiff,
    fullStatement,
  };
}

function distillCategory(proposedSolution: string): string {
  const lower = proposedSolution.toLowerCase();
  if (/platform/.test(lower)) return "platform";
  if (/tool/.test(lower)) return "tool";
  if (/app|application/.test(lower)) return "application";
  if (/service/.test(lower)) return "service";
  if (/solution/.test(lower)) return "solution";
  return "software";
}

function distillBenefit(prd: PRD): string {
  const mustHave = prd.coreFeatures.filter((f) => f.priority === "must_have")[0];
  if (mustHave?.userStories[0]) {
    // Parse "As a X, I want Y, so that Z" → return Z
    const soThat = mustHave.userStories[0].match(/so that (.+)/i);
    if (soThat) return soThat[1].toLowerCase();
  }
  return "helps teams work faster and smarter";
}

// ─── Competitive matrix ───────────────────────────────────────

function buildCompetitiveMatrix(prd: PRD): CompetitiveMatrix {
  const competitors: CompetitorProfile[] = prd.marketContext.topCompetitors.map((name) => ({
    name,
    positioning: `Established ${prd.marketContext.targetMarket} solution`,
    strengths: ["Market recognition", "Larger feature set", "Established integrations"],
    weaknesses: ["Higher price point", "Complex onboarding", "Slow to innovate"],
    targetCustomer: "Enterprise customers",
    pricingModel: "Per-seat pricing",
  }));

  return {
    competitors,
    ourAdvantages: prd.marketContext.differentiators,
    ourWeaknesses: [
      "New entrant without track record",
      "Smaller integration ecosystem",
      "Less brand recognition",
    ],
    whyWeWin: prd.marketContext.differentiators.join("; "),
    whyWeLose: "Customer already deeply embedded with a competitor",
  };
}

// ─── Messaging pillars ────────────────────────────────────────

function deriveMessagingPillars(prd: PRD): string[] {
  const pillars: string[] = [];

  // Pillar 1: Primary differentiator
  if (prd.marketContext.differentiators.length > 0) {
    pillars.push(prd.marketContext.differentiators[0]);
  }

  // Pillar 2: Top must-have feature benefit
  const topFeature = prd.coreFeatures.find((f) => f.priority === "must_have");
  if (topFeature) pillars.push(`${topFeature.title} that actually works`);

  // Pillar 3: Speed / simplicity (near-universal desire)
  pillars.push("Set up in minutes, not months");

  // Pillar 4: Trust / reliability
  pillars.push("Built for teams who can't afford downtime");

  return pillars.slice(0, 4);
}

// ─── Launch tier ──────────────────────────────────────────────

function deriveLaunchTier(prd: PRD): GTMContext["launchTier"] {
  const tam = prd.marketContext.estimatedTAM.toLowerCase();
  const features = prd.coreFeatures.length;

  if (tam.includes("billion") && features >= 8) return "enterprise";
  if (tam.includes("hundred million") || features >= 5) return "growth";
  if (tam.includes("million") && features >= 3) return "startup";
  return "indie";
}

// ─── Feature → benefit mapping ────────────────────────────────

function buildFeatureBenefits(prd: PRD): GTMContext["keyFeatureBenefits"] {
  return prd.coreFeatures
    .filter((f) => f.priority === "must_have")
    .slice(0, 5)
    .map((f) => ({
      feature: f.title,
      benefit: f.description,
      proof: f.acceptanceCriteria[0] ?? `Verified by: ${f.title} works as designed`,
    }));
}

// ─── Value proposition ────────────────────────────────────────

function buildValueProposition(prd: PRD): string {
  const diff = prd.marketContext.differentiators[0] ?? "uniquely positioned";
  const target = prd.targetUsers[0] ?? "teams";
  const outcome = prd.successMetrics[0] ?? "measurable results";
  return `The ${diff.toLowerCase()} solution that helps ${target.toLowerCase()} achieve ${outcome.toLowerCase()}.`;
}

// ─── Elevator pitch ───────────────────────────────────────────

function buildElevatorPitch(prd: PRD, productName: string): string {
  return `You know how ${prd.targetUsers[0]?.toLowerCase() ?? "teams"} struggle with ${prd.problemStatement.split(".")[0].toLowerCase()}? ` +
    `${productName} solves that by ${prd.proposedSolution.split(".")[0].toLowerCase()}. ` +
    `Unlike ${prd.marketContext.topCompetitors[0] ?? "the alternatives"}, we ${prd.marketContext.differentiators[0]?.toLowerCase() ?? "take a fundamentally different approach"}. ` +
    `We're already seeing ${prd.successMetrics[0]?.toLowerCase() ?? "strong early results"}.`;
}

// ─── Main export ─────────────────────────────────────────────

export function buildGTMContext(prd: PRD, productName: string): GTMContext {
  return {
    icp: deriveICP(prd),
    positioning: derivePositioning(prd),
    competitiveMatrix: buildCompetitiveMatrix(prd),
    messagingPillars: deriveMessagingPillars(prd),
    valueProposition: buildValueProposition(prd),
    elevatorPitch: buildElevatorPitch(prd, productName),
    keyFeatureBenefits: buildFeatureBenefits(prd),
    launchTier: deriveLaunchTier(prd),
  };
}
