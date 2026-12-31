package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

const installer = "nens installer bytes"

type published struct {
	tag    string
	assets map[string]string
}

// feed serves a release the way github.com does, to a copy that installs with the
// setup asset whatever the test is running on.
func feed(t *testing.T, version string, release published) *Feed {
	t.Helper()

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/releases/latest" {
			http.Redirect(w, r, "/releases/tag/"+release.tag, http.StatusFound)
			return
		}
		name, ok := strings.CutPrefix(r.URL.Path, "/releases/download/"+release.tag+"/")
		body, found := release.assets[name]
		if !ok || !found {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(server.Close)

	source := NewFeed(version)
	source.url = server.URL + "/releases"
	source.install = setupInstaller{launch: func(string) error { return nil }}
	return source
}

func assetName(version string) string { return setupInstaller{}.asset(version) }

func checksums(t *testing.T, version string, body string) string {
	t.Helper()

	sum := sha256.Sum256([]byte(body))
	return hex.EncodeToString(sum[:]) + "  " + assetName(version)
}

func publish(t *testing.T, version string) published {
	t.Helper()

	return published{
		tag: "v" + version,
		assets: map[string]string{
			assetName(version): installer,
			checksumsName:      checksums(t, version, installer),
		},
	}
}

func TestStatusSeesANewerRelease(t *testing.T) {
	status, err := feed(t, "0.1.0", publish(t, "0.2.0")).Status(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	if !status.Available || status.Latest != "0.2.0" || status.Current != "0.1.0" {
		t.Fatalf("status = %+v", status)
	}
	if !strings.HasSuffix(status.Page, "/releases/tag/v0.2.0") {
		t.Errorf("page = %q", status.Page)
	}
	// The command is this platform's or it is nothing — the view prints whatever
	// comes back rather than deciding which OS it is running on.
	if status.Upgrade != upgradeCommand() {
		t.Errorf("upgrade = %q, want %q", status.Upgrade, upgradeCommand())
	}
}

func TestStatusOnTheLatestRelease(t *testing.T) {
	status, err := feed(t, "0.2.0", publish(t, "0.2.0")).Status(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	if status.Available {
		t.Errorf("status = %+v, want nothing on offer", status)
	}
}

func TestADevelopmentBuildNeverAsksTheNetwork(t *testing.T) {
	source := NewFeed(development)
	source.url = "http://127.0.0.1:0/never"

	status, err := source.Status(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !status.Development || status.Available {
		t.Errorf("status = %+v, want a development build", status)
	}

	if err := source.Install(context.Background()); err == nil {
		t.Error("a development build should refuse to install a release over itself")
	}
}

func TestStatusRejectsAReleaseItCannotUse(t *testing.T) {
	tests := map[string]published{
		"tag is not a version": {tag: "nightly", assets: publish(t, "0.2.0").assets},
		"no installer":         {tag: "v0.2.0", assets: map[string]string{checksumsName: "whatever"}},
		"no checksums":         {tag: "v0.2.0"},
	}

	for name, broken := range tests {
		t.Run(name, func(t *testing.T) {
			if _, err := feed(t, "0.1.0", broken).Status(context.Background()); err == nil {
				t.Error("Status should have failed")
			}
		})
	}
}

func TestAManualCopyIsToldButNotReplaced(t *testing.T) {
	release := publish(t, "0.2.0")
	source := feed(t, "0.1.0", release)
	source.install = manual{suffix: "-windows-x64-setup.exe"}

	status, err := source.Status(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !status.Available || status.CanInstall {
		t.Fatalf("status = %+v, want an offer it cannot install", status)
	}
	if err := source.Install(context.Background()); err == nil {
		t.Error("Install should refuse a copy Nens cannot replace")
	}
}

// launching records what the installer would have been run with.
func launching(source *Feed) *string {
	var got string
	source.install = setupInstaller{launch: func(path string) error {
		raw, err := os.ReadFile(path)
		got = string(raw)
		_ = os.Remove(path)
		return err
	}}
	return &got
}

func TestInstallRunsWhatMatchesTheChecksum(t *testing.T) {
	source := feed(t, "0.1.0", publish(t, "0.2.0"))
	got := launching(source)

	if err := source.Install(context.Background()); err != nil {
		t.Fatal(err)
	}
	if *got != installer {
		t.Errorf("installer = %q, want the published bytes", *got)
	}
}

func TestInstallRefusesWhatDoesNotMatchTheChecksum(t *testing.T) {
	tampered := publish(t, "0.2.0")
	tampered.assets[assetName("0.2.0")] = "something else entirely"
	source := feed(t, "0.1.0", tampered)
	got := launching(source)

	if err := source.Install(context.Background()); err == nil {
		t.Fatal("a mismatched installer should be refused")
	}
	if *got != "" {
		t.Errorf("ran %q", *got)
	}
}

func TestInstallRefusesWhenThereIsNothingNewer(t *testing.T) {
	if err := feed(t, "0.2.0", publish(t, "0.2.0")).Install(context.Background()); err == nil {
		t.Error("Install should refuse to reinstall the running version")
	}
}

func TestIsNewer(t *testing.T) {
	tests := []struct {
		current string
		latest  string
		want    bool
	}{
		{current: "0.1.0", latest: "0.1.1", want: true},
		{current: "0.1.0", latest: "0.2.0", want: true},
		{current: "0.9.0", latest: "1.0.0", want: true},
		{current: "1.0.0", latest: "1.0.0"},
		{current: "1.2.0", latest: "1.1.9"},
		{current: "2.0.0", latest: "10.0.0", want: true},
	}

	for _, test := range tests {
		got, err := isNewer(test.current, test.latest)
		if err != nil {
			t.Fatalf("isNewer(%q, %q): %v", test.current, test.latest, err)
		}
		if got != test.want {
			t.Errorf("isNewer(%q, %q) = %t, want %t", test.current, test.latest, got, test.want)
		}
	}

	if _, err := isNewer("dev", "1.0.0"); err == nil {
		t.Error("a version that cannot be parsed should be an error, not a false")
	}
}

// A client timeout counts the body, so a 30s one cuts an installer of tens of
// megabytes off part-way through and reports a context deadline instead. The
// deadline belongs on each call's context, never on the client.
func TestTheClientDoesNotCapTheWholeExchange(t *testing.T) {
	if timeout := NewFeed("0.1.0").client.Timeout; timeout != 0 {
		t.Errorf("client timeout = %s, want the body left uncapped", timeout)
	}
}
