// ============================================================
// AUTONOMOUS FACTORY — Human Gate Engine
// Creates, manages, and resolves human approval workflows.
// Sends notifications, tracks expiry, handles responses.
// ============================================================

import {
  HumanGate,
  HumanGateType,
  HumanGateStatus,
  GateQuestion,
  GateResponse,
  ProductContext,
} from "../shared/types";
import { generateId } from "../shared/utils/helpers";
import { Logger } from "../shared/utils/logger";
import { NotificationService } from "./notifications";

const GATE_CONFIGS: Record<
  HumanGateType,
  {
    title: (ctx: ProductContext) => string;
    summary: (ctx: ProductContext) => string;
    questions: GateQuestion[];
    timeoutHours: number;
  }
> = {
  [HumanGateType.PRD_SIGNOFF]: {
    title: (ctx) => `PRD Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Visionary Agent has completed the Product Requirements Document for "${ctx.product.name}". Please review the PRD and approve or reject it. If rejected, provide feedback so agents can revise.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve this PRD to move forward to architecture?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "vision_aligned",
        question: "Is the product vision aligned with your original idea?",
        type: "choice",
        options: ["Yes, exactly right", "Mostly yes", "Partially", "No"],
        required: true,
      },
      {
        id: "features_correct",
        question: "Are the must-have features correctly prioritized?",
        type: "choice",
        options: ["Yes", "Need adjustments", "Significantly wrong"],
        required: true,
      },
      {
        id: "feedback",
        question: "Any additional feedback or changes you'd like to see?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 24,
  },

  [HumanGateType.ARCHITECTURE_REVIEW]: {
    title: (ctx) => `Architecture Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Architect Agent has designed the technical architecture for "${ctx.product.name}". Please review the tech stack, services, and data models before the build phase begins.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve this architecture to proceed to the build phase?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "tech_stack",
        question: "Are you comfortable with the proposed tech stack?",
        type: "choice",
        options: ["Yes, looks good", "Minor concerns", "Major concerns"],
        required: true,
      },
      {
        id: "scalability",
        question: "Does the architecture meet your scalability expectations?",
        type: "choice",
        options: ["Yes", "Needs improvement", "No"],
        required: true,
      },
      {
        id: "feedback",
        question: "Technical feedback or constraints to add?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 24,
  },

  [HumanGateType.LAUNCH_APPROVAL]: {
    title: (ctx) => `🚀 Launch Approval: ${ctx.product.name}`,
    summary: (ctx) =>
      `"${ctx.product.name}" has passed all QA and security checks and is ready for deployment. This is your go/no-go decision before the product goes live.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve the launch of this product?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "quality_satisfied",
        question: "Are you satisfied with the quality based on the QA and security reports?",
        type: "choice",
        options: ["Yes, ship it", "Yes with minor reservations", "No, needs more work"],
        required: true,
      },
      {
        id: "marketing_ready",
        question: "Is the marketing and go-to-market plan ready?",
        type: "choice",
        options: ["Yes", "Needs minor tweaks", "Not ready"],
        required: true,
      },
      {
        id: "feedback",
        question: "Any final notes before launch?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 48,
  },

  [HumanGateType.PIVOT_APPROVAL]: {
    title: (ctx) => `Pivot Required: ${ctx.product.name}`,
    summary: (ctx) =>
      `A previous review was rejected for "${ctx.product.name}". Agents need your guidance on how to pivot before reworking. Please provide direction.`,
    questions: [
      {
        id: "approve",
        question: "Are you ready to provide pivot direction?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "pivot_direction",
        question: "What direction should the team take?",
        type: "text",
        required: true,
      },
      {
        id: "scope",
        question: "How significant is this pivot?",
        type: "choice",
        options: [
          "Minor adjustments only",
          "Moderate rework",
          "Major rework",
          "Start over",
        ],
        required: true,
      },
    ],
    timeoutHours: 48,
  },

  [HumanGateType.CAMPAIGN_APPROVAL]: {
    title: (ctx) => `Marketing Campaign Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Marketing Agent has prepared campaigns for "${ctx.product.name}". Please review and approve before campaigns go live.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve these marketing campaigns?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "messaging",
        question: "Is the messaging on-brand and accurate?",
        type: "choice",
        options: ["Yes", "Minor tweaks needed", "Significant changes needed"],
        required: true,
      },
      {
        id: "feedback",
        question: "Campaign feedback?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 12,
  },

  [HumanGateType.PRICING_APPROVAL]: {
    title: (ctx) => `Pricing Strategy Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Sales Agent has proposed a pricing strategy for "${ctx.product.name}". Please review and approve before the product goes to market.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve this pricing strategy?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "price_point",
        question: "Is the price point appropriate?",
        type: "choice",
        options: ["Yes", "Too high", "Too low", "Needs tiering"],
        required: true,
      },
      {
        id: "feedback",
        question: "Pricing feedback?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 24,
  },

  [HumanGateType.BUDGET_APPROVAL]: {
    title: (ctx) => `Budget Plan Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Budget Manager has prepared a budget plan for "${ctx.product.name}". Please review the financials and approve before proceeding.`,
    questions: [
      {
        id: "approve",
        question: "Do you approve this budget plan?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "budget_size",
        question: "Is the budget size appropriate?",
        type: "choice",
        options: ["Yes", "Too high", "Too low", "Needs reallocation"],
        required: true,
      },
      {
        id: "feedback",
        question: "Budget feedback?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 48,
  },

  [HumanGateType.LEGAL_REVIEW]: {
    title: (ctx) => `Legal Review: ${ctx.product.name}`,
    summary: (ctx) =>
      `The Lawyer Agent has completed a legal review for "${ctx.product.name}". Please review the findings and approve before launch.`,
    questions: [
      {
        id: "approve",
        question: "Do you acknowledge the legal review findings?",
        type: "approve_reject",
        required: true,
      },
      {
        id: "risk_level",
        question: "Are you comfortable with the identified risk level?",
        type: "choice",
        options: ["Yes, proceed", "Yes with reservations", "No, needs mitigation"],
        required: true,
      },
      {
        id: "feedback",
        question: "Legal feedback?",
        type: "text",
        required: false,
      },
    ],
    timeoutHours: 72,
  },
};

export class HumanGateEngine {
  private notifications: NotificationService;
  private logger: Logger;
  private gateStore: Map<string, HumanGate> = new Map();

  constructor(notifications: NotificationService) {
    this.notifications = notifications;
    this.logger = new Logger("human-gate-engine");
  }

  async createGate(
    context: ProductContext,
    type: HumanGateType
  ): Promise<HumanGate> {
    const config = GATE_CONFIGS[type];
    const timeoutMs = config.timeoutHours * 60 * 60 * 1000;

    // Find relevant artifacts for this gate type
    const relevantArtifacts = this.findRelevantArtifacts(context, type);

    const gate: HumanGate = {
      id: generateId(),
      productId: context.product.id,
      type,
      status: HumanGateStatus.PENDING,
      title: config.title(context),
      summary: config.summary(context),
      artifacts: relevantArtifacts,
      questions: config.questions,
      notifiedAt: new Date(),
      expiresAt: new Date(Date.now() + timeoutMs),
      createdAt: new Date(),
    };

    this.gateStore.set(gate.id, gate);

    // Send notification
    await this.notifications.sendGateNotification(gate, context);

    this.logger.info(`Gate created: ${type}`, {
      gateId: gate.id,
      productId: context.product.id,
      expiresAt: gate.expiresAt,
    });

    return gate;
  }

  async createPivotGate(
    context: ProductContext,
    rejectedGate: HumanGate
  ): Promise<HumanGate> {
    return this.createGate(context, HumanGateType.PIVOT_APPROVAL);
  }

  async resolveGate(
    gateId: string,
    approved: boolean,
    feedback?: string,
    respondedBy: string = "human"
  ): Promise<HumanGate> {
    const gate = this.gateStore.get(gateId);
    if (!gate) {
      throw new Error(`Gate not found: ${gateId}`);
    }

    if (gate.status !== HumanGateStatus.PENDING) {
      throw new Error(`Gate ${gateId} is already resolved: ${gate.status}`);
    }

    const response: GateResponse = {
      approved,
      answeredBy: respondedBy,
      answers: { approved },
      feedback,
      respondedAt: new Date(),
    };

    const updatedGate: HumanGate = {
      ...gate,
      status: approved ? HumanGateStatus.APPROVED : HumanGateStatus.REJECTED,
      response,
      resolvedAt: new Date(),
    };

    this.gateStore.set(gateId, updatedGate);

    this.logger.info(`Gate resolved: ${gate.type} — ${approved ? "APPROVED" : "REJECTED"}`, {
      gateId,
      respondedBy,
    });

    await this.notifications.sendGateResolutionNotification(updatedGate);

    return updatedGate;
  }

  async checkExpiredGates(): Promise<void> {
    const now = new Date();

    for (const [id, gate] of this.gateStore.entries()) {
      if (gate.status === HumanGateStatus.PENDING && gate.expiresAt < now) {
        this.logger.warn(`Gate expired: ${gate.type}`, { gateId: id });
        await this.resolveGate(id, false, "Gate expired without response", "system");
        await this.notifications.sendExpiryNotification(gate);
      }
    }
  }

  getGate(gateId: string): HumanGate | undefined {
    return this.gateStore.get(gateId);
  }

  getPendingGates(productId?: string): HumanGate[] {
    return Array.from(this.gateStore.values()).filter(
      (g) =>
        g.status === HumanGateStatus.PENDING &&
        (!productId || g.productId === productId)
    );
  }

  private findRelevantArtifacts(
    context: ProductContext,
    type: HumanGateType
  ): string[] {
    const typeToArtifacts: Record<HumanGateType, string[]> = {
      [HumanGateType.PRD_SIGNOFF]: ["prd"],
      [HumanGateType.ARCHITECTURE_REVIEW]: ["architecture_doc"],
      [HumanGateType.LAUNCH_APPROVAL]: ["test_results", "security_report", "deployment_config"],
      [HumanGateType.PIVOT_APPROVAL]: [],
      [HumanGateType.CAMPAIGN_APPROVAL]: ["marketing_brief"],
      [HumanGateType.PRICING_APPROVAL]: ["sales_playbook"],
      [HumanGateType.BUDGET_APPROVAL]: ["budget_plan"],
      [HumanGateType.LEGAL_REVIEW]: ["legal_review"],
    };

    const relevantTypes = typeToArtifacts[type] ?? [];
    return context.artifacts
      .filter((a) => relevantTypes.includes(a.type))
      .map((a) => a.id);
  }
}
