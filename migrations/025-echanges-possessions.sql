CREATE TABLE possession_trades (
  id uuid PRIMARY KEY,
  sender uuid NOT NULL REFERENCES people,
  recipient uuid REFERENCES people,
  message uuid UNIQUE REFERENCES political_messages(id),
  note text NOT NULL DEFAULT '',
  visibility text NOT NULL CHECK (visibility IN ('privée','publique')),
  mode text NOT NULL CHECK (mode IN ('cadeau','vente','troc','cadeau-crédits','demande')),
  item uuid REFERENCES possessions(id),
  item_name text,
  units integer NOT NULL CHECK (units >= 0),
  credits integer NOT NULL CHECK (credits >= 0),
  wanted_model uuid REFERENCES possession_models(id),
  wanted_name text,
  wanted_units integer NOT NULL CHECK (wanted_units >= 0),
  created_cycle integer NOT NULL REFERENCES eco_cycles,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '7 days',
  state text NOT NULL DEFAULT 'ouverte' CHECK (state IN ('ouverte','acceptée','refusée','retirée','expirée')),
  closed_cycle integer REFERENCES eco_cycles,
  closed_at timestamptz,
  closed_by uuid REFERENCES people,
  counter_item uuid REFERENCES possessions(id),
  received_item uuid REFERENCES possessions(id),
  sender_received_item uuid REFERENCES possessions(id),
  CHECK (sender <> recipient),
  CHECK (expires_at > created_at),
  CHECK ((visibility='publique' AND mode IN ('vente','demande') AND note='' AND
    ((state='acceptée' AND recipient IS NOT NULL AND message IS NOT NULL) OR
     (state<>'acceptée' AND recipient IS NULL AND message IS NULL))) OR
    (visibility='privée' AND mode<>'demande' AND recipient IS NOT NULL AND message IS NOT NULL)),
  CHECK ((mode IN ('cadeau-crédits','demande') AND item IS NULL AND item_name IS NULL AND units=0) OR
    (mode NOT IN ('cadeau-crédits','demande') AND item IS NOT NULL AND item_name IS NOT NULL AND units>0)),
  CHECK ((mode IN ('vente','cadeau-crédits','demande'))=(credits>0)),
  CHECK ((mode IN ('troc','demande') AND wanted_model IS NOT NULL AND wanted_name IS NOT NULL AND wanted_units>0) OR
    (mode NOT IN ('troc','demande') AND wanted_model IS NULL AND wanted_name IS NULL AND wanted_units=0)),
  CHECK ((state='ouverte' AND closed_cycle IS NULL AND closed_at IS NULL AND closed_by IS NULL) OR
    (state<>'ouverte' AND closed_cycle IS NOT NULL AND closed_at IS NOT NULL
      AND ((state='expirée')=(closed_by IS NULL)))),
  CHECK (
    (state='acceptée' AND ((mode IN ('cadeau-crédits','demande'))=(received_item IS NULL))
      AND ((mode IN ('troc','demande') AND counter_item IS NOT NULL AND sender_received_item IS NOT NULL) OR
        (mode NOT IN ('troc','demande') AND counter_item IS NULL AND sender_received_item IS NULL)))
    OR (state<>'acceptée' AND received_item IS NULL AND counter_item IS NULL AND sender_received_item IS NULL)),
  CHECK (visibility='privée' OR state<>'refusée')
);

CREATE INDEX possession_trades_sender ON possession_trades(sender,created_at DESC);
CREATE INDEX possession_trades_recipient ON possession_trades(recipient,created_at DESC);
CREATE INDEX possession_trades_expiry ON possession_trades(expires_at,id) WHERE state='ouverte';

CREATE FUNCTION possession_trade_terms_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state <> 'ouverte' OR NEW.state = 'ouverte' OR
    ROW(OLD.id,OLD.sender,OLD.note,OLD.visibility,OLD.mode,OLD.item,OLD.item_name,OLD.units,OLD.credits,
      OLD.wanted_model,OLD.wanted_name,OLD.wanted_units,OLD.created_cycle,OLD.created_at,OLD.expires_at)
    IS DISTINCT FROM
    ROW(NEW.id,NEW.sender,NEW.note,NEW.visibility,NEW.mode,NEW.item,NEW.item_name,NEW.units,NEW.credits,
      NEW.wanted_model,NEW.wanted_name,NEW.wanted_units,NEW.created_cycle,NEW.created_at,NEW.expires_at) OR
    (OLD.visibility='privée' AND ROW(OLD.recipient,OLD.message) IS DISTINCT FROM ROW(NEW.recipient,NEW.message))
  THEN
    RAISE EXCEPTION 'Les conditions d''un échange envoyé sont immuables.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER possession_trade_terms_immutable BEFORE UPDATE ON possession_trades
  FOR EACH ROW EXECUTE FUNCTION possession_trade_terms_immutable();
