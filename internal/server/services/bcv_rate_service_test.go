package services

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
)

func TestParseRate(t *testing.T) {
	tests := []struct {
		name    string
		input   string
		want    int64
		wantErr bool
	}{
		{name: "Spanish comma decimal", input: "911,62430000", want: 91162},
		{name: "Spanish thousands dot and comma decimal", input: "1.009,34130871", want: 100934},
		{name: "half-up rounds up on 5", input: "50,125", want: 5013},
		{name: "half-up rounds down on 4", input: "50,124", want: 5012},
		{name: "half-up carry across dollar boundary", input: "50,995", want: 5100},
		{name: "plain dot decimal accepted", input: "45.67", want: 4567},
		{name: "single decimal digit padded", input: "45,6", want: 4560},
		{name: "integer only", input: "100", want: 10000},
		{name: "whitespace trimmed", input: "  36,50  ", want: 3650},
		{name: "empty rejected", input: "", wantErr: true},
		{name: "zero rejected", input: "0,00", wantErr: true},
		{name: "negative rejected", input: "-10,50", wantErr: true},
		{name: "NaN rejected", input: "NaN", wantErr: true},
		{name: "Inf rejected", input: "Inf", wantErr: true},
		{name: "overflow rejected", input: "99999999999999999999,00", wantErr: true},
		{name: "multiple commas rejected", input: "1,2,3", wantErr: true},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseRate(tc.input)
			if tc.wantErr {
				assert.Error(t, err)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tc.want, got)
		})
	}
}

func TestBCVRateService_GetLatestRate_FreshStaleAndThrottle(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)

	t.Run("fresh UpdatedAt serves cached DB rate without scraping", func(t *testing.T) {
		repo := &fakeBCVRateRepo{
			latest: &models.BCVRate{UsdRate: 5100, EurRate: 5400},
		}
		repo.latest.CreatedAt = now.Add(-48 * time.Hour)
		repo.latest.UpdatedAt = now.Add(-2 * time.Hour) // fresh!

		var fetchCalls atomic.Int32
		svc := NewBCVRateServiceWithOptions(repo, nil, BCVRateServiceOptions{
			Now: func() time.Time { return now },
			Fetcher: func(context.Context) (int64, int64, error) {
				fetchCalls.Add(1)
				return 9999, 9999, nil
			},
		})

		rate, err := svc.GetLatestRate(ctx)
		require.NoError(t, err)
		assert.Equal(t, int64(5100), rate.UsdRate)
		assert.Equal(t, int32(0), fetchCalls.Load())
	})

	t.Run("stale UpdatedAt refreshes on demand and throttles repeated failures", func(t *testing.T) {
		repo := &fakeBCVRateRepo{
			latest: &models.BCVRate{UsdRate: 4800, EurRate: 5000},
		}
		repo.latest.UpdatedAt = now.Add(-30 * time.Hour) // stale (>26h)

		var fetchCalls atomic.Int32
		svc := NewBCVRateServiceWithOptions(repo, nil, BCVRateServiceOptions{
			Now:            func() time.Time { return now },
			ScrapeThrottle: 10 * time.Minute,
			Fetcher: func(context.Context) (int64, int64, error) {
				fetchCalls.Add(1)
				return 0, 0, errors.New("bcv unreachable")
			},
		})

		// First call tries scrape, fails, falls back to stale rate.
		r1, err := svc.GetLatestRate(ctx)
		require.NoError(t, err)
		assert.Equal(t, int64(4800), r1.UsdRate)
		assert.Equal(t, int32(1), fetchCalls.Load())

		// Second call within throttle window does NOT hit fetcher again.
		r2, err := svc.GetLatestRate(ctx)
		require.NoError(t, err)
		assert.Equal(t, int64(4800), r2.UsdRate)
		assert.Equal(t, int32(1), fetchCalls.Load(), "second call must be throttled")
	})
}

func TestBCVRateService_ConcurrentGetLatestRate_RaceSafe(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)

	repo := &fakeBCVRateRepo{now: func() time.Time { return now }}
	var fetchCalls atomic.Int32

	svc := NewBCVRateServiceWithOptions(repo, nil, BCVRateServiceOptions{
		Now: func() time.Time { return now },
		Fetcher: func(context.Context) (int64, int64, error) {
			fetchCalls.Add(1)
			return 5200, 5600, nil
		},
	})

	const workers = 8
	var wg sync.WaitGroup
	errs := make(chan error, workers)
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, err := svc.GetLatestRate(ctx)
			if err != nil {
				errs <- err
				return
			}
			if r.UsdRate != 5200 {
				errs <- errors.New("unexpected usd rate")
			}
		}()
	}
	wg.Wait()
	close(errs)

	for err := range errs {
		require.NoError(t, err)
	}
	// First caller scrapes and stores; all waiting callers see the fresh DB row.
	assert.Equal(t, int32(1), fetchCalls.Load())
}

func TestBCVRateService_HTMLScrapeAndContextCancel(t *testing.T) {
	htmlBody := `
	<html><body>
		<div id="dolar"><div class="strong-tb"> 1.009,34600000 </div></div>
		<div id="euro"><div class="strong-tb"> 1.085,12400000 </div></div>
	</body></html>`

	t.Run("parses #dolar and #euro HTML via HTTP client", func(t *testing.T) {
		client := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, bcvUserAgent, r.Header.Get("User-Agent"))
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(htmlBody))
		}))

		repo := &fakeBCVRateRepo{}
		svc := NewBCVRateServiceWithOptions(repo, nil, BCVRateServiceOptions{
			URL:        "http://bcv.local",
			HTTPClient: client,
		})

		rate, err := svc.ScrapeAndStore(context.Background())
		require.NoError(t, err)
		assert.Equal(t, int64(100935), rate.UsdRate) // 1009.346 -> half-up 100935
		assert.Equal(t, int64(108512), rate.EurRate) // 1085.124 -> half-up 108512
		assert.Equal(t, 1, repo.upsertCalls)
	})

	t.Run("respects cancelled context", func(t *testing.T) {
		client := &http.Client{
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				if err := req.Context().Err(); err != nil {
					return nil, err
				}
				return nil, errors.New("unexpected")
			}),
		}

		ctx, cancel := context.WithCancel(context.Background())
		cancel()

		svc := NewBCVRateServiceWithOptions(&fakeBCVRateRepo{}, nil, BCVRateServiceOptions{
			URL:        "http://bcv.local",
			HTTPClient: client,
		})

		_, err := svc.ScrapeAndStore(ctx)
		require.Error(t, err)
		assert.ErrorIs(t, err, context.Canceled)
	})
}
