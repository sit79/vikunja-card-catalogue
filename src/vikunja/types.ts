/** Vikunja 2.8 API shapes, in Vikunja's own words. Only the fields the catalogue uses. */

export type ViewKind = 'list' | 'gantt' | 'table' | 'kanban'

export interface ProjectView {
  id: number
  project_id: number
  title: string
  view_kind: ViewKind
  default_bucket_id: number
  done_bucket_id: number
}

export interface Project {
  id: number
  title: string
  is_archived: boolean
  parent_project_id: number | null
  views: ProjectView[] | null
}

export interface Label {
  id: number
  title: string
  /** HTML from Vikunja's editor. */
  description: string
}

export interface Task {
  id: number
  index: number
  title: string
  project_id: number
  bucket_id: number
  created: string
  updated: string
  /** `0001-01-01T00:00:00Z` when the task was never completed. */
  done: boolean
  done_at: string
  labels: Label[] | null
  /** HTML from Vikunja's editor. */
  description: string
  /** 0 Unset … 5 DO NOW. */
  priority: number
  /** Only with `expand=comments`: the first 50, oldest first; null when there are none. */
  comments?: Comment[] | null
  /** By kind of relation, e.g. `blocking`; an empty object when there are none. */
  related_tasks?: Record<string, RelatedTask[]> | null
}

/** What the catalogue reads of a related task; Vikunja sends the whole task. */
export type RelatedTask = Pick<Task, 'id' | 'index' | 'title' | 'project_id'>

/** Points to one of a task's attachments. */
export interface AttachmentRef {
  taskId: number
  attachmentId: number
}

export interface Comment {
  id: number
  /** HTML from Vikunja's editor. */
  comment: string
  created: string
  author: { id: number; username: string; name: string }
}

export interface Bucket {
  id: number
  title: string
  /** Left out when the bucket is empty. */
  tasks?: Task[] | null
}

export interface User {
  id: number
  username: string
}

export interface Paginated<T> {
  items: T[] | null
  page: number
  total_pages: number
}
