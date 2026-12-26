# Vikunja API notes

Checked on 2026-12-11 against a self-hosted Vikunja **v2.8.0**, with GET requests only and the public OpenAPI spec at `/api/v2/openapi.json`. Interactive docs: `/api/v2/docs`.

The instance has since moved to **v2.9.1**. On 2026-12-23 the app's main actions were tried there on a test card and worked (see "Docker image and proxy" in [decisions.md](decisions.md)); the details below were not checked again one by one.

## Basics

- Base path is **`/api/v2`**. v2 follows REST: `POST` creates, `PATCH` updates partly, `PUT` replaces.
- `GET /api/v2/info` is public and reports the version and enabled features.
- Lists are paginated with `page` and `per_page`; the instance maximum is 50 per page. The kanban endpoint below is not paginated.
- Auth schemes: API token, JWT (`Authorization: Bearer …`), basic.

## Projects and views (Board as of 2026-12-11, Dropped as of 2026-12-24)

These IDs are from the instance the API was checked against; they are examples, and other instances will differ. The app must read them from Vikunja, not hard-code them.

| Project | Kanban view | Buckets |
| --- | --- | --- |
| Board, id 1 | view 4 (`bucket_configuration_mode: manual`) | Inbox 1 (default bucket), Open 7, Doing 2, Done 3 (done bucket) |
| Dropped, id 2 | view 12 (`manual`) | one bucket, 11: both the default and the done bucket. Until December 2026 it had three: To-Do 8 (default), Doing 9, Done 10 (done) |

- Projects have no `identifier`, so tasks have no textual identifier like `PROJ-12`.
- Each project also has List, Gantt and Table views; the app uses only the kanban view.
- A view's `default_bucket_id` is where tasks without a bucket land; `done_bucket_id` is the done bucket.

## Reading

| Need | Call |
| --- | --- |
| Projects with their views | `GET /projects` |
| All drawers with their cards | `GET /projects/{p}/views/{v}/buckets/tasks`, not paginated. The reply is `{items, total}`; each bucket's tasks are sorted by `position`, smallest first, and an empty bucket has no `tasks` field at all. Useful options: `expand=comment_count`, `expand=comments` (first 50, oldest first; `null` when there are none; both can be given together), `format=markdown`. Each task has its `related_tasks` without asking: an object grouped by kind, empty when there are none, with each related task whole (checked on the real instance, 2026-12-25) |
| One task | `GET /tasks/{id}`, includes `labels` and `related_tasks` (grouped by kind, e.g. `blocking`) |
| A task by its per-project number | `GET /projects/{p}/tasks/by-index/{index}` |
| Labels | `GET /labels`, paginated: the user's own and those on tasks they can access |
| Comments | `GET /tasks/{id}/comments`; one of them: `GET /tasks/{id}/comments/{comment}` |

Task fields of interest: `id` (global), `index` (per project, shown in Vikunja as `#index`), `title`, `description`, `priority`, `done`, `done_at`, `created`, `updated`, `labels`, `bucket_id`, `project_id`, `related_tasks`.

Reading a task does not mark it as read; that is a separate `PUT /tasks/{id}/read`.

## Writing

| Card action | Call | Notes |
| --- | --- | --- |
| Refile to another drawer on the same board | `PUT /projects/{p}/views/{v}/buckets/{bucket}/tasks`, body `{"task_id": …}` | Idempotent. Checked on a test card (2026-12-21): replies 200 with `bucket_id`, `bucket` (with `limit` and `count`), `task_id`, `project_view_id` and `task` (whose `bucket_id` and `position` are 0). Moving into the done bucket sets `done` and `done_at`; moving out clears both. The card keeps its `position`, so it lands wherever that sorts in the new bucket, not at the end. A full bucket returns 412, code 10004 (from Vikunja's error docs, not checked) |
| Withdraw to Dropped | `PATCH /tasks/{id}`, body `{"project_id": 2}` | Checked on a test card (2026-12-22): 200; the task gets the next number in the target project and lands in its default bucket, or in its **done bucket if the task is done** (and the view has one). `done` and `done_at` stay as they were. The reply's `bucket_id` is 0. If the target's default bucket is also its done bucket, a task that isn't done gets a `done_at` while `done` stays false (checked 2026-12-24); it keeps that `done_at` when it goes back. Leaving the done bucket by a bucket move cleared it once the task had been done; not tried for one that never was |
| Restore from Dropped | `PATCH /tasks/{id}` with `{"project_id": 1}`, then a bucket move unless the task already landed in the chosen bucket | Checked on a test card: a done task restored to Board landed in Done with a new number; refiling it to Open then cleared `done` |
| Priority | `PATCH /tasks/{id}`, body `{"priority": n}` | |
| Retype | `PATCH /tasks/{id}` body `{"title": …, "description": <HTML>}`, only the changed fields | HTML with no format header; never Markdown. Checked on a test card (2026-12-22): 200; the field not sent stays, and the HTML (headings, marks, nested and numbered lists, a checklist, quote, code block, link, a `data:` image) is stored byte for byte. An empty title gives 422 |
| Set or take off a label | `POST /tasks/{id}/labels` with `{"label_id": n}` (201, replies without the label itself); `DELETE /tasks/{id}/labels/{label}` (204, no body) | Checked on a test card (2026-12-23): both move the task's `updated`; taking a label off leaves the label itself in Vikunja. A label already on the task gives 400, code 8001; one that doesn't exist 404, code 8002 |
| Create a label | `POST /labels` with `{"title": …}` | Checked (2026-12-23): 201 with the whole label, `description` and `hex_color` empty. The user becomes its owner (from the API description) |
| Tick a checklist item | `PATCH /tasks/{id}`, body `{"description": <HTML with the item's data-checked changed>}` | Keeps all other formatting |
| Add a comment | `POST /tasks/{id}/comments`, body `{"comment": <HTML>}` | Author is the logged-in user. Checked on a test card (2026-12-22): 201 with the whole comment, `author` included, HTML stored exactly as sent; moves the task's `updated`. The reply's `created` has fractions of a second; later reads give whole seconds |
| Change a comment (edit, cross out, uncross) | `PATCH /tasks/{id}/comments/{comment}`, merge-patch `{"comment": <HTML>}` | **Only its author may** (from the API description, not tried on another user's comment). Checked on a test card (2026-12-22): 200 with the whole comment; `<s>` around the whole HTML and taking it off again are both stored exactly as sent; `created` stays, the task's `updated` moves. A comment that is gone gives 404, code 4015 |
| Type a new card | `POST /projects/{p}/tasks`, body `{"title": …, "description": <HTML>}` | Checked on a test card (2026-12-23): 201 with the whole task, `index` included, but `bucket_id: 0` and `labels: null`: read the buckets to see where it landed, which was the default bucket. Fields not sent get Vikunja's defaults (`priority` 0, not done); the HTML is stored exactly as sent |
| Relate two tasks (later) | `POST /tasks/{id}/relations`, body `{"other_task_id": …, "relation_kind": …}` | The inverse relation is created automatically. Checked on two test cards on 2.9.1 (2026-12-26): 201; both name each other, and still do after one moved to another project, with its new `index` and `project_id`, in `GET /tasks/{id}` and in the drawers |
| Delete a task (test cards only) | `DELETE /tasks/{id}` | Checked on 2.9.1 (2026-12-26): 204; reading it then gives 404. From the API description: it goes to the trash and can be restored for 30 days |

`PATCH` accepts JSON Merge Patch (`application/merge-patch+json`) and JSON Patch (`application/json-patch+json`). Checked on a test card (2026-12-21): a merge-patch of `{"priority": n}` returns 200 with the whole task, description still HTML, but **without `comments`** (no field at all) and with **`bucket_id: 0`**; take a card's drawer from where it was read, not from the reply. The reply does carry the task's `labels`, each with its `description` (so the call number survives a save), and its `related_tasks`, as in `GET /tasks/{id}` (checked on a test card on 2.9.1, 2026-12-25, for a priority and a description). `POST /tasks/{id}/labels` with `{"label_id": n}` puts a label on a task (201). A description is stored byte for byte as sent: checked on a test card with a TipTap checklist, ticking one item by a merge-patch of the whole description; the PATCH reply, `GET /tasks/{id}` and the bucket call all returned exactly the HTML sent. `POST /projects/{id}/tasks` creates a task (its reply also has `bucket_id: 0`); `POST /tasks/{id}/comments` without a format stores HTML.

## Rich text

- Task descriptions and comments are stored as **HTML** from Vikunja's TipTap editor.
- `?format=markdown` (or the header `X-Vikunja-Format: markdown` on `PATCH`) reads and writes them as GitHub-flavoured Markdown. Writing Markdown is lossy: formatting Markdown can't express is dropped.
- A checklist in HTML:

  ```html
  <ul data-type="taskList">
    <li data-checked="true" data-type="taskItem">
      <label><input type="checkbox" checked="checked"><span></span></label>
      <div><p>Item text</p></div>
    </li>
  </ul>
  ```

  The same checklist in Markdown: `- [x] Item text`.
- A checklist can also be stored without `label` and `div`: `<li data-type="taskItem" data-checked="true"><p>Item text</p></li>`. Vikunja keeps it as sent (seen on real cards, 2026-12-25, probably written through the API). `data-checked` holds the state either way.
- An attached image is stored by Vikunja's editor (from its source, v2.8.0) as `<img data-src="…/tasks/{id}/attachments/{id}" src="#" id="tiptap-image-…">`: the address is in `data-src`.
- Comments can be long and contain lists (e.g. comments from `bot-claude`).

## Priority

An integer. The schema documents no range; the values observed are 0–3. The spec's mapping is 0 Unset, 1 Low, 2 Medium, 3 High, 4 Urgent, 5 DO NOW.

## History

There is no task-history or activity endpoint, and no schema for one. Only `created`, `updated` and `done_at` are stored.

## Auth for the app

- `POST /login` with `{"username", "password", "totp_passcode"?, "long_token"?}` returns a short-lived JWT. A long-lived refresh token is set as an HttpOnly cookie scoped to the refresh endpoint.
- `POST /user/token/refresh` exchanges that cookie for a new JWT and rotates the refresh token.
- The cookie follows Vikunja's `service.publicurl`, not the request (read in the 2.8 source): `https` there makes it `Secure`, and a path there is put before the cookie's path.
- Bot users (`/user/bots`, usernames start with `bot-`) can own API tokens.

## API token permissions

`GET /routes` lists the permissions a token can be scoped to, grouped by resource. The ones the app would need:

| Group | Permissions |
| --- | --- |
| `projects` | `read_all`, `read_one`, `views_buckets`, `views_buckets_tasks`, `views_buckets_tasks_update`, `update` (only if moving a task between projects needs it; check) |
| `projects_views` | `read_all`, `read_one` |
| `projects_views_tasks` | `read_all` |
| `tasks` | `read_all`, `read_one`, `create`, `update` |
| `tasks_comments` | `read_all`, `read_one`, `create`, `update` |
| `labels` | `read_all`, `read_one`, `create` |
| `tasks_labels` | `create`, `delete` (taking a label off a task) |
| `tasks_relations` | `create` (later, for relating cards) |
