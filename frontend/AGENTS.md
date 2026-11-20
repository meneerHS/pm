# Frontend Architecture

## Overview
The frontend is a Next.js 16 (App Router) application using React 19, TypeScript, and Tailwind CSS v4. Currently, it is a standalone client-side Kanban board demo that uses `@dnd-kit` for drag-and-drop card interactions.

## Tech Stack
- **Framework**: Next.js 16.1.6, React 19.2.3
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`), `clsx`, Google Fonts (`Space_Grotesk` for display headings, `Manrope` for body text)
- **Drag and Drop**: `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Unit Testing**: Vitest 3, `@testing-library/react`, `@testing-library/user-event`, `jsdom`
- **E2E Testing**: Playwright (`@playwright/test`)

## Directory Structure
- `src/app/`
  - `layout.tsx`: Root layout setting up `Space_Grotesk` (`--font-display`) and `Manrope` (`--font-body`) font variables and page metadata ("Kanban Studio").
  - `page.tsx`: Root route checking `/api/auth/me` and rendering `<LoginForm />` when unauthenticated or `<KanbanBoard />` when authenticated.
  - `globals.css`: Imports Tailwind CSS and defines CSS custom properties for the project color scheme and surfaces.
- `src/components/`
  - `LoginForm.tsx`: Sign-in form posting credentials to `POST /api/auth/login` and displaying error messages on invalid credentials.
  - `LoginForm.test.tsx`: Unit tests covering unauthenticated render, invalid login error display, valid login transition to the board, and logout.
  - `KanbanBoard.tsx`: Main client component (`"use client"`). Holds `board` state (`BoardData`) initialized from `initialData` and `activeCardId` for drag overlays. Configures `PointerSensor` (6px activation distance) and `closestCorners` collision detection. Handles dragging (`handleDragStart`, `handleDragEnd`), column renaming (`handleRenameColumn`), card creation (`handleAddCard`), card editing (`handleEditCard`), and card deletion (`handleDeleteCard`), plus optional header logout button.
  - `KanbanColumn.tsx`: Droppable column (`useDroppable`) with `SortableContext` (`verticalListSortingStrategy`). Renders column card count, editable column title `<input>`, list of `<KanbanCard />` items, an empty-column drop target placeholder, and `<NewCardForm />`.
  - `KanbanCard.tsx`: Sortable card item (`useSortable`) displaying `card.title`, `card.details`, an inline edit form, and icon buttons for editing and deleting.
  - `KanbanCardPreview.tsx`: Presentational card rendered inside `<DragOverlay>` while dragging.
  - `NewCardForm.tsx`: Toggleable form inside each column to add a new card with a required `title` and optional `details`.
  - `ChatSidebar.tsx`: Collapsible right-hand AI chat sidebar calling `POST /api/chat` with conversation history and propagating any structured board updates back to `KanbanBoard`.
  - `ChatSidebar.test.tsx`: Unit tests verifying message sending, conversation history forwarding, live board update callbacks, and error display.
  - `KanbanBoard.test.tsx`: Vitest + Testing Library unit tests verifying rendering 5 columns, renaming a column, adding/removing/editing cards, and live AI board updates.
- `src/lib/`
  - `api.ts`: Typed client functions for `/api/auth/*` (`getMe`, `login`, `logout`), `/api/board` (`fetchBoard`, `saveBoard`), and `/api/chat` (`sendChatMessage`).
  - `kanban.ts`: Defines `Card`, `Column`, and `BoardData` types, `initialData` (5 columns: Backlog, Discovery, In Progress, Review, Done; 8 seeded cards), `moveCard` (pure function for same-column reordering and cross-column transfers), and `createId`.
  - `kanban.test.ts`: Unit tests for `moveCard` (reordering within a column, moving between columns, dropping at the end of a column).
- `src/test/`
  - `setup.ts` & `vitest.d.ts`: Test setup importing `@testing-library/jest-dom`.
- `tests/`
  - `kanban.spec.ts`: Playwright E2E tests checking board load, adding a card, and dragging a card between columns.

## Styling & Color Tokens (`src/app/globals.css`)
- `--accent-yellow`: `#ecad0a`
- `--primary-blue`: `#209dd7`
- `--secondary-purple`: `#753991`
- `--navy-dark`: `#032147`
- `--gray-text`: `#888888`
- `--surface`: `#f7f8fb`
- `--surface-strong`: `#ffffff`

## Scripts (`package.json`)
- `npm run dev`: Starts Next.js dev server
- `npm run build`: Builds production bundle
- `npm run test:unit`: Runs Vitest unit tests once
- `npm run test:e2e`: Runs Playwright E2E tests
- `npm run test:all`: Runs unit tests followed by E2E tests
