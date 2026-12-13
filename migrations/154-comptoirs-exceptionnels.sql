CREATE TABLE comptoir_ring_offers (
 id uuid PRIMARY KEY,
 slot integer NOT NULL REFERENCES comptoir_v60_rings(slot) CHECK(slot=1),
 buyer uuid NOT NULL REFERENCES people(id),
 price integer NOT NULL CHECK(price BETWEEN 1 AND 1000000),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 140),
 evidence text NOT NULL CHECK(length(btrim(evidence))>=10),
 registrar uuid NOT NULL REFERENCES accounts(id),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','sold','refused','cancelled','expired')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX comptoir_ring_one_offer ON comptoir_ring_offers(slot) WHERE state='offered';
CREATE TABLE comptoir_ring_events (
 slot integer PRIMARY KEY REFERENCES comptoir_v60_rings(slot),
 item uuid NOT NULL UNIQUE REFERENCES possessions(id),
 title text NOT NULL,
 evidence text NOT NULL CHECK(length(btrim(evidence))>=10),
 registrar uuid NOT NULL REFERENCES accounts(id),
 offer uuid UNIQUE REFERENCES comptoir_ring_offers(id),
 registered_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_ring_events_history BEFORE UPDATE OR DELETE ON comptoir_ring_events FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE comptoir_site_drafts (
 number integer PRIMARY KEY REFERENCES comptoir_v60_refs(number),
 site uuid NOT NULL UNIQUE REFERENCES exploration_sites(id),
 created_by uuid NOT NULL REFERENCES accounts(id)
);
