package exec

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"sync"
	"time"

	"nens-k8s/internal/domain"

	"github.com/aymanbagabas/go-pty"
)

// drainGrace is how long the reader may keep copying after the shell exits.
// The PTY's slave end stays open in this process, so on Unix the reader never
// sees EOF on its own: it has to be cut off, and the grace is what lets the
// shell's last line reach the screen first.
const drainGrace = 150 * time.Millisecond

// spawner is the seam between Local and the operating system: the default
// starts a real process on a PTY.
type spawner func(ctx context.Context, shell []string, env []string, cols uint16, rows uint16) (process, error)

// process is a running shell on a terminal.
type process interface {
	io.ReadWriter
	Resize(cols uint16, rows uint16) error
	// Wait blocks until the shell exits.
	Wait() error
	// Close releases the terminal; it unblocks a pending Read.
	Close() error
}

// Local runs shells on this machine, each with its own single-context
// kubeconfig, and streams them over the same exec:data topic as a pod exec.
type Local struct {
	kubeconfigs domain.ContextExporter
	bus         domain.Publisher
	spawn       spawner
	tempDir     func() string

	mu       sync.Mutex
	sessions map[string]*localSession
}

type localSession struct {
	proc   process
	cancel context.CancelFunc
}

func NewLocal(kubeconfigs domain.ContextExporter, bus domain.Publisher) *Local {
	return &Local{
		kubeconfigs: kubeconfigs,
		bus:         bus,
		spawn:       spawnPTY,
		tempDir:     os.TempDir,
		sessions:    make(map[string]*localSession),
	}
}

func (l *Local) Start(ctx context.Context, token string, clusterID string, opts domain.ExecOptions) error {
	if token == "" {
		return errors.New("exec token is required")
	}
	if clusterID == "" {
		return errors.New("a cluster is required")
	}

	kubeconfig, err := l.writeKubeconfig(clusterID)
	if err != nil {
		return err
	}
	removeKubeconfig := func() { _ = os.Remove(kubeconfig) }

	shell := opts.Command
	if len(shell) == 0 {
		shell = defaultShell()
	}

	ctx, cancel := context.WithCancel(ctx)
	proc, err := l.spawn(ctx, shell, shellEnv(kubeconfig, clusterID), opts.Cols, opts.Rows)
	if err != nil {
		cancel()
		removeKubeconfig()
		return fmt.Errorf("start %s: %w", shell[0], err)
	}

	l.mu.Lock()
	if _, running := l.sessions[token]; running {
		l.mu.Unlock()
		cancel()
		_ = proc.Close()
		removeKubeconfig()
		return fmt.Errorf("exec session %q already exists", token)
	}
	l.sessions[token] = &localSession{proc: proc, cancel: cancel}
	l.mu.Unlock()

	slog.Info("local shell started", "token", token, "cluster", clusterID, "shell", shell)

	go l.run(token, proc, removeKubeconfig)
	return nil
}

func (l *Local) Send(token string, data string) error {
	current, ok := l.session(token)
	if !ok {
		return fmt.Errorf("local shell %q is not running", token)
	}

	_, err := current.proc.Write([]byte(data))
	return err
}

func (l *Local) Resize(token string, cols uint16, rows uint16) error {
	current, ok := l.session(token)
	if !ok {
		return fmt.Errorf("local shell %q is not running", token)
	}
	if cols == 0 || rows == 0 {
		return nil
	}
	return current.proc.Resize(cols, rows)
}

// Stop kills the shell; run notices the exit and does the rest of the teardown.
func (l *Local) Stop(token string) error {
	l.mu.Lock()
	current, ok := l.sessions[token]
	delete(l.sessions, token)
	l.mu.Unlock()

	if ok {
		current.cancel()
	}
	return nil
}

func (l *Local) run(token string, proc process, cleanup func()) {
	out := newSink(l.bus, token)

	copied := make(chan struct{})
	go func() {
		_, _ = io.Copy(out, proc)
		close(copied)
	}()

	err := proc.Wait()
	select {
	case <-copied:
	case <-time.After(drainGrace):
	}
	_ = proc.Close()
	<-copied
	cleanup()

	l.mu.Lock()
	if current, ok := l.sessions[token]; ok && current.proc == proc {
		delete(l.sessions, token)
		current.cancel()
	}
	l.mu.Unlock()

	// A shell's exit status is the last command's, not a failure of the session.
	slog.Debug("local shell ended", "token", token, "exit", err)
	out.close(nil)
}

func (l *Local) session(token string) (*localSession, bool) {
	l.mu.Lock()
	defer l.mu.Unlock()

	current, ok := l.sessions[token]
	return current, ok
}

func (l *Local) writeKubeconfig(contextName string) (string, error) {
	file, err := os.CreateTemp(l.tempDir(), "nens-kubeconfig-*.yaml")
	if err != nil {
		return "", err
	}
	path := file.Name()
	_ = file.Close()

	if err := l.kubeconfigs.ExportContext(contextName, path); err != nil {
		_ = os.Remove(path)
		return "", err
	}
	return path, nil
}

func shellEnv(kubeconfig string, clusterID string) []string {
	return append(os.Environ(),
		"KUBECONFIG="+kubeconfig,
		"NENS_CLUSTER="+clusterID,
		"TERM=xterm-256color",
		"COLORTERM=truecolor",
	)
}

// ptyProcess adapts go-pty, which owns ConPTY on Windows and a /dev/ptmx pair
// everywhere else, to process.
type ptyProcess struct {
	pty.Pty
	cmd *pty.Cmd
}

func (p *ptyProcess) Resize(cols uint16, rows uint16) error {
	return p.Pty.Resize(int(cols), int(rows))
}

func (p *ptyProcess) Wait() error { return p.cmd.Wait() }

func spawnPTY(ctx context.Context, shell []string, env []string, cols uint16, rows uint16) (process, error) {
	terminal, err := pty.New()
	if err != nil {
		return nil, err
	}
	if cols > 0 && rows > 0 {
		_ = terminal.Resize(int(cols), int(rows))
	}

	cmd := terminal.CommandContext(ctx, shell[0], shell[1:]...)
	cmd.Env = env
	if home, err := os.UserHomeDir(); err == nil {
		cmd.Dir = home
	}
	if err := cmd.Start(); err != nil {
		_ = terminal.Close()
		return nil, err
	}
	return &ptyProcess{Pty: terminal, cmd: cmd}, nil
}
