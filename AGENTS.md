# Agent rules for Indent

Follow these rules so every change is verified, running live in the installed desktop app, and fast to review.

## Verify before deploying

Run the checks that cover your changes before rebuilding:

- Frontend (`src/`): `pnpm typecheck` and `pnpm test`
- Rust host (`src-tauri/`): `cargo test --manifest-path src-tauri/Cargo.toml`

Notes for this checkout:

- `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm tauri build --no-bundle` work directly from paths containing `#`.
- `pnpm tauri dev` needs a checkout path or junction without `#`.
- Keep explicit file extensions on relative TypeScript imports loaded by Vitest.

## Always rebuild and restart the installed app

After any change that affects the compiled app (`src/`, `src-tauri/`, `package.json`, `vite.config.ts`, `index.html`), rebuild the release binary, install it to the fixed Windows path, and restart Indent before finishing.

Skip rebuild and restart only for docs, rules, or test-only changes, and state that you skipped it.

Run this PowerShell sequence after checks pass:

```powershell
pnpm tauri build --no-bundle
if ($LASTEXITCODE -ne 0) { throw "Release build failed" }
Get-Process -Name indent -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 300
$installDir = Join-Path $env:LOCALAPPDATA "Programs\Indent"
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Copy-Item "src-tauri\target\release\indent.exe" (Join-Path $installDir "indent.exe") -Force
Start-Process (Join-Path $installDir "indent.exe")
```

After starting Indent, verify `Get-Process -Name indent | Select-Object Id, Path, StartTime` shows the new process running from `%LOCALAPPDATA%\Programs\Indent\indent.exe`.

Leave Indent running when you finish. Right before handback, run the same `Get-Process` check. If Indent isn't running, relaunch it from `%LOCALAPPDATA%\Programs\Indent\indent.exe` and say in the summary that it had exited. If it exits again, report that instead of relaunching it silently.

If tests or the release build fail, do not stop or overwrite the installed binary. Leave the last working app running and report the failure.

## Autostart

Do not launch `src-tauri\target\release\indent.exe`, `src-tauri\target\debug\indent.exe`, or a git worktree binary directly as the restarted app.

Indent registers login startup through `tauri-plugin-autostart` (`src-tauri/src/startup.rs`). On every launch, `startup::apply` writes the running executable's path with `--autostart` to `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\Indent` whenever **Launch at startup** is `on` or `minimized`. Launching from a build directory or temporary worktree redirects autostart to that path.

Updating `%LOCALAPPDATA%\Programs\Indent\indent.exe` in place and launching from there keeps autostart on the latest version automatically:

- With the built-in **Launch at startup** setting (`on` or `minimized`), `startup::apply` keeps `HKCU\...\Run\Indent` pointed at `%LOCALAPPDATA%\Programs\Indent\indent.exe --autostart`.
- Any existing `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Indent.lnk` shortcut targeting that same path also runs the latest binary.

Do not edit `state.json`, registry `Run` keys, or Startup folder shortcuts unless the user asks for it.

## Review-ready handoff

End every task with a short, scannable summary in this order:

1. **What changed.** 1 to 5 bullets focused on user-visible behavior, not step-by-step narration.
2. **How to verify live.** 1 to 3 concrete actions to test in the restarted Indent window.
3. **Checks and live status.** Pass/fail for `typecheck`, `pnpm test`, `cargo test`, and whether `%LOCALAPPDATA%\Programs\Indent\indent.exe` was rebuilt and restarted (or skipped and why).
4. **Files touched.** Compact list of changed files with a short phrase for each.
5. **Caveats or follow-ups.** Any settings migrations, OS cleanup, or edge cases to note.

Keep diffs scoped to the request. Do not mix unrelated refactors or formatting churn into the change.
