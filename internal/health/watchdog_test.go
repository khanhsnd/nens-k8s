package health

import (
	"os"
	"strings"
	"testing"
	"time"
)

type fakeClock struct{ now time.Time }

func (c *fakeClock) read() time.Time          { return c.now }
func (c *fakeClock) advance(by time.Duration) { c.now = c.now.Add(by) }

func newTestWatchdog(t *testing.T) (*Watchdog, *fakeClock, *[]string) {
	t.Helper()
	clock := &fakeClock{now: time.Date(2026, 1, 1, 9, 0, 0, 0, time.UTC)}
	dumps := []string{}
	w := NewWatchdog(t.TempDir())
	w.clock = clock.read
	w.started, w.lastCheck = clock.now, clock.now
	w.dump = func(_ string, reason string) error {
		dumps = append(dumps, reason)
		return nil
	}
	return w, clock, &dumps
}

// tick advances the clock in check-sized steps, the way Run would.
func tick(w *Watchdog, clock *fakeClock, total time.Duration) {
	for elapsed := time.Duration(0); elapsed < total; elapsed += checkEvery {
		clock.advance(checkEvery)
		w.check()
	}
}

func TestAPageThatNeverStartsIsDumpedOnce(t *testing.T) {
	w, clock, dumps := newTestWatchdog(t)

	tick(w, clock, startupLimit-checkEvery)
	if len(*dumps) != 0 {
		t.Fatalf("dumped before the startup limit: %v", *dumps)
	}

	tick(w, clock, 2*checkEvery)
	tick(w, clock, 10*time.Minute)
	if len(*dumps) != 1 {
		t.Fatalf("dumps = %v, want exactly one for one stall", *dumps)
	}
}

func TestARunningPageIsNotAHang(t *testing.T) {
	w, clock, dumps := newTestWatchdog(t)

	for range 100 {
		tick(w, clock, 30*time.Second)
		w.Beat()
	}
	if len(*dumps) != 0 {
		t.Errorf("a page beating every 30s was reported: %v", *dumps)
	}
}

func TestSilenceAfterStartingIsDumpedAndARecoveryRearms(t *testing.T) {
	w, clock, dumps := newTestWatchdog(t)
	w.Beat()

	tick(w, clock, stallLimit+checkEvery)
	if len(*dumps) != 1 {
		t.Fatalf("dumps = %v, want one after %s of silence", *dumps, stallLimit)
	}

	w.Beat()
	tick(w, clock, stallLimit+checkEvery)
	if len(*dumps) != 2 {
		t.Errorf("dumps = %v, want a second stall reported after a recovery", *dumps)
	}
}

func TestASleepingMachineIsNotAHang(t *testing.T) {
	w, clock, dumps := newTestWatchdog(t)
	w.Beat()

	clock.advance(8 * time.Hour) // one check, a night later
	w.check()
	if len(*dumps) != 0 {
		t.Errorf("waking from sleep was reported as a hang: %v", *dumps)
	}
}

func TestWriteStacksNamesTheReason(t *testing.T) {
	path := t.TempDir() + "/" + DumpName
	if err := writeStacks(path, "no heartbeat"); err != nil {
		t.Fatal(err)
	}
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"no heartbeat", "goroutine ", "TestWriteStacksNamesTheReason"} {
		if !strings.Contains(string(body), want) {
			t.Errorf("dump is missing %q", want)
		}
	}
}
