-- Remove duplicate same-day BCV rate rows (in America/Caracas timezone),
-- keeping the most recently updated/created row per Caracas calendar day.
DELETE FROM bcv_rates
WHERE id IN (
    SELECT id
    FROM (
        SELECT
            id,
            ROW_NUMBER() OVER (
                PARTITION BY ((created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Caracas')::date)
                ORDER BY updated_at DESC, created_at DESC, id DESC
            ) AS rn
        FROM bcv_rates
    ) ranked
    WHERE ranked.rn > 1
);

-- Enforce at most one BCV rate row per America/Caracas calendar day.
CREATE UNIQUE INDEX idx_bcv_rates_caracas_date
    ON bcv_rates (((created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Caracas')::date));
