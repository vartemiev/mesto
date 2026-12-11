## Protection by level

| What needs to be restricted | Where it should be enforced |
|---|---|
| "This path or prefix is forbidden" | Permissions: `deny` rule |
| "Restrict a Bash command's access to files and the network" | Sandbox |
| "Define which actions a cloud account or a DB account is allowed to perform" | Provider side: IAM, RBAC, DB privileges |
| "Nobody can push directly to `main` or rewrite shared history" | Server-side Git branch protection |
| "Check the meaning of a command, its content or output, or persist state between calls" | Hook |

## Branch protection (provider layer)

Rules I would set on the remote:

- No pushing to `main`
- Require a PR with at least one review.
- Block force-push.
- Block branch deletion.

All these operations are crucial and provider layer is most optimal way to prevent such operations, because Claude can be restricted on it's level, but user can do these operations without using Claude

## Permissions level

```
  "permissions": {
    "allow": [
      "Bash(git status)",
      "Bash(git diff:*)",
      "Bash(git log:*)"
    ],
    "ask": [
      "Bash(git commit:*)",
      "Bash(git push:*)"
    ],
    "deny": [
      "Bash(git push --force:*)",
      "Bash(git reset --hard:*)",
      "Bash(git clean:*)"
    ]
  }
```

Such permissions config can miss dangerous patterns like `git push -f`

## Hook

```
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/guard-git.sh"
          }
        ]
      }
    ]
```
