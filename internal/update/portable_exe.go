package update

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strings"
)

const (
	packagedExe = "nens.exe"
	stale       = ".old"
	incoming    = ".new"
)

var errManual = errors.New("this build is replaced from the release page")

// portableExe swaps the running exe for the one inside the release zip. Windows
// refuses to overwrite a running exe but allows renaming it, so the old one is
// moved aside, the new one takes its name, and CleanUp deletes the old one on the
// next start.
type portableExe struct {
	executable func() (string, error)
	start      func(path string) error
}

func newPortableExe() portableExe {
	return portableExe{
		executable: os.Executable,
		start:      func(path string) error { return exec.Command(path).Start() },
	}
}

func (portableExe) asset(version string) string {
	return "nens-" + version + "-windows-x64-portable.zip"
}

func (portableExe) automatic() bool { return true }

func (p portableExe) apply(download string) error {
	defer os.Remove(download)

	target, err := p.executable()
	if err != nil {
		return err
	}
	if err := unpack(download, target+incoming); err != nil {
		_ = os.Remove(target + incoming)
		return fmt.Errorf("unpack the new version beside %s (is the folder writable?): %w", target, err)
	}

	_ = os.Remove(target + stale)
	if err := os.Rename(target, target+stale); err != nil {
		_ = os.Remove(target + incoming)
		return fmt.Errorf("move the running %s aside: %w", target, err)
	}
	if err := os.Rename(target+incoming, target); err != nil {
		return errors.Join(err, os.Rename(target+stale, target))
	}
	if err := p.start(target); err != nil {
		// Put the version that is known to start back where it was.
		return errors.Join(err, os.Rename(target, target+incoming), os.Rename(target+stale, target))
	}
	return nil
}

func unpack(archive string, to string) error {
	reader, err := zip.OpenReader(archive)
	if err != nil {
		return err
	}
	defer reader.Close()

	for _, file := range reader.File {
		if !strings.EqualFold(file.Name, packagedExe) {
			continue
		}
		from, err := file.Open()
		if err != nil {
			return err
		}
		defer from.Close()

		out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			return err
		}
		_, err = io.Copy(out, from)
		if closeErr := out.Close(); err == nil {
			err = closeErr
		}
		return err
	}
	return fmt.Errorf("the archive holds no %s", packagedExe)
}

// CleanUp removes what a portable update left behind. The old process can still
// be exiting, so a failure is left for the start after this one.
func CleanUp() {
	if !portable {
		return
	}
	if target, err := os.Executable(); err == nil {
		_ = os.Remove(target + stale)
	}
}
