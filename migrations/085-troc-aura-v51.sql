ALTER TABLE aura_sales_v51 ADD COLUMN asset text NOT NULL DEFAULT 'C' CHECK(asset IN ('C','V','A','N','objet'));
ALTER TABLE aura_sales_v51 ADD COLUMN depot text REFERENCES fiefs(id);
ALTER TABLE aura_sales_v51 ADD COLUMN wanted_model uuid REFERENCES possession_models(id);
ALTER TABLE aura_sales_v51 ADD COLUMN wanted_name text;
ALTER TABLE aura_sales_v51 ADD COLUMN received_item uuid REFERENCES possessions(id);
ALTER TABLE aura_sales_v51 ADD CHECK((asset IN ('V','A','N'))=(depot IS NOT NULL));
ALTER TABLE aura_sales_v51 ADD CHECK((asset='objet')=(wanted_model IS NOT NULL AND wanted_name IS NOT NULL));
ALTER TABLE aura_sales_v51 ADD CHECK(received_item IS NULL OR (asset='objet' AND state='accepted'));
ALTER TABLE aura_sales_v51 ADD COLUMN possession_ref uuid NOT NULL UNIQUE DEFAULT gen_random_uuid();
