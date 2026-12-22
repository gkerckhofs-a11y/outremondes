-- Une fonction de service reste une mission du Registre, sans pouvoir délégué.
ALTER TABLE house_board ADD COLUMN duty text CHECK (duty IS NULL OR (kind='mission' AND length(duty) BETWEEN 1 AND 48));
CREATE UNIQUE INDEX house_board_duty ON house_board(house,assigned) WHERE duty IS NOT NULL AND outcome IS NULL;
