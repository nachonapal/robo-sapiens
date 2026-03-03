// ============================================================
// AUTONOMOUS FACTORY — Logger
// ============================================================

import { AgentRole } from "../../shared/types";

type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_COLORS: Record<LogLevel, string> = {
  debug: "\x1b[90m",   // gray
  info:  "\x1b[36m",   // cyan
  warn:  "\x1b[33m",   // yellow
  error: "\x1b[31m",   // red
};

const RESET = "\x1b[0m";

export class Logger {
  private name: string;

  constructor(name: string | AgentRole) {
    this.name = name;
  }

  log(level: LogLevel, message: string, data?: Record<string, unknown>): void {
    const color = LEVEL_COLORS[level] ?? "";
    const time = new Date().toISOString().substring(11, 23);
    const prefix = `${color}[${level.toUpperCase()}]${RESET}`;
    const tag = `\x1b[35m[${this.name}]${RESET}`;
    const dataStr = data ? ` ${JSON.stringify(data)}` : "";
    console.log(`${time} ${prefix} ${tag} ${message}${dataStr}`);
  }

  info(message: string, data?: Record<string, unknown>): void {
    this.log("info", message, data);
  }
  warn(message: string, data?: Record<string, unknown>): void {
    this.log("warn", message, data);
  }
  error(message: string, data?: Record<string, unknown>): void {
    this.log("error", message, data);
  }
  debug(message: string, data?: Record<string, unknown>): void {
    this.log("debug", message, data);
  }
}
