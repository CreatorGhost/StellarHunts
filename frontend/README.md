# StellarHunts — Frontend

The frontend for StellarHunts, a gamified blockchain application built on **Stellar / Soroban**. This is a [Next.js](https://nextjs.org/) project that provides the user-facing interface for puzzle-solving, NFT rewards, leaderboards, and wallet interactions.

## Tech Stack

| Technology | Purpose |
|------------|---------|
| Next.js 14 | React framework with App Router and SSR |
| React 18 | UI component library |
| Tailwind CSS | Utility-first styling |
| Zustand | Global state management |
| TanStack Query | Server state and caching |
| `@stellar/freighter-api` | Freighter browser-extension wallet integration |
| `@walletconnect/sign-client` | WalletConnect v2 QR pairing (set `NEXT_PUBLIC_WC_PROJECT_ID`) |
| `@stellar/stellar-sdk` | Stellar / Soroban transaction building |
| NextAuth.js | Authentication (OAuth, wallet linking) |
| Axios | HTTP client |
| Lucide React | Icon library |

## Features

- **Puzzle interface** — Interactive cryptographic riddles with difficulty tiers (Beginner, Intermediate, Advanced, Expert)
- **Wallet connectivity** — Stellar wallet pairing via Freighter for on-chain interactions
- **NFT showcase** — Minted rewards display with metadata and rarity indicators
- **Leaderboard** — Global rankings with XP progression and achievement tracking
- **Referral system** — Shareable invite links with multi-tier reward bonuses
- **Responsive design** — Fully responsive layout with glassmorphism UI and animated backgrounds
- **Puzzle roadmap** — Timeline-based progression view showing unlocked and upcoming challenges

## Getting Started

### Prerequisites

- Node.js 18+
- npm or yarn
- The [Freighter](https://www.freighter.app/) browser extension installed in your browser

### Installation

```bash
cd frontend
npm install
```

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The page auto-updates as you edit files.

### Build

```bash
npm run build
npm start
```

### Lint

```bash
npm run lint
```

### Tests and Coverage

```bash
npm test          # Run Vitest unit tests
npm run test:watch # Run Vitest in watch mode
npm run test:cov  # Run unit tests with V8 coverage and threshold enforcement
```

Coverage configuration and baseline minimum thresholds live in `vitest.config.mjs` (lines: 15%, statements: 15%, functions: 15%, branches: 10%). CI publishes the coverage summary to the GitHub job summary and uploads `frontend/coverage` (including `lcov.info` and `coverage-summary.json`) as a workflow artifact.

## Project Structure

```
frontend/
├── app/                    # Next.js App Router pages, layouts, and route handlers
│   ├── api/                # Next.js API routes
│   ├── admin/              # Admin pages
│   ├── invite-friends/     # Referral invitation page
│   ├── puzzles/            # Puzzle pages
│   ├── layout.js           # Root layout with metadata and providers
│   ├── page.tsx            # Homepage
│   └── globals.css         # Global styles and CSS custom properties
├── components/             # Shared React components
├── hooks/                  # Custom React hooks
├── lib/                    # Shared utilities and configuration
├── public/                 # Static assets
├── services/               # API service modules
├── src/lib/                # Low-level TypeScript utilities (not an app/router tree)
└── store/                  # Zustand state stores
```

### Directory conventions

`app/` is the only route and layout tree. Put reusable UI in the top-level
`components/`, shared hooks in `hooks/`, state in `store/`, and general
application utilities in `lib/`. `src/` is reserved for low-level library
modules such as the Stellar transaction verifier and wallet detector; do not
add a second `src/app`, `src/components`, or other parallel feature tree. Use
the `@/` alias for frontend-root imports. ESLint prevents `src/lib` modules
from importing route, component, hook, service, or store modules.

## Key Dependencies

- **State Management**: Zustand (global), Redux Toolkit (legacy)
- **Forms**: Formik with Yup validation
- **UI Components**: Radix UI primitives, class-variance-authority, tailwind-merge
- **Date Handling**: date-fns
- **Blockchain**: `@stellar/stellar-sdk`, `@stellar/freighter-api`

## TypeScript and Module Aliases

- **TypeScript Version**: The workspace transitively resolves `typescript@6.0.3` (via peer dependencies). `ignoreDeprecations: "6.0"` in `tsconfig.json` suppresses deprecation notices for TypeScript 6.0.
- **Path Aliases (`@/*`)**:
  - `tsconfig.json`: Configures path mapping for TypeScript compiler (`tsc --noEmit`) and TypeScript language server.
  - `jsconfig.json`: Configures path mapping for JavaScript IDE IntelliSense and code navigation.
  - `next.config.mjs`: Configures the Webpack module bundler resolver during `next build` and `next dev`.
  - `vitest.config.mjs`: Configures Vite module resolution for Vitest unit tests.
- **Configuration Linting**: `npm run check:config` (integrated into `npm run lint`) validates that `tsconfig.json` and `jsconfig.json` contain no duplicate keys.

## Content Security Policy

Security headers are configured in [`next.config.mjs`](next.config.mjs). In
production the `connect-src` directive does not allow broad `ws:`/`wss:`
wildcards; it lists explicit `wss://` origins derived from
`NEXT_PUBLIC_API_URL` (for Socket.IO), `NEXT_PUBLIC_SOCKET_URL`,
`NEXT_PUBLIC_WC_PROJECT_ID` (WalletConnect relay), and
`NEXT_PUBLIC_CSP_CONNECT_SRC` (extra comma-separated origins). Local
development keeps `ws:`/`wss:` for a local Socket.IO server.

See [`docs/security/frontend-csp.md`](../docs/security/frontend-csp.md) for the
full environment matrix and Socket.IO/WalletConnect requirements. Run
`npm run check:security-headers` to verify the policy.

## Related Resources

- [Root project README](../README.md)
- [Backend README](../backend/README.md)
- [Next.js Documentation](https://nextjs.org/docs)
- [Soroban Documentation](https://soroban.stellar.org/docs)
- [Freighter Wallet](https://www.freighter.app/)
