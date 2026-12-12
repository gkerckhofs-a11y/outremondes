-- Additive, no automatic shield grants or activation. All mutations run in campaign transactions.
CREATE TABLE nexus_gear (
 possession uuid PRIMARY KEY REFERENCES possessions(id),
 kind text NOT NULL CHECK(kind IN ('armure','bouclier')),
 integrity smallint NOT NULL DEFAULT 1 CHECK(integrity BETWEEN 0 AND 1),
 active_until timestamptz,
 cooldown_until timestamptz,
 CHECK(kind='bouclier' OR (active_until IS NULL AND cooldown_until IS NULL)),
 CHECK(active_until IS NULL OR (cooldown_until IS NOT NULL AND active_until<=cooldown_until))
);
CREATE TABLE nexus_vitals (
 person uuid PRIMARY KEY REFERENCES people(id),
 qr_token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
 hp smallint NOT NULL DEFAULT 3 CHECK(hp BETWEEN 0 AND 3),
 stabilized boolean NOT NULL DEFAULT false,
 armour uuid REFERENCES nexus_gear(possession),
 shield_lock_until timestamptz,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 CHECK(NOT stabilized OR hp=0)
);
CREATE UNIQUE INDEX nexus_armour_one_wearer ON nexus_vitals(armour) WHERE armour IS NOT NULL;
CREATE TABLE nexus_mission_policies (
 mission uuid PRIMARY KEY REFERENCES gn_missions(id),
 lethal boolean NOT NULL,
 explanation text NOT NULL CHECK(length(btrim(explanation))>=10),
 registrar uuid NOT NULL REFERENCES accounts(id),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE nexus_mission_consents (
 mission uuid NOT NULL REFERENCES nexus_mission_policies(mission),
 person uuid NOT NULL REFERENCES people(id),
 accepted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(mission,person)
);
CREATE TABLE nexus_stases (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES nexus_vitals(person),
 mission uuid NOT NULL REFERENCES gn_missions(id),
 began_at timestamptz NOT NULL,
 next_at timestamptz NOT NULL,
 minutes smallint NOT NULL DEFAULT 0 CHECK(minutes BETWEEN 0 AND 10),
 burned smallint NOT NULL DEFAULT 0 CHECK(burned BETWEEN 0 AND minutes),
 state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','expired','saved','corrected','dead')),
 resolved_at timestamptz,
 CHECK(next_at>=began_at),
 CHECK((state IN ('active','expired'))=(resolved_at IS NULL))
);
CREATE UNIQUE INDEX nexus_one_stasis ON nexus_stases(person) WHERE state IN ('active','expired');
CREATE TABLE nexus_services (
 id uuid PRIMARY KEY,
 provider uuid NOT NULL REFERENCES nexus_vitals(person),
 patient uuid NOT NULL REFERENCES nexus_vitals(person),
 kind text NOT NULL CHECK(kind IN ('stabiliser','soigner','reparer')),
 units smallint NOT NULL CHECK(units BETWEEN 1 AND 3),
 cost smallint NOT NULL CHECK(cost BETWEEN 0 AND 3),
 gear uuid REFERENCES nexus_gear(possession),
 state text NOT NULL DEFAULT 'proposed' CHECK(state IN ('proposed','accepted','done','refused','cancelled','expired')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 expires_at timestamptz NOT NULL,
 ready_at timestamptz,
 CHECK((kind='reparer')=(gear IS NOT NULL)),
 CHECK((kind='stabiliser' AND cost=0 AND units=1) OR (kind IN ('soigner','reparer') AND cost=units)),
 CHECK(state NOT IN ('accepted','done') OR ready_at IS NOT NULL)
);
CREATE UNIQUE INDEX nexus_one_service ON nexus_services(patient) WHERE state IN ('proposed','accepted');
CREATE TABLE nexus_payment_requests (
 id uuid PRIMARY KEY,
 requester uuid NOT NULL REFERENCES nexus_vitals(person),
 payer uuid NOT NULL REFERENCES nexus_vitals(person),
 asset text NOT NULL CHECK(asset IN ('I','C')),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000000),
 memo text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','paid','refused','cancelled','expired')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(requester<>payer)
);
CREATE TABLE nexus_receipts (
 id uuid PRIMARY KEY,
 actor uuid NOT NULL REFERENCES accounts(id),
 fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
-- A transferred or destroyed artefact cannot remain active or equipped.
-- Its personal cooldown and its own cooldown deliberately survive a transfer.
CREATE FUNCTION nexus_gear_owner_changed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.owner<>OLD.owner OR NEW.status<>'active' OR NOT NEW.identified THEN
   UPDATE nexus_gear SET active_until=NULL WHERE possession=OLD.id;
   UPDATE nexus_vitals SET armour=NULL,revision=revision+1 WHERE armour=OLD.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER nexus_gear_transfer AFTER UPDATE OF owner,status,identified ON possessions
 FOR EACH ROW EXECUTE FUNCTION nexus_gear_owner_changed();
