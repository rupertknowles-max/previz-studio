# PreViz Studio

## Completing changes

The user authorizes committing and pushing each completed change to this private GitHub repository without asking again. Follow this workflow unless the user explicitly requests otherwise.

1. Review the working tree and run checks relevant to the change. Rebuild the app with `npm run build` after frontend changes.
2. Stage only files belonging to the task. Leave unrelated edits, local settings, secrets and render outputs out of the commit.
3. Review the staged diff and commit with a descriptive message.
4. Push the current branch to `origin` (`rupertknowles-max/previz-studio`). The default branch is `main`. Never force-push or overwrite someone else's work.
5. Verify that the remote branch contains the commit. Report the commit and push status. If a check, commit or push fails, resolve it when safe and clearly report anything still blocked.

For discussion or inspection with no changes, skip the commit and push.
