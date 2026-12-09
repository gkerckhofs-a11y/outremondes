CREATE TABLE oracle_missive_verses (
  message uuid PRIMARY KEY REFERENCES political_messages ON DELETE CASCADE,
  verse jsonb NOT NULL CHECK (jsonb_typeof(verse)='object')
);

CREATE TABLE oracle_revelations (
  id uuid PRIMARY KEY,
  depositor uuid NOT NULL REFERENCES people,
  verse jsonb NOT NULL CHECK (jsonb_typeof(verse)='object'),
  theme text NOT NULL CHECK (theme IN ('foi','institutions','souffle','mémoire','métiers','autre')),
  tradition text CHECK (tradition IN ('naera','eren','ilyr')),
  signature text,
  state text NOT NULL DEFAULT 'soumis' CHECK (state IN ('soumis','examen','publié','refusé','retiré','annulé')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewer uuid REFERENCES accounts,
  reason text NOT NULL DEFAULT '',
  number integer UNIQUE,
  published_at timestamptz,
  CHECK ((number IS NULL) = (published_at IS NULL)),
  CHECK ((number IS NOT NULL) = (state IN ('publié','retiré')))
);
CREATE INDEX oracle_revelations_visible ON oracle_revelations(state,submitted_at DESC);
CREATE INDEX oracle_revelations_depositor ON oracle_revelations(depositor,submitted_at DESC);

CREATE TABLE oracle_revelation_comments (
  id uuid PRIMARY KEY,
  revelation uuid NOT NULL REFERENCES oracle_revelations,
  author uuid NOT NULL REFERENCES people,
  signature text NOT NULL,
  office uuid NOT NULL REFERENCES souffle_offices_v51,
  tradition text NOT NULL CHECK (tradition IN ('naera','eren','ilyr')),
  body text NOT NULL,
  state text NOT NULL DEFAULT 'soumis' CHECK (state IN ('soumis','publié','refusé')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewer uuid REFERENCES accounts,
  reason text NOT NULL DEFAULT ''
);
CREATE INDEX oracle_revelation_comments_by_entry ON oracle_revelation_comments(revelation,submitted_at);
