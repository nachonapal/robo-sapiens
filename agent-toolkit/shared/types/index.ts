// ============================================================
// AUTONOMOUS FACTORY — Shared Type System
// The single source of truth for all data structures
// ============================================================

// ─── Enums ──────────────────────────────────────────────────

export enum FactoryPhase {
  DISCOVERY = "discovery",
  PLANNING = "planning",
  ARCHITECTURE = "architecture",
  BUILD = "build",
  QA = "qa",
  SECURITY = "security",
  GTM = "gtm",
  DEPLOYMENT = "deployment",
  LIVE = "live",
  PAUSED = "paused",
  FAILED = "failed",
}

export enum AgentRole {
  ORCHESTRATOR = "orchestrator",
  VISIONARY = "visionary",
  PRODUCT = "product",
  ARCHITECT = "architect",
  FRONTEND_DEV = "frontend_dev",
  BACKEND_DEV = "backend_dev",
  DEVOPS = "devops",
  QA = "qa",
  SECURITY = "security",
  COPYWRITER = "copywriter",
  MARKETING = "marketing",
  SALES = "sales",
  BUDGET_MANAGER = "budget_manager",
  ACCOUNTANT = "accountant",
  LAWYER = "lawyer",
  TREND_SEARCH = "trend_search",
  MEMORY = "memory",
}

export enum HumanGateType {
  PRD_SIGNOFF = "prd_signoff",
  ARCHITECTURE_REVIEW = "architecture_review",
  LAUNCH_APPROVAL = "launch_approval",
  PIVOT_APPROVAL = "pivot_approval",
  CAMPAIGN_APPROVAL = "campaign_approval",
  PRICING_APPROVAL = "pricing_approval",
  BUDGET_APPROVAL = "budget_approval",
  LEGAL_REVIEW = "legal_review",
}

export enum HumanGateStatus {
  PENDING = "pending",
  APPROVED = "approved",
  REJECTED = "rejected",
  EXPIRED = "expired",
}

export enum TaskStatus {
  QUEUED = "queued",
  IN_PROGRESS = "in_progress",
  COMPLETED = "completed",
  FAILED = "failed",
  BLOCKED = "blocked",
  SKIPPED = "skipped",
}

export enum ArtifactType {
  PRD = "prd",
  PRODUCT_BACKLOG = "product_backlog",
  ARCHITECTURE_DOC = "architecture_doc",
  CODE_FILE = "code_file",
  TEST_RESULTS = "test_results",
  SECURITY_REPORT = "security_report",
  MARKETING_BRIEF = "marketing_brief",
  SALES_PLAYBOOK = "sales_playbook",
  DEPLOYMENT_CONFIG = "deployment_config",
  BUDGET_PLAN = "budget_plan",
  FINANCIAL_REPORT = "financial_report",
  LEGAL_REVIEW = "legal_review",
  CHANGELOG = "changelog",
  DECISION_LOG = "decision_log",
  TREND_REPORT = "trend_report",
  TREND_VALIDATION = "trend_validation",
}

// ─── Core Entities ──────────────────────────────────────────

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  idea: string; // Raw human input
  phase: FactoryPhase;
  createdAt: Date;
  updatedAt: Date;
  metadata: Record<string, unknown>;
}

export interface ProductContext {
  product: Product;
  prd?: PRD;
  architecture?: ArchitectureSpec;
  tasks: Task[];
  artifacts: Artifact[];
  decisions: Decision[];
  humanGates: HumanGate[];
  agentLogs: AgentLog[];
}

export interface PRD {
  id: string;
  productId: string;
  version: number;
  vision: string;
  targetUsers: string[];
  problemStatement: string;
  proposedSolution: string;
  coreFeatures: Feature[];
  outOfScope: string[];
  successMetrics: string[];
  technicalConstraints: string[];
  marketContext: MarketContext;
  createdAt: Date;
  approvedAt?: Date;
  approvedBy?: string;
}

export interface Feature {
  id: string;
  title: string;
  description: string;
  priority: "must_have" | "should_have" | "nice_to_have";
  userStories: string[];
  acceptanceCriteria: string[];
}

export interface MarketContext {
  targetMarket: string;
  estimatedTAM: string;
  topCompetitors: string[];
  differentiators: string[];
  goToMarketSummary: string;
}

// ─── Product Management Types ────────────────────────────────

export interface Sprint {
  number: number;
  goal: string;
  startDate: string;
  endDate: string;
  stories: UserStory[];
  velocity: number;
  status: "planned" | "active" | "completed";
}

export interface UserStory {
  id: string;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  points: number;
  priority: number;
  epic: string;
  assignedTo?: string;
  status: "backlog" | "ready" | "in_progress" | "in_review" | "done";
  featureRef?: string;
  tags: string[];
}

export interface Epic {
  id: string;
  title: string;
  description: string;
  featureRef: string;
  stories: string[];
  status: "planned" | "in_progress" | "completed";
}

// ─── Financial Types ─────────────────────────────────────────

export interface BudgetPlan {
  productId: string;
  version: number;
  totalBudget: number;
  currency: string;
  period: string;
  categories: BudgetCategory[];
  contingency: number;
  assumptions: string[];
  risks: BudgetRisk[];
  approvalRequired: boolean;
  approvalThreshold: number;
  createdAt: Date;
}

export interface BudgetCategory {
  name: string;
  description: string;
  type: "infrastructure" | "tooling" | "personnel" | "marketing" | "legal" | "operations" | "other";
  monthlyAmount: number;
  annualAmount: number;
  items: BudgetLineItem[];
}

export interface BudgetLineItem {
  name: string;
  vendor?: string;
  monthlyAmount: number;
  notes: string;
}

export interface BudgetRisk {
  description: string;
  likelihood: "low" | "medium" | "high";
  impact: number;
  mitigation: string;
}

export interface FinancialProjection {
  month: number;
  revenue: number;
  costs: number;
  grossProfit: number;
  burnRate: number;
  runway: number;
  mrr: number;
  customers: number;
}

// ─── Legal Types ─────────────────────────────────────────────

export interface LegalReview {
  productId: string;
  version: number;
  riskLevel: "low" | "medium" | "high" | "critical";
  jurisdiction: string;
  findings: LegalFinding[];
  requiredDocuments: LegalDocument[];
  complianceChecklist: ComplianceItem[];
  recommendations: string[];
  disclaimer: string;
  createdAt: Date;
}

export interface LegalFinding {
  id: string;
  severity: "info" | "warning" | "required" | "blocking";
  category: LegalCategory;
  title: string;
  description: string;
  recommendation: string;
  deadline?: string;
}

export type LegalCategory =
  | "privacy"
  | "terms_of_service"
  | "intellectual_property"
  | "employment"
  | "contracts"
  | "compliance"
  | "data_protection"
  | "liability"
  | "licensing"
  | "corporate";

export interface LegalDocument {
  name: string;
  type: LegalCategory;
  description: string;
  priority: "required_before_launch" | "required_within_90_days" | "recommended";
  template?: string;
}

export interface ComplianceItem {
  regulation: string;
  applies: boolean;
  reason: string;
  requirements: string[];
  status: "compliant" | "partial" | "non_compliant" | "not_applicable";
}

export interface ArchitectureSpec {
  id: string;
  productId: string;
  version: number;
  systemOverview: string;
  techStack: TechStack;
  services: ServiceSpec[];
  dataModels: DataModel[];
  apiContracts: APIContract[];
  infrastructureRequirements: string[];
  scalingConsiderations: string[];
  securityRequirements: string[];
  createdAt: Date;
  approvedAt?: Date;
  approvedBy?: string;
}

export interface TechStack {
  frontend: string[];
  backend: string[];
  database: string[];
  infrastructure: string[];
  thirdParty: string[];
  reasoning: string;
}

export interface ServiceSpec {
  name: string;
  responsibility: string;
  technology: string;
  endpoints?: string[];
  dependencies: string[];
}

export interface DataModel {
  name: string;
  fields: { name: string; type: string; required: boolean; description: string }[];
  relationships: string[];
}

export interface APIContract {
  service: string;
  endpoint: string;
  method: string;
  request: Record<string, unknown>;
  response: Record<string, unknown>;
  description: string;
}

// ─── Tasks ──────────────────────────────────────────────────

export interface Task {
  id: string;
  productId: string;
  assignedAgent: AgentRole;
  title: string;
  description: string;
  status: TaskStatus;
  priority: number;
  dependsOn: string[]; // Task IDs
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  error?: string;
  retryCount: number;
  maxRetries: number;
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;
}

// ─── Artifacts ──────────────────────────────────────────────

export interface Artifact {
  id: string;
  productId: string;
  type: ArtifactType;
  title: string;
  content: string; // Markdown or JSON string
  version: number;
  createdBy: AgentRole;
  createdAt: Date;
  metadata: Record<string, unknown>;
}

// ─── Human Gates ────────────────────────────────────────────

export interface HumanGate {
  id: string;
  productId: string;
  type: HumanGateType;
  status: HumanGateStatus;
  title: string;
  summary: string; // What the human needs to review
  artifacts: string[]; // Artifact IDs to review
  questions: GateQuestion[];
  response?: GateResponse;
  notifiedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  resolvedAt?: Date;
}

export interface GateQuestion {
  id: string;
  question: string;
  type: "approve_reject" | "text" | "choice";
  options?: string[];
  required: boolean;
}

export interface GateResponse {
  approved: boolean;
  answeredBy: string;
  answers: Record<string, string | boolean>;
  feedback?: string;
  respondedAt: Date;
}

// ─── Decisions & Logs ───────────────────────────────────────

export interface Decision {
  id: string;
  productId: string;
  madeBy: AgentRole | "human";
  title: string;
  context: string;
  decision: string;
  rationale: string;
  alternatives: string[];
  createdAt: Date;
}

export interface AgentLog {
  id: string;
  productId: string;
  taskId?: string;
  agent: AgentRole;
  level: "info" | "warn" | "error" | "debug";
  message: string;
  data?: Record<string, unknown>;
  timestamp: Date;
}

// ─── Agent Communication ────────────────────────────────────

export interface AgentMessage {
  id: string;
  from: AgentRole;
  to: AgentRole | "orchestrator" | "broadcast";
  productId: string;
  taskId?: string;
  type: "task_result" | "request_help" | "status_update" | "escalate";
  payload: Record<string, unknown>;
  timestamp: Date;
}

export interface AgentExecutionResult {
  success: boolean;
  output: Record<string, unknown>;
  artifacts?: Omit<Artifact, "id" | "createdAt">[];
  decisions?: Omit<Decision, "id" | "createdAt">[];
  nextTasks?: Omit<Task, "id" | "createdAt">[];
  error?: string;
  tokensUsed?: number;
}

// ─── API Types ──────────────────────────────────────────────

export interface CreateProductRequest {
  idea: string;
  name?: string;
  additionalContext?: string;
}

export interface FactoryStatus {
  totalProducts: number;
  activeProducts: number;
  completedProducts: number;
  failedProducts: number;
  agentsRunning: number;
  pendingHumanGates: number;
  uptime: number;
}

// ─── Trend Search Types ─────────────────────────────────────

export interface TrendSignal {
  title: string;
  url: string;
  snippet: string;
  source: string;
  platform: string;
  relevanceScore: number;
}

export interface TrendCluster {
  name: string;
  description: string;
  signals: TrendSignal[];
  strength: "strong" | "moderate" | "emerging";
  businessOpportunity: string;
}

export interface ProjectProposal {
  title: string;
  description: string;
  problemStatement: string;
  targetAudience: string;
  supportingTrends: string[];
  estimatedDemand: "high" | "medium" | "low";
  competitiveAdvantage: string;
}

export interface TrendReport {
  domain: string;
  clusters: TrendCluster[];
  proposals: ProjectProposal[];
  methodology: string;
  searchQueries: string[];
  totalSignals: number;
  createdAt: Date;
}

export interface TrendValidation {
  idea: string;
  verdict: "strong_match" | "partial_match" | "weak_match" | "no_match";
  confidenceScore: number;
  supportingTrends: TrendCluster[];
  opposingSignals: TrendSignal[];
  marketContext: string;
  suggestedPivots: string[];
  summary: string;
}

export interface TrendDiscoveryRequest {
  domain: string;
  platforms?: string[];
  maxProposals?: number;
}

export interface TrendValidationRequest {
  idea: string;
  additionalContext?: string;
}
