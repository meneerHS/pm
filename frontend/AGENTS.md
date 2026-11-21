# Frontend Architecture

## Overview
Next.js 16 (App Router, static export `output: "export"`) application using React 19, TypeScript, Tailwind CSS v4, and `@dnd-kit`.

## Tech Stack
- **Framework**: Next.js 16.1.6, React 19.2.3
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`), `clsx`, Google Fonts (`Space_Grotesk`, `Manrope`)
- **Drag and Drop**: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Unit Testing & Coverage**: Vitest 3, `@vitest/coverage-v8`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`
- **E2E Testing**: Playwright (`@playwright/test`)

## Directory Structure
- `src/app/`
  - `layout.tsx`: Root layout setting up `Space_Grotesk` and `Manrope` font variables and page metadata.
  - `page.tsx`: Root route checking `/api/auth/me` and rendering `<LoginForm />` when unauthenticated or `<KanbanBoard />` when authenticated.
  - `globals.css`: Imports Tailwind CSS and defines CSS custom properties for the color palette.
- `src/components/`
  - `LoginForm.tsx` & `LoginForm.test.tsx`: Sign-in and self-service registration tabs posting to `/api/auth/login` and `/api/auth/register`.
  - `BoardSwitcher.tsx`: Multi-board switcher, create board modal (blank or starter template), rename/description editor, and board deletion with confirmation.
  - `AccountModal.tsx` & `AccountModal.test.tsx`: Self-service profile editor, password change, account deletion, and admin-only Users management tab.
  - `CardDetailModal.tsx`: Full card editor for title, details, priority, due date, assignee, tags, and subtasks/checklist.
  - `KanbanBoard.tsx` & `KanbanBoard.test.tsx`: Main multi-board workspace coordinating board switching, drag-and-drop, column renaming, search/priority/tag/overdue filters, completion progress metrics, and per-board AI chat.
  - `KanbanColumn.tsx`: Droppable column with sortable cards, editable title, card count, and `<NewCardForm />`.
  - `KanbanCard.tsx`: Sortable card rendering priority badge, due date / overdue indicator, tags, assignee, and checklist progress.
  - `KanbanCardPreview.tsx`: Presentational drag overlay card.
  - `NewCardForm.tsx`: Toggleable form to create cards with title, details, priority, due date, assignee, and tags.
  - `ChatSidebar.tsx` & `ChatSidebar.test.tsx`: Collapsible AI chat sidebar loading, sending, and clearing per-board persisted chat history and applying structured board updates live.
- `src/lib/`
  - `api.ts`: Typed client functions for auth, user management, multi-board CRUD, and per-board AI chat.
  - `kanban.ts` & `kanban.test.ts`: Card/Column/Board types, filter helpers, overdue checks, board stats, `moveCard`, and `createId`.
- `tests/`
  - `kanban.spec.ts`: Full-stack Playwright E2E suite covering auth, registration, multi-board management, rich card editing/filtering, drag-and-drop persistence, admin user management, and AI chat.

## Scripts (`package.json`)
- `npm run dev`: Starts Next.js dev server
- `npm run build`: Builds static production bundle into `frontend/out`
- `npm run test:unit`: Runs Vitest unit tests once
- `npm run test:coverage`: Runs Vitest unit tests with V8 coverage report
- `npm run test:e2e`: Runs Playwright E2E tests against FastAPI serving `frontend/out`
- `npm run test:all`: Runs unit tests followed by E2E tests
