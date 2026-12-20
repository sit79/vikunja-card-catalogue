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

export interface Task {
  id: number
  index: number
  title: string
  project_id: number
  bucket_id: number
}

export interface Bucket {
  id: number
  title: string
  tasks: Task[] | null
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
