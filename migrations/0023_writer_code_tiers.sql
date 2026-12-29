-- Writer code levels: writer (free Workers AI), pro (Claude Haiku) and premium (Claude Sonnet).
-- The level decides which AI writes. Codes made before levels existed become Writer AI codes.
-- Additive only.
ALTER TABLE resume_writer_codes ADD COLUMN tier TEXT NOT NULL DEFAULT 'writer' CHECK (tier IN ('writer', 'pro', 'premium'));
