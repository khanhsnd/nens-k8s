// Package health tells a hang and a crash apart from "it just doesn't open".
//
// A Wails window that freezes leaves nothing behind on its own: the Go side is
// idle and waiting, the webview is stuck, and the user sees a spinning cursor.
// The Watchdog hears a heartbeat from the frontend and, when the heartbeats stop,
// writes every goroutine's stack beside nens.log, so the report names where it
// stopped instead of only that it did.
package health

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime/pprof"
	"sync"
	"time"
)

const (
	// DumpName is the file a stall's goroutine stacks are written to.
	DumpName = "nens-hang.txt"

	// The page has this long to load and send its first beat.
	startupLimit = 60 * time.Second
	// A running page may go this long without a beat. Chromium throttles the
	// timers of a hidden page to once a minute, so a minimized window must not
	// read as a hang.
	stallLimit = 2 * time.Minute
	checkEvery = 5 * time.Second
)

// Watchdog is the domain.Liveness adapter.
type Watchdog struct {
	dir   string
	clock func() time.Time
	dump  func(path string, reason string) error

	mu        sync.Mutex
	started   time.Time
	last      time.Time // zero until the first beat
	lastCheck time.Time
	stalled   bool
}

func NewWatchdog(dir string) *Watchdog {
	// With no config directory the dump still needs a known home, not whatever
	// the working directory of a Start-menu launch happens to be.
	if dir == "" {
		dir = os.TempDir()
	}
	now := time.Now()
	return &Watchdog{
		dir:       dir,
		clock:     time.Now,
		dump:      writeStacks,
		started:   now,
		lastCheck: now,
	}
}

// Beat records that the frontend's page is still running.
func (w *Watchdog) Beat() {
	w.mu.Lock()
	defer w.mu.Unlock()

	now := w.clock()
	switch {
	case w.last.IsZero():
		slog.Info("frontend running", "after", now.Sub(w.started).Round(time.Millisecond))
	case w.stalled:
		slog.Warn("the window is responding again", "silent", now.Sub(w.last).Round(time.Second))
	}
	w.last = now
	w.stalled = false
}

// Run checks for a stall until ctx ends.
func (w *Watchdog) Run(ctx context.Context) {
	ticker := time.NewTicker(checkEvery)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			w.check()
		}
	}
}

func (w *Watchdog) check() {
	w.mu.Lock()
	defer w.mu.Unlock()

	now := w.clock()
	// A machine that slept did not hang: nothing ran on either side. A check that
	// arrives far later than scheduled moves every deadline forward by the gap.
	if gap := now.Sub(w.lastCheck); gap > 3*checkEvery {
		w.started = w.started.Add(gap)
		if !w.last.IsZero() {
			w.last = w.last.Add(gap)
		}
	}
	w.lastCheck = now

	if w.stalled {
		return
	}

	var reason string
	switch {
	case w.last.IsZero() && now.Sub(w.started) > startupLimit:
		reason = fmt.Sprintf("the page has not started %s after launch", now.Sub(w.started).Round(time.Second))
	case !w.last.IsZero() && now.Sub(w.last) > stallLimit:
		reason = fmt.Sprintf("no heartbeat from the page for %s", now.Sub(w.last).Round(time.Second))
	default:
		return
	}

	w.stalled = true
	path := filepath.Join(w.dir, DumpName)
	if err := w.dump(path, reason); err != nil {
		slog.Error("the window stopped responding", "reason", reason, "dump_error", err)
		return
	}
	slog.Error("the window stopped responding", "reason", reason, "stacks", path)
}

// writeStacks replaces the dump with this stall's: the newest one is the one
// being asked about, and the log keeps the time of every earlier one.
func writeStacks(path string, reason string) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()

	fmt.Fprintf(file, "Nens hang report, %s\n%s\n\n", time.Now().Format(time.RFC3339), reason)
	return pprof.Lookup("goroutine").WriteTo(file, 2)
}
