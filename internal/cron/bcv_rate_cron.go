package cron

import (
	"context"
	"time"

	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/services"
)

const (
	defaultRetryInterval = 10 * time.Minute
	// defaultMaxRetries covers a full day of attempts so a transient upstream
	// outage does not leave the rate stale until the next morning's run.
	defaultMaxRetries = int(24 * time.Hour / defaultRetryInterval)

	// caracasUTCOffsetSeconds is VET (UTC-4), used as a fallback if tzdata is
	// unavailable on the host/container.
	caracasUTCOffsetSeconds = -4 * 3600
)

// BCVCronOptions configures the BCV rate cron scheduler and retry loop.
// Zero-value fields fall back to production defaults.
type BCVCronOptions struct {
	Now           func() time.Time
	After         func(time.Duration) <-chan time.Time
	RetryInterval time.Duration
	MaxRetries    int
	Location      *time.Location
}

func defaultCaracasLocation() *time.Location {
	loc, err := time.LoadLocation("America/Caracas")
	if err != nil {
		return time.FixedZone("VET", caracasUTCOffsetSeconds)
	}
	return loc
}

// StartBCVRateCron runs an initial BCV rate scrape and then schedules a daily
// morning scrape at 04:00 America/Caracas until ctx is cancelled.
func StartBCVRateCron(ctx context.Context, service services.BCVRateService, log *zap.Logger) {
	StartBCVRateCronWithOptions(ctx, service, log, BCVCronOptions{})
}

// StartBCVRateCronWithOptions runs the BCV rate cron with injectable clock,
// timer, retry, and timezone options.
func StartBCVRateCronWithOptions(ctx context.Context, service services.BCVRateService, log *zap.Logger, opts BCVCronOptions) {
	if log == nil {
		log = zap.NewNop()
	}

	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}

	retryInterval := opts.RetryInterval
	if retryInterval <= 0 {
		retryInterval = defaultRetryInterval
	}

	maxRetries := opts.MaxRetries
	if maxRetries <= 0 {
		maxRetries = defaultMaxRetries
	}

	loc := opts.Location
	if loc == nil {
		loc = defaultCaracasLocation()
	}

	scrapeWithRetry(ctx, service, log, opts.After, retryInterval, maxRetries)

	for {
		if ctx.Err() != nil {
			return
		}

		now := nowFn().In(loc)
		next := time.Date(now.Year(), now.Month(), now.Day(), 4, 0, 0, 0, loc)
		if !now.Before(next) {
			next = time.Date(now.Year(), now.Month(), now.Day()+1, 4, 0, 0, 0, loc)
		}
		duration := next.Sub(now)
		log.Info("next BCV scrape scheduled", zap.Time("at", next), zap.Duration("in", duration))

		if !waitForDuration(ctx, opts.After, duration) {
			return
		}
		scrapeWithRetry(ctx, service, log, opts.After, retryInterval, maxRetries)
	}
}

func scrapeWithRetry(
	ctx context.Context,
	svc services.BCVRateService,
	log *zap.Logger,
	afterFn func(time.Duration) <-chan time.Time,
	retryInterval time.Duration,
	maxRetries int,
) {
	for i := 0; i < maxRetries; i++ {
		if ctx.Err() != nil {
			return
		}

		_, err := svc.ScrapeAndStore(ctx)
		if err == nil {
			log.Info("BCV scrape succeeded")
			return
		}

		if ctx.Err() != nil {
			return
		}

		if i < maxRetries-1 {
			logf := log.Warn
			if i == 0 {
				// First failure of a cycle is the signal that scraping broke
				// (upstream markup change, network issue); make it visible even in
				// setups that only ship error-level logs.
				logf = log.Error
			}
			logf("BCV scrape failed, retrying",
				zap.Int("attempt", i+1),
				zap.Int("max_retries", maxRetries),
				zap.Duration("retry_in", retryInterval),
				zap.Error(err),
			)

			if !waitForDuration(ctx, afterFn, retryInterval) {
				return
			}
		} else {
			log.Error("BCV scrape failed after all retries, giving up until next cycle",
				zap.Int("attempts", maxRetries),
				zap.Duration("retry_duration", time.Duration(maxRetries)*retryInterval),
				zap.Error(err),
			)
		}
	}
}

// waitForDuration waits for d or until ctx is cancelled. Returns true if the
// timer fired and false if ctx was cancelled.
func waitForDuration(ctx context.Context, afterFn func(time.Duration) <-chan time.Time, d time.Duration) bool {
	if afterFn != nil {
		select {
		case <-afterFn(d):
			return true
		case <-ctx.Done():
			return false
		}
	}

	timer := time.NewTimer(d)
	defer timer.Stop()

	select {
	case <-timer.C:
		return true
	case <-ctx.Done():
		return false
	}
}
