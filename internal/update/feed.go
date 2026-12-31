package update

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"runtime"
	"strings"
	"time"

	"nens-k8s/internal/domain"
)

const (
	// The website, not api.github.com: the API allows 60 anonymous calls an hour per
	// IP address, which one office behind a NAT spends between them.
	releasesURL   = "https://github.com/khanhsnd/nens-k8s/releases"
	checksumsName = "checksums.txt"
	development   = "dev"
	requestLimit  = 30 * time.Second
	downloadLimit = 30 * time.Minute
	connectLimit  = 15 * time.Second
	checksumLimit = 1 << 20
)

var errDevelopment = errors.New("a development build does not update itself")

type Feed struct {
	client  *http.Client
	url     string
	version string
	install installation
}

func NewFeed(version string) *Feed {
	return &Feed{
		client:  &http.Client{Transport: transport()},
		url:     releasesURL,
		version: version,
		install: current(),
	}
}

func (f *Feed) Status(ctx context.Context) (domain.UpdateStatus, error) {
	status := domain.UpdateStatus{Current: f.version}
	if f.version == development {
		status.Development = true
		return status, nil
	}

	latest, err := f.latest(ctx)
	if err != nil {
		return domain.UpdateStatus{}, err
	}
	newer, err := isNewer(f.version, latest.version)
	if err != nil {
		return domain.UpdateStatus{}, err
	}
	// A release can be published before its builds are attached; until the
	// checksums cover this platform there is nothing to offer.
	if newer {
		if _, err := f.checksum(ctx, latest); err != nil {
			return domain.UpdateStatus{}, fmt.Errorf("release %s is not ready yet: %w", latest.version, err)
		}
	}

	slog.Info("checked for updates", "current", f.version, "latest", latest.version, "available", newer)
	status.Latest = latest.version
	status.Available = newer
	status.CanInstall = newer && f.install.automatic()
	status.Page = latest.page
	status.Upgrade = upgradeCommand()
	return status, nil
}

func (f *Feed) Install(ctx context.Context) error {
	if f.version == development {
		return errDevelopment
	}
	if !f.install.automatic() {
		return fmt.Errorf("a %s build is replaced from the release page, not from inside the app", runtime.GOOS)
	}

	latest, err := f.latest(ctx)
	if err != nil {
		return err
	}
	newer, err := isNewer(f.version, latest.version)
	if err != nil {
		return err
	}
	if !newer {
		return fmt.Errorf("%s is already the latest release", f.version)
	}

	file, err := f.save(ctx, latest)
	if err != nil {
		slog.Error("update download failed", "version", latest.version, "error", err)
		return err
	}
	if err := f.install.apply(file); err != nil {
		slog.Error("update could not be applied", "version", latest.version, "error", err)
		return err
	}

	slog.Info("update applied", "version", latest.version)
	return nil
}

// latest reads the version off the redirect /releases/latest answers with.
func (f *Feed) latest(ctx context.Context) (release, error) {
	ctx, cancel := context.WithTimeout(ctx, requestLimit)
	defer cancel()

	request, err := http.NewRequestWithContext(ctx, http.MethodHead, f.url+"/latest", nil)
	if err != nil {
		return release{}, err
	}
	unfollowed := *f.client
	unfollowed.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	response, err := unfollowed.Do(request)
	if err != nil {
		return release{}, fmt.Errorf("read the latest release: %w", err)
	}
	response.Body.Close()

	location, err := response.Location()
	if err != nil {
		return release{}, fmt.Errorf("read the latest release: %s", response.Status)
	}
	tag, err := url.PathUnescape(path.Base(location.Path))
	if err != nil {
		return release{}, fmt.Errorf("read the latest release: %w", err)
	}
	version := strings.TrimPrefix(tag, "v")
	if _, ok := parse(version); !ok {
		return release{}, fmt.Errorf("the latest release is tagged %q, which is not a version", tag)
	}

	download := f.url + "/download/" + tag + "/"
	return release{
		version:  version,
		page:     location.String(),
		asset:    f.install.asset(version),
		download: download,
	}, nil
}

func (f *Feed) save(ctx context.Context, latest release) (string, error) {
	want, err := f.checksum(ctx, latest)
	if err != nil {
		return "", err
	}

	ctx, cancel := context.WithTimeout(ctx, downloadLimit)
	defer cancel()

	response, err := f.get(ctx, latest.download+latest.asset)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", latest.asset, err)
	}
	defer response.Body.Close()

	file, err := os.CreateTemp("", "nens-*-"+latest.asset)
	if err != nil {
		return "", err
	}
	saved := file.Name()

	sum := sha256.New()
	_, err = io.Copy(io.MultiWriter(file, sum), response.Body)
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(saved)
		return "", fmt.Errorf("download %s: %w", latest.asset, err)
	}
	if !strings.EqualFold(hex.EncodeToString(sum.Sum(nil)), want) {
		_ = os.Remove(saved)
		return "", errors.New("the download does not match the published checksum")
	}
	return saved, nil
}

func (f *Feed) checksum(ctx context.Context, latest release) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, requestLimit)
	defer cancel()

	response, err := f.get(ctx, latest.download+checksumsName)
	if err != nil {
		return "", fmt.Errorf("download %s: %w", checksumsName, err)
	}
	defer response.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(response.Body, checksumLimit))
	if err != nil {
		return "", err
	}

	for line := range strings.SplitSeq(string(raw), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 2 && strings.TrimPrefix(fields[1], "*") == latest.asset && len(fields[0]) == hex.EncodedLen(sha256.Size) {
			return fields[0], nil
		}
	}
	return "", fmt.Errorf("%s does not cover %s", checksumsName, latest.asset)
}

func (f *Feed) get(ctx context.Context, address string) (*http.Response, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}

	response, err := f.client.Do(request)
	if err != nil {
		return nil, err
	}
	if response.StatusCode != http.StatusOK {
		response.Body.Close()
		return nil, errors.New(response.Status)
	}
	return response, nil
}

// Nothing caps the whole exchange: an http.Client.Timeout counts the body too, so
// a 30s one fires part-way through an installer of tens of megabytes and reports a
// context deadline instead of a download. What is capped here is the part that can
// hang without transferring anything — the connection and the wait for headers —
// and each call gives its own body the deadline that body deserves.
func transport() *http.Transport {
	carrier := http.DefaultTransport.(*http.Transport).Clone()
	carrier.DialContext = (&net.Dialer{Timeout: connectLimit}).DialContext
	carrier.TLSHandshakeTimeout = connectLimit
	carrier.ResponseHeaderTimeout = requestLimit
	return carrier
}

type release struct {
	version  string
	page     string
	asset    string
	download string
}

// The Cask the release workflow writes is the one packaged install path Nens has,
// so macOS can hand over a command to copy instead of a paragraph about unzipping.
// Windows replaces itself and a Linux tarball has no package manager behind it, so
// neither has a line worth printing.
func upgradeCommand() string {
	if runtime.GOOS == "darwin" {
		return "brew upgrade --cask nens"
	}
	return ""
}

func isNewer(current string, latest string) (bool, error) {
	running, ok := parse(current)
	if !ok {
		return false, fmt.Errorf("this build reports version %q, which cannot be compared", current)
	}
	published, ok := parse(latest)
	if !ok {
		return false, fmt.Errorf("the latest release reports version %q, which cannot be compared", latest)
	}

	for i := range running {
		if published[i] != running[i] {
			return published[i] > running[i], nil
		}
	}
	return false, nil
}

func parse(version string) ([3]int, bool) {
	var parsed [3]int

	parts := strings.Split(version, ".")
	if len(parts) != len(parsed) {
		return parsed, false
	}
	for i, part := range parts {
		if part == "" {
			return parsed, false
		}
		for _, digit := range part {
			if digit < '0' || digit > '9' {
				return parsed, false
			}
			parsed[i] = parsed[i]*10 + int(digit-'0')
		}
	}
	return parsed, true
}
