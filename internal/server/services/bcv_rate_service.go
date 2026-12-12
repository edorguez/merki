package services

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/PuerkitoBio/goquery"
	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

type BCVRateService interface {
	GetLatestRate(ctx context.Context) (*models.BCVRate, error)
	ScrapeAndStore(ctx context.Context) (*models.BCVRate, error)
}

const (
	bcvURL       = "https://www.bcv.org.ve"
	bcvUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

	// maxBCVBodyBytes caps the HTML response read from BCV to prevent excessive
	// memory usage if upstream ever returns an unexpected payload.
	maxBCVBodyBytes = 5 << 20 // 5 MiB

	// staleAfter is how old the stored rate may be before GetLatestRate tries to
	// refresh it on demand. The cron stores a rate every morning, so anything
	// older than this means a scrape cycle was missed and the data served to
	// clients would otherwise silently rot.
	staleAfter = 26 * time.Hour

	// scrapeThrottle bounds how often on-demand refreshes can hit the BCV site
	// when it is down or its markup changed, so a broken scrape cannot turn into
	// one upstream request per API call.
	scrapeThrottle = 10 * time.Minute

	scrapeTimeout = 20 * time.Second
)

// BCVRateServiceOptions configures optional overrides for bcvRateService.
// Zero-value fields fall back to production defaults.
type BCVRateServiceOptions struct {
	URL            string
	HTTPClient     *http.Client
	Fetcher        func(ctx context.Context) (usdCents, eurCents int64, err error)
	Now            func() time.Time
	StaleAfter     time.Duration
	ScrapeThrottle time.Duration
	ScrapeTimeout  time.Duration
}

type bcvRateService struct {
	repo repository.BCVRateRepository
	log  *zap.Logger

	// scrapeMu serializes cron and on-demand scrapes so concurrent callers don't
	// hit the upstream BCV site simultaneously.
	scrapeMu sync.Mutex
	// lastAttempt holds the UnixNano timestamp of the last scrape attempt (by the
	// cron or on demand) so on-demand refreshes can be throttled.
	lastAttempt atomic.Int64

	url            string
	httpClient     *http.Client
	fetcher        func(ctx context.Context) (usdCents, eurCents int64, err error)
	now            func() time.Time
	staleAfter     time.Duration
	scrapeThrottle time.Duration
	scrapeTimeout  time.Duration
}

func NewBCVRateService(repo repository.BCVRateRepository, log *zap.Logger) BCVRateService {
	return NewBCVRateServiceWithOptions(repo, log, BCVRateServiceOptions{})
}

func NewBCVRateServiceWithOptions(repo repository.BCVRateRepository, log *zap.Logger, opts BCVRateServiceOptions) BCVRateService {
	if log == nil {
		log = zap.NewNop()
	}

	targetURL := opts.URL
	if targetURL == "" {
		targetURL = bcvURL
	}

	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	stale := opts.StaleAfter
	if stale <= 0 {
		stale = staleAfter
	}

	throttle := opts.ScrapeThrottle
	if throttle <= 0 {
		throttle = scrapeThrottle
	}

	timeout := opts.ScrapeTimeout
	if timeout <= 0 {
		timeout = scrapeTimeout
	}

	client := opts.HTTPClient
	if client == nil {
		transport := &http.Transport{
			// InsecureSkipVerify is required because www.bcv.org.ve serves an
			// incomplete certificate chain (missing intermediate CA cert).
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
		}
		client = &http.Client{
			Transport: transport,
			Timeout:   timeout,
		}
	}

	return &bcvRateService{
		repo:           repo,
		log:            log,
		url:            targetURL,
		httpClient:     client,
		fetcher:        opts.Fetcher,
		now:            nowFn,
		staleAfter:     stale,
		scrapeThrottle: throttle,
		scrapeTimeout:  timeout,
	}
}

func (s *bcvRateService) scrapeURL() string {
	if s.url != "" {
		return s.url
	}
	return bcvURL
}

func (s *bcvRateService) isFresh(rate *models.BCVRate) bool {
	if rate == nil {
		return false
	}
	ts := rate.UpdatedAt
	if ts.IsZero() {
		ts = rate.CreatedAt
	}
	return s.now().Sub(ts) < s.staleAfter
}

func (s *bcvRateService) GetLatestRate(ctx context.Context) (*models.BCVRate, error) {
	rate, err := s.repo.GetLatest(ctx)
	if err != nil && !errors.Is(err, apperrors.ErrNotFound) {
		return nil, err
	}

	if s.isFresh(rate) {
		return rate, nil
	}

	// The stored rate is missing (fresh DB after a migration or a failed scrape)
	// or stale (the daily cron stopped working). Try a refresh on demand; losing
	// the refresh is only fatal when there is nothing to serve.
	fresh, scrapeErr := s.scrapeOnDemand(ctx)
	if scrapeErr == nil {
		return fresh, nil
	}

	if rate != nil {
		s.log.Warn("BCV on-demand refresh failed, serving stale rate",
			zap.Time("rate_updated_at", rate.UpdatedAt),
			zap.Time("rate_created_at", rate.CreatedAt),
			zap.Error(scrapeErr),
		)
		return rate, nil
	}

	return nil, scrapeErr
}

// scrapeOnDemand refreshes the stored rate, at most once per scrapeThrottle, and
// serializes with cron and other on-demand callers via scrapeMu.
func (s *bcvRateService) scrapeOnDemand(ctx context.Context) (*models.BCVRate, error) {
	s.scrapeMu.Lock()
	defer s.scrapeMu.Unlock()

	// Another request or the cron may have refreshed the rate while we waited for the lock.
	if rate, err := s.repo.GetLatest(ctx); err == nil && s.isFresh(rate) {
		return rate, nil
	}

	if last := s.lastAttempt.Load(); last != 0 {
		if since := s.now().Sub(time.Unix(0, last)); since < s.scrapeThrottle {
			return nil, fmt.Errorf("scrape throttled: last attempt %s ago", since.Round(time.Second))
		}
	}

	return s.scrapeAndStoreLocked(ctx)
}

func (s *bcvRateService) ScrapeAndStore(ctx context.Context) (*models.BCVRate, error) {
	s.scrapeMu.Lock()
	defer s.scrapeMu.Unlock()

	return s.scrapeAndStoreLocked(ctx)
}

func (s *bcvRateService) scrapeAndStoreLocked(ctx context.Context) (*models.BCVRate, error) {
	s.lastAttempt.Store(s.now().UnixNano())

	scrapeCtx, cancel := context.WithTimeout(ctx, s.scrapeTimeout)
	defer cancel()

	rate, err := s.scrape(scrapeCtx)
	if err != nil {
		return nil, fmt.Errorf("scrape failed: %w", err)
	}

	if err := s.repo.Upsert(ctx, rate); err != nil {
		return nil, fmt.Errorf("upsert failed: %w", err)
	}

	s.log.Info("BCV rates scraped and stored",
		zap.Int64("usd_rate", rate.UsdRate),
		zap.Int64("eur_rate", rate.EurRate),
	)

	return rate, nil
}

func (s *bcvRateService) scrape(ctx context.Context) (*models.BCVRate, error) {
	if s.fetcher != nil {
		usd, eur, err := s.fetcher(ctx)
		if err != nil {
			return nil, err
		}
		if usd <= 0 || eur <= 0 {
			return nil, fmt.Errorf("incomplete scrape: usd=%d eur=%d", usd, eur)
		}
		return &models.BCVRate{
			UsdRate: usd,
			EurRate: eur,
		}, nil
	}

	targetURL := s.scrapeURL()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, fmt.Errorf("build request for %s: %w", targetURL, err)
	}
	req.Header.Set("User-Agent", bcvUserAgent)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch %s: %w", targetURL, err)
	}
	defer func() {
		_ = resp.Body.Close()
	}()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("unexpected status %d from %s", resp.StatusCode, targetURL)
	}

	doc, err := goquery.NewDocumentFromReader(io.LimitReader(resp.Body, maxBCVBodyBytes))
	if err != nil {
		return nil, fmt.Errorf("parse HTML from %s: %w", targetURL, err)
	}

	usdSel := doc.Find("#dolar .strong-tb")
	if usdSel.Length() == 0 {
		return nil, fmt.Errorf("incomplete scrape: missing #dolar .strong-tb")
	}
	usdRate, err := parseRate(usdSel.First().Text())
	if err != nil {
		return nil, fmt.Errorf("parse USD rate: %w", err)
	}

	eurSel := doc.Find("#euro .strong-tb")
	if eurSel.Length() == 0 {
		return nil, fmt.Errorf("incomplete scrape: missing #euro .strong-tb")
	}
	eurRate, err := parseRate(eurSel.First().Text())
	if err != nil {
		return nil, fmt.Errorf("parse EUR rate: %w", err)
	}

	return &models.BCVRate{
		UsdRate: usdRate,
		EurRate: eurRate,
	}, nil
}

// parseRate converts a BCV-formatted rate into integer cents using pure
// string/integer decimal arithmetic (no float64) with half-up rounding on the
// 3rd fractional digit. BCV renders values in Spanish notation: "." separates
// thousands and "," is the decimal separator (e.g. "911,62430000" or
// "1.009,34130871"); plain "." decimal notation is also accepted when no ","
// is present.
func parseRate(text string) (int64, error) {
	raw := strings.TrimSpace(text)
	if raw == "" {
		return 0, fmt.Errorf("empty rate")
	}

	var intPart, fracPart string

	if strings.Contains(raw, ",") {
		if strings.Count(raw, ",") > 1 {
			return 0, fmt.Errorf("invalid rate %q: multiple commas", raw)
		}
		parts := strings.SplitN(raw, ",", 2)
		intPart, fracPart = parts[0], parts[1]
		if intPart == "" || fracPart == "" {
			return 0, fmt.Errorf("invalid rate %q: missing digits around decimal separator", raw)
		}
		if strings.Contains(intPart, ".") {
			groups := strings.Split(intPart, ".")
			for _, g := range groups {
				if g == "" || !isAllASCIIDigits(g) {
					return 0, fmt.Errorf("invalid rate %q: malformed thousands separator", raw)
				}
			}
			intPart = strings.Join(groups, "")
		}
	} else if strings.Contains(raw, ".") {
		if strings.Count(raw, ".") > 1 {
			return 0, fmt.Errorf("invalid rate %q: multiple dots", raw)
		}
		parts := strings.SplitN(raw, ".", 2)
		intPart, fracPart = parts[0], parts[1]
		if intPart == "" || fracPart == "" {
			return 0, fmt.Errorf("invalid rate %q: missing digits around decimal separator", raw)
		}
	} else {
		intPart = raw
	}

	if !isAllASCIIDigits(intPart) || !isAllASCIIDigits(fracPart) {
		return 0, fmt.Errorf("invalid rate %q: non-digit characters", raw)
	}

	intVal, err := strconv.ParseInt(intPart, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("invalid rate %q: %w", raw, err)
	}

	var fracCents int64
	if len(fracPart) >= 1 {
		fracCents = int64(fracPart[0]-'0') * 10
	}
	if len(fracPart) >= 2 {
		fracCents += int64(fracPart[1] - '0')
	}

	var roundUp int64
	if len(fracPart) >= 3 && fracPart[2] >= '5' {
		roundUp = 1
	}

	extra := fracCents + roundUp
	if intVal > (math.MaxInt64-extra)/100 {
		return 0, fmt.Errorf("rate overflow %q", raw)
	}

	cents := intVal*100 + extra
	if cents <= 0 {
		return 0, fmt.Errorf("non-positive rate %q", raw)
	}

	return cents, nil
}

func isAllASCIIDigits(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}
