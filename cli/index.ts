#!/usr/bin/env node
// ============================================================
// AUTONOMOUS FACTORY — CLI
// Trigger and monitor the factory from the command line
// Usage: factory <command> [options]
// ============================================================

import { Command } from "commander";
import chalk from "chalk";
import ora from "ora";
import inquirer from "inquirer";
import Table from "cli-table3";
import { io } from "socket.io-client";

const FACTORY_URL = process.env.FACTORY_URL ?? "http://localhost:3001";

const program = new Command();

program
  .name("factory")
  .description("🏭 Autonomous Software Factory CLI")
  .version("0.1.0");

// ─── Helpers ────────────────────────────────────────────────

async function api(path: string, method = "GET", body?: unknown) {
  const res = await fetch(`${FACTORY_URL}/api${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }

  return res.json();
}

function phaseColor(phase: string): string {
  const colors: Record<string, (s: string) => string> = {
    discovery: chalk.cyan,
    planning: chalk.blue,
    architecture: chalk.magenta,
    build: chalk.yellow,
    qa: chalk.yellow,
    security: chalk.red,
    gtm: chalk.green,
    deployment: chalk.green,
    live: chalk.bold.green,
    paused: chalk.gray,
    failed: chalk.bold.red,
  };
  return (colors[phase] ?? chalk.white)(phase.toUpperCase());
}

function statusIcon(status: string): string {
  const icons: Record<string, string> = {
    queued: "⏳",
    in_progress: "🔄",
    completed: "✅",
    failed: "❌",
    blocked: "🔒",
    pending: "⏸️",
    approved: "✅",
    rejected: "❌",
  };
  return icons[status] ?? "❓";
}

// ─── Commands ────────────────────────────────────────────────

// BUILD — Create a new product
program
  .command("build")
  .description("Start building a new product")
  .option("-i, --idea <idea>", "Product idea (skip interactive prompt)")
  .option("-n, --name <name>", "Product name")
  .option("--watch", "Watch the pipeline after creating")
  .action(async (options) => {
    console.log(chalk.bold("\n🏭 AUTONOMOUS SOFTWARE FACTORY\n"));

    let idea = options.idea;
    let name = options.name;

    if (!idea) {
      const answers = await inquirer.prompt([
        {
          type: "editor",
          name: "idea",
          message: "Describe your product idea in detail:",
          validate: (input: string) =>
            input.trim().length >= 10 || "Please provide at least 10 characters",
        },
        {
          type: "input",
          name: "name",
          message: "Product name (optional, agents will suggest one if blank):",
        },
        {
          type: "input",
          name: "additionalContext",
          message: "Any additional context for the agents? (optional):",
        },
      ]);
      idea = answers.idea;
      name = answers.name || undefined;
    }

    const spinner = ora("Submitting idea to factory...").start();

    try {
      const product = await api("/products", "POST", {
        idea: idea.trim(),
        name: name?.trim() || undefined,
      });

      spinner.succeed(chalk.green(`Product created! ID: ${product.id}`));
      console.log(chalk.bold(`\nBuilding: ${product.name || "Processing..."}`));
      console.log(`Phase: ${phaseColor(product.phase)}`);
      console.log(`\nThe factory is now running. Use these commands to monitor:\n`);
      console.log(chalk.cyan(`  factory status ${product.id}     # Check current status`));
      console.log(chalk.cyan(`  factory watch ${product.id}      # Live pipeline stream`));
      console.log(chalk.cyan(`  factory gates                    # View pending approvals`));
      console.log(chalk.cyan(`  factory logs ${product.id}       # View agent logs\n`));

      if (options.watch) {
        await watchProduct(product.id);
      }
    } catch (err) {
      spinner.fail(chalk.red(`Failed: ${String(err)}`));
      process.exit(1);
    }
  });

// STATUS — View a product's current state
program
  .command("status [productId]")
  .description("View factory or product status")
  .action(async (productId) => {
    if (productId) {
      await showProductStatus(productId);
    } else {
      await showFactoryStatus();
    }
  });

// LIST — List all products
program
  .command("list")
  .description("List all products in the factory")
  .action(async () => {
    const spinner = ora("Fetching products...").start();
    try {
      const products = await api("/products");
      spinner.stop();

      if (products.length === 0) {
        console.log(chalk.yellow("\nNo products yet. Run: factory build\n"));
        return;
      }

      const table = new Table({
        head: ["Name", "Phase", "ID", "Created"].map((h) => chalk.bold(h)),
        colWidths: [30, 15, 38, 25],
      });

      for (const p of products) {
        table.push([
          p.name || chalk.gray("(unnamed)"),
          phaseColor(p.phase),
          chalk.gray(p.id),
          new Date(p.createdAt).toLocaleString(),
        ]);
      }

      console.log("\n🏭 All Products:\n");
      console.log(table.toString());
      console.log();
    } catch (err) {
      spinner.fail(chalk.red(`Failed: ${String(err)}`));
    }
  });

// GATES — View and resolve pending human gates
program
  .command("gates")
  .description("View and resolve pending human approval gates")
  .option("-p, --product <id>", "Filter by product ID")
  .action(async (options) => {
    const spinner = ora("Fetching pending gates...").start();
    try {
      const gates = await api(`/gates${options.product ? `?productId=${options.product}` : ""}`);
      spinner.stop();

      if (gates.length === 0) {
        console.log(chalk.green("\n✅ No pending human gates. Factory is running autonomously.\n"));
        return;
      }

      console.log(chalk.yellow(`\n⚠️  ${gates.length} gate(s) waiting for your review:\n`));

      for (const gate of gates) {
        console.log(chalk.bold(`\n${statusIcon("pending")} ${gate.title}`));
        console.log(chalk.gray(`  ID: ${gate.id}`));
        console.log(chalk.gray(`  Type: ${gate.type}`));
        console.log(chalk.gray(`  Expires: ${new Date(gate.expiresAt).toLocaleString()}`));
        console.log(`\n  ${gate.summary}\n`);

        const { action } = await inquirer.prompt([
          {
            type: "list",
            name: "action",
            message: "What would you like to do?",
            choices: [
              { name: "✅ Approve", value: "approve" },
              { name: "❌ Reject", value: "reject" },
              { name: "⏭️  Skip for now", value: "skip" },
            ],
          },
        ]);

        if (action === "skip") continue;

        let feedback: string | undefined;
        if (action === "reject") {
          const { fb } = await inquirer.prompt([
            {
              type: "input",
              name: "fb",
              message: "Feedback for agents (what should they change?):",
              validate: (input: string) =>
                input.trim().length > 0 || "Please provide feedback for rejection",
            },
          ]);
          feedback = fb;
        }

        const resolveSpinner = ora("Submitting decision...").start();
        await api(`/gates/${gate.id}/resolve`, "POST", {
          approved: action === "approve",
          feedback,
          respondedBy: process.env.USER ?? "cli-user",
        });
        resolveSpinner.succeed(
          action === "approve"
            ? chalk.green("Gate approved! Factory resuming...")
            : chalk.red("Gate rejected. Agents will revise and resubmit.")
        );
      }
    } catch (err) {
      spinner.fail(chalk.red(`Failed: ${String(err)}`));
    }
  });

// LOGS — Stream agent logs
program
  .command("logs <productId>")
  .description("View agent logs for a product")
  .option("-f, --follow", "Follow log stream in real-time")
  .option("-n, --lines <n>", "Number of recent lines to show", "50")
  .action(async (productId, options) => {
    if (options.follow) {
      await streamLogs(productId);
    } else {
      const spinner = ora("Fetching logs...").start();
      try {
        const logs = await api(`/products/${productId}/logs?limit=${options.lines}`);
        spinner.stop();

        for (const log of logs) {
          const time = chalk.gray(new Date(log.timestamp).toLocaleTimeString());
          const agent = chalk.cyan(`[${log.agent}]`);
          const level = log.level === "error"
            ? chalk.red(log.level.toUpperCase())
            : log.level === "warn"
            ? chalk.yellow(log.level.toUpperCase())
            : chalk.gray(log.level.toUpperCase());

          console.log(`${time} ${level} ${agent} ${log.message}`);
        }
      } catch (err) {
        spinner.fail(chalk.red(`Failed: ${String(err)}`));
      }
    }
  });

// TRENDS — Standalone trend discovery
program
  .command("trends")
  .description("Discover market trends and project ideas")
  .requiredOption("-d, --domain <domain>", "Domain to explore (e.g., 'developer tools', 'fintech')")
  .option("-p, --platforms <platforms>", "Comma-separated platforms (reddit,twitter,hackernews,producthunt,web)", "reddit,twitter,hackernews,producthunt,web")
  .option("-m, --max <n>", "Max proposals to generate", "5")
  .action(async (options) => {
    console.log(chalk.bold("\n🔍 TREND DISCOVERY\n"));
    console.log(`Domain: ${chalk.cyan(options.domain)}`);
    console.log(`Platforms: ${chalk.gray(options.platforms)}\n`);

    const spinner = ora("Searching for trends (this may take a minute)...").start();

    try {
      const report = await api("/trends/discover", "POST", {
        domain: options.domain,
        platforms: options.platforms.split(","),
        maxProposals: parseInt(options.max),
      });

      spinner.succeed(chalk.green(`Found ${report.totalSignals} signals across ${report.clusters.length} trend clusters\n`));

      // Display clusters
      console.log(chalk.bold("📊 Trend Clusters:\n"));
      for (const cluster of report.clusters) {
        const strength = cluster.strength === "strong" ? chalk.green("STRONG")
          : cluster.strength === "moderate" ? chalk.yellow("MODERATE")
          : chalk.gray("EMERGING");
        console.log(`  ${strength} ${chalk.bold(cluster.name)}`);
        console.log(`  ${chalk.gray(cluster.description)}`);
        console.log(`  Signals: ${cluster.signals.length} | Opportunity: ${cluster.businessOpportunity}\n`);
      }

      // Display proposals
      if (report.proposals.length > 0) {
        console.log(chalk.bold("\n💡 Project Proposals:\n"));

        const table = new Table({
          head: ["#", "Title", "Demand", "Target Audience"].map((h) => chalk.bold(h)),
          colWidths: [4, 35, 10, 35],
        });

        report.proposals.forEach((p: { title: string; estimatedDemand: string; targetAudience: string; description: string }, i: number) => {
          table.push([
            String(i + 1),
            p.title,
            p.estimatedDemand === "high" ? chalk.green(p.estimatedDemand) : p.estimatedDemand,
            p.targetAudience,
          ]);
        });

        console.log(table.toString());

        // Ask if user wants to submit a proposal
        const { submitIdx } = await inquirer.prompt([
          {
            type: "input",
            name: "submitIdx",
            message: "Enter proposal # to submit to factory (or press Enter to skip):",
          },
        ]);

        if (submitIdx && parseInt(submitIdx) > 0) {
          const idx = parseInt(submitIdx) - 1;
          const proposal = report.proposals[idx];
          if (proposal) {
            const submitSpinner = ora("Submitting to factory...").start();
            const product = await api("/trends/submit", "POST", proposal);
            submitSpinner.succeed(chalk.green(`Product created! ID: ${product.id}`));
            console.log(chalk.cyan(`\n  factory watch ${product.id}\n`));
          }
        }
      }
    } catch (err) {
      spinner.fail(chalk.red(`Failed: ${String(err)}`));
      process.exit(1);
    }
  });

// VALIDATE — Validate an idea against trends
program
  .command("validate")
  .description("Validate a product idea against market trends")
  .requiredOption("-i, --idea <idea>", "The product idea to validate")
  .action(async (options) => {
    console.log(chalk.bold("\n🔬 IDEA VALIDATION\n"));
    console.log(`Idea: ${chalk.cyan(options.idea)}\n`);

    const spinner = ora("Validating against market trends (this may take a minute)...").start();

    try {
      const validation = await api("/trends/validate", "POST", {
        idea: options.idea,
      });

      const verdictColors: Record<string, (s: string) => string> = {
        strong_match: chalk.bold.green,
        partial_match: chalk.yellow,
        weak_match: chalk.yellow,
        no_match: chalk.bold.red,
      };

      const verdictLabel = validation.verdict.replace(/_/g, " ").toUpperCase();
      const colorFn = verdictColors[validation.verdict] ?? chalk.white;

      spinner.succeed("Validation complete\n");

      console.log(`Verdict: ${colorFn(verdictLabel)}`);
      console.log(`Confidence: ${validation.confidenceScore}/100\n`);
      console.log(chalk.bold("Summary:"));
      console.log(`${validation.summary}\n`);

      if (validation.supportingTrends.length > 0) {
        console.log(chalk.bold.green("Supporting Trends:"));
        for (const t of validation.supportingTrends) {
          console.log(`  ✅ ${t.name} (${t.strength}) — ${t.signals.length} signals`);
        }
        console.log();
      }

      if (validation.opposingSignals.length > 0) {
        console.log(chalk.bold.red("Opposing Signals:"));
        for (const s of validation.opposingSignals) {
          console.log(`  ❌ ${s.title}`);
        }
        console.log();
      }

      if (validation.suggestedPivots.length > 0) {
        console.log(chalk.bold("Suggested Pivots:"));
        for (const p of validation.suggestedPivots) {
          console.log(`  → ${p}`);
        }
        console.log();
      }

      console.log(chalk.bold("Market Context:"));
      console.log(`${validation.marketContext}\n`);
    } catch (err) {
      spinner.fail(chalk.red(`Failed: ${String(err)}`));
      process.exit(1);
    }
  });

// WATCH — Real-time pipeline monitor
program
  .command("watch <productId>")
  .description("Watch the pipeline in real-time")
  .action(async (productId) => {
    await watchProduct(productId);
  });

// ─── Helper functions ────────────────────────────────────────

async function showProductStatus(productId: string) {
  const spinner = ora("Fetching product status...").start();
  try {
    const context = await api(`/products/${productId}`);
    spinner.stop();

    const { product, tasks, artifacts, humanGates } = context;
    const pendingGates = humanGates.filter((g: { status: string }) => g.status === "pending");
    const completedTasks = tasks.filter((t: { status: string }) => t.status === "completed");
    const failedTasks = tasks.filter((t: { status: string }) => t.status === "failed");

    console.log(chalk.bold(`\n🏭 ${product.name || "Product"} Status\n`));
    console.log(`Phase: ${phaseColor(product.phase)}`);
    console.log(`Created: ${new Date(product.createdAt).toLocaleString()}`);
    console.log(`Updated: ${new Date(product.updatedAt).toLocaleString()}`);
    console.log(`\nProgress:`);
    console.log(`  Tasks: ${completedTasks.length}/${tasks.length} completed`);
    if (failedTasks.length > 0) {
      console.log(chalk.red(`  Failed: ${failedTasks.length} task(s)`));
    }
    console.log(`  Artifacts: ${artifacts.length}`);

    if (pendingGates.length > 0) {
      console.log(chalk.yellow(`\n⚠️  Waiting for ${pendingGates.length} human approval(s):`));
      pendingGates.forEach((g: { title: string }) => console.log(chalk.yellow(`  - ${g.title}`)));
      console.log(chalk.cyan(`\nRun: factory gates\n`));
    }
  } catch (err) {
    spinner.fail(chalk.red(`Failed: ${String(err)}`));
  }
}

async function showFactoryStatus() {
  const spinner = ora("Fetching factory status...").start();
  try {
    const status = await api("/status");
    spinner.stop();

    console.log(chalk.bold("\n🏭 Factory Status\n"));
    console.log(`Active products:     ${chalk.green(status.activeProducts)}`);
    console.log(`Completed products:  ${chalk.blue(status.completedProducts)}`);
    console.log(`Failed products:     ${chalk.red(status.failedProducts)}`);
    console.log(`Pending gates:       ${chalk.yellow(status.pendingHumanGates)}`);
    console.log(`Uptime:              ${Math.round(status.uptime / 60)}m\n`);
  } catch (err) {
    spinner.fail(chalk.red(`Failed to connect to factory at ${FACTORY_URL}`));
    console.log(chalk.gray(`  Make sure the factory is running: docker-compose up -d\n`));
  }
}

async function watchProduct(productId: string) {
  console.log(chalk.bold(`\n🔴 Watching pipeline for product ${productId}\n`));
  console.log(chalk.gray("Press Ctrl+C to exit\n"));

  const socket = io(FACTORY_URL);

  socket.on("connect", () => {
    socket.emit("subscribe:product", productId);
  });

  socket.on("phase:changed", ({ phase }: { phase: string }) => {
    console.log(chalk.bold(`\n🔄 Phase → ${phaseColor(phase)}`));
  });

  socket.on("task:started", ({ agent }: { agent: string }) => {
    console.log(chalk.cyan(`  ▶ ${agent} started`));
  });

  socket.on("task:completed", ({ agent }: { agent: string }) => {
    console.log(chalk.green(`  ✅ ${agent} completed`));
  });

  socket.on("task:failed", ({ agent, error }: { agent: string; error: string }) => {
    console.log(chalk.red(`  ❌ ${agent} failed: ${error}`));
  });

  socket.on("gate:created", ({ type }: { type: string }) => {
    console.log(chalk.yellow(`\n⚠️  Human gate required: ${type}`));
    console.log(chalk.yellow(`   Run: factory gates\n`));
  });

  socket.on("gate:resolved", ({ approved }: { approved: boolean }) => {
    console.log(
      approved
        ? chalk.green("✅ Gate approved — factory resuming")
        : chalk.red("❌ Gate rejected — agents revising")
    );
  });

  // Keep process alive
  await new Promise(() => {});
}

async function streamLogs(productId: string) {
  const socket = io(FACTORY_URL);

  socket.on("connect", () => {
    socket.emit("subscribe:product", productId);
    console.log(chalk.gray(`Streaming logs for ${productId}... (Ctrl+C to exit)\n`));
  });

  socket.on("agent:log", (log: { timestamp: string; level: string; agent: string; message: string }) => {
    const time = chalk.gray(new Date(log.timestamp).toLocaleTimeString());
    const agent = chalk.cyan(`[${log.agent}]`);
    console.log(`${time} ${agent} ${log.message}`);
  });

  await new Promise(() => {});
}

program.parse(process.argv);
