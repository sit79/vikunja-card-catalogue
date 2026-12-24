/**
 * A thin, typed wrapper around Vikunja's `/api/v2`. It speaks Vikunja's words and knows
 * nothing about the catalogue. The access token lives only in memory; the refresh token is
 * an HttpOnly cookie that Vikunja sets and the browser sends to the refresh endpoint.
 */
import type { AttachmentRef, Bucket, Comment, Label, Paginated, Project, Task, User } from './types'

/** Vikunja's error codes the app reacts to (https://vikunja.io/docs/errors/). */
export const ErrorCode = {
  WrongUsernameOrPassword: 1011,
  InvalidTotpPasscode: 1017,
  AccountDisabled: 1020,
  LabelDoesNotExist: 8002,
} as const

export class VikunjaError extends Error {
  readonly status: number
  readonly code: number | undefined
  constructor(status: number, code: number | undefined, message: string) {
    super(message)
    this.name = 'VikunjaError'
    this.status = status
    this.code = code
  }
}

/** The session ended and could not be renewed; the user has to log in again. */
export class SessionEndedError extends Error {
  constructor() {
    super('The session has ended.')
    this.name = 'SessionEndedError'
  }
}

export interface LoginCredentials {
  username: string
  password: string
  totpPasscode?: string
}

export interface VikunjaClient {
  login(credentials: LoginCredentials): Promise<void>
  /** Renews the access token from the refresh cookie. Resolves to false if there is no session; rejects if Vikunja can't say (it is down). */
  refresh(): Promise<boolean>
  /** Ends the session. If that fails, the session is still valid and the client stays logged in. */
  logout(): Promise<void>
  currentUser(): Promise<User>
  listProjects(): Promise<Project[]>
  /** All buckets with all their tasks, each task with its comment count and first 50 comments. */
  bucketsWithTasks(projectId: number, viewId: number): Promise<Bucket[]>
  /** The buckets of a kanban view, without their tasks. */
  buckets(projectId: number, viewId: number): Promise<Omit<Bucket, 'tasks'>[]>
  task(id: number): Promise<Task>
  /** Creates a task in a project, its description written as HTML; Vikunja's defaults hold for everything else. */
  createTask(projectId: number, fields: Pick<Task, 'title'> & Partial<Pick<Task, 'description'>>): Promise<Task>
  /** All of a task's comments, oldest first (Vikunja pages them). */
  comments(taskId: number): Promise<Comment[]>
  comment(taskId: number, commentId: number): Promise<Comment>
  /** Adds a comment by the logged-in user, written as HTML. */
  addComment(taskId: number, html: string): Promise<Comment>
  /** Replaces a comment's text with this HTML. Vikunja lets only its author do that. */
  updateComment(taskId: number, commentId: number, html: string): Promise<Comment>
  /** A task's attachment, e.g. an image in its description. */
  attachment(ref: AttachmentRef): Promise<Blob>
  /**
   * Changes some of a task's fields and resolves to the task as Vikunja saved it. Sent as JSON Merge
   * Patch and never with `X-Vikunja-Format`, so a description is written as HTML.
   */
  patchTask(id: number, changes: TaskChanges): Promise<Task>
  /** All labels the user can see: their own and those on tasks they can access. */
  labels(): Promise<Label[]>
  /** Creates a label without a colour, owned by the logged-in user. */
  createLabel(title: string): Promise<Label>
  /** Puts a label on a task. */
  addLabelToTask(taskId: number, labelId: number): Promise<void>
  /** Takes a label off a task; the label itself stays in Vikunja. */
  removeLabelFromTask(taskId: number, labelId: number): Promise<void>
  /** Moves a task into a bucket of a kanban view. Vikunja sets `done` when it enters the done bucket and clears it when it leaves. */
  moveToBucket(projectId: number, viewId: number, bucketId: number, taskId: number): Promise<void>
}

/** The task fields a PATCH may carry (only those sent are changed). */
export type TaskChanges = Partial<Pick<Task, 'title' | 'priority' | 'description' | 'project_id'>>

const MERGE_PATCH = 'application/merge-patch+json'

export function createVikunjaClient(base = '/api/v2'): VikunjaClient {
  let token: string | null = null
  let refreshing: Promise<boolean> | null = null

  const url = (path: string) => new URL(base + path, window.location.origin).toString()

  async function fail(response: Response): Promise<never> {
    let code: number | undefined
    let message = response.statusText || `HTTP ${response.status}`
    try {
      const body = (await response.json()) as { code?: number; detail?: string; message?: string }
      code = body.code
      message = body.detail ?? body.message ?? message
    } catch {
      // not JSON; keep the status text
    }
    throw new VikunjaError(response.status, code, message)
  }

  async function send(method: string, path: string, body?: unknown, contentType = 'application/json'): Promise<Response> {
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = contentType
    return fetch(url(path), {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  /** An authenticated call. A 401 renews the token once and retries. */
  async function call<T>(method: string, path: string, body?: unknown, contentType?: string): Promise<T> {
    return (await (await authenticated(method, path, body, contentType)).json()) as T
  }

  async function authenticated(method: string, path: string, body?: unknown, contentType?: string): Promise<Response> {
    let response = await send(method, path, body, contentType)
    if (response.status === 401) {
      if (!(await refresh())) throw new SessionEndedError()
      response = await send(method, path, body, contentType)
      if (response.status === 401) throw new SessionEndedError()
    }
    if (!response.ok) return fail(response)
    return response
  }

  function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const response = await fetch(url('/user/token/refresh'), { method: 'POST', credentials: 'same-origin' })
        // Also what a proxy answers while Vikunja is down: the session may well still be valid.
        if (response.status >= 500) return await fail(response)
        if (!response.ok) {
          token = null
          return false
        }
        token = ((await response.json()) as { token: string }).token
        return true
      } finally {
        refreshing = null
      }
    })()
    return refreshing
  }

  async function paginate<T>(path: string): Promise<T[]> {
    const all: T[] = []
    const sep = path.includes('?') ? '&' : '?'
    for (let page = 1; ; page++) {
      const result = await call<Paginated<T>>('GET', `${path}${sep}page=${page}&per_page=50`)
      all.push(...(result.items ?? []))
      if (page >= result.total_pages) return all
    }
  }

  return {
    async login({ username, password, totpPasscode }) {
      const response = await send('POST', '/login', {
        username,
        password,
        long_token: true,
        ...(totpPasscode ? { totp_passcode: totpPasscode } : {}),
      })
      if (!response.ok) return fail(response)
      token = ((await response.json()) as { token: string }).token
    },
    refresh,
    async logout() {
      try {
        await call('POST', '/logout')
      } catch (error) {
        // A session that had already ended is as good as logged out.
        if (!(error instanceof SessionEndedError)) throw error
      }
      token = null
    },
    currentUser: () => call<User>('GET', '/user'),
    listProjects: () => paginate<Project>('/projects'),
    async bucketsWithTasks(projectId, viewId) {
      const result = await call<{ items: Bucket[] | null }>('GET', `/projects/${projectId}/views/${viewId}/buckets/tasks?expand=comment_count&expand=comments`)
      return result.items ?? []
    },
    // Not paged: Vikunja 2.8 sends every bucket whatever the page, so paging would repeat them.
    async buckets(projectId, viewId) {
      const result = await call<{ items: Omit<Bucket, 'tasks'>[] | null }>('GET', `/projects/${projectId}/views/${viewId}/buckets`)
      return result.items ?? []
    },
    async moveToBucket(projectId, viewId, bucketId, taskId) {
      await call('PUT', `/projects/${projectId}/views/${viewId}/buckets/${bucketId}/tasks`, { task_id: taskId })
    },
    patchTask: (id, changes) => call<Task>('PATCH', `/tasks/${id}`, changes, MERGE_PATCH),
    labels: () => paginate<Label>('/labels'),
    createLabel: (title) => call<Label>('POST', '/labels', { title }),
    async addLabelToTask(taskId, labelId) {
      await call('POST', `/tasks/${taskId}/labels`, { label_id: labelId })
    },
    // Replies 204 without a body, so there is no JSON to read.
    async removeLabelFromTask(taskId, labelId) {
      await authenticated('DELETE', `/tasks/${taskId}/labels/${labelId}`)
    },
    task: (id) => call<Task>('GET', `/tasks/${id}`),
    createTask: (projectId, fields) => call<Task>('POST', `/projects/${projectId}/tasks`, fields),
    comment: (taskId, commentId) => call<Comment>('GET', `/tasks/${taskId}/comments/${commentId}`),
    addComment: (taskId, html) => call<Comment>('POST', `/tasks/${taskId}/comments`, { comment: html }),
    updateComment: (taskId, commentId, html) => call<Comment>('PATCH', `/tasks/${taskId}/comments/${commentId}`, { comment: html }, MERGE_PATCH),
    comments: (taskId) => paginate<Comment>(`/tasks/${taskId}/comments`),
    attachment: async ({ taskId, attachmentId }) => (await authenticated('GET', `/tasks/${taskId}/attachments/${attachmentId}`)).blob(),
  }
}
