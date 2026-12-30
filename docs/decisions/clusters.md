# Clusters

The cluster tree, switching between contexts, and what a rename is.

### Renaming a cluster is a settings alias, not a kubeconfig edit

`ClusterAPI.Rename(id, name)` stores `clusterNames[context] = name` in `settings.json`, and
`kubeconfig.Loader.Clusters()` lays that over the context name when it builds each
`Cluster`. Rewriting the context name inside the kubeconfig file was the obvious
alternative and is wrong: `Cluster.ID` (the context name, or `context (file)` when another
file has it; see `kubeconfig.md`) is the identity every tab, subscription
and informer is keyed by, other tools read the same files, and a file Nens merely points at
is not ours to rewrite. An empty name drops the alias, so the context name comes back.

`Connection` gained a mutex for this. `Registry.List()` answers from `conn.Meta()` for a
connected cluster, so the rename has to land on the connection's own copy — which the Wails
goroutine reads while the rename writes it — and it must not disturb the live phase and
version there.

### The icon rail became one tree: clusters are the top level of the nav

`ClusterRail` was 56px of two-letter avatars, so telling `fim-dev` from `fim-prod` meant
hovering each one and reading a tooltip — the app's primary navigation was hover-only. The
sidebar is now a single tree in the shape Lens uses: every context is a row with its display
name, and the active one unfolds into the resource sections beneath it.

A header dropdown was the intermediate version and is worse: the cluster list and the resource
tree are the same act of navigation ("which cluster's pods"), and splitting them means the
list you switch in is invisible while you are looking at what you switched to.

`app/layout/Sidebar.tsx` stays composition — it maps clusters to
`features/clusters/ClusterNode.tsx` and passes `features/navigation/NavTree.tsx` as each
node's children, so the cluster feature never imports the nav model and vice versa.

### The open cluster *is* the active cluster

There is no `expandedClusterId`. A node renders its children when `cluster.id === activeId`,
so clicking a row is one action — connect, switch, unfold — and the previous cluster's tree
folds by itself. A second state would have to be kept in sync with every other path that
changes the active cluster (the command palette, `cluster:changed` events) and would let the
user expand cluster A while browsing cluster B's pods.

`nav.store` adds only `collapsedCluster: string | null` — the one cluster the user folded by
hand. Activating another cluster leaves that id behind, so the new tree is open without
anything having to clear the flag.

### Per-cluster actions float over the row, they are not a menu

`ClusterMenu` (right-click on an avatar → settings / connect / disconnect / copy context) is
gone: a `DropdownMenu` nested inside a `DropdownMenu.Item` is not workable, because the inner
content portals to `body`, the outer content reads that as an interaction outside itself and
closes, which unmounts the inner one.

So Disconnect, Reload API resources and Cluster settings are icon buttons absolutely
positioned over the row's right edge, revealed on `group-hover`/`focus-within`. In the flex
flow they would shorten every cluster name to reserve space for a control that is usually
invisible; `hidden` instead of `opacity-0` would drop them out of the tab order. They are
siblings of the row button rather than children because a button cannot nest a button — which
is also what keeps the row itself keyboard-activatable. "Copy context name" moved into the
settings dialog, where every detail value is now a copy button.

`CommandPalette` gained a Clusters group so Ctrl+K — already the "jump to anything" surface —
switches clusters too.

### The link action flips by phase, because the row click cannot reconnect

Disconnecting the *active* cluster left no way back: clicking its row toggles the fold, and
only a non-active row runs `activate`. So the first action is one slot whose icon, label and
handler come from the phase — Disconnect / Cancel connecting / Connect / Retry connection.

`cluster.store` split `connect` out of `activate`, which is now "select, then connect". The
button calls `connect`, so bringing a background cluster up does not steal the tree from the
one being browsed.

Both actions carry a real `Tooltip` rather than a native `title`: the buttons only appear on
hover, and waiting out the browser's own ~1s title delay after already hovering to reveal them
is long enough that the icons read as unlabelled.

### Fixture mode has to fake `connect`, not just `disconnect`

`disconnect` patches the phase whether or not the bridge is there, so in the browser preview a
cluster could be taken down and never brought back — the new Connect button would have been
dead exactly where the UI is meant to be exercised. `connect` now mirrors it and restores the
phase plus the version from `FIXTURE_CLUSTERS`.

The row shows a version only while `phase === 'connected'`. That is what lets fixtures carry a
version for every context without a disconnected row advertising one, and it is also true of
live clusters: the version came from a connection that is now gone.

### Filtering the nav tree force-expands its sections

`NavTree` filters the sections by label, but a section's open state came only from
`nav.store`, so typing `secret` matched Secrets and then rendered a collapsed `Config` header
with nothing under it. `Section` takes `forceOpen` while a query is active and leaves the
stored expansion untouched, so clearing the filter restores what the user had open.

A section whose *own* label matches keeps all of its children, which is what makes typing an
API group (`cert-manager.io`) list its kinds.

### Credential plugins: PATH, the terminal that isn't there, and what the error says

A kubeconfig that signs in through an `exec` credential plugin — `aws`, `gcloud`,
`gke-gcloud-auth-plugin`, `az`, `kubelogin` — fails in a windowed app for reasons that never appear
when the same kubeconfig is used from a shell. Three of them, each fixed separately:

**The plugin is not on PATH.** A process launched from Finder or a Start-menu tile inherits a PATH
that predates the user's shell profile; on macOS that is `/usr/bin:/bin:/usr/sbin:/sbin`. Every one of
those plugins lives somewhere else. `internal/shellenv` reads the login shell's PATH once at startup
and merges the entries this process does not already have. The merge is additive and appends — a
binary that already resolved keeps resolving to the same file, so widening the PATH cannot change
which `kubectl`-adjacent tool wins. Windows is skipped: PATH there comes from the registry for every
process.

**`interactiveMode: Always`.** client-go reads that as "give this plugin a terminal", finds stdin is
not one, and refuses *before running anything*. But the plugins that ask for it — kubelogin above all
— do not want the terminal; they open a browser and block on the redirect. The mode exists to stop a
plugin prompting into nowhere, and `IfAvailable` keeps that: client-go still withholds stdin. So
`Loader.RESTConfig` downgrades `Always` to `IfAvailable`, which turns a refusal into an attempt. A
plugin that truly needs to read from a terminal now fails when it tries instead of before it starts,
and that failure is legible.

**The wording.** client-go describes the mechanism — "executable aws not found" is accurate and tells
nobody that the app cannot see their shell's PATH. `cluster.Explain` maps the handful of causes that
actually occur onto a sentence with an action in it, and passes anything it does not recognise through
untouched rather than guessing. The original error still goes to `nens.log`; only the sidebar gets the
rewrite.

`Dial` also bounds the first request at a minute. A plugin runs inside the round trip and can wait
forever — an abandoned browser login is a connection that never resolves — and that timeout is on a
copy of the config, never the one the informers watch with, because a watch is supposed to stay open.

### Opening a view connects; selecting a cluster does not

`activate` used to connect, so picking a cluster in the sidebar opened a session against it. That is
the wrong trigger twice over: expanding a node to read the names in its tree is not a request to talk
to production, and the user who *did* want data still had to press Connect first if the cluster had
been disconnected.

The two are now separate. `activate` only moves the selection. `ensure` connects the active cluster if
it is not already connected or on its way, and it is called from the places where a person asks to
*see* something — pressing a leaf in the sidebar, or picking one in the command palette. Opening a
view is the same intent as pressing Connect, so pressing both is friction with nothing behind it.

`ensure` retries a failed cluster, because asking for the view again is what someone does instead of
finding the Retry button. It does not retry on its own: nothing calls it from an effect, only from a
press, so a cluster that cannot connect is attempted once per attempt the user makes.

What this deliberately does not do is connect on startup. The last cluster is still selected and never
dialled — `load` has always worked that way — and the tabs reopened alongside it stay empty until
something is pressed. An app that reaches for every remembered cluster the moment it launches is an
app that logs into production because it was left open.

The cost: switching to a different cluster while a tab is open leaves that tab empty until a leaf is
pressed. That follows from the rule above rather than being an oversight, and the fix if it grates is
to have `activate` call `ensure` when a tab is already open — which is a different rule, not a bug fix.

### The hotbar is back, and it is not the rail that was removed

The icon rail went because its tiles were the only way to tell clusters apart, and two-letter
avatars cannot do that alone. The hotbar (`features/hotbar`) brings back a Lens-style strip at the
window's left edge without reintroducing that failure, because it is an addition to the tree rather
than a replacement for it:

- **The tree stays the place to read names.** The hotbar is for the handful of clusters someone flips
  between; the full list, with full names, is still beside it.
- **Letters are first word + last word**, not the first two words: `fim-dev` and `fim-prod` read
  `FD`/`FP`, where the old rail drew `FI` twice. An EKS ARN drops everything up to `cluster/`, so a
  context named by its ARN reads from the cluster's own name instead of `AE`.
- **Color is a second signal**, chosen per cluster from the right-click menu and otherwise derived
  from a hash of the id, so it is stable without being stored. Red is never picked automatically: a
  red tile should mean the user marked it, usually production.
- **The tooltip is a card**, not a name: display name, context (when renamed), server, phase and the
  shortcut — the details a switch is checked against.

Clicking a tile, or Ctrl/⌘+1…9, is `activate` **plus** `ensure`. The tree only selects, because
reading a name there must not open a session against production; the hotbar is used with tabs
already open, which become that cluster's views the moment it switches, so leaving it disconnected
would only put a Connect button between the user and what they asked to see.

`pinned` is `null` until the user first arranges the bar, and `null` means every cluster: an empty
strip on first launch explains nothing. The first pin, unpin or drag materializes the list from the
clusters on screen. A pin whose context has disappeared is skipped, not deleted, so a kubeconfig
that comes back brings its tile back. Order and colors are frontend preferences, so they live in
`localStorage` under `nens:hotbar`, beside the theme and panel sizes.

`ContextMenu` gained `checked` and `icon` for the color choice. Rows reserve the tick column only
when some row in that menu can be ticked, so the tab bar's menu looks exactly as it did.

`PHASE` moved to `features/clusters/cluster.phase.ts` so the tree row and the hotbar tile cannot
disagree about what a phase looks like.

### The cluster is named wherever an action lands

The top bar said only "Pods", and a dock tab only its pod, while a shell outlives the cluster
switch above it: typing into yesterday's prod shell while reading dev was one click away. So
the top bar leads with the cluster and its color, every dock tab carries the cluster's tile
and name, and a strip appears over the panel when its cluster is not the one being viewed.

Production is read from the display name (`cluster.model.ts`: `prod`, `prd`, `production` as a
word) and is always red there, whatever color the tile has. It is a heuristic, and renaming the
cluster is the way to correct it in either direction. `nonprod` is one word and does not match;
`non-prod` does, which errs on the loud side.
