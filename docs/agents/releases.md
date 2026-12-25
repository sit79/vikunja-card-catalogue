# Releases

How to make a release of the catalogue. What a version is and what its numbers mean is decided in `docs/decisions.md`, "Versions and releases"; read that section first.

**Only when the user asks for one.** Merging a pull request is no reason to release, and nothing is tagged before the user has agreed to the number.

Run each `gh` command as a command of its own, as `docs/agents/issue-tracker.md` says.

## 1. See what was merged

```sh
git switch main
git pull --ff-only --tags
scripts/version-from-git.sh
git log <last tag>..HEAD --oneline
```

The script says the last version and the commits since: `v1.2.3-4-gabc1234` is four commits past `v1.2.3`. **If it says only a hash, there is no version yet:** the number is `v1.0.0` (see the decisions), and step 2 is only the preview of the notes and the OK.

Each line of the log is a merged pull request; read the ones whose title doesn't say what changes for the user. If nothing was merged since the last tag, say so and stop.

Check that CI passed on this commit: `gh run list --branch main --commit <full hash of HEAD>`. If it isn't finished, wait as in "Wait for CI" in `docs/agents/issue-tracker.md`; if it failed, tell the user instead of releasing.

## 2. Propose a number

The decisions say what the numbers mean. Take the highest one that any merged pull request asks for, and set the numbers after it to 0:

| Since the last tag | Number | After `v1.2.3` |
| --- | --- | --- |
| Whoever runs the app has to do something when updating | major | `v2.0.0` |
| There is something new to see or do | minor | `v1.3.0` |
| Only fixes | patch | `v1.2.4` |

If only documentation, tests or tooling changed, the app is the same: tell the user so before proposing a number.

The notes leave out pull requests with the label `internal` (`.github/release.yml`). Add it to any that change nothing for the user and don't have it yet: `gh pr edit <number> --add-label internal`.

GitHub can show the notes without creating anything:

```sh
gh api --method POST repos/{owner}/{repo}/releases/generate-notes -f tag_name=<new tag> -f target_commitish=<full hash of HEAD> --jq .body
```

Tell the user the number and the reason for it, the commit, and what the notes will say. For a major number, also say what has to be done when updating. Then **wait for the OK**.

## 3. Create the tag and the release

After the OK, in one command:

```sh
gh release create <new tag> --target <full hash of HEAD> --title <new tag> --generate-notes
```

It creates the tag on that commit together with the release. The tag is `v` and three numbers, nothing else; the build ignores any other. For a major number, add `--notes "<what to do when updating>"`, which goes above the generated notes.

Don't create the tag with `git tag`, and don't change `package.json`: the tag is the only place the version is kept.

## 4. Check it

```sh
git fetch --tags
scripts/version-from-git.sh
```

says `<new tag>-0-g<short hash>`. Give the user the link to the release and the update commands from the README ("Updating"). The running catalogue shows the version only after it has been built again; then the login card says the new version with the short hash of the tagged commit.
