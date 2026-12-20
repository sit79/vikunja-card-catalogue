/**
 * An in-memory fake of the Vikunja 2.8 API (`/api/v2`) for tests, served through MSW.
 * It keeps users, projects, views, buckets and tasks, and behaves like Vikunja where the
 * catalogue depends on it. It also guards the project's rules: any DELETE of a task,
 * comment or label and any Markdown write is recorded as a violation, which fails the test.
 */
import { http, HttpResponse, type DefaultBodyType, type PathParams } from 'msw'
import { setupServer } from 'msw/node'
import type { ProjectView, ViewKind } from '../vikunja/types'

interface FakeUser { id: number; username: string; password: string; totp?: string }
interface FakeTask { id: number; index: number; title: string; project_id: number; bucket_id: number }
interface FakeBucket { id: number; title: string; viewId: number }
type FakeView = ProjectView
interface FakeProject { id: number; title: string; is_archived: boolean; parent_project_id: number; ownerId: number; sharedWith: number[] }

export interface ProjectSpec {
  title: string
  archived?: boolean
  parent?: number
  owner?: string
  sharedWith?: string[]
  /** Views besides kanban; a project gets a kanban view unless `kanban: false`. */
  kanban?: boolean
  drawers?: { title: string; cards?: string[] }[]
}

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
  private nextId = 1
  private accessTokens = new Map<string, number>()
  /** The browser's refresh cookie, as the fake would have set it. */
  private refreshCookie: { value: string; userId: number } | null = null
  private validRefresh = new Set<string>()
  private violations: string[] = []
  requests: { method: string; path: string }[] = []

  constructor() { this.reset() }

  reset() {
    this.users = []; this.projects = []; this.views = []; this.buckets = []; this.tasks = []
    this.nextId = 1; this.accessTokens.clear(); this.refreshCookie = null; this.validRefresh.clear()
    this.violations = []; this.requests = []
    this.addUser({ username: 'ada', password: 'correct horse' })
    this.addProject({
      title: 'Board',
      drawers: [
        { title: 'Inbox', cards: ['Find a replacement for the broken balcony lamp.'] },
        { title: 'Open', cards: ['Replace the silicone seal around the bathtub.', 'Oil the wooden cutting boards.', 'Sort the drawer of old cables.'] },
        { title: 'Doing', cards: ['Rip the remaining CDs to FLAC.', 'Try a recipe for rye crackers.'] },
        { title: 'Done', cards: [] },
      ],
    })
    this.addProject({ title: 'Dropped', drawers: [{ title: 'Dropped', cards: ['Learn to juggle three balls.'] }] })
  }

  private id() { return this.nextId++ }

  addUser(u: { username: string; password: string; totp?: string }) {
    const user = { id: this.id(), ...u }
    this.users.push(user)
    return user
  }

  /** Removes all projects, e.g. to set up a different cabinet layout in a test. */
  clearProjects() { this.projects = []; this.views = []; this.buckets = []; this.tasks = [] }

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
      for (const d of spec.drawers ?? [{ title: 'To-Do' }]) {
        const bucket = { id: this.id(), title: d.title, viewId: view.id }
        this.buckets.push(bucket)
        for (const title of d.cards ?? []) {
          this.tasks.push({ id: this.id(), index: index++, title, project_id: project.id, bucket_id: bucket.id })
        }
      }
      const mine = this.buckets.filter((b) => b.viewId === view.id)
      view.default_bucket_id = mine[0]?.id ?? 0
      view.done_bucket_id = mine.find((b) => b.title === 'Done')?.id ?? 0
    }
    return project
  }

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

  private projectJson(p: FakeProject) {
    return {
      id: p.id, title: p.title, description: '', is_archived: p.is_archived, parent_project_id: p.parent_project_id,
      views: this.views.filter((v) => v.project_id === p.id).map((v) => ({ ...v, bucket_configuration_mode: v.view_kind === 'kanban' ? 'manual' : 'none' })),
    }
  }

  private taskJson(t: FakeTask) {
    return { id: t.id, index: t.index, title: t.title, project_id: t.project_id, bucket_id: t.bucket_id, description: '', priority: 0, done: false, labels: null }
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
      http.all(`${BASE}/*`, ({ request }) => {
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

      http.get(`${BASE}/projects/:project/views/:view/buckets/tasks`, withUser((user, { params }) => {
        const project = this.projects.find((p) => p.id === Number(params.project))
        const view = this.views.find((v) => v.id === Number(params.view) && v.project_id === project?.id)
        if (!project || !view || !this.canSee(user, project)) return problem(404, 3001, 'The project does not exist.')
        const items = this.buckets.filter((b) => b.viewId === view.id).map((b) => {
          const tasks = this.tasks.filter((t) => t.bucket_id === b.id).map((t) => this.taskJson(t))
          return { id: b.id, title: b.title, project_view_id: view.id, count: tasks.length, tasks }
        })
        return HttpResponse.json({ items, total: items.length })
      })),
    ]
  }
}

export const fake = new FakeVikunja()
export const server = setupServer(...fake.handlers())
