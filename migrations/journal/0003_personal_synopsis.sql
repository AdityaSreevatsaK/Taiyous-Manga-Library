-- Private personal overrides, independent of canonical HF metadata and Journal entries.
CREATE TABLE IF NOT EXISTS manga_personal_synopsis (
  manga_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  synopsis TEXT CHECK (synopsis IS NULL OR length(synopsis) BETWEEN 1 AND 2000)
);
