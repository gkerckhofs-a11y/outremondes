-- Additive, empty on installation. No canonical solutions, stock or player grants.
CREATE TABLE secrets_destinations (
 id uuid PRIMARY KEY, ref text NOT NULL UNIQUE, world text NOT NULL UNIQUE REFERENCES fiefs(id),
 sector text NOT NULL CHECK(sector ~ '^[A-Z0-9]{4}$'),
 bearing text NOT NULL CHECK(bearing ~ '^[A-Z0-9]{4}$'),
 resonance text NOT NULL UNIQUE CHECK(resonance ~ '^[A-Z0-9]{4}$'),
 orbit text NOT NULL CHECK(orbit ~ '^[0-9]{2}$' AND orbit<>'00'),
 reserve boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','active','paused','archived')),
 UNIQUE(sector,bearing,resonance,orbit),
 CHECK(NOT reserve OR state<>'active')
);
CREATE TABLE secrets_mysteries (
 id uuid PRIMARY KEY, ref text NOT NULL UNIQUE, destination uuid NOT NULL UNIQUE REFERENCES secrets_destinations(id),
 title text NOT NULL, family text NOT NULL, difficulty text NOT NULL,
 solution text NOT NULL, links text NOT NULL, adventure text NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','validated','archived')),
 CHECK(length(btrim(title))>0 AND length(btrim(solution))>0 AND length(btrim(links))>0)
);
CREATE TABLE secrets_indices (
 id uuid PRIMARY KEY, ref text NOT NULL UNIQUE
);
CREATE TABLE secrets_index_versions (
 clue uuid NOT NULL REFERENCES secrets_indices(id), version integer NOT NULL CHECK(version>0),
 title text NOT NULL, body text NOT NULL, analysis text NOT NULL DEFAULT '', fallback text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(clue,version), CHECK(btrim(title)<>'' AND btrim(body)<>'')
);
CREATE TRIGGER secrets_index_history BEFORE UPDATE OR DELETE ON secrets_index_versions
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE secrets_mystery_indices (
 mystery uuid NOT NULL REFERENCES secrets_mysteries(id), clue uuid NOT NULL, version integer NOT NULL,
 PRIMARY KEY(mystery,clue,version), FOREIGN KEY(clue,version) REFERENCES secrets_index_versions(clue,version)
);
CREATE TABLE secrets_objects (
 model uuid PRIMARY KEY, ref text NOT NULL UNIQUE, version integer NOT NULL,
 cap integer NOT NULL CHECK(cap BETWEEN 1 AND 1000),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','validated','retired')),
 FOREIGN KEY(model,version) REFERENCES possession_model_versions(model,version)
);
CREATE TABLE secrets_object_indices (
 model uuid NOT NULL REFERENCES secrets_objects(model), clue uuid NOT NULL, version integer NOT NULL,
 PRIMARY KEY(model,clue,version), FOREIGN KEY(clue,version) REFERENCES secrets_index_versions(clue,version)
);
CREATE TABLE secrets_shops (
 id uuid PRIMARY KEY, ref text NOT NULL UNIQUE, name text NOT NULL, proprietor text NOT NULL, location text NOT NULL,
 specialty text NOT NULL, biography text NOT NULL, motto text NOT NULL
);
CREATE TABLE secrets_arrivals (
 id uuid PRIMARY KEY, ref text NOT NULL UNIQUE, title text NOT NULL, notice text NOT NULL DEFAULT '',
 scheduled_at timestamptz, released_at timestamptz,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','released','closed','cancelled')),
 CHECK((state IN ('released','closed'))=(released_at IS NOT NULL))
);
CREATE TABLE secrets_lots (
 id uuid PRIMARY KEY, arrival uuid NOT NULL REFERENCES secrets_arrivals(id), shop uuid NOT NULL REFERENCES secrets_shops(id),
 model uuid NOT NULL REFERENCES secrets_objects(model), price integer NOT NULL CHECK(price BETWEEN 1 AND 1000000),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000), sold integer NOT NULL DEFAULT 0 CHECK(sold BETWEEN 0 AND quantity),
 UNIQUE(arrival,shop,model), UNIQUE(id,arrival,model)
);
CREATE TABLE secrets_issuances (
 id uuid PRIMARY KEY, item uuid NOT NULL UNIQUE REFERENCES possessions(id), model uuid NOT NULL REFERENCES secrets_objects(model),
 buyer uuid NOT NULL REFERENCES people(id), actor uuid NOT NULL REFERENCES accounts(id), lot uuid, arrival uuid,
 price integer NOT NULL CHECK(price BETWEEN 0 AND 1000000),
 reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(lot,arrival,model) REFERENCES secrets_lots(id,arrival,model),
 CHECK((lot IS NULL)=(arrival IS NULL)), CHECK((lot IS NULL AND price=0 AND btrim(reason)<>'') OR (lot IS NOT NULL AND price>0)),
 UNIQUE(arrival,buyer,model)
);
CREATE TRIGGER secrets_issuance_history BEFORE UPDATE OR DELETE ON secrets_issuances
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE secrets_notes (
 id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES people(id), title text NOT NULL, body text NOT NULL,
 clue uuid, clue_version integer, source_note uuid REFERENCES secrets_notes(id),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(clue,clue_version) REFERENCES secrets_index_versions(clue,version) MATCH FULL,
 CHECK(btrim(title)<>'' AND btrim(body)<>'')
);
CREATE UNIQUE INDEX secrets_note_clue_once ON secrets_notes(owner,clue,clue_version) WHERE clue IS NOT NULL;
CREATE TABLE secrets_localizations (
 id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people(id), destination uuid NOT NULL REFERENCES secrets_destinations(id),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(), UNIQUE(person,destination)
);
CREATE TABLE secrets_attempts (
 account uuid PRIMARY KEY REFERENCES accounts(id), window_start timestamptz NOT NULL,
 count integer NOT NULL CHECK(count BETWEEN 1 AND 12)
);
CREATE TABLE secrets_receipts (
 id uuid PRIMARY KEY, actor uuid NOT NULL REFERENCES accounts(id), fingerprint text NOT NULL, message text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE secrets_expedition_requests (
 id uuid PRIMARY KEY, localization uuid NOT NULL REFERENCES secrets_localizations(id),
 explorer uuid NOT NULL REFERENCES people(id), requester uuid NOT NULL REFERENCES people(id),
 message text NOT NULL, state text NOT NULL DEFAULT 'invited' CHECK(state IN ('invited','submitted','refused','prepared','cancelled')),
 lead uuid UNIQUE REFERENCES pro_leads(id), created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((state='prepared')=(lead IS NOT NULL))
);
CREATE UNIQUE INDEX secrets_request_open ON secrets_expedition_requests(localization,explorer) WHERE state IN ('invited','submitted','prepared');
