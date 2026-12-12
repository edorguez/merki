package cron

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
)

type stubBCVRateService struct {
	mu       sync.Mutex
	calls    int
	results  []error
	onScrape func(call int)
}

func (s *stubBCVRateService) GetLatestRate(context.Context) (*models.BCVRate, error) {
	return &models.BCVRate{UsdRate: 5000, EurRate: 5400}, nil
}

func (s *stubBCVRateService) ScrapeAndStore(ctx context.Context) (*models.BCVRate, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	s.mu.Lock()
	s.calls++
	call := s.calls
	var err error
	if call-1 < len(s.results) {
		err = s.results[call-1]
	}
	cb := s.onScrape
	s.mu.Unlock()

	if cb != nil {
		cb(call)
	}
	if err != nil {
		return nil, err
	}
	return &models.BCVRate{UsdRate: 5000, EurRate: 5400}, nil
}

func TestBCVRateCron_RetryThenSucceedAndScheduleCaracasMorning(t *testing.T) {
	caracas := time.FixedZone("VET", -4*3600)

	tests := []struct {
		name             string
		now              time.Time
		wantScheduleWait time.Duration
	}{
		{
			name:             "before 04:00 America/Caracas schedules same day 04:00",
			now:              time.Date(2026, 12, 12, 2, 30, 0, 0, caracas),
			wantScheduleWait: 90 * time.Minute,
		},
		{
			name:             "after 04:00 America/Caracas schedules next day 04:00",
			now:              time.Date(2026, 12, 12, 10, 0, 0, 0, caracas),
			wantScheduleWait: 18 * time.Hour,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()

			// Fail twice on initial scrape, succeed on 3rd attempt.
			svc := &stubBCVRateService{
				results: []error{errors.New("err1"), errors.New("err2"), nil},
			}

			var mu sync.Mutex
			var waits []time.Duration

			afterFn := func(d time.Duration) <-chan time.Time {
				mu.Lock()
				waits = append(waits, d)
				waitCount := len(waits)
				mu.Unlock()

				ch := make(chan time.Time, 1)
				if waitCount <= 2 {
					// Fire immediately for the two retry waits.
					ch <- tc.now
				} else {
					// On the daily schedule wait, cancel ctx so cron exits deterministically.
					cancel()
				}
				return ch
			}

			StartBCVRateCronWithOptions(ctx, svc, nil, BCVCronOptions{
				Now:           func() time.Time { return tc.now },
				After:         afterFn,
				RetryInterval: 5 * time.Minute,
				MaxRetries:    4,
				Location:      caracas,
			})

			mu.Lock()
			defer mu.Unlock()
			require.Len(t, waits, 3)
			assert.Equal(t, 5*time.Minute, waits[0], "first retry wait")
			assert.Equal(t, 5*time.Minute, waits[1], "second retry wait")
			assert.Equal(t, tc.wantScheduleWait, waits[2], "daily 04:00 America/Caracas wait")
			assert.Equal(t, 3, svc.calls)
		})
	}
}

func TestBCVRateCron_StopsAfterMaxRetriesAndExitsOnCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var attempts atomic.Int32
	svc := &stubBCVRateService{
		results: []error{errors.New("fail1"), errors.New("fail2"), errors.New("fail3")},
		onScrape: func(_ int) {
			attempts.Add(1)
		},
	}

	var waitCount atomic.Int32
	afterFn := func(d time.Duration) <-chan time.Time {
		n := waitCount.Add(1)
		ch := make(chan time.Time, 1)
		if n <= 2 {
			ch <- time.Now()
		} else {
			// After exhausting MaxRetries=3, cron enters daily wait; cancel cleanly.
			cancel()
		}
		return ch
	}

	StartBCVRateCronWithOptions(ctx, svc, nil, BCVCronOptions{
		Now:           func() time.Time { return time.Date(2026, 12, 12, 8, 0, 0, 0, time.UTC) },
		After:         afterFn,
		RetryInterval: time.Minute,
		MaxRetries:    3,
	})

	assert.Equal(t, int32(3), attempts.Load())
}
