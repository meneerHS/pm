import type { BoardData } from "@/lib/kanban";

export type UserRole = "admin" | "member";

export type UserProfile = {
  id: number;
  username: string;
  display_name: string;
  email: string;
  role: UserRole;
  created_at: string;
};

export type AdminUserView = UserProfile & {
  board_count: number;
};

export type BoardSummary = {
  id: number;
  name: string;
  description: string;
  card_count: number;
  done_count: number;
  overdue_count: number;
  created_at: string;
  updated_at: string;
};

export type BoardDetail = BoardSummary & {
  data: BoardData;
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type StoredChatMessage = ChatMessage & {
  id: number;
  created_at: string;
};

export type ChatResponse = {
  message: string;
  board: BoardData | null;
};

export class UnauthorizedError extends Error {
  constructor() {
    super("Session expired. Please sign in again.");
  }
}

async function parseErrorDetail(
  response: Response,
  fallback: string
): Promise<string> {
  const data = await response.json().catch(() => ({}));
  if (typeof data.detail === "string") {
    return data.detail;
  }
  if (Array.isArray(data.detail) && data.detail[0]?.msg) {
    return String(data.detail[0].msg);
  }
  return fallback;
}

async function handleAuthResponse<T>(
  response: Response,
  fallbackError: string
): Promise<T> {
  if (response.status === 401) {
    throw new UnauthorizedError();
  }
  if (!response.ok) {
    throw new Error(await parseErrorDetail(response, fallbackError));
  }
  return response.json();
}

export async function getMe(): Promise<UserProfile | null> {
  const response = await fetch("/api/auth/me");
  if (!response.ok) {
    return null;
  }
  return response.json();
}

export async function login(
  username: string,
  password: string
): Promise<UserProfile> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    throw new Error(
      await parseErrorDetail(response, "Invalid username or password")
    );
  }
  return response.json();
}

export async function register(payload: {
  username: string;
  password: string;
  display_name?: string;
  email?: string;
}): Promise<UserProfile> {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseErrorDetail(response, "Registration failed"));
  }
  return response.json();
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

export async function updateMyProfile(payload: {
  display_name?: string;
  email?: string;
}): Promise<UserProfile> {
  const response = await fetch("/api/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to update profile");
}

export async function changeMyPassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<{ status: string }> {
  const response = await fetch("/api/users/me/password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to change password");
}

export async function deleteMyAccount(password: string): Promise<void> {
  const response = await fetch("/api/users/me", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  await handleAuthResponse(response, "Failed to delete account");
}

export async function listUsers(): Promise<AdminUserView[]> {
  const response = await fetch("/api/users");
  return handleAuthResponse(response, "Failed to load users");
}

export async function adminCreateUser(payload: {
  username: string;
  password: string;
  display_name?: string;
  email?: string;
  role: UserRole;
}): Promise<UserProfile> {
  const response = await fetch("/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to create user");
}

export async function adminUpdateUser(
  userId: number,
  payload: {
    display_name?: string;
    email?: string;
    role?: UserRole;
    password?: string;
  }
): Promise<UserProfile> {
  const response = await fetch(`/api/users/${userId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to update user");
}

export async function adminDeleteUser(userId: number): Promise<void> {
  const response = await fetch(`/api/users/${userId}`, {
    method: "DELETE",
  });
  await handleAuthResponse(response, "Failed to delete user");
}

export async function listBoards(): Promise<BoardSummary[]> {
  const response = await fetch("/api/boards");
  return handleAuthResponse(response, "Failed to load boards");
}

export async function createBoard(payload: {
  name: string;
  description?: string;
  template?: "starter" | "blank";
}): Promise<BoardDetail> {
  const response = await fetch("/api/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to create board");
}

export async function fetchBoardDetail(boardId: number): Promise<BoardDetail> {
  const response = await fetch(`/api/boards/${boardId}`);
  return handleAuthResponse(response, "Failed to load board");
}

export async function updateBoardMeta(
  boardId: number,
  payload: { name?: string; description?: string }
): Promise<BoardDetail> {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleAuthResponse(response, "Failed to update board details");
}

export async function saveBoardById(
  boardId: number,
  board: BoardData
): Promise<BoardDetail> {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(board),
  });
  return handleAuthResponse(response, "Failed to save board");
}

export async function deleteBoard(boardId: number): Promise<void> {
  const response = await fetch(`/api/boards/${boardId}`, {
    method: "DELETE",
  });
  await handleAuthResponse(response, "Failed to delete board");
}

export async function fetchBoardChat(
  boardId: number
): Promise<StoredChatMessage[]> {
  const response = await fetch(`/api/boards/${boardId}/chat`);
  return handleAuthResponse(response, "Failed to load chat history");
}

export async function sendBoardChatMessage(
  boardId: number,
  message: string,
  history: ChatMessage[] = []
): Promise<ChatResponse> {
  const response = await fetch(`/api/boards/${boardId}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });
  return handleAuthResponse(response, "Failed to get AI response");
}

export async function clearBoardChat(boardId: number): Promise<void> {
  const response = await fetch(`/api/boards/${boardId}/chat`, {
    method: "DELETE",
  });
  await handleAuthResponse(response, "Failed to clear chat history");
}

export async function fetchBoard(): Promise<BoardData> {
  const response = await fetch("/api/board");
  return handleAuthResponse(response, "Failed to load board");
}

export async function saveBoard(board: BoardData): Promise<BoardData> {
  const response = await fetch("/api/board", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(board),
  });
  return handleAuthResponse(response, "Failed to save board");
}

export async function sendChatMessage(
  message: string,
  history: ChatMessage[] = []
): Promise<ChatResponse> {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });
  return handleAuthResponse(response, "Failed to get AI response");
}
