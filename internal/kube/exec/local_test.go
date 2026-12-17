package exec

import (
	"context"
	"encoding/base64"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	"nens-k8s/internal/domain"
)

// exporter writes a marker instead of a real kubeconfig, so a test can see
// which context the shell was handed.
type exporter struct{}

func (exporter) ExportContext(contextName string, path string) error {
	return os.WriteFile(path, []byte("current-context: "+contextName+"\n"), 0o600)
}

func newTestLocal(t *testing.T) (*Local, *recorder) {
	t.Helper()
	if _, err := exec.LookPath("sh"); err != nil {
		t.Skip("no sh on this machine")
	}

	bus := &recorder{chunks: make(chan domain.ExecChunk, 256)}
	local := NewLocal(exporter{}, bus)
	dir := t.TempDir()
	local.tempDir = func() string { return dir }
	return local, bus
}

// until reads chunks until the output contains want, and returns everything read.
func until(t *testing.T, bus *recorder, want string) (string, bool) {
	t.Helper()

	var output strings.Builder
	deadline := time.After(5 * time.Second)
	for {
		select {
		case chunk := <-bus.chunks:
			data, _ := base64.StdEncoding.DecodeString(chunk.Data)
			output.Write(data)
			if strings.Contains(output.String(), want) {
				return output.String(), chunk.Done
			}
			if chunk.Done {
				t.Fatalf("session ended before %q appeared:\n%s", want, output.String())
			}
		case <-deadline:
			t.Fatalf("timed out waiting for %q:\n%s", want, output.String())
		}
	}
}

func TestLocalShellSeesTheClusterKubeconfig(t *testing.T) {
	local, bus := newTestLocal(t)

	opts := domain.ExecOptions{Command: []string{"sh"}, TTY: true, Cols: 80, Rows: 24}
	if err := local.Start(context.Background(), "t1", "prod", opts); err != nil {
		t.Fatal(err)
	}

	if err := local.Send("t1", "cat \"$KUBECONFIG\"; echo \"cluster=$NENS_CLUSTER\"\r"); err != nil {
		t.Fatal(err)
	}
	output, _ := until(t, bus, "cluster=prod")
	if !strings.Contains(output, "current-context: prod") {
		t.Errorf("the shell's KUBECONFIG did not name the cluster:\n%s", output)
	}

	if err := local.Resize("t1", 120, 40); err != nil {
		t.Errorf("resize: %v", err)
	}

	if err := local.Send("t1", "exit\r"); err != nil {
		t.Fatal(err)
	}
	for chunk := bus.next(t); !chunk.Done; chunk = bus.next(t) {
	}

	entries, _ := os.ReadDir(local.tempDir())
	if len(entries) != 0 {
		t.Errorf("the kubeconfig outlived the shell: %v", entries)
	}
	if err := local.Send("t1", "ls\r"); err == nil {
		t.Error("an ended shell still accepted input")
	}
}

func TestLocalShellStopKillsTheShell(t *testing.T) {
	local, bus := newTestLocal(t)

	opts := domain.ExecOptions{Command: []string{"sh"}, TTY: true, Cols: 80, Rows: 24}
	if err := local.Start(context.Background(), "t2", "dev", opts); err != nil {
		t.Fatal(err)
	}
	if err := local.Stop("t2"); err != nil {
		t.Fatal(err)
	}

	chunk := bus.next(t)
	for !chunk.Done {
		chunk = bus.next(t)
	}
	if chunk.Error != "" {
		t.Errorf("stopping reported a failure: %s", chunk.Error)
	}
}

func TestLocalShellRefusesAContextItCannotExport(t *testing.T) {
	local, _ := newTestLocal(t)
	local.kubeconfigs = failing{}

	err := local.Start(context.Background(), "t3", "gone", domain.ExecOptions{Command: []string{"sh"}})
	if err == nil {
		t.Fatal("started a shell without a kubeconfig")
	}
	if entries, _ := os.ReadDir(local.tempDir()); len(entries) != 0 {
		t.Errorf("a failed start left files behind: %v", entries)
	}
}

type failing struct{}

func (failing) ExportContext(string, string) error { return os.ErrNotExist }
