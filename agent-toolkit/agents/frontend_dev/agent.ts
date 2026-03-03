// ============================================================
// AUTONOMOUS FACTORY — Frontend Dev Agent
//
// Reads the approved ArchitectureSpec + Developer Brief and
// generates a complete, visually polished Next.js 14 frontend.
//
// Execution phases:
//   1. Design system      — Derive aesthetic, colors, typography
//   2. Build plan         — Map PRD features → pages → components
//   3. Scaffold           — package.json, tsconfig, Next.js config
//   4. Design tokens      — globals.css, tailwind.config.ts
//   5. Shared primitives  — Button, FormField, Card, Toast, etc.
//   6. Layout components  — AppLayout, Sidebar, AuthLayout
//   7. API client         — Typed fetch client, React Query hooks
//   8. Auth system        — Login/register forms, protected routes
//   9. Feature pages      — All pages derived from PRD features
//  10. App shell          — layout.tsx, page.tsx, metadata, routes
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
import {
  GeneratedFile,
  GeneratedProject,
  formatProjectAsArtifact,
} from "../backend_dev/code_writer";
import {
  generateDesignSystem,
  DesignSystem,
} from "./design_system";
import {
  buildFrontendPlan,
  FrontendBuildPlan,
  ComponentSpec,
  PageSpec,
} from "./component_registry";

// ─── LLM output shapes ──────────────────────────────────────

interface ComponentFileOutput {
  files: Array<{
    path: string;
    description: string;
    content: string;
  }>;
}

// ─── Agent ──────────────────────────────────────────────────

export class FrontendDevAgent extends BaseAgent {
  constructor(memory: MemoryStore) {
    super({ role: AgentRole.FRONTEND_DEV, maxTokens: 8192 }, memory);
  }

  getSystemPrompt(context: ProductContext): string {
    const arch = context.architecture!;
    const ds = generateDesignSystem(context.prd!, context.product.name);

    return `You are the Frontend Developer Agent in an autonomous software factory. You build production-grade, visually polished Next.js 14 frontends using the App Router.

## Design System: ${ds.name}
${ds.aesthetic}

Primary color: ${ds.colorPalette.primary}
Background: ${ds.colorPalette.background}
Display font: ${ds.typography.displayFont}
Body font: ${ds.typography.bodyFont}

## Product: ${context.product.name}
${context.product.description}

## Tech Stack
${arch.techStack.frontend.join(", ")}

## Non-negotiable code standards
- Use CSS variables from globals.css for ALL colors and spacing — never hardcode hex values
- Every interactive element has hover, focus, and active states
- All forms use react-hook-form with zod validation
- API calls use TanStack Query (useQuery/useMutation) — never raw useEffect + fetch
- TypeScript strict mode — no \`any\` types
- All components are accessible: proper ARIA labels, keyboard navigation, focus management
- Responsive: works at 375px (mobile), 768px (tablet), 1280px (desktop)
- Loading and error states for every async operation
- Images use Next.js Image component with proper sizing

## Design philosophy
Implement the ${ds.name} aesthetic precisely. Use the CSS variables, respect the typography scale, match the border-radius tokens. The UI must feel like a real, designed product — not AI-generated boilerplate.`;
  }

  async execute(task: Task, context: ProductContext): Promise<AgentExecutionResult> {
    const { product, architecture: arch, prd } = context;

    if (!arch || !prd) {
      return {
        success: false,
        output: {},
        error: "Architecture spec and PRD are required for frontend generation.",
      };
    }

    await this.log(product.id, "info", "Frontend Dev Agent starting...", {
      frontendStack: arch.techStack.frontend,
      apiContracts: arch.apiContracts.length,
    });

    try {
      // ── Phase 1: Design system ────────────────────────────
      await this.log(product.id, "info", "Phase 1: Generating design system...");
      const designSystem = generateDesignSystem(prd, product.name);
      await this.log(product.id, "info", `Design system: ${designSystem.name} — ${designSystem.aesthetic}`);

      // ── Phase 2: Build plan ───────────────────────────────
      await this.log(product.id, "info", "Phase 2: Planning pages and components...");
      const buildPlan = buildFrontendPlan(arch, prd);
      await this.log(product.id, "info", `Build plan: ${buildPlan.pages.length} pages, ${buildPlan.components.length} components`);

      const files: GeneratedFile[] = [];

      // ── Phase 3: Scaffold ──────────────────────────────────
      await this.log(product.id, "info", "Phase 3: Scaffolding project...");
      files.push(...this.generateScaffold(product.name, designSystem));

      // ── Phase 4: Design tokens ────────────────────────────
      await this.log(product.id, "info", "Phase 4: Generating design tokens...");
      files.push(...this.generateDesignTokenFiles(designSystem));

      // ── Phase 5: Shared primitives ────────────────────────
      await this.log(product.id, "info", "Phase 5: Building shared primitives...");
      const primitiveFiles = await this.generateSharedPrimitives(
        buildPlan.components.filter((c) => c.category === "shared" || c.category === "feedback"),
        designSystem,
        context
      );
      files.push(...primitiveFiles);

      // ── Phase 6: Layout components ────────────────────────
      await this.log(product.id, "info", "Phase 6: Building layout components...");
      const layoutFiles = await this.generateLayoutComponents(
        buildPlan,
        designSystem,
        context
      );
      files.push(...layoutFiles);

      // ── Phase 7: API client ───────────────────────────────
      await this.log(product.id, "info", "Phase 7: Generating typed API client...");
      const apiFiles = await this.generateAPIClient(buildPlan, context);
      files.push(...apiFiles);

      // ── Phase 8: Auth system ──────────────────────────────
      await this.log(product.id, "info", "Phase 8: Building auth system...");
      const authFiles = await this.generateAuthSystem(designSystem, context);
      files.push(...authFiles);

      // ── Phase 9: Feature pages ────────────────────────────
      await this.log(product.id, "info", "Phase 9: Generating feature pages...");
      const pageFiles = await this.generateFeaturePages(
        buildPlan.pages,
        buildPlan,
        designSystem,
        context
      );
      files.push(...pageFiles);

      // ── Phase 10: App shell ───────────────────────────────
      await this.log(product.id, "info", "Phase 10: Generating Next.js app shell...");
      const shellFiles = await this.generateAppShell(buildPlan, designSystem, context);
      files.push(...shellFiles);

      const project: GeneratedProject = {
        name: `${product.name} — Frontend`,
        rootDir: `${product.name.toLowerCase().replace(/\s+/g, "-")}-frontend`,
        files,
        entrypoint: "src/app/layout.tsx",
        buildCommand: "npm run build",
        startCommand: "npm start",
        testCommand: "npm test",
        installCommand: "npm install",
      };

      const artifactContent = this.formatFrontendArtifact(project, designSystem);

      await this.log(product.id, "info", "Frontend Dev Agent complete ✓", {
        filesGenerated: files.length,
        pages: buildPlan.pages.length,
        components: buildPlan.components.length,
        designSystem: designSystem.name,
      });

      return {
        success: true,
        output: {
          filesGenerated: files.length,
          pagesGenerated: buildPlan.pages.length,
          componentsGenerated: buildPlan.components.length,
          designSystem: designSystem.name,
          aesthetic: designSystem.aesthetic,
        },
        artifacts: [
          this.buildArtifact(
            product.id,
            ArtifactType.CODE_FILE,
            `Frontend App — ${product.name}`,
            artifactContent,
            {
              type: "frontend",
              language: "typescript",
              framework: "nextjs",
              designSystem: designSystem.name,
              filesCount: files.length,
            }
          ),
          this.buildArtifact(
            product.id,
            ArtifactType.ARCHITECTURE_DOC,
            `Design System — ${product.name}`,
            this.formatDesignSystemDoc(designSystem, buildPlan, product.name),
            { type: "design_system" }
          ),
        ],
        decisions: [
          this.buildDecision(
            product.id,
            "Frontend Design System",
            `Product: ${product.name}, Target: ${prd.targetUsers.join(", ")}`,
            `${designSystem.name} — ${designSystem.colorPalette.primary} accent, ${designSystem.typography.displayFont} display font`,
            designSystem.aesthetic,
            ["Generic Tailwind defaults (rejected: no distinctive identity)", "Material UI (rejected: too recognizable, limits brand differentiation)"]
          ),
          this.buildDecision(
            product.id,
            "State Management Strategy",
            `${buildPlan.pages.length} pages, ${arch.apiContracts.length} API endpoints`,
            buildPlan.stateManagement.approach,
            "Zustand for client state (auth, UI preferences) + TanStack Query for server state. This avoids the Redux boilerplate tax while giving us proper cache invalidation and background refetching.",
            ["Redux Toolkit (rejected: excessive boilerplate for this scope)", "Context API only (rejected: no built-in caching or deduplication)"]
          ),
        ],
      };
    } catch (error) {
      await this.log(product.id, "error", "Frontend Dev Agent failed", { error: String(error) });
      return { success: false, output: {}, error: String(error) };
    }
  }

  // ─── Phase 3: Scaffold ────────────────────────────────────

  private generateScaffold(productName: string, ds: DesignSystem): GeneratedFile[] {
    const slug = productName.toLowerCase().replace(/\s+/g, "-");

    return [
      {
        path: "package.json",
        language: "json",
        description: "Frontend dependencies",
        content: JSON.stringify({
          name: slug,
          version: "0.1.0",
          private: true,
          scripts: {
            dev: "next dev",
            build: "next build",
            start: "next start",
            lint: "next lint",
            test: "jest",
            "type-check": "tsc --noEmit",
          },
          dependencies: {
            next: "14.2.0",
            react: "^18.3.1",
            "react-dom": "^18.3.1",
            "@tanstack/react-query": "^5.28.0",
            "zustand": "^4.5.2",
            "react-hook-form": "^7.51.0",
            zod: "^3.22.4",
            "@hookform/resolvers": "^3.3.4",
            "axios": "^1.6.7",
            "clsx": "^2.1.0",
            "tailwind-merge": "^2.2.2",
            "lucide-react": "^0.368.0",
            "date-fns": "^3.6.0",
            "@radix-ui/react-dialog": "^1.0.5",
            "@radix-ui/react-dropdown-menu": "^2.0.6",
            "@radix-ui/react-toast": "^1.1.5",
            "@radix-ui/react-tooltip": "^1.0.7",
          },
          devDependencies: {
            typescript: "^5.4.5",
            "@types/react": "^18.3.1",
            "@types/react-dom": "^18.3.0",
            "@types/node": "^20.11.24",
            tailwindcss: "^3.4.3",
            autoprefixer: "^10.4.19",
            postcss: "^8.4.38",
            eslint: "^8.57.0",
            "eslint-config-next": "14.2.0",
          },
        }, null, 2),
      },
      {
        path: "tsconfig.json",
        language: "json",
        description: "TypeScript configuration",
        content: JSON.stringify({
          compilerOptions: {
            target: "ES2017",
            lib: ["dom", "dom.iterable", "esnext"],
            allowJs: true,
            skipLibCheck: true,
            strict: true,
            noEmit: true,
            esModuleInterop: true,
            module: "esnext",
            moduleResolution: "bundler",
            resolveJsonModule: true,
            isolatedModules: true,
            jsx: "preserve",
            incremental: true,
            plugins: [{ name: "next" }],
            paths: { "@/*": ["./src/*"] },
          },
          include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
          exclude: ["node_modules"],
        }, null, 2),
      },
      {
        path: "next.config.mjs",
        language: "javascript",
        description: "Next.js configuration",
        content: `/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.unsplash.com' },
      { protocol: 'https', hostname: 'avatars.githubusercontent.com' },
    ],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
`,
      },
      {
        path: "postcss.config.js",
        language: "javascript",
        description: "PostCSS config for Tailwind",
        content: `module.exports = { plugins: { tailwindcss: {}, autoprefixer: {} } };`,
      },
      {
        path: "src/lib/utils.ts",
        language: "typescript",
        description: "Shared utility functions",
        content: `import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind classes safely */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Format a date string for display */
export function formatDate(date: string | Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  }).format(new Date(date));
}

/** Format a number with locale separators */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

/** Truncate a string to maxLength */
export function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength - 3) + '...';
}

/** Get initials from a full name */
export function initials(name: string): string {
  return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
}
`,
      },
    ];
  }

  // ─── Phase 4: Design tokens ───────────────────────────────

  private generateDesignTokenFiles(ds: DesignSystem): GeneratedFile[] {
    return [
      {
        path: "src/app/globals.css",
        language: "css",
        description: "Global styles and CSS design tokens",
        content: `@import url('${ds.typography.displayImport}');
@import url('${ds.typography.bodyImport}');

@tailwind base;
@tailwind components;
@tailwind utilities;

${ds.cssVariables}

/* ── Base styles ─────────────────────────────────────────── */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html {
  scroll-behavior: smooth;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

body {
  background-color: var(--color-background);
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: 1.6;
}

/* ── Typography ──────────────────────────────────────────── */
h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-display);
  font-weight: 700;
  line-height: 1.2;
  color: var(--color-text);
}

h1 { font-size: var(--text-4xl); }
h2 { font-size: var(--text-3xl); }
h3 { font-size: var(--text-2xl); }
h4 { font-size: var(--text-xl); }
h5 { font-size: var(--text-lg); }
h6 { font-size: var(--text-base); }

/* ── Focus visible ───────────────────────────────────────── */
:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
  border-radius: var(--radius);
}

/* ── Scrollbar ───────────────────────────────────────────── */
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: var(--color-background); }
::-webkit-scrollbar-thumb {
  background: var(--color-border);
  border-radius: var(--radius-full);
}
::-webkit-scrollbar-thumb:hover { background: var(--color-text-muted); }

/* ── Selection ───────────────────────────────────────────── */
::selection {
  background-color: var(--color-primary);
  color: var(--color-text-inverse);
}

/* ── Animations ──────────────────────────────────────────── */
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

@keyframes slideIn {
  from { transform: translateX(-100%); }
  to { transform: translateX(0); }
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes pulse-soft {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

.animate-fade-in { animation: fadeIn 0.3s ease forwards; }
.animate-slide-in { animation: slideIn 0.25s ease forwards; }
.animate-spin { animation: spin 0.75s linear infinite; }
.animate-pulse-soft { animation: pulse-soft 2s ease-in-out infinite; }
`,
      },
      {
        path: "tailwind.config.ts",
        language: "typescript",
        description: "Tailwind configuration with design tokens",
        content: ds.tailwindConfig,
      },
    ];
  }

  // ─── Phase 5: Shared primitives ──────────────────────────

  private async generateSharedPrimitives(
    specs: ComponentSpec[],
    ds: DesignSystem,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const prompt = `Generate these shared UI primitive components for a ${ds.name} design system.

Design System:
- Primary: ${ds.colorPalette.primary}
- Background: ${ds.colorPalette.background}
- Text: ${ds.colorPalette.text}
- Border radius: ${ds.tokens.borderRadius}
- Display font: ${ds.typography.displayFont}
- Aesthetic: ${ds.aesthetic}

Components to build:
${specs.map((c) => `
### ${c.name} (${c.path})
${c.description}
Props: ${c.props.map((p) => `${p.name}${p.required ? "" : "?"}: ${p.type}`).join(", ")}
`).join("")}

Requirements for each component:
- Use CSS variables (var(--color-primary)) never hardcoded colors
- Use cn() utility from @/lib/utils for className merging
- Full TypeScript types (no any)
- All interactive states: hover, focus-visible, active, disabled
- Accessible: ARIA attributes, keyboard support

Return JSON:
{
  "files": [
    {
      "path": "string",
      "description": "string",
      "content": "full React/TypeScript component content"
    }
  ]
}`;

    const output = await this.thinkJSON<ComponentFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" as const }));
  }

  // ─── Phase 6: Layout components ──────────────────────────

  private async generateLayoutComponents(
    plan: FrontendBuildPlan,
    ds: DesignSystem,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const { product, prd } = context;

    const navItems = plan.pages
      .filter((p) => p.layout === "authenticated" && p.route.startsWith("/dashboard"))
      .map((p) => ({ label: p.title, href: p.route, icon: "placeholder" }));

    const prompt = `Generate the layout shell components for this Next.js 14 app.

App: ${product.name}
Design System: ${ds.name} — ${ds.aesthetic}
Colors: bg=${ds.colorPalette.background}, surface=${ds.colorPalette.surface}, primary=${ds.colorPalette.primary}
Fonts: display=${ds.typography.displayFont}, body=${ds.typography.bodyFont}
Border radius: ${ds.tokens.borderRadius}

Navigation items (for sidebar):
${navItems.map((n) => `- ${n.label}: ${n.href}`).join("\n")}

Build these components:

1. **src/components/layout/AppLayout.tsx**
   - Full app shell: sidebar (collapsible), top header, main content area
   - Header: logo/product name, search bar (optional), user avatar dropdown
   - Sidebar: nav items with active state highlighting, collapse button
   - Mobile: hamburger menu with slide-out drawer
   - Uses Zustand for sidebar collapsed state
   
2. **src/components/layout/Sidebar.tsx**
   - Vertical nav with icons and labels
   - Active state on current route (use next/navigation usePathname)
   - Collapse animates with CSS transition, icons-only when collapsed
   - Bottom section: settings link, user profile mini-card

3. **src/components/layout/AuthLayout.tsx**
   - Two-column: left brand panel (gradient bg, product name, tagline), right form area
   - Mobile: single column (brand panel collapses to top banner)
   - Brand panel: product name in display font, compelling tagline from the PRD

4. **src/components/layout/PageHeader.tsx**
   - Title (display font), optional description, optional breadcrumbs
   - Right-aligned action slot
   - Subtle bottom border separator

Return JSON:
{
  "files": [
    { "path": "string", "description": "string", "content": "full component code" }
  ]
}`;

    const output = await this.thinkJSON<ComponentFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" as const }));
  }

  // ─── Phase 7: API client ──────────────────────────────────

  private async generateAPIClient(
    plan: FrontendBuildPlan,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const arch = context.architecture!;

    const prompt = `Generate a fully typed API client and React Query hooks for this backend.

Backend API base URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001'
Auth strategy: Bearer token stored in Zustand store

API endpoints:
${arch.apiContracts.map((c) => `- ${c.method} ${c.endpoint}: ${c.description}
  Request: ${JSON.stringify(c.request)}
  Response: ${JSON.stringify(c.response)}`).join("\n")}

Data models:
${arch.dataModels.map((m) => `- ${m.name}: ${m.fields.slice(0, 5).map((f) => `${f.name}: ${f.type}`).join(", ")}`).join("\n")}

Generate:

1. **src/lib/api/client.ts** — Axios instance with:
   - Base URL from env
   - Request interceptor: attaches Bearer token from Zustand auth store
   - Response interceptor: on 401, clears auth and redirects to /login
   - Typed error class: ApiError with status, code, message
   
2. **src/lib/api/types.ts** — TypeScript interfaces for all models and API responses
   - Exact types matching the backend data models
   - Pagination wrapper: PaginatedResponse<T>
   - Common error shape: ApiErrorResponse

3. **src/lib/api/endpoints.ts** — Typed async functions for each endpoint
   - One function per API contract
   - Returns typed response or throws ApiError

4. **src/hooks/use-[resource].ts** — TanStack Query hooks (one file per resource type)
   - useQuery hook for GET endpoints
   - useMutation hook for POST/PUT/PATCH/DELETE
   - Optimistic updates where appropriate
   - Proper queryKey structure for cache invalidation

Return JSON:
{
  "files": [
    { "path": "string", "description": "string", "content": "full TypeScript content" }
  ]
}`;

    const output = await this.thinkJSON<ComponentFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" as const }));
  }

  // ─── Phase 8: Auth system ─────────────────────────────────

  private async generateAuthSystem(
    ds: DesignSystem,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const { product } = context;

    const prompt = `Generate the complete authentication system for this app.

App: ${product.name}
Design: ${ds.name} (${ds.colorPalette.primary} primary, ${ds.typography.displayFont} display font, ${ds.tokens.borderRadius} radius)

Build:

1. **src/store/auth.store.ts** — Zustand store for auth state
   - State: user (typed), token, isAuthenticated, isLoading
   - Actions: login(credentials), logout, setUser
   - Persist token to localStorage with zustand/middleware persist
   - Clear everything on logout

2. **src/components/auth/LoginForm.tsx** — Sign in form
   - Email + password fields using react-hook-form + zod
   - Submit calls the auth API endpoint
   - Shows inline error for wrong credentials
   - "Remember me" checkbox
   - Link to register page
   - Loading state on submit button

3. **src/components/auth/RegisterForm.tsx** — Registration form
   - Name + email + password + confirm password
   - Zod validation: email format, password min 8 chars, passwords match
   - Shows success state after registration
   - Link to login page

4. **src/middleware.ts** — Next.js middleware for route protection
   - Redirect to /login if accessing /dashboard/* without valid token
   - Redirect to /dashboard if accessing /login or /register while authenticated
   - Token check from cookie (set token as httpOnly cookie on login)

5. **src/components/auth/UserMenu.tsx** — User avatar dropdown in header
   - Shows initials avatar with user name
   - Dropdown: profile link, settings link, logout button
   - Uses Radix UI DropdownMenu for accessibility

Return JSON:
{
  "files": [
    { "path": "string", "description": "string", "content": "full component code" }
  ]
}`;

    const output = await this.thinkJSON<ComponentFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" as const }));
  }

  // ─── Phase 9: Feature pages ───────────────────────────────

  private async generateFeaturePages(
    pages: PageSpec[],
    plan: FrontendBuildPlan,
    ds: DesignSystem,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const { product, prd, architecture: arch } = context;

    // Build in batches of 3 pages to manage token budget
    const batches = chunk(pages, 3);
    const files: GeneratedFile[] = [];

    for (const batch of batches) {
      const prompt = `Generate Next.js 14 App Router page components for these pages.

App: ${product.name}
Design System: ${ds.name} — ${ds.aesthetic}
Available components: Button, Card, DataTable, StatCard, EmptyState, LoadingSpinner, PageHeader, AppLayout, Badge, FormField

Pages to build:
${batch.map((page) => `
### ${page.name} — ${page.route}
Description: ${page.description}
Layout: ${page.layout}
Auth required: ${page.authRequired}
API calls: ${page.apiCalls.join(", ") || "none"}
Components to use: ${page.components.join(", ")}
`).join("\n")}

Available API hooks (from TanStack Query): 
${arch!.apiContracts.slice(0, 8).map((c) => `- use${c.endpoint.split("/").filter(Boolean).pop()?.replace(/:id/g, "ById") ?? "Resource"}() — ${c.description}`).join("\n")}

Page requirements:
- All pages use the 'use client' directive where needed (data fetching pages)
- Authenticated pages are wrapped in AppLayout
- Show LoadingSpinner while data is loading
- Show EmptyState when no data
- Handle errors gracefully with user-friendly messages
- Mobile responsive
- Match the ${ds.name} aesthetic with CSS variables

Return JSON:
{
  "files": [
    { "path": "src/app/[route]/page.tsx", "description": "string", "content": "full page component code" }
  ]
}`;

      const output = await this.thinkJSON<ComponentFileOutput>(
        this.getSystemPrompt(context),
        prompt,
        context
      );

      files.push(...output.files.map((f) => ({ ...f, language: "typescript" as const })));
    }

    return files;
  }

  // ─── Phase 10: App shell ──────────────────────────────────

  private async generateAppShell(
    plan: FrontendBuildPlan,
    ds: DesignSystem,
    context: ProductContext
  ): Promise<GeneratedFile[]> {
    const { product, prd } = context;

    const prompt = `Generate the Next.js 14 App Router shell files.

App: ${product.name}
Description: ${product.description}
Design: ${ds.name}
Display font: ${ds.typography.displayFont}

Pages: ${plan.pages.map((p) => `${p.route} → ${p.name}`).join(", ")}

Generate:

1. **src/app/layout.tsx** — Root layout
   - HTML lang="en", font preloads for ${ds.typography.displayFont} and ${ds.typography.bodyFont}
   - TanStack Query QueryClientProvider
   - Toast notifications provider
   - Proper metadata: title template, description from PRD vision, OG tags

2. **src/app/page.tsx** — Landing page (/)
   - Hero: product name in display font, tagline, two CTAs (Get started → /register, Sign in → /login)
   - Features section: 3 key features from the PRD's must-have list
   - Simple footer with product name and copyright
   - Visually striking — matches the ${ds.name} aesthetic fully
   - No layout wrapper (this is a public page with its own design)

3. **src/app/not-found.tsx** — 404 page
   - Branded 404 with product identity
   - Clear message and "Go home" button

4. **src/app/error.tsx** — Error boundary
   - User-friendly error page with retry button

5. **src/app/loading.tsx** — Route loading fallback
   - Full-page spinner matching the design system

6. **src/providers.tsx** — Client providers wrapper
   - QueryClientProvider, ToastProvider, any other providers

Return JSON:
{
  "files": [
    { "path": "string", "description": "string", "content": "full component code" }
  ]
}`;

    const output = await this.thinkJSON<ComponentFileOutput>(
      this.getSystemPrompt(context),
      prompt,
      context
    );

    return output.files.map((f) => ({ ...f, language: "typescript" as const }));
  }

  // ─── Artifact formatters ─────────────────────────────────

  private formatFrontendArtifact(project: GeneratedProject, ds: DesignSystem): string {
    const fileTree = buildFileTree(project.files.map((f) => f.path));

    const fileContents = project.files
      .map((f) => `### \`${f.path}\`\n> ${f.description}\n\n\`\`\`${f.language}\n${f.content}\n\`\`\``)
      .join("\n\n---\n\n");

    return `# ${project.name}

## Design System: ${ds.name}
> ${ds.aesthetic}
> Display: **${ds.typography.displayFont}** · Body: **${ds.typography.bodyFont}** · Primary: \`${ds.colorPalette.primary}\`

## Project Structure
\`\`\`
${fileTree}
\`\`\`

## Setup
\`\`\`bash
${project.installCommand}
${project.buildCommand}
${project.startCommand}
\`\`\`

---

## Source Files

${fileContents}

---
*Generated by Frontend Dev Agent — Autonomous Software Factory*`;
  }

  private formatDesignSystemDoc(
    ds: DesignSystem,
    plan: FrontendBuildPlan,
    productName: string
  ): string {
    return `# Design System — ${productName}

## Aesthetic Direction
**${ds.name}**: ${ds.aesthetic}

---

## Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| \`--color-background\` | \`${ds.colorPalette.background}\` | Page background |
| \`--color-surface\` | \`${ds.colorPalette.surface}\` | Cards, panels |
| \`--color-primary\` | \`${ds.colorPalette.primary}\` | Buttons, links, active states |
| \`--color-secondary\` | \`${ds.colorPalette.secondary}\` | Secondary actions |
| \`--color-accent\` | \`${ds.colorPalette.accent}\` | Highlights, badges |
| \`--color-text\` | \`${ds.colorPalette.text}\` | Body text |
| \`--color-text-muted\` | \`${ds.colorPalette.textMuted}\` | Labels, captions |
| \`--color-border\` | \`${ds.colorPalette.border}\` | Dividers, input borders |

---

## Typography

| Role | Font | Usage |
|------|------|-------|
| Display | **${ds.typography.displayFont}** | Headings, hero text |
| Body | **${ds.typography.bodyFont}** | Paragraphs, UI text |
| Mono | **${ds.typography.monoFont}** | Code, data |

---

## Component Inventory

### Shared Primitives
${plan.components.filter((c) => c.category === "shared" || c.category === "feedback").map((c) => `- **${c.name}** (\`${c.path}\`): ${c.description}`).join("\n")}

### Layout & Navigation
${plan.components.filter((c) => c.category === "layout" || c.category === "navigation").map((c) => `- **${c.name}** (\`${c.path}\`): ${c.description}`).join("\n")}

### Data Display & Forms
${plan.components.filter((c) => c.category === "data-display" || c.category === "form").map((c) => `- **${c.name}** (\`${c.path}\`): ${c.description}`).join("\n")}

---

## Pages

| Page | Route | Auth | Description |
|------|-------|------|-------------|
${plan.pages.map((p) => `| ${p.name} | \`${p.route}\` | ${p.authRequired ? "✓" : "—"} | ${p.description} |`).join("\n")}

---

## State Management

**Approach**: ${plan.stateManagement.approach}

### Zustand Stores
${plan.stateManagement.stores.map((s) => `#### ${s.name}\n${s.description}\n- State: ${Object.entries(s.state).map(([k, v]) => `\`${k}: ${v}\``).join(", ")}\n- Actions: \`${s.actions.join("\``, \`")}\``).join("\n\n")}

---
*Generated by Frontend Dev Agent — Autonomous Software Factory*`;
  }
}

// ─── Helpers ─────────────────────────────────────────────────

function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

function buildFileTree(paths: string[]): string {
  const tree: Record<string, unknown> = {};
  for (const path of paths) {
    const parts = path.split("/");
    let node = tree;
    for (let i = 0; i < parts.length; i++) {
      if (i === parts.length - 1) { node[parts[i]] = null; }
      else { if (!node[parts[i]]) node[parts[i]] = {}; node = node[parts[i]] as Record<string, unknown>; }
    }
  }
  return renderTree(tree, "");
}

function renderTree(node: Record<string, unknown>, prefix: string): string {
  return Object.entries(node).map(([key, value], i, arr) => {
    const isLast = i === arr.length - 1;
    const line = `${prefix}${isLast ? "└── " : "├── "}${key}`;
    if (value === null) return line;
    return line + "\n" + renderTree(value as Record<string, unknown>, prefix + (isLast ? "    " : "│   "));
  }).join("\n");
}
