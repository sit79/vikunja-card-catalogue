/**
 * An in-memory fake of the Vikunja 2.8 API (`/api/v2`) for tests, served through MSW.
 * It keeps users, projects, views, buckets and tasks, and behaves like Vikunja where the
 * catalogue depends on it. It also guards the project's rules: any DELETE of a task,
 * comment or label and any Markdown write is recorded as a violation, which fails the test.
 */
import { http, HttpResponse, type DefaultBodyType, type PathParams } from 'msw'
import { setupServer } from 'msw/node'
import type { Label, ProjectView, ViewKind } from '../vikunja/types'

interface FakeUser { id: number; username: string; password: string; totp?: string }
interface FakeComment { id: number; comment: string; created: string; authorId: number }
interface FakeTask {
  id: number; index: number; title: string; project_id: number; bucket_id: number; created: string; updated: string
  /** Not the same as having a `done_at`: see the PATCH handler. */
  done: boolean; done_at: string
  /** Vikunja sorts a drawer by position, smallest first; a refiled card keeps its position. */
  position: number
  labelIds: number[]; description: string; priority: number; comments: FakeComment[]
}
type RelationKind = 'related' | 'blocking' | 'blocked'
/** One task's side of a relation; the other task holds the other side. */
interface FakeRelation { taskId: number; kind: RelationKind; otherId: number }
interface FakeAttachment { id: number; taskId: number; name: string }
interface FakeBucket { id: number; title: string; viewId: number; /** 0: no limit. */ limit: number }
type FakeView = ProjectView
interface FakeProject { id: number; title: string; is_archived: boolean; parent_project_id: number; ownerId: number; sharedWith: number[] }

export interface ProjectSpec {
  title: string
  archived?: boolean
  parent?: number
  owner?: string
  sharedWith?: string[]
  /** Every project gets list, gantt and table views, and a kanban view unless `kanban: false`. */
  kanban?: boolean
  /** The kanban view's buckets, left to right. The first is the default bucket; one titled Done, or with `done`, is the done bucket. */
  buckets?: { title: string; tasks?: (string | TaskSpec)[]; /** Most tasks the bucket takes; none if left out. */ limit?: number; done?: true }[]
}

export interface TaskSpec {
  title: string
  /** Label titles; labels are created on first use. */
  labels?: string[]
  created?: string
  updated?: string
  done_at?: string
  /** HTML, as Vikunja's editor stores it. */
  description?: string
  priority?: number
  /** Pencil notes by the project's owner, oldest first. */
  /** `author` is a username; the project's owner if left out. */
  comments?: { comment: string; created: string; author?: string }[]
}

const NEVER = '0001-01-01T00:00:00Z'

const BASE = '*/api/v2'

function problem(status: number, code: number, detail: string) {
  return HttpResponse.json({ status, code, title: detail, detail }, { status, headers: { 'Content-Type': 'application/problem+json' } })
}

class FakeVikunja {
  users: FakeUser[] = []
  projects: FakeProject[] = []
  views: FakeView[] = []
  buckets: FakeBucket[] = []
  tasks: FakeTask[] = []
  labels: Label[] = []
  attachments: FakeAttachment[] = []
  relations: FakeRelation[] = []
  private nextId = 1
  private accessTokens = new Map<string, number>()
  /** The browser's refresh cookie, as the fake would have set it. */
  private refreshCookie: { value: string; userId: number } | null = null
  private validRefresh = new Set<string>()
  private violations: string[] = []
  requests: { method: string; path: string }[] = []
  /** Every write except logging in and out, with its content type and JSON body. */
  writes: { method: string; path: string; contentType: string | null; body: unknown }[] = []
  private failures: { method: string; path: RegExp; how: number | 'network' }[] = []
  private held: { method: string; path: RegExp; gate: Promise<void>; open(): void } | null = null

  constructor() { this.reset() }

  reset() {
    this.users = []; this.projects = []; this.views = []; this.buckets = []; this.tasks = []; this.labels = []; this.attachments = []; this.relations = []
    this.nextId = 1; this.accessTokens.clear(); this.refreshCookie = null; this.validRefresh.clear()
    this.violations = []; this.requests = []; this.writes = []; this.failures = []; this.held?.open(); this.held = null
    this.addUser({ username: 'ada', password: 'correct horse' })
    this.addProject({
      title: 'Board',
      buckets: [
        { title: 'Inbox', tasks: ['Find a replacement for the broken balcony lamp.'] },
        { title: 'Open', tasks: ['Replace the silicone seal around the bathtub.', 'Oil the wooden cutting boards.', 'Sort the drawer of old cables.'] },
        { title: 'Doing', tasks: ['Rip the remaining CDs to FLAC.', 'Try a recipe for rye crackers.'] },
        { title: 'Done', tasks: [] },
      ],
    })
    this.addProject({ title: 'Dropped', buckets: [{ title: 'Dropped', tasks: ['Learn to juggle three balls.'] }] })
  }

  private id() { return this.nextId++ }

  addUser(u: { username: string; password: string; totp?: string }) {
    const user = { id: this.id(), ...u }
    this.users.push(user)
    return user
  }

  /** A label by title, created on first use. A description can set its call number. */
  label(title: string, description = ''): Label {
    let l = this.labels.find((x) => x.title === title)
    if (!l) {
      l = { id: this.id(), title, description }
      this.labels.push(l)
    } else if (description) {
      l.description = description
    }
    return l
  }

  /** Removes all projects, e.g. to set up a different cabinet layout in a test. */
  clearProjects() { this.projects = []; this.views = []; this.buckets = []; this.tasks = []; this.relations = [] }

  addProject(spec: ProjectSpec) {
    const owner = this.users.find((u) => u.username === (spec.owner ?? 'ada'))!
    const project: FakeProject = {
      id: this.id(), title: spec.title, is_archived: spec.archived ?? false, parent_project_id: spec.parent ?? 0,
      ownerId: owner.id, sharedWith: (spec.sharedWith ?? []).map((n) => this.users.find((u) => u.username === n)!.id),
    }
    this.projects.push(project)
    const kinds: ViewKind[] = spec.kanban === false ? ['list', 'gantt', 'table'] : ['list', 'gantt', 'table', 'kanban']
    let index = 1
    for (const kind of kinds) {
      const view: FakeView = { id: this.id(), project_id: project.id, title: kind, view_kind: kind, default_bucket_id: 0, done_bucket_id: 0 }
      this.views.push(view)
      if (kind !== 'kanban') continue
      for (const b of spec.buckets ?? [{ title: 'To-Do' }]) {
        const bucket = { id: this.id(), title: b.title, viewId: view.id, limit: b.limit ?? 0 }
        this.buckets.push(bucket)
        for (const t of b.tasks ?? []) {
          const task: TaskSpec = typeof t === 'string' ? { title: t } : { ...t }
          // As in Vikunja, a task moved into the done bucket is done and has a completion date. One with `done`
          // instead of the title also holds tasks that aren't done, so there a task is as its spec says.
          if (b.title === 'Done' && !task.done_at) task.done_at = task.updated ?? task.created ?? '2026-01-05T10:00:00Z'
          this.tasks.push({
            id: this.id(), index: index++, title: task.title, project_id: project.id, bucket_id: bucket.id, position: (this.tasks.length + 1) * 65536,
            created: task.created ?? '2026-01-05T10:00:00Z', updated: task.updated ?? task.created ?? '2026-01-05T10:00:00Z',
            done: task.done_at !== undefined, done_at: task.done_at ?? NEVER, labelIds: (task.labels ?? []).map((l) => this.label(l).id),
            description: task.description ?? '', priority: task.priority ?? 0,
            comments: (task.comments ?? []).map(({ author, ...c }) => ({
              id: this.id(), ...c, authorId: author ? this.users.find((u) => u.username === author)!.id : project.ownerId,
            })),
          })
        }
      }
      const mine = this.buckets.filter((b) => b.viewId === view.id)
      const done = spec.buckets?.findIndex((b) => b.done || b.title === 'Done') ?? -1
      view.default_bucket_id = mine[0]?.id ?? 0
      view.done_bucket_id = mine[done]?.id ?? 0
    }
    return project
  }

  /** A task by title, to change it before the app reads it. */
  task(title: string): FakeTask {
    const t = this.tasks.find((x) => x.title === title)
    if (!t) throw new Error(`No task titled ${title}`)
    return t
  }

  /** Where Vikunja holds a task, by title: its project, bucket, per-project number and done. */
  whereIs(title: string) {
    const t = this.task(title)
    return {
      project: this.projects.find((p) => p.id === t.project_id)!.title,
      bucket: this.buckets.find((b) => b.id === t.bucket_id)?.title ?? null,
      index: t.index,
      done: t.done,
    }
  }

  /** The titles of the labels on a task, by the task's title. */
  labelsOn(title: string): string[] {
    return this.task(title).labelIds.map((id) => this.labels.find((l) => l.id === id)!.title)
  }

  /** Relates two tasks, by title. As in Vikunja 2.9.1, the other one holds the opposite kind (read on the real instance). */
  relate(title: string, kind: RelationKind, other: string) {
    const opposite = ({ related: 'related', blocking: 'blocked', blocked: 'blocking' } as const)[kind]
    const [taskId, otherId] = [this.task(title).id, this.task(other).id]
    this.relations.push({ taskId, kind, otherId }, { taskId: otherId, kind: opposite, otherId: taskId })
  }

  /** Attaches a file to a task and returns the attachment id. */
  addAttachment(taskId: number, name: string): number {
    const a = { id: this.id(), taskId, name }
    this.attachments.push(a)
    return a.id
  }

  /**
   * Makes every matching call fail from now on: with that HTTP status, or as if the network were down.
   * `path` is matched against the API path, e.g. `/tasks/12`.
   */
  fail(method: string, path: RegExp, how: number | 'network') { this.failures.push({ method, path, how }) }

  /** Calls made to fail with `fail` work again. */
  stopFailing() { this.failures = [] }

  /** Holds every matching call until `release()`, to look at the app while it waits for Vikunja. */
  delay(method: string, path: RegExp) {
    let open = () => {}
    const gate = new Promise<void>((resolve) => { open = resolve })
    this.held = { method, path, gate, open }
  }

  release() { this.held?.open(); this.held = null }

  /** Makes every access token handed out so far invalid, as if it had expired. */
  expireAccessTokens() { this.accessTokens.clear() }

  /** Makes the browser's refresh cookie invalid, as if the session had ended. */
  expireSession() { this.validRefresh.clear() }

  takeViolations() { const v = this.violations; this.violations = []; return v }

  // --- request handling helpers ---

  private issueSession(userId: number) {
    const access = `access-${this.id()}`
    this.accessTokens.set(access, userId)
    const refresh = `refresh-${this.id()}`
    this.validRefresh.add(refresh)
    this.refreshCookie = { value: refresh, userId }
    return access
  }

  private userFor(request: Request): FakeUser | null {
    const auth = request.headers.get('Authorization') ?? ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
    const userId = this.accessTokens.get(token)
    return userId ? this.users.find((u) => u.id === userId) ?? null : null
  }

  private canSee(user: FakeUser, p: FakeProject): boolean {
    if (p.ownerId === user.id || p.sharedWith.includes(user.id)) return true
    const parent = this.projects.find((x) => x.id === p.parent_project_id)
    return parent ? this.canSee(user, parent) : false
  }

  /** The task with this id if the user can see its project. */
  private visibleTask(user: FakeUser, id: unknown): FakeTask | undefined {
    const task = this.tasks.find((t) => t.id === Number(id))
    const project = this.projects.find((p) => p.id === task?.project_id)
    return project && this.canSee(user, project) ? task : undefined
  }

  /** The number the next task in a project gets. */
  private nextIndex(projectId: number): number {
    return Math.max(0, ...this.tasks.filter((t) => t.project_id === projectId).map((t) => t.index)) + 1
  }

  private projectJson(p: FakeProject) {
    return {
      id: p.id, title: p.title, description: '', is_archived: p.is_archived, parent_project_id: p.parent_project_id,
      views: this.views.filter((v) => v.project_id === p.id).map((v) => ({ ...v, bucket_configuration_mode: v.view_kind === 'kanban' ? 'manual' : 'none' })),
    }
  }

  private commentsOldestFirst(t: FakeTask): FakeComment[] {
    return [...t.comments].sort((a, b) => Date.parse(a.created) - Date.parse(b.created))
  }

  private commentJson(c: FakeComment) {
    const author = this.users.find((u) => u.id === c.authorId)
    return { id: c.id, comment: c.comment, created: c.created, updated: c.created, author: { id: c.authorId, username: author?.username ?? '', name: '' } }
  }

  /**
   * A task's related tasks by kind, an empty object without any (checked on the real instance, 2.9.1). Vikunja
   * sends each one whole; this holds what tells them apart.
   */
  private relatedJson(t: FakeTask) {
    const byKind: Record<string, Pick<FakeTask, 'id' | 'index' | 'title' | 'project_id'>[]> = {}
    for (const r of this.relations.filter((r) => r.taskId === t.id)) {
      const { id, index, title, project_id } = this.tasks.find((x) => x.id === r.otherId)!
      ;(byKind[r.kind] ??= []).push({ id, index, title, project_id })
    }
    return byKind
  }

  /** A task as Vikunja returns it; `expand` as in the bucket call (`comment_count`, `comments`: the first 50, oldest first). */
  private taskJson(t: FakeTask, expand: string[] = []) {
    const labels = t.labelIds.map((id) => this.labels.find((l) => l.id === id)!)
    const comments = this.commentsOldestFirst(t).slice(0, 50)
    return {
      id: t.id, index: t.index, title: t.title, project_id: t.project_id, bucket_id: t.bucket_id, position: t.position, description: t.description, priority: t.priority,
      done: t.done, done_at: t.done_at, created: t.created, updated: t.updated, labels: labels.length ? labels : null, related_tasks: this.relatedJson(t),
      ...(expand.includes('comment_count') ? { comment_count: t.comments.length } : {}),
      ...(expand.includes('comments') ? { comments: comments.length ? comments.map((c) => this.commentJson(c)) : null } : {}),
    }
  }

  handlers() {
    const unauthorized = () => problem(401, 11, 'missing, malformed, expired or otherwise invalid token provided')
    type Info = { request: Request; params: PathParams }
    const withUser = (fn: (user: FakeUser, info: Info) => Response | Promise<Response>) =>
      (info: Info) => {
        const user = this.userFor(info.request)
        return user ? fn(user, info) : unauthorized()
      }

    return [
      // The guard: records forbidden calls and falls through for everything else.
      http.all(`${BASE}/*`, async ({ request }) => {
        const url = new URL(request.url)
        this.requests.push({ method: request.method, path: url.pathname })
        const isWrite = request.method !== 'GET'
        const markdown = request.headers.get('X-Vikunja-Format')?.toLowerCase() === 'markdown' || url.searchParams.get('format') === 'markdown'
        // Deleting a task, a comment or a label is forbidden; taking a label off a task
        // (DELETE /tasks/{id}/labels/{label}) is not a deletion and is allowed.
        const apiPath = url.pathname.replace(/^.*\/api\/v2/, '')
        const deletion = request.method === 'DELETE' && /^\/(tasks\/\d+|tasks\/\d+\/comments\/\d+|labels\/\d+)\/?$/.test(apiPath)
        if (deletion) this.violations.push(`DELETE ${url.pathname} (the catalogue never deletes)`)
        if (isWrite && markdown) this.violations.push(`${request.method} ${url.pathname} as Markdown (write HTML only)`)
        if (deletion || (isWrite && markdown)) return problem(500, 0, 'forbidden by the fake Vikunja')
        if (isWrite && !/^\/(login|logout|user\/token\/refresh)$/.test(apiPath)) {
          const text = await request.clone().text()
          this.writes.push({ method: request.method, path: url.pathname, contentType: request.headers.get('Content-Type'), body: text ? JSON.parse(text) : null })
        }
        const matches = (rule: { method: string; path: RegExp }) => rule.method === request.method && rule.path.test(apiPath)
        if (this.held && matches(this.held)) await this.held.gate
        const failure = this.failures.find(matches)
        if (failure?.how === 'network') return HttpResponse.error()
        if (failure) return problem(failure.how, 0, `failed by the fake Vikunja (${failure.how})`)
        return undefined
      }),

      http.post(`${BASE}/login`, async ({ request }) => {
        const body = (await request.json()) as { username?: string; password?: string; totp_passcode?: string }
        const user = this.users.find((u) => u.username === body.username && u.password === body.password)
        if (!user) return problem(412, 1011, 'Wrong username or password.')
        if (user.totp && body.totp_passcode !== user.totp) return problem(412, 1017, 'The provided Totp passcode is invalid.')
        return HttpResponse.json({ token: this.issueSession(user.id) })
      }),

      http.post(`${BASE}/user/token/refresh`, () => {
        const cookie = this.refreshCookie
        if (!cookie || !this.validRefresh.has(cookie.value)) return unauthorized()
        this.validRefresh.delete(cookie.value) // rotated: the old refresh token stops working
        return HttpResponse.json({ token: this.issueSession(cookie.userId) })
      }),

      http.post(`${BASE}/logout`, withUser((user) => {
        this.refreshCookie = null
        for (const [token, id] of this.accessTokens) if (id === user.id) this.accessTokens.delete(token)
        return HttpResponse.json({ message: 'Successfully logged out.' } as DefaultBodyType)
      })),

      http.get(`${BASE}/user`, withUser((user) => HttpResponse.json({ id: user.id, username: user.username, name: '' }))),

      http.get(`${BASE}/projects`, withUser((user, { request }) => {
        const url = new URL(request.url)
        const archived = url.searchParams.get('is_archived') === 'true'
        const perPage = Math.min(Number(url.searchParams.get('per_page') ?? 50), 50)
        const page = Number(url.searchParams.get('page') ?? 1)
        const visible = this.projects.filter((p) => this.canSee(user, p) && (archived || !p.is_archived))
        const items = visible.slice((page - 1) * perPage, page * perPage).map((p) => this.projectJson(p))
        return HttpResponse.json({ items, page, per_page: perPage, total: visible.length, total_pages: Math.max(1, Math.ceil(visible.length / perPage)) })
      })),

      http.get(`${BASE}/projects/:project/views/:view/buckets/tasks`, withUser((user, { request, params }) => {
        const expand = new URL(request.url).searchParams.getAll('expand')
        const project = this.projects.find((p) => p.id === Number(params.project))
        const view = this.views.find((v) => v.id === Number(params.view) && v.project_id === project?.id)
        if (!project || !view || !this.canSee(user, project)) return problem(404, 3001, 'The project does not exist.')
        const items = this.buckets.filter((b) => b.viewId === view.id).map((b) => {
          const tasks = this.tasks.filter((t) => t.bucket_id === b.id).sort((x, y) => x.position - y.position).map((t) => this.taskJson(t, expand))
          // As Vikunja 2.8 does (checked on a test card): an empty bucket has no tasks field at all.
          return { id: b.id, title: b.title, project_view_id: view.id, count: tasks.length, ...(tasks.length ? { tasks } : {}) }
        })
        return HttpResponse.json({ items, total: items.length })
      })),

      // The buckets of a view without their tasks. Vikunja 2.8 sends them all at once, whatever the page.
      http.get(`${BASE}/projects/:project/views/:view/buckets`, withUser((user, { params }) => {
        const project = this.projects.find((p) => p.id === Number(params.project))
        const view = this.views.find((v) => v.id === Number(params.view) && v.project_id === project?.id)
        if (!project || !view || !this.canSee(user, project)) return problem(404, 3001, 'The project does not exist.')
        const items = this.buckets.filter((b) => b.viewId === view.id).map((b) => ({ id: b.id, title: b.title, project_view_id: view.id, limit: b.limit }))
        return HttpResponse.json({ items, total: items.length, page: 1, per_page: 50 })
      })),

      // Creates a task (201): the project's next number, its kanban view's default bucket, Vikunja's defaults
      // for everything not sent. The reply has bucket_id 0 (as on the real instance). An empty title gives 422.
      http.post(`${BASE}/projects/:project/tasks`, withUser(async (user, { request, params }) => {
        const project = this.projects.find((p) => p.id === Number(params.project))
        if (!project || !this.canSee(user, project)) return problem(404, 3001, 'The project does not exist.')
        const { title, description } = (await request.json()) as { title?: string; description?: string }
        if (!title) return problem(422, 0, 'validation failed')
        const view = this.views.find((v) => v.project_id === project.id && v.view_kind === 'kanban')
        const now = new Date().toISOString()
        const task: FakeTask = {
          id: this.id(), index: this.nextIndex(project.id), title, project_id: project.id, bucket_id: view?.default_bucket_id ?? 0,
          position: Math.max(0, ...this.tasks.map((t) => t.position)) + 65536,
          created: now, updated: now, done: false, done_at: NEVER, labelIds: [], description: description ?? '', priority: 0, comments: [],
        }
        this.tasks.push(task)
        return HttpResponse.json({ ...this.taskJson(task), bucket_id: 0 }, { status: 201 })
      })),

      http.patch(`${BASE}/tasks/:task`, withUser(async (user, { request, params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        if (request.headers.get('Content-Type') !== 'application/merge-patch+json') return problem(415, 0, 'PATCH takes application/merge-patch+json or application/json-patch+json.')
        // JSON Merge Patch: fields that are sent replace, fields left out stay.
        const changes = (await request.json()) as { title?: string; priority?: number; description?: string; project_id?: number }
        if (changes.project_id !== undefined && changes.project_id !== task.project_id) {
          // As Vikunja 2.8 does (checked on a test card): a task that changes project gets the next
          // number there and lands in that project's default bucket, or its done bucket if the task
          // is done (and the view has one); done stays as it was.
          const target = this.projects.find((p) => p.id === changes.project_id)
          if (!target || !this.canSee(user, target)) return problem(403, 0, 'Forbidden')
          const view = this.views.find((v) => v.project_id === target.id && v.view_kind === 'kanban')
          task.index = this.nextIndex(target.id)
          task.project_id = target.id
          task.bucket_id = (task.done && view?.done_bucket_id) || (view?.default_bucket_id ?? 0)
          // As Vikunja 2.9.1 does (checked on a test card): landing in a default bucket that is also the
          // done bucket gives a task that isn't done a completion date, but doesn't make it done. The task
          // keeps that date when it changes project again. Assumed: a bucket move out of a done bucket
          // clears it, as it does for a done task.
          if (!task.done && task.bucket_id === view?.done_bucket_id) task.done_at = new Date().toISOString()
        }
        if (changes.title !== undefined) task.title = changes.title
        if (changes.priority !== undefined) task.priority = changes.priority
        if (changes.description !== undefined) task.description = changes.description
        task.updated = new Date().toISOString()
        // As Vikunja 2.8 does (checked on a test card): the whole task, without comments and with bucket_id 0.
        // Assumed, as the worse case: the reply says nothing about related tasks.
        return HttpResponse.json({ ...this.taskJson(task), bucket_id: 0, related_tasks: null })
      })),

      // Refile: Vikunja moves the task into the bucket, sets done when it enters the view's done bucket
      // and clears it when it leaves. A bucket at its limit refuses with 412.
      http.put(`${BASE}/projects/:project/views/:view/buckets/:bucket/tasks`, withUser(async (user, { request, params }) => {
        const project = this.projects.find((p) => p.id === Number(params.project))
        const view = this.views.find((v) => v.id === Number(params.view) && v.project_id === project?.id)
        const bucket = this.buckets.find((b) => b.id === Number(params.bucket) && b.viewId === view?.id)
        if (!project || !view || !bucket || !this.canSee(user, project)) return problem(404, 10001, 'The bucket does not exist.')
        const { task_id } = (await request.json()) as { task_id: number }
        const task = this.tasks.find((t) => t.id === task_id && t.project_id === project.id)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        // As Vikunja 2.8 replies (checked on a test card): the bucket and the task, the task with bucket_id and position 0.
        const reply = () => {
          const count = this.tasks.filter((t) => t.bucket_id === bucket.id).length
          return HttpResponse.json({
            bucket_id: bucket.id, bucket: { id: bucket.id, title: bucket.title, project_view_id: view.id, limit: bucket.limit ?? 0, count },
            task_id, project_view_id: view.id, task: { ...this.taskJson(task), bucket_id: 0, position: 0 },
          })
        }
        if (task.bucket_id === bucket.id) return reply()
        if (bucket.limit && this.tasks.filter((t) => t.bucket_id === bucket.id).length >= bucket.limit) {
          return problem(412, 10004, 'You cannot add the task to this bucket as it already exceeded the limit of tasks it can hold.')
        }
        const now = new Date().toISOString()
        const leavesDone = task.bucket_id === view.done_bucket_id
        task.bucket_id = bucket.id
        task.updated = now
        if (bucket.id === view.done_bucket_id) {
          task.done = true
          task.done_at = now
        } else if (leavesDone) {
          task.done = false
          task.done_at = NEVER
        }
        return reply()
      })),

      // A task's comments, oldest first, paged as Vikunja 2.8 pages them (checked: 50 a page by default).
      http.get(`${BASE}/tasks/:task/comments`, withUser((user, { request, params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        const url = new URL(request.url)
        const page = Number(url.searchParams.get('page') ?? 1)
        const perPage = Number(url.searchParams.get('per_page') ?? 50)
        const all = this.commentsOldestFirst(task)
        const items = all.slice((page - 1) * perPage, page * perPage).map((c) => this.commentJson(c))
        return HttpResponse.json({ items, page, per_page: perPage, total: all.length, total_pages: Math.max(1, Math.ceil(all.length / perPage)) })
      })),

      http.get(`${BASE}/tasks/:task`, withUser((user, { params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        return HttpResponse.json(this.taskJson(task))
      })),

      // A new comment is the logged-in user's, and moves the task's `updated` (as on the real instance).
      http.post(`${BASE}/tasks/:task/comments`, withUser(async (user, { request, params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        const { comment } = (await request.json()) as { comment: string }
        const created = { id: this.id(), comment, created: new Date().toISOString(), authorId: user.id }
        task.comments.push(created)
        task.updated = created.created
        return HttpResponse.json(this.commentJson(created), { status: 201 })
      })),

      http.get(`${BASE}/tasks/:task/comments/:comment`, withUser((user, { params }) => {
        const comment = this.visibleTask(user, params.task)?.comments.find((c) => c.id === Number(params.comment))
        return comment ? HttpResponse.json(this.commentJson(comment)) : problem(404, 4015, 'The task comment does not exist.')
      })),

      // Only its author may update a comment (from Vikunja 2.8's API description); a change moves the task's `updated` too (checked on a test card).
      http.patch(`${BASE}/tasks/:task/comments/:comment`, withUser(async (user, { request, params }) => {
        const task = this.visibleTask(user, params.task)
        const comment = task?.comments.find((c) => c.id === Number(params.comment))
        if (!task || !comment) return problem(404, 4015, 'The task comment does not exist.')
        if (comment.authorId !== user.id) return problem(403, 0, 'Forbidden')
        if (request.headers.get('Content-Type') !== 'application/merge-patch+json') return problem(415, 0, 'PATCH takes application/merge-patch+json or application/json-patch+json.')
        const changes = (await request.json()) as { comment?: string }
        if (changes.comment !== undefined) comment.comment = changes.comment
        task.updated = new Date().toISOString()
        return HttpResponse.json(this.commentJson(comment))
      })),

      // The labels a user sees, paged. On the real instance those are their own and the ones on tasks they
      // can access; the fake doesn't keep owners, so everyone sees all.
      http.get(`${BASE}/labels`, withUser((_user, { request }) => {
        const url = new URL(request.url)
        const page = Number(url.searchParams.get('page') ?? 1)
        const perPage = Math.min(Number(url.searchParams.get('per_page') ?? 50), 50)
        const items = this.labels.slice((page - 1) * perPage, page * perPage)
        return HttpResponse.json({ items, page, per_page: perPage, total: this.labels.length, total_pages: Math.max(1, Math.ceil(this.labels.length / perPage)) })
      })),

      // Creates a label (201). Vikunja allows several labels with the same title.
      http.post(`${BASE}/labels`, withUser(async (_user, { request }) => {
        const { title } = (await request.json()) as { title?: string }
        if (!title) return problem(422, 0, 'validation failed')
        const label: Label = { id: this.id(), title, description: '' }
        this.labels.push(label)
        return HttpResponse.json(label, { status: 201 })
      })),

      // Puts a label on a task (201, without the label itself); refused if it is already on it. As on the
      // real instance (checked on a test card), this and taking it off move the task's `updated`.
      http.post(`${BASE}/tasks/:task/labels`, withUser(async (user, { request, params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        const { label_id } = (await request.json()) as { label_id: number }
        if (!this.labels.some((l) => l.id === label_id)) return problem(404, 8002, 'This label does not exist.')
        if (task.labelIds.includes(label_id)) return problem(400, 8001, 'This label already exists on the task.')
        task.labelIds.push(label_id)
        task.updated = new Date().toISOString()
        return HttpResponse.json({ label_id, created: new Date().toISOString() }, { status: 201 })
      })),

      // Takes a label off a task: 204 without a body. The label itself stays.
      http.delete(`${BASE}/tasks/:task/labels/:label`, withUser((user, { params }) => {
        const task = this.visibleTask(user, params.task)
        if (!task) return problem(404, 2002, 'The task does not exist.')
        task.labelIds = task.labelIds.filter((id) => id !== Number(params.label))
        task.updated = new Date().toISOString()
        return new HttpResponse(null, { status: 204 })
      })),

      http.get(`${BASE}/tasks/:task/attachments/:attachment`, withUser((user, { params }) => {
        const a = this.attachments.find((x) => x.id === Number(params.attachment) && x.taskId === Number(params.task))
        const task = this.tasks.find((t) => t.id === a?.taskId)
        const project = this.projects.find((p) => p.id === task?.project_id)
        if (!a || !project || !this.canSee(user, project)) return problem(404, 4004, 'The attachment does not exist.')
        return new HttpResponse(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), { headers: { 'Content-Type': 'image/png' } })
      })),
    ]
  }
}

export const fake = new FakeVikunja()
export const server = setupServer(...fake.handlers())
