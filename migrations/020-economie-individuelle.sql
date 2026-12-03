CREATE TABLE individual_module_settings (
  module text PRIMARY KEY CHECK(module IN ('distribution','pa','lettres')),
  enabled boolean NOT NULL,
  parameters jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(parameters)='object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES accounts
);
CREATE TABLE individual_cycle_modules (
  cycle integer NOT NULL REFERENCES eco_cycles,
  module text NOT NULL CHECK(module IN ('distribution','pa','lettres')),
  parameters jsonb NOT NULL CHECK(jsonb_typeof(parameters)='object'),
  PRIMARY KEY(cycle,module)
);
