// ============================================================
// AUTONOMOUS FACTORY — Notification Service
// Sends human gate alerts via Slack (and optionally email).
// ============================================================

import { HumanGate, ProductContext } from "../shared/types";
import { Logger } from "../shared/utils/logger";

interface NotificationConfig {
  slackWebhookUrl?: string;
  orchestratorUrl: string;
}

export class NotificationService {
  private config: NotificationConfig;
  private logger: Logger;

  constructor(config: NotificationConfig) {
    this.config = config;
    this.logger = new Logger("notifications");
  }

  async sendGateNotification(gate: HumanGate, context: ProductContext): Promise<void> {
    const dashboardUrl = `${this.config.orchestratorUrl.replace(":3001", ":3000")}`;
    const reviewUrl = `${dashboardUrl}?gate=${gate.id}`;

    const message = {
      blocks: [
        {
          type: "header",
          text: { type: "plain_text", text: `⚠️ Human Review Required` },
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*${gate.title}*\n${gate.summary}`,
          },
        },
        {
          type: "section",
          fields: [
            { type: "mrkdwn", text: `*Product:*\n${context.product.name}` },
            { type: "mrkdwn", text: `*Gate Type:*\n${gate.type.replace(/_/g, " ").toUpperCase()}` },
            { type: "mrkdwn", text: `*Expires:*\n${gate.expiresAt.toLocaleString()}` },
            { type: "mrkdwn", text: `*Artifacts:*\n${gate.artifacts.length} to review` },
          ],
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: { type: "plain_text", text: "Review Now →" },
              url: reviewUrl,
              style: "primary",
            },
          ],
        },
      ],
    };

    await this.sendSlack(message);
    this.logger.info("Gate notification sent", { gateId: gate.id, type: gate.type });
  }

  async sendGateResolutionNotification(gate: HumanGate): Promise<void> {
    const approved = gate.response?.approved;
    const icon = approved ? "✅" : "❌";
    const label = approved ? "APPROVED" : "REJECTED";

    const message = {
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `${icon} Gate *${label}*: ${gate.title}\n${gate.response?.feedback ? `Feedback: "${gate.response.feedback}"` : "No feedback provided."}`,
          },
        },
      ],
    };

    await this.sendSlack(message);
  }

  async sendExpiryNotification(gate: HumanGate): Promise<void> {
    const message = {
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `⏰ *Gate Expired*: ${gate.title}\nNo response was received within the timeout period. The gate has been auto-rejected. Factory will enter pivot flow.`,
          },
        },
      ],
    };

    await this.sendSlack(message);
  }

  private async sendSlack(payload: unknown): Promise<void> {
    if (!this.config.slackWebhookUrl) {
      this.logger.info("Slack not configured — gate notification logged only", { payload });
      return;
    }

    try {
      const res = await fetch(this.config.slackWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        this.logger.warn("Slack notification failed", { status: res.status });
      }
    } catch (err) {
      this.logger.warn("Slack notification error", { error: String(err) });
    }
  }
}
