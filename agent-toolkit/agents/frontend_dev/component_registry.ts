// ============================================================
// AUTONOMOUS FACTORY — Component Registry
// Analyzes the architecture spec and PRD to determine which
// UI components need to be built, then organizes them into
// a build plan the Frontend Dev Agent executes phase by phase.
// ============================================================

import { PRD, ArchitectureSpec, APIContract } from "../../shared/types";

export interface ComponentSpec {
  name: string;             // PascalCase component name
  path: string;             // File path relative to src/
  category: ComponentCategory;
  description: string;
  props: PropSpec[];
  usedIn: string[];         // Page/route names that use this component
  apiDependencies: string[]; // API endpoints this component calls
  complexity: "simple" | "medium" | "complex";
}

export type ComponentCategory =
  | "layout"
  | "navigation"
  | "auth"
  | "data-display"
  | "form"
  | "feedback"
  | "shared"
  | "page";

export interface PropSpec {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface PageSpec {
  name: string;
  route: string;
  title: string;
  description: string;
  components: string[];     // Component names used
  apiCalls: string[];       // Endpoints called
  authRequired: boolean;
  layout: "public" | "authenticated" | "minimal";
}

export interface FrontendBuildPlan {
  pages: PageSpec[];
  components: ComponentSpec[];
  apiClient: APIClientSpec;
  stateManagement: StateManagementPlan;
  buildOrder: string[][];   // Groups of components to build in parallel
}

export interface APIClientSpec {
  baseUrl: string;
  authStrategy: "jwt-header" | "cookie" | "none";
  endpoints: Array<{
    name: string;
    method: string;
    path: string;
    requestType: string;
    responseType: string;
  }>;
}

export interface StateManagementPlan {
  approach: string;
  stores: Array<{
    name: string;
    description: string;
    state: Record<string, string>;
    actions: string[];
  }>;
}

// ─── Plan builder ────────────────────────────────────────────

export function buildFrontendPlan(
  spec: ArchitectureSpec,
  prd: PRD
): FrontendBuildPlan {
  const pages = derivePagesFromPRD(spec, prd);
  const components = deriveComponents(pages, spec, prd);
  const apiClient = buildAPIClientSpec(spec);
  const stateManagement = buildStateManagement(pages, spec);

  // Build order: shared → layout → auth → pages
  const buildOrder: string[][] = [
    components.filter((c) => c.category === "shared").map((c) => c.name),
    components.filter((c) => c.category === "layout" || c.category === "navigation").map((c) => c.name),
    components.filter((c) => c.category === "auth").map((c) => c.name),
    components.filter((c) => c.category === "form" || c.category === "data-display").map((c) => c.name),
    components.filter((c) => c.category === "page").map((c) => c.name),
  ].filter((group) => group.length > 0);

  return { pages, components, apiClient, stateManagement, buildOrder };
}

// ─── Page derivation ─────────────────────────────────────────

function derivePagesFromPRD(spec: ArchitectureSpec, prd: PRD): PageSpec[] {
  const pages: PageSpec[] = [];
  const contracts = spec.apiContracts;

  // Always include these core pages
  pages.push({
    name: "Landing",
    route: "/",
    title: "Home",
    description: "Public landing page with product overview and CTAs",
    components: ["Hero", "Features", "CallToAction", "Footer"],
    apiCalls: [],
    authRequired: false,
    layout: "public",
  });

  // Auth pages (if auth contracts exist)
  const hasAuth = contracts.some((c) => c.endpoint.includes("auth") || c.endpoint.includes("login"));
  if (hasAuth) {
    pages.push({
      name: "Login",
      route: "/login",
      title: "Sign In",
      description: "User authentication page",
      components: ["AuthLayout", "LoginForm", "FormField", "Button"],
      apiCalls: ["/api/v1/auth/login"],
      authRequired: false,
      layout: "minimal",
    });

    pages.push({
      name: "Register",
      route: "/register",
      title: "Create Account",
      description: "New user registration page",
      components: ["AuthLayout", "RegisterForm", "FormField", "Button"],
      apiCalls: ["/api/v1/users"],
      authRequired: false,
      layout: "minimal",
    });
  }

  // Derive pages from must-have features
  const mustHaveFeatures = prd.coreFeatures.filter((f) => f.priority === "must_have");
  for (const feature of mustHaveFeatures) {
    const featureName = feature.title
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");

    // Skip if we've already derived a similar page
    if (pages.some((p) => p.name.toLowerCase().includes(featureName.toLowerCase().slice(0, 5)))) continue;

    // Find relevant API contracts for this feature
    const relatedContracts = contracts.filter((c) =>
      feature.title.toLowerCase().split(" ").some((word) =>
        c.endpoint.toLowerCase().includes(word.toLowerCase()) ||
        c.description.toLowerCase().includes(word.toLowerCase())
      )
    );

    const isList = relatedContracts.some((c) => c.method === "GET" && !c.endpoint.includes(":id"));
    const isDetail = relatedContracts.some((c) => c.method === "GET" && c.endpoint.includes(":id"));

    if (isList) {
      pages.push({
        name: `${featureName}List`,
        route: `/dashboard/${featureName.toLowerCase()}s`,
        title: feature.title,
        description: `List and manage ${feature.title.toLowerCase()}`,
        components: ["AppLayout", "PageHeader", "DataTable", "EmptyState", "Button"],
        apiCalls: relatedContracts.filter((c) => c.method === "GET").map((c) => c.endpoint),
        authRequired: true,
        layout: "authenticated",
      });
    }

    if (isDetail || relatedContracts.some((c) => ["POST", "PUT", "PATCH"].includes(c.method))) {
      pages.push({
        name: `${featureName}Detail`,
        route: `/dashboard/${featureName.toLowerCase()}s/:id`,
        title: `${feature.title} Detail`,
        description: `View and edit ${feature.title.toLowerCase()} details`,
        components: ["AppLayout", "PageHeader", "DetailCard", "EditForm", "Button"],
        apiCalls: relatedContracts.map((c) => c.endpoint),
        authRequired: true,
        layout: "authenticated",
      });
    }
  }

  // Always include dashboard home
  pages.push({
    name: "Dashboard",
    route: "/dashboard",
    title: "Dashboard",
    description: "Main authenticated dashboard with overview metrics",
    components: ["AppLayout", "PageHeader", "StatCard", "ActivityFeed"],
    apiCalls: contracts.filter((c) => c.method === "GET").slice(0, 3).map((c) => c.endpoint),
    authRequired: true,
    layout: "authenticated",
  });

  // Settings page
  pages.push({
    name: "Settings",
    route: "/dashboard/settings",
    title: "Settings",
    description: "User account and application settings",
    components: ["AppLayout", "PageHeader", "SettingsForm", "FormField", "Button"],
    apiCalls: ["/api/v1/users/:id"],
    authRequired: true,
    layout: "authenticated",
  });

  return pages;
}

// ─── Component derivation ─────────────────────────────────────

function deriveComponents(
  pages: PageSpec[],
  spec: ArchitectureSpec,
  prd: PRD
): ComponentSpec[] {
  const componentSet = new Set<string>();
  pages.forEach((p) => p.components.forEach((c) => componentSet.add(c)));

  const components: ComponentSpec[] = [];

  // ── Shared primitives ──────────────────────────────────────
  const sharedComponents: ComponentSpec[] = [
    {
      name: "Button",
      path: "components/ui/Button.tsx",
      category: "shared",
      description: "Primary, secondary, ghost, and destructive button variants with loading state",
      props: [
        { name: "variant", type: "'primary' | 'secondary' | 'ghost' | 'destructive'", required: false, description: "Visual style" },
        { name: "size", type: "'sm' | 'md' | 'lg'", required: false, description: "Size variant" },
        { name: "loading", type: "boolean", required: false, description: "Shows spinner, disables clicks" },
        { name: "disabled", type: "boolean", required: false, description: "Disabled state" },
        { name: "onClick", type: "() => void", required: false, description: "Click handler" },
        { name: "children", type: "React.ReactNode", required: true, description: "Button content" },
      ],
      usedIn: pages.map((p) => p.name),
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "FormField",
      path: "components/ui/FormField.tsx",
      category: "form",
      description: "Labeled input with error state, helper text, and accessible markup",
      props: [
        { name: "label", type: "string", required: true, description: "Field label" },
        { name: "error", type: "string", required: false, description: "Validation error message" },
        { name: "helperText", type: "string", required: false, description: "Helper text below field" },
        { name: "required", type: "boolean", required: false, description: "Shows required indicator" },
        { name: "children", type: "React.ReactNode", required: true, description: "Input element" },
      ],
      usedIn: pages.filter((p) => p.components.includes("FormField")).map((p) => p.name),
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "Badge",
      path: "components/ui/Badge.tsx",
      category: "shared",
      description: "Status badge with color variants",
      props: [
        { name: "variant", type: "'default' | 'success' | 'warning' | 'error' | 'info'", required: false, description: "Color variant" },
        { name: "children", type: "React.ReactNode", required: true, description: "Badge content" },
      ],
      usedIn: [],
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "Card",
      path: "components/ui/Card.tsx",
      category: "shared",
      description: "Surface container with optional header, body, footer slots",
      props: [
        { name: "title", type: "string", required: false, description: "Card title" },
        { name: "actions", type: "React.ReactNode", required: false, description: "Header action area" },
        { name: "padding", type: "'none' | 'sm' | 'md' | 'lg'", required: false, description: "Padding size" },
        { name: "children", type: "React.ReactNode", required: true, description: "Card content" },
      ],
      usedIn: [],
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "EmptyState",
      path: "components/ui/EmptyState.tsx",
      category: "feedback",
      description: "Empty state with icon, title, description, and optional CTA",
      props: [
        { name: "title", type: "string", required: true, description: "Empty state title" },
        { name: "description", type: "string", required: false, description: "Supporting text" },
        { name: "action", type: "React.ReactNode", required: false, description: "Call-to-action button" },
      ],
      usedIn: [],
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "LoadingSpinner",
      path: "components/ui/LoadingSpinner.tsx",
      category: "feedback",
      description: "Animated loading indicator with size variants",
      props: [
        { name: "size", type: "'sm' | 'md' | 'lg'", required: false, description: "Spinner size" },
        { name: "fullPage", type: "boolean", required: false, description: "Centers in viewport" },
      ],
      usedIn: [],
      apiDependencies: [],
      complexity: "simple",
    },
    {
      name: "Toast",
      path: "components/ui/Toast.tsx",
      category: "feedback",
      description: "Toast notification system with auto-dismiss and stacking",
      props: [
        { name: "message", type: "string", required: true, description: "Toast message" },
        { name: "type", type: "'success' | 'error' | 'warning' | 'info'", required: false, description: "Toast type" },
        { name: "duration", type: "number", required: false, description: "Auto-dismiss duration ms" },
      ],
      usedIn: [],
      apiDependencies: [],
      complexity: "medium",
    },
  ];

  components.push(...sharedComponents);

  // ── Layout components ──────────────────────────────────────
  components.push(
    {
      name: "AppLayout",
      path: "components/layout/AppLayout.tsx",
      category: "layout",
      description: "Authenticated app shell with sidebar navigation, header, main content area",
      props: [
        { name: "children", type: "React.ReactNode", required: true, description: "Page content" },
        { name: "title", type: "string", required: false, description: "Page title for browser tab" },
      ],
      usedIn: pages.filter((p) => p.layout === "authenticated").map((p) => p.name),
      apiDependencies: [],
      complexity: "complex",
    },
    {
      name: "Sidebar",
      path: "components/layout/Sidebar.tsx",
      category: "navigation",
      description: "Collapsible sidebar with navigation items derived from page routes",
      props: [
        { name: "isCollapsed", type: "boolean", required: false, description: "Collapsed state" },
        { name: "onToggle", type: "() => void", required: false, description: "Toggle handler" },
      ],
      usedIn: ["AppLayout"],
      apiDependencies: [],
      complexity: "medium",
    },
    {
      name: "AuthLayout",
      path: "components/layout/AuthLayout.tsx",
      category: "layout",
      description: "Centered auth page layout with brand panel and form area",
      props: [
        { name: "children", type: "React.ReactNode", required: true, description: "Form content" },
        { name: "title", type: "string", required: true, description: "Page title" },
        { name: "subtitle", type: "string", required: false, description: "Subtitle text" },
      ],
      usedIn: pages.filter((p) => p.layout === "minimal").map((p) => p.name),
      apiDependencies: [],
      complexity: "medium",
    },
    {
      name: "PageHeader",
      path: "components/layout/PageHeader.tsx",
      category: "layout",
      description: "Page title, breadcrumb, and action button area",
      props: [
        { name: "title", type: "string", required: true, description: "Page title" },
        { name: "description", type: "string", required: false, description: "Supporting text" },
        { name: "actions", type: "React.ReactNode", required: false, description: "Primary CTA area" },
        { name: "breadcrumbs", type: "Array<{label: string; href?: string}>", required: false, description: "Breadcrumb trail" },
      ],
      usedIn: pages.filter((p) => p.layout === "authenticated").map((p) => p.name),
      apiDependencies: [],
      complexity: "simple",
    }
  );

  // ── Data display components ────────────────────────────────
  components.push(
    {
      name: "DataTable",
      path: "components/data/DataTable.tsx",
      category: "data-display",
      description: "Sortable, filterable table with pagination and row actions",
      props: [
        { name: "columns", type: "Column[]", required: true, description: "Column definitions" },
        { name: "data", type: "Record<string, unknown>[]", required: true, description: "Row data" },
        { name: "loading", type: "boolean", required: false, description: "Loading state" },
        { name: "onRowClick", type: "(row: unknown) => void", required: false, description: "Row click handler" },
        { name: "pagination", type: "PaginationConfig", required: false, description: "Pagination config" },
      ],
      usedIn: pages.filter((p) => p.components.includes("DataTable")).map((p) => p.name),
      apiDependencies: [],
      complexity: "complex",
    },
    {
      name: "StatCard",
      path: "components/data/StatCard.tsx",
      category: "data-display",
      description: "Metric display card with value, label, trend indicator, and icon",
      props: [
        { name: "label", type: "string", required: true, description: "Metric label" },
        { name: "value", type: "string | number", required: true, description: "Metric value" },
        { name: "trend", type: "number", required: false, description: "% change, positive/negative" },
        { name: "icon", type: "React.ReactNode", required: false, description: "Icon element" },
      ],
      usedIn: ["Dashboard"],
      apiDependencies: [],
      complexity: "simple",
    }
  );

  return components;
}

// ─── API client spec ─────────────────────────────────────────

function buildAPIClientSpec(spec: ArchitectureSpec): APIClientSpec {
  return {
    baseUrl: "process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'",
    authStrategy: "jwt-header",
    endpoints: spec.apiContracts.map((c) => {
      const resourceName = c.endpoint
        .split("/")
        .filter((p) => p && !p.startsWith(":") && !p.startsWith("{"))
        .pop() ?? "resource";
      const methodName = `${c.method.toLowerCase()}${resourceName.charAt(0).toUpperCase() + resourceName.slice(1)}`;
      return {
        name: methodName,
        method: c.method,
        path: c.endpoint,
        requestType: `${resourceName.charAt(0).toUpperCase() + resourceName.slice(1)}Request`,
        responseType: `${resourceName.charAt(0).toUpperCase() + resourceName.slice(1)}Response`,
      };
    }),
  };
}

// ─── State management plan ────────────────────────────────────

function buildStateManagement(
  pages: PageSpec[],
  spec: ArchitectureSpec
): StateManagementPlan {
  const hasAuth = pages.some((p) => p.apiCalls.some((c) => c.includes("auth")));
  const dataEntities = [...new Set(
    spec.apiContracts
      .map((c) => c.endpoint.split("/").filter((p) => p && !p.startsWith(":")).pop())
      .filter(Boolean)
  )];

  const stores = [];

  if (hasAuth) {
    stores.push({
      name: "AuthStore",
      description: "JWT token, current user, and auth state",
      state: {
        user: "User | null",
        token: "string | null",
        isLoading: "boolean",
        error: "string | null",
      },
      actions: ["login", "logout", "refreshToken", "updateUser"],
    });
  }

  for (const entity of dataEntities.slice(0, 3)) {
    const entityName = entity?.charAt(0).toUpperCase() + (entity?.slice(1) ?? "");
    stores.push({
      name: `${entityName}Store`,
      description: `${entityName} list, selected item, and CRUD operations`,
      state: {
        items: `${entityName}[]`,
        selectedItem: `${entityName} | null`,
        isLoading: "boolean",
        error: "string | null",
        pagination: "PaginationState",
      },
      actions: [`fetch${entityName}s`, `fetch${entityName}ById`, `create${entityName}`, `update${entityName}`, `delete${entityName}`],
    });
  }

  return {
    approach: "Zustand for global state, React Query (TanStack Query) for server state and caching",
    stores,
  };
}
