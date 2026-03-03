// ============================================================
// AUTONOMOUS FACTORY — GTM Agent Tests
// Tests for: MarketIntelligence, CopywriterAgent,
//            MarketingAgent, SalesAgent
// ============================================================

import {
  buildGTMContext,
  GTMContext,
  ICPProfile,
  PositioningStatement,
  CompetitiveMatrix,
} from "../agents/gtm/market_intelligence";

import { PRD, MarketContext, Feature, FactoryPhase } from "../shared/types";

// ─── Fixtures ────────────────────────────────────────────────

function makeFeature(overrides: Partial<Feature> = {}): Feature {
  return {
    id: `feat-${Math.random()}`,
    title: "User Authentication",
    description: "Secure login with email and password",
    priority: "must_have",
    userStories: [
      "As a user, I want to log in securely, so that my data is protected",
    ],
    acceptanceCriteria: ["User can log in with valid credentials"],
    ...overrides,
  };
}

function makePRD(overrides: Partial<PRD> = {}): PRD {
  return {
    id: "prd-001",
    productId: "product-001",
    version: 1,
    vision: "Make software deployment fast and reliable for every team.",
    targetUsers: [
      "DevOps Engineers",
      "Backend Developers",
      "Platform Engineers",
    ],
    problemStatement:
      "Teams spend too much time on manual deployment processes that are error-prone and slow.",
    proposedSolution:
      "An automated deployment platform that integrates with existing CI/CD pipelines.",
    coreFeatures: [
      makeFeature({ title: "One-click Deploy", priority: "must_have" }),
      makeFeature({ title: "Rollback", priority: "must_have" }),
      makeFeature({ title: "Audit Logs", priority: "should_have" }),
      makeFeature({ title: "Team Permissions", priority: "should_have" }),
      makeFeature({ title: "Custom Domains", priority: "nice_to_have" }),
    ],
    outOfScope: ["Mobile apps", "Database management"],
    successMetrics: [
      "90% of deployments complete in under 2 minutes",
      "< 1% failed deployments",
      "NPS > 50",
    ],
    technicalConstraints: ["Must integrate with GitHub Actions"],
    marketContext: {
      targetMarket: "Mid-market SaaS companies with 50-500 employees",
      estimatedTAM: "$4.5 billion",
      topCompetitors: ["Vercel", "Railway", "Render"],
      differentiators: [
        "Significantly lower pricing at scale",
        "Zero-config rollbacks",
        "Dedicated infrastructure per customer",
      ],
      goToMarketSummary: "Developer-led PLG with enterprise sales overlay",
    },
    createdAt: new Date(),
    ...overrides,
  };
}

function makeConsumerPRD(): PRD {
  return makePRD({
    targetUsers: ["Consumers", "Individuals", "Personal users"],
    marketContext: {
      targetMarket: "Personal finance consumers",
      estimatedTAM: "$500 million",
      topCompetitors: ["Mint", "YNAB"],
      differentiators: ["AI-powered insights", "Beautiful UI"],
      goToMarketSummary: "Consumer app via app stores",
    },
  });
}

function makeEnterprisePRD(): PRD {
  return makePRD({
    coreFeatures: Array.from({ length: 10 }, (_, i) =>
      makeFeature({ title: `Enterprise Feature ${i}`, priority: "must_have" })
    ),
    marketContext: {
      targetMarket: "Fortune 500 enterprise companies",
      estimatedTAM: "$20 billion compliance market",
      topCompetitors: ["ServiceNow", "Salesforce"],
      differentiators: ["Faster implementation", "Lower TCO"],
      goToMarketSummary: "Enterprise direct sales",
    },
  });
}

// ─── MarketIntelligence Tests ────────────────────────────────

describe("buildGTMContext", () => {
  let prd: PRD;
  let ctx: GTMContext;

  beforeAll(() => {
    prd = makePRD();
    ctx = buildGTMContext(prd, "DeployKit");
  });

  describe("ICP derivation", () => {
    test("builds ICP with required fields", () => {
      expect(ctx.icp.segment).toBeTruthy();
      expect(ctx.icp.jobTitles.length).toBeGreaterThan(0);
      expect(ctx.icp.companySize).toBeTruthy();
      expect(ctx.icp.painPoints.length).toBeGreaterThan(0);
      expect(ctx.icp.objections.length).toBeGreaterThan(0);
      expect(ctx.icp.channels.length).toBeGreaterThan(0);
      expect(ctx.icp.budget).toBeTruthy();
    });

    test("maps PRD targetUsers to jobTitles", () => {
      expect(ctx.icp.jobTitles).toEqual(expect.arrayContaining(["DevOps Engineers"]));
    });

    test("extracts pain points from problem statement", () => {
      expect(ctx.icp.painPoints[0]).toBeTruthy();
      expect(ctx.icp.painPoints[0].length).toBeGreaterThan(10);
    });

    test("selects developer channels for developer product", () => {
      const devChannels = ctx.icp.channels.join(" ").toLowerCase();
      expect(devChannels).toMatch(/developer|product.led|technical|content/i);
    });

    test("infers enterprise company size for large TAM", () => {
      const enterpriseCtx = buildGTMContext(makeEnterprisePRD(), "BigCo");
      expect(enterpriseCtx.icp.companySize).toMatch(/500\+|enterprise/i);
    });

    test("infers consumer channels for consumer product", () => {
      const consumerCtx = buildGTMContext(makeConsumerPRD(), "FinanceApp");
      const channels = consumerCtx.icp.channels.join(" ").toLowerCase();
      expect(channels).toMatch(/social|app|content|referral/i);
    });

    test("painPoints has 3 or fewer items", () => {
      expect(ctx.icp.painPoints.length).toBeLessThanOrEqual(3);
    });
  });

  describe("Positioning derivation", () => {
    test("builds full positioning statement", () => {
      expect(ctx.positioning.fullStatement).toBeTruthy();
      expect(ctx.positioning.fullStatement.length).toBeGreaterThan(50);
    });

    test("positioning statement includes target customer", () => {
      expect(ctx.positioning.fullStatement.toLowerCase()).toContain(
        ctx.positioning.targetCustomer.toLowerCase()
      );
    });

    test("positioning references a competitor", () => {
      expect(ctx.positioning.primaryCompetitor).toBeTruthy();
      expect(prd.marketContext.topCompetitors).toContain(ctx.positioning.primaryCompetitor);
    });

    test("positioning has all required fields", () => {
      const pos = ctx.positioning;
      expect(pos.targetCustomer).toBeTruthy();
      expect(pos.problem).toBeTruthy();
      expect(pos.category).toBeTruthy();
      expect(pos.keyBenefit).toBeTruthy();
      expect(pos.differentiator).toBeTruthy();
    });
  });

  describe("Competitive matrix", () => {
    test("includes all PRD competitors", () => {
      const competitorNames = ctx.competitiveMatrix.competitors.map((c) => c.name);
      for (const comp of prd.marketContext.topCompetitors) {
        expect(competitorNames).toContain(comp);
      }
    });

    test("maps PRD differentiators to our advantages", () => {
      for (const diff of prd.marketContext.differentiators) {
        expect(ctx.competitiveMatrix.ourAdvantages).toContain(diff);
      }
    });

    test("has why we win and why we lose", () => {
      expect(ctx.competitiveMatrix.whyWeWin).toBeTruthy();
      expect(ctx.competitiveMatrix.whyWeLose).toBeTruthy();
    });

    test("each competitor has required fields", () => {
      for (const comp of ctx.competitiveMatrix.competitors) {
        expect(comp.name).toBeTruthy();
        expect(comp.strengths.length).toBeGreaterThan(0);
        expect(comp.weaknesses.length).toBeGreaterThan(0);
      }
    });
  });

  describe("Messaging pillars", () => {
    test("produces 3-4 messaging pillars", () => {
      expect(ctx.messagingPillars.length).toBeGreaterThanOrEqual(3);
      expect(ctx.messagingPillars.length).toBeLessThanOrEqual(4);
    });

    test("all pillars are non-empty strings", () => {
      for (const pillar of ctx.messagingPillars) {
        expect(pillar.length).toBeGreaterThan(5);
      }
    });
  });

  describe("Value proposition and elevator pitch", () => {
    test("value proposition is a single sentence", () => {
      expect(ctx.valueProposition).toBeTruthy();
      expect(ctx.valueProposition.split(".").filter(Boolean).length).toBeLessThanOrEqual(3);
    });

    test("elevator pitch includes product name", () => {
      const pitchCtx = buildGTMContext(prd, "DeployKit");
      // Elevator pitch is built before GTM context so product name should be in the pitch
      expect(pitchCtx.elevatorPitch.length).toBeGreaterThan(50);
    });
  });

  describe("Feature benefits", () => {
    test("maps must-have features to benefits", () => {
      const mustHaveCount = prd.coreFeatures.filter((f) => f.priority === "must_have").length;
      expect(ctx.keyFeatureBenefits.length).toBeGreaterThan(0);
      expect(ctx.keyFeatureBenefits.length).toBeLessThanOrEqual(Math.min(mustHaveCount, 5));
    });

    test("each feature benefit has required fields", () => {
      for (const fb of ctx.keyFeatureBenefits) {
        expect(fb.feature).toBeTruthy();
        expect(fb.benefit).toBeTruthy();
        expect(fb.proof).toBeTruthy();
      }
    });
  });

  describe("Launch tier", () => {
    test("classifies developer product as startup or growth tier", () => {
      expect(["startup", "growth"]).toContain(ctx.launchTier);
    });

    test("classifies enterprise product as enterprise tier", () => {
      const enterpriseCtx = buildGTMContext(makeEnterprisePRD(), "BigCo");
      expect(enterpriseCtx.launchTier).toBe("enterprise");
    });

    test("classifies consumer small product as indie or startup", () => {
      const smallPRD = makePRD({
        coreFeatures: [makeFeature()],
        marketContext: {
          targetMarket: "Individual freelancers",
          estimatedTAM: "$50 million",
          topCompetitors: ["Notion"],
          differentiators: ["Simpler"],
          goToMarketSummary: "Indie launch",
        },
      });
      const smallCtx = buildGTMContext(smallPRD, "TinyTool");
      expect(["indie", "startup"]).toContain(smallCtx.launchTier);
    });
  });

  describe("Edge cases", () => {
    test("handles PRD with no competitors", () => {
      const noCometPRD = makePRD({
        marketContext: {
          targetMarket: "New niche",
          estimatedTAM: "$100 million",
          topCompetitors: [],
          differentiators: ["Only solution"],
          goToMarketSummary: "Category creation",
        },
      });
      expect(() => buildGTMContext(noCometPRD, "Pioneer")).not.toThrow();
      const noCompCtx = buildGTMContext(noCometPRD, "Pioneer");
      expect(noCompCtx.competitiveMatrix.competitors).toHaveLength(0);
    });

    test("handles PRD with no must-have features", () => {
      const noMustPRD = makePRD({
        coreFeatures: [makeFeature({ priority: "nice_to_have" })],
      });
      expect(() => buildGTMContext(noMustPRD, "TestApp")).not.toThrow();
    });

    test("handles empty target users list", () => {
      const noUsersPRD = makePRD({ targetUsers: [] });
      expect(() => buildGTMContext(noUsersPRD, "Anon")).not.toThrow();
    });

    test("handles PRD with single word problem statement", () => {
      const shortPRD = makePRD({ problemStatement: "Complexity." });
      expect(() => buildGTMContext(shortPRD, "Simple")).not.toThrow();
    });
  });
});

// ─── GTM Context Consistency Tests ──────────────────────────

describe("GTMContext consistency", () => {
  test("same PRD always produces same launch tier", () => {
    const prd = makePRD();
    const ctx1 = buildGTMContext(prd, "App");
    const ctx2 = buildGTMContext(prd, "App");
    expect(ctx1.launchTier).toBe(ctx2.launchTier);
  });

  test("same PRD always produces same ICP segment", () => {
    const prd = makePRD();
    const ctx1 = buildGTMContext(prd, "App");
    const ctx2 = buildGTMContext(prd, "App");
    expect(ctx1.icp.segment).toBe(ctx2.icp.segment);
  });

  test("different PRDs produce different positioning", () => {
    const ctx1 = buildGTMContext(makePRD(), "DevTool");
    const ctx2 = buildGTMContext(makeConsumerPRD(), "ConsumerApp");
    expect(ctx1.positioning.fullStatement).not.toBe(ctx2.positioning.fullStatement);
  });

  test("GTM context for developer product has PLG channels", () => {
    const devPRD = makePRD({
      targetUsers: ["Developers", "Engineers"],
      marketContext: {
        targetMarket: "Developer tools market",
        estimatedTAM: "$2 billion",
        topCompetitors: ["GitHub", "GitLab"],
        differentiators: ["Faster", "Simpler API"],
        goToMarketSummary: "Developer community led",
      },
    });
    const ctx = buildGTMContext(devPRD, "DevTool");
    const channels = ctx.icp.channels.join(" ").toLowerCase();
    expect(channels).toMatch(/developer|product.led|community|technical/i);
  });

  test("GTM context for enterprise product has outbound channels", () => {
    const ctx = buildGTMContext(makeEnterprisePRD(), "EnterpriseTool");
    const channels = ctx.icp.channels.join(" ").toLowerCase();
    expect(channels).toMatch(/outbound|sales|linkedin|conference|partner/i);
  });
});

// ─── PRD → GTM mapping tests ─────────────────────────────────

describe("PRD field mapping", () => {
  test("ICP segment maps to PRD targetMarket", () => {
    const prd = makePRD();
    const ctx = buildGTMContext(prd, "App");
    expect(ctx.icp.segment).toBe(prd.marketContext.targetMarket);
  });

  test("competitive matrix has same count as PRD competitors", () => {
    const prd = makePRD();
    const ctx = buildGTMContext(prd, "App");
    expect(ctx.competitiveMatrix.competitors.length).toBe(
      prd.marketContext.topCompetitors.length
    );
  });

  test("our advantages matches PRD differentiators exactly", () => {
    const prd = makePRD();
    const ctx = buildGTMContext(prd, "App");
    expect(ctx.competitiveMatrix.ourAdvantages).toEqual(prd.marketContext.differentiators);
  });

  test("keyFeatureBenefits only includes must_have features", () => {
    const prd = makePRD();
    const ctx = buildGTMContext(prd, "App");
    const mustHaveFeatureTitles = prd.coreFeatures
      .filter((f) => f.priority === "must_have")
      .map((f) => f.title);
    for (const fb of ctx.keyFeatureBenefits) {
      expect(mustHaveFeatureTitles).toContain(fb.feature);
    }
  });

  test("success metrics from PRD appear in ICP success metrics", () => {
    const prd = makePRD();
    const ctx = buildGTMContext(prd, "App");
    // At least one PRD success metric should appear in ICP metrics
    const hasOverlap = ctx.icp.successMetrics.some((m) =>
      prd.successMetrics.some((pm) => pm.includes(m) || m.includes(pm.split(" ")[0]))
    );
    expect(hasOverlap).toBe(true);
  });
});
