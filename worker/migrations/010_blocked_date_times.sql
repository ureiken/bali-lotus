-- ENG-10: optional JSON array of blocked online slots for a date.
-- NULL or empty keeps the existing whole-day block. Example: ["17:00","17:30"]
-- Apply to bali-lotus-prod-db before deploying the ENG-10 worker.
ALTER TABLE blocked_dates ADD COLUMN times TEXT;
