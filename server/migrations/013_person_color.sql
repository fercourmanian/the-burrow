-- Salvia y roble (2026-12-17): each person's colour on the wall and the
-- calendar, one of the four kitchen door colours (shared/person-colors.ts).
-- NULL means "the next colour in family order", so nobody needs a fill here.
ALTER TABLE users ADD COLUMN color TEXT CHECK (color IS NULL OR color IN ('charcoal', 'oak', 'sage', 'lemon'));
