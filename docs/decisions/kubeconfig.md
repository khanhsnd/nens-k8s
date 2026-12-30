# Kubeconfigs

Where the cluster list comes from, and what "add a kubeconfig" is allowed to touch.

### `internal/config` arrived early

Phase 9 owns settings persistence, but "add a kubeconfig" is pointless if it does not
survive a restart. `config.Store` is the seed of that package: JSON at
`os.UserConfigDir()/Nens/settings.json`, currently one key (`kubeconfigs`). It never
fails to construct — a missing user config dir is reported by `Dir()`/`Save` so the error
surfaces in the dialog instead of at startup.

### Every added file is a source of its own

The default files (`KUBECONFIG`, or `~/.kube/config`) are merged by clientcmd, as kubectl
does: one context there may name a user from another file on purpose. A file added in Nens
is **not** merged into them. It is read alone, and its contexts resolve only inside it.

It used to be one more `Precedence` entry, and that connected people to the wrong cluster.
Kubeconfigs from kubeadm all call their cluster `kubernetes` and their user
`kubernetes-admin`; the merge keeps the first of each, so `dev` from the second file dialled
the first file's server with the first file's credentials, silently. The cost of isolation is
that an added file can no longer borrow a cluster or user from another file; such a file
is refused when it is added, with the reason.

Sources are rebuilt on every call, so a file added in the UI shows on the next `Clusters()`.

- **A broken file costs only its own clusters.** It is skipped with a warning in the log and
  reported by `Files()`, which is what the sidebar notice and the sources dialog read. The
  merge failed as a whole, which emptied the list.
- **Two files with the same context name both show.** The later one is `context (file)`.
  The same context with the same cluster and user is a copy, and is listed once.
- **An id stays with the file that first had it** (`clusterSources` in the settings). Ids key
  aliases, pins and open tabs; without the claim, removing or reordering files would
  hand `prod`'s id, name and color to another cluster.
- `Registry.List` closes a connection whose id is no longer listed.

### Adding previews first, and the tick is per file

`Inspect` and `InspectContent` answer with what `Add` and `Import` would do: which contexts are
new, renamed, already known, or could not connect (a missing cluster or user, an unreadable
`ca.crt`), and change nothing. The choice is per file because a file is what Nens tracks: a
per-context tick would need a second list of exclusions to keep in step with a file other
tools edit.

### A failed list is not a missing bridge

`cluster.store.load` treated every failure as "no Wails here" and showed the fixtures, so a
broken kubeconfig produced made-up clusters. `shared/lib/bridge.ts` asks the page whether the
bridge exists; a backend that answers with an error shows the error and no clusters.

### Paste writes a file, it does not store the YAML

`Import` validates with `clientcmd.Load`, then writes to
`os.UserConfigDir()/Nens/kubeconfigs/<context-slug>.yaml` and tracks that path like any
other. One code path afterwards, and `exec` credential plugins keep working because they
are just fields in the file.

`Remove` deletes the file only when it sits inside that imported directory — a kubeconfig
the user merely pointed at is never touched, only unreferenced.

### A folder is the same `Add`, not a second entry point

`Add` stats the path: a file is validated and tracked as before, a directory is read one
level deep and every entry that `clientcmd` parses is tracked. So typing a folder path
into the dialog works too, and there is one code path to keep honest. Entries that do not
parse are skipped rather than failing the whole folder — a `~/.kube` holds caches,
certificates and notes next to the configs — but a folder with nothing usable is an error,
otherwise "added" would mean nothing happened. Recursion is deliberately not done: the
cache directories under `~/.kube` are exactly what a recursive walk would drag in.

`trackAll` writes the batch to settings once; `track` is now a one-element call into it,
so `Import` keeps its old behaviour.

### The native file dialog lives in `internal/app`

`KubeconfigAPI.Pick` calls `runtime.OpenFileDialog` and `PickFolder`
`runtime.OpenDirectoryDialog` — the native dialogs pick one or the other, never both,
which is why the UI has two browse buttons feeding one path field. `internal/app` is the Wails edge, so
the import belongs there; a webview `<input type="file">` cannot give an absolute path,
and reading the contents instead would turn "point at my kubeconfig" into a silent copy
that goes stale.
