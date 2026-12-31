package update

import (
	"archive/zip"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func swap(t *testing.T, name string, start func(string) error) (target string, err error) {
	t.Helper()

	dir := t.TempDir()
	target = filepath.Join(dir, "my-nens.exe")
	if err := os.WriteFile(target, []byte("old"), 0o755); err != nil {
		t.Fatal(err)
	}
	archive := filepath.Join(dir, "release.zip")
	file, err := os.Create(archive)
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(file)
	entry, err := writer.Create(name)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = entry.Write([]byte("new"))
	if err := errors.Join(writer.Close(), file.Close()); err != nil {
		t.Fatal(err)
	}

	return target, portableExe{
		executable: func() (string, error) { return target, nil },
		start:      start,
	}.apply(archive)
}

func content(t *testing.T, path string) string {
	t.Helper()

	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestAPortableUpdateTakesTheRunningExesName(t *testing.T) {
	var started string
	target, err := swap(t, "nens.exe", func(path string) error { started = path; return nil })
	if err != nil {
		t.Fatal(err)
	}

	if started != target || content(t, target) != "new" || content(t, target+stale) != "old" {
		t.Errorf("started %q, exe = %q", started, content(t, target))
	}
}

func TestAFailedPortableUpdateLeavesTheOldExe(t *testing.T) {
	tests := map[string]func() (string, error){
		"new exe does not start": func() (string, error) {
			return swap(t, "nens.exe", func(string) error { return errors.New("blocked") })
		},
		"archive without the exe": func() (string, error) {
			return swap(t, "readme.txt", func(string) error { return nil })
		},
	}

	for name, run := range tests {
		t.Run(name, func(t *testing.T) {
			target, err := run()
			if err == nil {
				t.Fatal("want an error")
			}
			if got := content(t, target); got != "old" {
				t.Errorf("exe = %q, want the old one back", got)
			}
		})
	}
}
