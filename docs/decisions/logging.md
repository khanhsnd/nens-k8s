# Logging

What lands in `nens.log`, who writes it, and what deliberately does not.

### One `slog.Default`, no port

Every other infrastructure concern in this app is a `domain` port with an adapter behind it, and
logging is deliberately not. `log/slog` is the standard library's own global sink, so an adapter
would only be a second name for `slog.Default()` — and every package that logs would have to be
handed a logger to keep the indirection honest. `internal/logging` therefore configures the global
handler and nothing else; packages call `slog` directly. The one exception is `resource.watch`,
which is handed a `*slog.Logger` already carrying its cluster, resource and namespace, because a
watch error is meaningless without knowing which watch raised it.

`internal/domain` still logs nothing: it holds entities and ports, and neither has behaviour to
report.

### The log lives beside settings.json, and rolls at 4 MiB

`config.Dir()` became a package function so the settings file and the log file resolve the same
`%AppData%/Nens` exactly once. The settings dialog's **Open folder** button already leads there, so
"send me your log" needs no extra UI.

The size is checked on **every write**, not at startup: a session that tails a busy cluster all day
is precisely the one that would fill a disk, and a check only at launch would never fire for it. One
previous file is kept (`nens.log.1`), so the ceiling is 8 MiB. When the rename fails — an antivirus
holding the file is the usual reason — the writer reopens and keeps appending rather than dropping
the line; an oversized log beats a missing one.

A directory that cannot be written is not fatal either: the handler keeps stderr, says so once, and
the app runs. `wails dev` prints to stderr as well, so every line goes to both — through `fanout`,
not `io.MultiWriter` (see *A dead console starved the log* below).

### The webview logs into the same file

Wails takes a `logger.Logger`, and everything the frontend sends through the runtime's `Log*` calls
passes through it. `logging.Wails()` bridges that into slog with `source=webview`, so a crash in the
UI and the informer error that caused it are one file apart, not two.

Wails filters by its own level before ours, so it is handed the widest level slog will still print:
`INFO` normally, `DEBUG` when `NENS_LOG_LEVEL=debug`. Passing `DEBUG` unconditionally would drown the
file in `wails dev`'s per-asset-request lines.

The frontend's side of that bridge is `shared/lib/report.ts`: an `ErrorBoundary` around the app, plus
`window` `error` and `unhandledrejection` handlers. A module-scope throw never reaches a React
boundary — that is exactly what the window handler covers — and the boundary exists for the other
half: a render crash blanks the window, and a blank window is unreportable. In the browser preview
`LogError` throws because there is no bridge, so the report falls back to the console.

### What is logged is what a user report needs

Lifecycle (start/stop, connect/disconnect with the server version and how long the dial took),
informers starting and stopping, sessions (logs, exec, forwards) opening and failing, and every
**write**: apply, delete, scale, helm rollback and uninstall each leave one line naming the cluster,
namespace and object. That last group is an audit trail — "what did this app change in my cluster"
is the question a Kubernetes client has to be able to answer.

Deliberately absent: anything per resource event. An informer resync of 5k pods is one coalesced
frontend batch, and it must not become 5k log lines. The same reasoning puts the metrics poll at
`DEBUG`: it runs every 30s and its usual failure — no metrics-server — is an answer, not an error.

Nothing logs an object's contents, a token, or a kubeconfig's credentials: the paths and names are
what identify a problem, and the values are what would make the file unsafe to send.

### A freeze and a crash leave a file each

A Windows report of *"the window opens and spins forever"* could not be answered from `nens.log`:
the last line was `nens starting`, whether the hang was in WebView2, in the page or later. Three
things close that gap, all in `internal/health`.

**Stages.** The log marks each step of a launch: `nens starting` (now with the Windows build and the
WebView2 runtime version — `not installed` is a complete diagnosis), `window and webview created`
(Wails' `OnStartup`, which on Windows runs after both exist), `page loaded` (`OnDomReady`), and
`frontend running` (the first heartbeat, sent from a React effect, so it means the UI rendered).
The last line present is where it stopped.

**A watchdog, fed by the page.** The frontend calls `HealthAPI.Beat` every 5s. When no beat has come
60s after launch, or for 2 minutes after one has, `health.Watchdog` writes every goroutine's stack
to `nens-hang.txt` and logs `the window stopped responding`. The heartbeat travels through the
webview and the window's message loop, so a stuck page and a stuck UI thread both stop it — and the
dump tells them apart: a blocked Windows call shows on the main goroutine, while Go stacks that are
all idle put the hang in the page. Bound calls run on their own goroutines, so a slow binding
cannot be what froze the window; one would show up in the dump all the same.

The 2-minute limit is set by Chromium, not by impatience: it throttles a hidden page's timers to
once a minute, and a minimized window must not read as a hang. A machine that slept is not a hang
either — a check that arrives long after it was scheduled moves every deadline forward by the gap.
One stall writes one dump; a beat re-arms it and logs `the window is responding again`. The file
is overwritten, because the newest stall is the one being asked about and the log keeps the time of
every earlier one.

`domain.Liveness` is the port, though logging itself has none: the watchdog is something the
frontend *calls*, and every binding reaches its adapter through a port.

**Crash output.** A windowed process has no console, so an unrecovered panic or a fatal runtime
error printed its trace to nowhere and the app simply disappeared. `debug.SetCrashOutput` sends it
to `nens-crash.txt`, appended so an earlier crash survives the relaunch. It is set before anything
else in `main`, ahead of even the first log line.

`NENS_DISABLE_GPU=1` starts WebView2 without hardware acceleration — a driver that hangs it
produces exactly this symptom, and an environment variable is a switch a user can flip without a
new build. `nens starting` records whether it was on.

### A dead console starved the log

The handler used to write through `io.MultiWriter(os.Stderr, file)`, and every Windows release build
logged nothing: users who hit a freeze sent a `nens.log` of 0 bytes. A release exe is a GUI-subsystem
program with no console, so each write to `os.Stderr` fails with *the handle is invalid* — and
`io.MultiWriter` stops at the first writer that errors, so the file, second in the list, never saw a
line. It only ever worked under `wails dev`, which has a terminal, and that is where it was tested.

`fanout` writes the file first, carries on past a sink that fails, and reports success when any sink
took the line. `TestADeadConsoleDoesNotStarveTheFile` closes the console before logging, and fails
against the old `MultiWriter`. The lesson outlasts the bug: on Windows, a log that is not written to a
file the app opened itself has not been written.

### WebView2's own log is opt-in

`NENS_WEBVIEW_LOG=1` starts WebView2 with `--enable-logging --v=1 --log-file=<dir>\webview2.log`,
for what `nens.log` cannot see — a GPU process that died, a renderer an antivirus blocked. It is
off by default because Chromium at `--v=1` is verbose, and nobody needs it until something is
already wrong.

Wails has no option for arbitrary browser arguments, so this goes through the runtime's
`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` variable, set before `wails.Run`. That variable **replaces**
the arguments Wails passes instead of adding to them, so `health.browserArgs` restates the ones
Wails would have sent — `--disable-gpu` under `NENS_DISABLE_GPU`, and
`--disable-features=msSmartScreenProtection` — and keeps anything the user had already set. A Wails
upgrade that starts passing a new argument has to be mirrored there.
